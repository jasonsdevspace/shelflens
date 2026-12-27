import { act, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { nth, regionSaying } from './test/dom.js';
import { cards, open, settled } from './test/store.jsx';

/* The store on a phone: the facets and the rules in drawers. */

/** A viewport the test can turn across the phone breakpoint, telling the page each time it turns. */
const turnableViewport = () => {
    let phone = false;
    const listeners = new Set<() => void>();
    vi.stubGlobal('matchMedia', (query: string) => ({
        get matches() {
            return phone && query.includes('max-width');
        },
        media: query,
        addEventListener: (_: string, listener: () => void) => listeners.add(listener),
        removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }));
    return (toPhone: boolean) =>
        act(() => {
            phone = toPhone;
            for (const listener of listeners) listener();
        });
};

describe('on a phone', () => {
    const narrow = () => {
        vi.stubGlobal('matchMedia', (query: string) => ({
            matches: query.includes('max-width'),
            media: query,
            addEventListener: () => {},
            removeEventListener: () => {},
        }));
    };
    // The stub outlives restoreAllMocks, so each test starts with no phone until it asks for one.
    afterEach(() => {
        vi.stubGlobal('matchMedia', undefined);
    });

    // The callout first draws a silent copy of its words, then replaces it with the status a screen
    // reader hears. The copy can leave the page between being found and being looked at.
    const previewNotice = () =>
        screen.findByText(/Previewing a draft/, { selector: '[role="status"]' });

    it('leaves focus alone when the results mount', async () => {
        narrow();
        await open();
        await settled();
        expect(screen.getByRole('button', { name: /Filters/ })).not.toHaveFocus();
    });

    // The drawer's held focus, Escape, its scrim and the inert page behind it are the browser's,
    // so the phone's browser tests hold them.
    it('keeps the facets in a drawer that clears them and shows the results', async () => {
        narrow();
        const user = await open();
        expect(screen.queryByRole('group', { name: 'Brand' })).not.toBeInTheDocument();
        const opener = screen.getByRole('button', { name: 'Filters' });
        expect(opener).toHaveAttribute('aria-haspopup', 'dialog');

        await user.click(opener);
        const drawer = screen.getByRole('dialog', { name: 'Filters' });
        expect(within(drawer).getByRole('heading', { name: 'Filters' })).toHaveFocus();

        const [first] = within(drawer).getAllByRole('checkbox');
        if (!first) throw new Error('expected a facet');
        await user.click(first);
        await settled();
        expect(window.location.search).not.toBe('');
        // The drawer covers the chips, so it carries its own way to clear the filters.
        expect(
            within(drawer).getByRole('button', { name: 'Clear all filters' })
        ).toBeInTheDocument();

        const audit = await axe.run(document.body, {
            rules: { 'color-contrast': { enabled: false } },
        });
        expect(audit.violations).toEqual([]);

        await user.click(within(drawer).getByRole('button', { name: /Show \d+ results/ }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Filters/ })).toHaveFocus();
        // The badge's number is said as how many filters are on.
        expect(screen.getByRole('button', { name: 'Filters, 1 on' })).toHaveTextContent('1');
    });

    it('counts as many filters on the button as there are chips, down to none', async () => {
        narrow();
        // Every kind of filter, with two values in each that takes more than one.
        const user = await open(
            '?brand=Ostara&brand=Northwind&color=Navy&color=Black&size=M&size=L&price=-50&rating=4'
        );
        const chips = () => screen.queryAllByRole('button', { name: /^Remove / });
        expect(chips().map((chip) => chip.textContent.split(' ')[1])).toEqual([
            'brand',
            'brand',
            'color',
            'color',
            'size',
            'size',
            'price',
            'rating',
        ]);
        for (let left = chips().length; left > 0; left -= 1) {
            expect(chips()).toHaveLength(left);
            // The number a screen reader hears, then the one the badge shows.
            const opener = screen.getByRole('button', { name: `Filters, ${left} on` });
            expect(opener.querySelector('.drawer-badge')).toHaveTextContent(`${left}`);
            await user.click(nth(chips(), 0, 'a chip'));
            await settled();
        }
        expect(chips()).toEqual([]);
        expect(screen.getByRole('button', { name: 'Filters' })).toHaveTextContent(/^Filters$/);
    });

    it('says an answer still on its way as the drawer opens inside the drawer', async () => {
        narrow();
        const real = globalThis.fetch;
        onTestFinished(() => {
            vi.stubGlobal('fetch', real);
        });
        // Once the test holds them, answers wait until it lets them through.
        let gate = Promise.resolve();
        vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
            await gate;
            return real(input, init);
        });
        const user = await open('?category=shoes');
        await settled();
        let release = () => {};
        gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'price-asc');
        await user.click(screen.getByRole('button', { name: 'Filters' }));
        const line = within(screen.getByRole('dialog', { name: 'Filters' })).getByRole('log');
        release();
        await waitFor(() => expect(line).toHaveTextContent(/^Shoes, \d+ products/), {
            timeout: 2000,
        });
    });

    it('says a preview that fails could not be loaded, never the results before it', async () => {
        narrow();
        const real = globalThis.fetch;
        onTestFinished(() => {
            vi.stubGlobal('fetch', real);
        });
        // The store answers until the test stops it.
        let answering = true;
        vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
            answering ? real(input, init) : Promise.reject(new TypeError('no answer'))
        );
        const user = await open('?q=jacket&explain=1&rules=1');
        await settled();
        const sku = cards()[0]?.getAttribute('data-sku') ?? '';
        await user.click(screen.getByRole('button', { name: 'Edit rules' }));
        const drawer = within(screen.getByRole('dialog', { name: 'Rules' }));
        answering = false;
        await user.click(drawer.getByRole('button', { name: 'Add a rule' }));
        await user.type(drawer.getByRole('combobox', { name: 'Product' }), sku);
        expect(await screen.findByText(/Try again, and if it keeps happening/)).toBeInTheDocument();
        await waitFor(() => expect(drawer.getByRole('log')).not.toBeEmptyDOMElement(), {
            timeout: 2000,
        });
        expect(drawer.getByRole('log')).toHaveTextContent(
            /^The products could not be loaded\. Close this panel to try again\.$/
        );
    });

    it('keeps a half written rule while the drawer is closed to see the results', async () => {
        narrow();
        const user = await open('?q=jacket&explain=1&rules=1');
        await settled();
        const last = cards()[cards().length - 1]?.getAttribute('data-sku') ?? '';
        await user.click(screen.getByRole('button', { name: 'Edit rules' }));
        const drawer = screen.getByRole('dialog', { name: 'Rules' });
        await user.click(within(drawer).getByRole('button', { name: 'Add a rule' }));
        await user.type(within(drawer).getByRole('textbox', { name: 'Name' }), 'Last first');
        await user.type(within(drawer).getByRole('combobox', { name: 'Product' }), last);
        await user.click(within(drawer).getByRole('button', { name: 'Show the results' }));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        await settled();
        expect(await previewNotice()).toBeVisible();
        await user.click(screen.getByRole('button', { name: 'Edit rules' }));
        expect(
            within(screen.getByRole('dialog', { name: 'Rules' })).getByRole('textbox', {
                name: 'Name',
            })
        ).toHaveValue('Last first');
    });
    it('keeps a half typed rule when the layout crosses the phone breakpoint', async () => {
        const turn = turnableViewport();
        const user = await open('?q=jacket&explain=1&rules=1');
        await settled();
        const panel = await screen.findByRole('complementary', { name: 'Rules' });
        await user.click(within(panel).getByRole('button', { name: 'Add a rule' }));
        await user.type(within(panel).getByRole('textbox', { name: 'Name' }), 'Last first');
        turn(true);
        await user.click(screen.getByRole('button', { name: 'Edit rules' }));
        const drawer = screen.getByRole('dialog', { name: 'Rules' });
        expect(within(drawer).getByRole('textbox', { name: 'Name' })).toHaveValue('Last first');
        await user.type(within(drawer).getByRole('combobox', { name: 'Product' }), 'SL-');
        turn(false);
        const again = screen.getByRole('complementary', { name: 'Rules' });
        expect(within(again).getByRole('textbox', { name: 'Name' })).toHaveValue('Last first');
        expect(within(again).getByRole('combobox', { name: 'Product' })).toHaveValue('SL-');
    });

    it('keeps a rule’s problems, its preview and the message after a save across the breakpoint', async () => {
        const turn = turnableViewport();
        const user = await open('?q=jacket&explain=1&rules=1');
        await settled();
        const last = cards().at(-1)?.getAttribute('data-sku') ?? '';
        const panel = () => screen.getByRole('complementary', { name: 'Rules' });
        const drawer = async () => {
            await user.click(screen.getByRole('button', { name: 'Edit rules' }));
            return screen.getByRole('dialog', { name: 'Rules' });
        };
        const missing = /The results have not shown a product with the SKU SL-9\./;

        // A rule naming a product the results have not shown keeps saying so on a phone.
        await user.click(
            within(await screen.findByRole('complementary', { name: 'Rules' })).getByRole(
                'button',
                { name: 'Add a rule' }
            )
        );
        await user.type(within(panel()).getByRole('combobox', { name: 'Product' }), 'SL-9');
        await user.click(within(panel()).getByRole('button', { name: 'Save rule' }));
        expect(
            within(panel()).getByRole('combobox', { name: 'Product' })
        ).toHaveAccessibleDescription(missing);
        turn(true);
        const onPhone = await drawer();
        const product = within(onPhone).getByRole('combobox', { name: 'Product' });
        expect(product).toHaveAccessibleDescription(missing);

        // A sound rule previews on the page, and still does once the screen is wide again.
        await user.clear(product);
        await user.type(product, last);
        await settled();
        expect(await previewNotice()).toBeVisible();
        turn(false);
        await settled();
        expect(await previewNotice()).toBeVisible();

        // The message after a save is still there on a phone.
        await user.click(within(panel()).getByRole('button', { name: 'Save rule' }));
        await regionSaying('status', /Rule saved\./, panel());
        turn(true);
        await regionSaying('status', /Rule saved\./, await drawer());
    });

    it('keeps a discard’s step and the host’s refusal across the breakpoint, until a rule is taken up', async () => {
        const turn = turnableViewport();
        const user = await open('?q=jacket&explain=1&rules=1');
        await settled();
        const last = cards().at(-1)?.getAttribute('data-sku') ?? '';
        const panel = await screen.findByRole('complementary', { name: 'Rules' });
        await user.click(within(panel).getByRole('button', { name: 'Add a rule' }));
        await user.type(within(panel).getByRole('combobox', { name: 'Product' }), last);
        await user.click(within(panel).getByRole('button', { name: 'Save rule' }));
        await within(panel).findByRole('status');
        // The host refuses the discard, in its own words, for the rest of this test only.
        const real = globalThis.fetch;
        onTestFinished(() => {
            vi.stubGlobal('fetch', real);
        });
        vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
            init?.method === 'DELETE'
                ? Promise.resolve(
                      Response.json(
                          { errors: [{ message: 'the rules are being saved elsewhere' }] },
                          { status: 409 }
                      )
                  )
                : real(input, init)
        );
        const column = screen.getByRole('complementary', { name: 'Rules' });
        await user.click(within(column).getByRole('button', { name: 'Discard your rules' }));
        // The step the visitor is on survives the screen turning too.
        turn(true);
        await user.click(screen.getByRole('button', { name: 'Edit rules' }));
        expect(
            within(screen.getByRole('dialog', { name: 'Rules' })).getByRole('button', {
                name: 'Yes, discard',
            })
        ).toBeVisible();
        turn(false);
        await user.click(
            within(screen.getByRole('complementary', { name: 'Rules' })).getByRole('button', {
                name: 'Yes, discard',
            })
        );
        expect(
            await within(screen.getByRole('complementary', { name: 'Rules' })).findByRole('alert')
        ).toHaveTextContent('the rules are being saved elsewhere');
        turn(true);
        await user.click(screen.getByRole('button', { name: 'Edit rules' }));
        const drawer = screen.getByRole('dialog', { name: 'Rules' });
        expect(within(drawer).getByRole('alert')).toHaveTextContent(
            'the rules are being saved elsewhere'
        );
        // Taking up a rule lets the refusal go, so it is not said again beside the saved set, even
        // when the rule is put down unsaved.
        await user.click(within(drawer).getByRole('button', { name: 'Add a rule' }));
        await user.click(within(drawer).getByRole('button', { name: 'Cancel' }));
        expect(within(drawer).getByRole('button', { name: 'Discard your rules' })).toBeVisible();
        expect(within(drawer).queryByRole('alert')).toBeNull();
    });
});
