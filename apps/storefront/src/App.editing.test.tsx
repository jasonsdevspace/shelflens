import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { alertSaying, nth, regionSaying } from './test/dom.js';
import { cards, catalog, featured, heading, open, settled } from './test/store.jsx';

/*
 * The filters while the Rules editor is open and a rule that comes back with it, at both widths,
 * what a rule kept while it is off never does, and where focus goes when the store cannot answer
 * and the failure takes the results' place.
 */

const EDITING = '?q=jacket&explain=1&rules=1';

const screenIs = (phone: boolean) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
        matches: phone && query.includes('max-width'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
    }));
};

type User = Awaited<ReturnType<typeof open>>;

/** The variables a request to the store carries, which it sends in the address or the body. */
const variablesOf = (input: RequestInfo | URL, init?: RequestInit): unknown => {
    if (typeof init?.body === 'string') {
        const body: unknown = JSON.parse(init.body);
        return typeof body === 'object' && body && 'variables' in body ? body.variables : undefined;
    }
    const sent = new URL(input instanceof Request ? input.url : input).searchParams;
    return JSON.parse(sent.get('variables') ?? '{}');
};

/**
 * The store's network, which a test can take down for every request or for the searches alone, and
 * the variables each search carried. It is set before the store opens, since its client keeps the
 * fetch it was made with.
 */
const network = () => {
    const served = globalThis.fetch;
    /** The results asked for, without the search box's own requests, which can land between them. */
    const asked: unknown[] = [];
    const net = {
        up: true,
        searches: true,
        asked,
        holds: (_variables: object) => false,
        landed: () => {},
    };
    vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
        const variables = variablesOf(input, init);
        const searching =
            typeof variables === 'object' && variables !== null && 'input' in variables;
        if (searching) net.asked.push(variables);
        if (searching && net.holds(variables)) {
            // Held past its abort, as an answer already on its way is.
            return new Promise<void>((land) => {
                net.landed = land;
            }).then(() => served(input));
        }
        return net.up && (net.searches || !searching)
            ? served(input, init)
            : Promise.reject(new TypeError('no answer'));
    });
    return net;
};

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const tryAgain = () => screen.findByRole('button', { name: 'Try again' });
const failed = () => alertSaying(/The products could not be loaded/);

const openFilters = async (user: User) => {
    await user.click(button(/^Filters/));
    return screen.getByRole('dialog', { name: 'Filters' });
};

const firstBrand = (drawer: HTMLElement) =>
    nth(
        within(within(drawer).getByRole('group', { name: 'Brand' })).getAllByRole('checkbox'),
        0,
        'a brand'
    );

/** A facet's checkbox for a value, whatever count it shows. */
const optionOf = (group: HTMLElement, value: string) => {
    const option = within(group)
        .getAllByRole('checkbox')
        .find((box) => box.getAttribute('value') === value);
    if (!option) throw new Error(`expected ${value} in the facet`);
    return option;
};

/** A jacket's brand and a color none of that brand's jackets come in, though another's do. */
const brandWithout = () => {
    const jackets = catalog.products.filter((product) => /jacket/i.test(product.name));
    const colorsOf = (brand: string) =>
        jackets.filter((jacket) => jacket.brand === brand).flatMap((jacket) => jacket.colors);
    for (const { brand } of jackets) {
        const color = jackets
            .flatMap((jacket) => jacket.colors)
            .find((one) => !colorsOf(brand).includes(one));
        if (color !== undefined) return { brand, color };
    }
    throw new Error('expected a brand with no jacket in some color');
};

afterEach(() => {
    vi.stubGlobal('matchMedia', undefined);
});

describe.each([
    { where: 'on a wide screen', phone: false },
    { where: 'on a phone', phone: true },
])('the filters and the Rules editor, $where', ({ phone }) => {
    beforeEach(() => screenIs(phone));

    /** The editor, opened from its button where it is in a drawer. */
    const editor = async (user: User) => {
        if (!phone) return screen.findByRole('complementary', { name: 'Rules' });
        await user.click(button('Edit rules'));
        return screen.getByRole('dialog', { name: 'Rules' });
    };
    /** Back from the editor to the page, which a drawer covers. */
    const leave = async (user: User) => {
        if (phone) await user.click(button('Close'));
    };
    const addRule = async (user: User, field: 'Name' | 'Product', words: string) => {
        const panel = await editor(user);
        await user.click(await within(panel).findByRole('button', { name: 'Add a rule' }));
        await user.type(
            within(panel).getByRole(field === 'Name' ? 'textbox' : 'combobox', { name: field }),
            words
        );
        await leave(user);
    };
    const typed = async (user: User, field: 'Name' | 'Product') =>
        within(await editor(user)).getByRole(field === 'Name' ? 'textbox' : 'combobox', {
            name: field,
        });

    it('open from a button that stands before the others and takes focus back', async () => {
        const user = await open(EDITING);
        await settled();
        expect(
            [
                ...document.querySelectorAll<HTMLElement>(
                    '.results-toolbar button, .results-toolbar select'
                ),
            ].map(
                (control) =>
                    control.closest('label')?.firstChild?.textContent ?? control.textContent
            )
        ).toEqual([
            'Filters',
            'Explain ranking',
            'Rules',
            ...(phone ? ['Edit rules'] : []),
            'Sort by',
        ]);

        const drawer = await openFilters(user);
        expect(within(drawer).getByRole('heading', { name: 'Filters' })).toHaveFocus();
        for (const name of ['Category', 'Brand', 'Color', 'Size', 'Price', 'Rating']) {
            expect(within(drawer).getByRole('group', { name })).toBeInTheDocument();
        }
        const audit = await axe.run(document.body, {
            rules: { 'color-contrast': { enabled: false } },
        });
        expect(audit.violations).toEqual([]);

        await user.click(firstBrand(drawer));
        await settled();
        await user.click(within(drawer).getByRole('button', { name: /^Show \d+ results?$/ }));
        expect(button('Filters, 1 on')).toHaveFocus();
    });

    it('keep a finished rule that is not saved, and preview it on the filtered search', async () => {
        const net = network();
        const user = await open(EDITING);
        await settled();
        const sku = nth(cards(), -1, 'a jacket').getAttribute('data-sku') ?? '';
        await addRule(user, 'Product', sku);
        expect(await screen.findByText(/Previewing a draft/)).toBeInTheDocument();
        await settled();

        const brand = firstBrand(await openFilters(user));
        await user.click(brand);
        await settled();
        expect(brand).toHaveFocus();
        expect(window.location.search).toMatch(/brand=.*rules=1/);
        expect(screen.getByText(/Previewing a draft/)).toBeInTheDocument();
        const chosen = new URLSearchParams(window.location.search).get('brand');
        expect(net.asked.at(-1)).toMatchObject({
            input: { filters: [{ attribute: 'BRAND', match: { in: [chosen] } }] },
            rules: [{ pin: [featured.sku] }, { pin: [sku] }],
        });
        await user.click(button(/^Show \d+ results?$/));
        expect(await typed(user, 'Product')).toHaveValue(sku);
    });

    it('keep a rule half typed through a filter, a clear and a category', async () => {
        const user = await open(EDITING);
        await settled();
        await addRule(user, 'Name', 'Last first');

        const drawer = await openFilters(user);
        await user.click(firstBrand(drawer));
        await settled();
        await user.click(within(drawer).getByRole('button', { name: 'Clear all filters' }));
        await settled();
        expect(window.location.search).not.toContain('brand=');
        const title = within(drawer).getByRole('heading', { name: 'Filters' });
        await waitFor(() => expect(title).toHaveFocus());
        // A category's link gives way to the categories under it, so focus goes to the title.
        await user.click(
            nth(
                within(within(drawer).getByRole('group', { name: 'Category' })).getAllByRole(
                    'link'
                ),
                0,
                'a category'
            )
        );
        await settled();
        expect(window.location.search).toMatch(/category=.*rules=1/);
        await waitFor(() => expect(title).toHaveFocus());

        await user.click(within(drawer).getByRole('button', { name: /^Show \d+ results?$/ }));
        expect(await typed(user, 'Name')).toHaveValue('Last first');
    });

    it('keep the brand of an open rule that the filtered results do not hold', async () => {
        const net = network();
        const user = await open(EDITING);
        await settled();
        const panel = await editor(user);
        await user.click(await within(panel).findByRole('button', { name: 'Add a rule' }));
        await user.click(within(panel).getByRole('radio', { name: /^Boost/ }));
        await user.selectOptions(within(panel).getByRole('combobox', { name: 'On' }), 'brand');
        const brands = within(panel).getByRole<HTMLSelectElement>('combobox', { name: 'Brand' });
        const { brand, color } = brandWithout();
        await user.selectOptions(brands, brand);
        await leave(user);

        const drawer = await openFilters(user);
        const colors = within(drawer).getByRole('group', { name: 'Color' });
        await user.click(within(colors).getByRole('button', { name: /^Show all/ }));
        await user.click(optionOf(colors, color));
        await settled();
        await user.click(within(drawer).getByRole('button', { name: /^Show \d+ results?$/ }));
        const kept = within(await editor(user)).getByRole('combobox', { name: 'Brand' });
        expect(kept).toHaveValue(brand);
        expect(kept).toHaveDisplayValue(brand);
        expect(net.asked.at(-1)).toMatchObject({
            rules: [{}, { boost: [{ attribute: { value: brand } }] }],
        });
    });

    it('count a product seen only under a filter as one the results have shown', async () => {
        const brand = nth(
            catalog.products.filter((product) => /jacket/i.test(product.name)),
            0,
            'a jacket'
        ).brand;
        const user = await open(`${EDITING}&brand=${encodeURIComponent(brand)}`);
        await settled();
        await addRule(user, 'Name', 'Found by a filter');
        const shown = () => cards().map((card) => card.getAttribute('data-sku') ?? '');
        const before = shown();
        // Another brand is ticked to find a product, then unticked.
        const drawer = await openFilters(user);
        const another = within(within(drawer).getByRole('group', { name: 'Brand' }))
            .getAllByRole<HTMLInputElement>('checkbox')
            .find((box) => !box.checked);
        if (!another) throw new Error('expected another brand');
        await user.click(another);
        await settled();
        const found = shown().find((sku) => !before.includes(sku));
        if (found === undefined) throw new Error('expected a product of the other brand');
        await user.click(another);
        await settled();
        expect(shown()).not.toContain(found);
        await user.click(within(drawer).getByRole('button', { name: /^Show \d+ results?$/ }));

        const field = await typed(user, 'Product');
        await user.type(field, found);
        await settled();
        expect(await screen.findByText(/Previewing a draft/)).toBeInTheDocument();
        await user.click(button('Save rule'));
        expect(screen.queryByText(/The results have not shown a product/)).toBeNull();
    });

    it('say in the drawer that a filter could not be applied, and keep the editor', async () => {
        const net = network();
        const user = await open(EDITING);
        await settled();
        const drawer = await openFilters(user);
        const brand = firstBrand(drawer);
        net.up = false;
        await user.click(brand);
        await waitFor(
            () =>
                expect(within(drawer).getByRole('log')).toHaveTextContent(
                    /^The products could not be loaded\. Close this panel to try again\.$/
                ),
            { timeout: 2000 }
        );
        expect(brand).toHaveFocus();
        await user.click(within(drawer).getByRole('button', { name: /^Show \d+ results?$/ }));
        expect(button('Filters, 1 on')).toHaveFocus();
        expect(await editor(user)).toBeInTheDocument();
    });

    it('come back with a finished rule, previewed only while the editor is open', async () => {
        const net = network();
        const user = await open('?q=jacket&explain=1');
        await settled();
        const skus = () => cards().map((card) => card.getAttribute('data-sku'));
        const own = skus();
        const count = heading().textContent;
        const sku = own.at(-1) ?? '';
        button('Rules').focus();
        await user.keyboard('{Enter}');
        await addRule(user, 'Product', sku);
        expect(await screen.findByText(/Previewing a draft/)).toBeInTheDocument();
        await settled();
        const previewed = skus();
        expect(previewed).not.toEqual(own);

        const off = net.asked.length;
        button('Rules').focus();
        await user.keyboard('{Enter}');
        await settled();
        expect(button('Rules')).toHaveFocus();
        expect(screen.queryByText(/Previewing a draft/)).toBeNull();
        expect(skus()).toEqual(own);
        expect(heading().textContent).toBe(count);
        await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'price-asc');
        await settled();
        await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'relevance');
        await settled();
        for (const asked of net.asked.slice(off)) expect(asked).not.toHaveProperty('rules');

        button('Rules').focus();
        await user.keyboard('{Enter}');
        expect(await screen.findByText(/Previewing a draft/)).toBeInTheDocument();
        await settled();
        expect(button('Rules')).toHaveFocus();
        expect(skus()).toEqual(previewed);
        expect(await typed(user, 'Product')).toHaveValue(sku);
    });

    it('come back with every field of a half typed rule, by the button, Back and Forward', async () => {
        const user = await open('?q=jacket&explain=1');
        await settled();
        await user.click(button('Rules'));
        const panel = await editor(user);
        await user.click(await within(panel).findByRole('button', { name: 'Add a rule' }));
        await user.type(within(panel).getByRole('textbox', { name: 'Name' }), 'Half');
        await user.type(within(panel).getByRole('textbox', { name: 'Search words' }), ', coats');
        await user.click(within(panel).getByRole('radio', { name: /^Bury/ }));
        await user.selectOptions(within(panel).getByRole('combobox', { name: 'How much' }), '2');
        await user.type(within(panel).getByRole('combobox', { name: 'Product' }), 'SL-');
        await leave(user);
        const held = async () => {
            const shown = within(await editor(user));
            expect(shown.getByRole('textbox', { name: 'Name' })).toHaveValue('Half');
            expect(shown.getByRole('textbox', { name: 'Search words' })).toHaveValue(
                'jacket, coats'
            );
            expect(shown.getByRole('radio', { name: /^Bury/ })).toBeChecked();
            expect(shown.getByRole('combobox', { name: 'How much' })).toHaveValue('2');
            expect(shown.getByRole('combobox', { name: 'Product' })).toHaveValue('SL-');
            await leave(user);
        };
        const is = (on: boolean) =>
            waitFor(() => expect(button('Rules')).toHaveAttribute('aria-pressed', String(on)));
        act(() => window.history.back());
        await is(false);
        act(() => window.history.forward());
        await is(true);
        await held();
        await user.click(button('Rules'));
        await is(false);
        await user.click(button('Rules'));
        await is(true);
        await held();
        expect(screen.queryByText(/Previewing a draft/)).toBeNull();
    });

    it('leave focus on Rules as the editor is turned on and off from the keyboard', async () => {
        const user = await open('?q=jacket');
        await settled();
        button('Rules').focus();
        for (const on of ['true', 'false', 'true']) {
            await user.keyboard('{Enter}');
            await settled();
            expect(button('Rules')).toHaveAttribute('aria-pressed', on);
            expect(button('Rules')).toHaveFocus();
        }
    });
});

describe('a rule kept while the Rules editor is off', () => {
    const openRule = async (user: User, name: RegExp | string) => {
        const panel = await screen.findByRole('complementary', { name: 'Rules' });
        await user.click(await within(panel).findByRole('button', { name }));
        return panel;
    };

    it('never shows a preview that lands after the editor is turned off', async () => {
        const net = network();
        const user = await open(EDITING);
        await settled();
        const own = cards().map((card) => card.getAttribute('data-sku'));
        const panel = await openRule(user, 'Add a rule');
        net.holds = (variables) => 'rules' in variables;
        fireEvent.change(within(panel).getByRole('combobox', { name: 'Product' }), {
            target: { value: own.at(-1) },
        });
        await waitFor(() => expect(net.asked.at(-1)).toHaveProperty('rules'));
        await user.click(button('Rules'));
        await settled();
        await act(async () => {
            net.landed();
            await new Promise((resolve) => setTimeout(resolve, 50));
        });
        expect(cards().map((card) => card.getAttribute('data-sku'))).toEqual(own);
        expect(screen.queryByText(/Previewing a draft/)).toBeNull();
    });

    it('is let go when Back goes to another search with the editor open', async () => {
        const user = await open(EDITING);
        await settled();
        const box = screen.getByRole('combobox', { name: 'Search the store' });
        await user.clear(box);
        await user.type(box, 'boot{Enter}');
        await settled();
        await user.click(button('Rules'));
        const panel = await openRule(user, 'Add a rule');
        await user.type(
            within(panel).getByRole('combobox', { name: 'Product' }),
            nth(cards(), -1, 'a boot').getAttribute('data-sku') ?? ''
        );
        expect(await screen.findByText(/Previewing a draft/)).toBeInTheDocument();
        act(() => window.history.back());
        await waitFor(() => expect(button('Rules')).toHaveAttribute('aria-pressed', 'false'));
        act(() => window.history.back());
        await waitFor(() => expect(button('Rules')).toHaveAttribute('aria-pressed', 'true'));
        expect(window.location.search).toBe(EDITING);
        const again = await screen.findByRole('complementary', { name: 'Rules' });
        expect(await within(again).findByRole('button', { name: 'Add a rule' })).toBeVisible();
        expect(screen.queryByText(/Previewing a draft/)).toBeNull();
    });

    it('is let go when the store is built again without it', async () => {
        const user = await open(EDITING);
        await settled();
        const sku = nth(cards(), -1, 'a jacket').getAttribute('data-sku') ?? '';
        const panel = await openRule(user, 'Add a rule');
        await user.type(within(panel).getByRole('combobox', { name: 'Product' }), sku);
        await user.click(within(panel).getByRole('button', { name: 'Save rule' }));
        await regionSaying('status', /Rule saved/, panel);
        await settled();
        await openRule(user, 'Add a rule');
        await user.type(within(panel).getByRole('textbox', { name: 'Name' }), 'Unsaved');
        await user.click(button('Rules'));
        // With the editor off, the banner's way back is the only one on the page.
        await user.click(button('Discard your rules'));
        await user.click(button('Yes, discard'));
        await waitFor(() =>
            expect(screen.queryByText(/Your edited rules are in effect/)).toBeNull()
        );
        await settled();
        await user.click(button('Rules'));
        const again = await screen.findByRole('complementary', { name: 'Rules' });
        expect(await within(again).findByRole('button', { name: 'Add a rule' })).toBeVisible();
        expect(within(again).queryByRole('textbox', { name: 'Name' })).toBeNull();
    });
});

describe('focus when a failure takes the results’ place', () => {
    const downWith = async (search: string) => {
        const net = network();
        const user = await open(search);
        await settled();
        return { net, user };
    };
    const sortByPrice = (user: User) =>
        user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'price-asc');

    it.each([
        ['with nothing typed', false],
        ['with a draft previewed', true],
    ])('goes to Try again as Rules is turned off, %s', async (_, drafting) => {
        const { net, user } = await downWith(EDITING);
        if (drafting) {
            const panel = await screen.findByRole('complementary', { name: 'Rules' });
            await user.click(await within(panel).findByRole('button', { name: 'Add a rule' }));
            await user.type(
                within(panel).getByRole('combobox', { name: 'Product' }),
                nth(cards(), -1, 'a jacket').getAttribute('data-sku') ?? ''
            );
            await settled();
        }
        net.up = false;
        await sortByPrice(user);
        await failed();
        button('Rules').focus();
        await user.keyboard('{Enter}');
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Rules' })).toBeNull());
        await waitFor(async () => expect(await tryAgain()).toHaveFocus());
    });

    it('goes to Try again as Back turns the editor off', async () => {
        const { net, user } = await downWith('?q=jacket');
        await user.click(button('Rules'));
        const panel = await screen.findByRole('complementary', { name: 'Rules' });
        await user.click(await within(panel).findByRole('button', { name: 'Add a rule' }));
        await user.type(
            within(panel).getByRole('combobox', { name: 'Product' }),
            nth(cards(), -1, 'a jacket').getAttribute('data-sku') ?? ''
        );
        // A save makes the store anew, so nothing it answered before is kept for Back to show.
        await user.click(within(panel).getByRole('button', { name: 'Save rule' }));
        await regionSaying('status', /Rule saved/, panel);
        await settled();
        net.up = false;
        button('Rules').focus();
        act(() => window.history.back());
        await failed();
        expect(window.location.search).toBe('?q=jacket');
        await waitFor(async () => expect(await tryAgain()).toHaveFocus());
    });

    it('goes to Try again after a sort fails, and after Try again fails too', async () => {
        const { net, user } = await downWith('?q=jacket');
        net.up = false;
        await sortByPrice(user);
        await waitFor(async () => expect(await tryAgain()).toHaveFocus());
        // The results heading went with the results, so the failure is the page's heading.
        expect(heading()).toHaveTextContent(/^The products could not be loaded\.$/);
        await user.keyboard('{Enter}');
        await failed();
        await waitFor(async () => expect(await tryAgain()).toHaveFocus());
        net.up = true;
        await user.keyboard('{Enter}');
        await waitFor(() => expect(heading()).toHaveFocus());
    });

    it('goes to Try again as the filters’ drawer goes with the results on a phone', async () => {
        screenIs(true);
        const { net, user } = await downWith('?q=jacket');
        const drawer = await openFilters(user);
        net.up = false;
        await user.click(firstBrand(drawer));
        await failed();
        expect(screen.queryByRole('dialog')).toBeNull();
        await waitFor(async () => expect(await tryAgain()).toHaveFocus());
    });

    it('stays where it was with the editor open, where only the cards give way', async () => {
        const { net } = await downWith(EDITING);
        net.up = false;
        // Some browsers leave focus on the page's body as a control is pressed, as this does.
        fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), {
            target: { value: 'price-asc' },
        });
        await failed();
        await tryAgain();
        expect(button('Rules')).toBeInTheDocument();
        // The results keep their heading over the failure, and it stays the only one.
        expect(heading()).toHaveTextContent('jacket');
        expect(document.body).toHaveFocus();
    });

    it('stays in the search box', async () => {
        const { net, user } = await downWith('?q=jacket');
        net.up = false;
        const box = screen.getByRole('combobox', { name: 'Search the store' });
        await user.clear(box);
        await user.type(box, 'boots{Enter}');
        await failed();
        await tryAgain();
        expect(box).toHaveFocus();
    });

    it('is left alone where the first results never came', async () => {
        const net = network();
        // The store starts, and only its searches go unanswered.
        net.searches = false;
        await open('?q=jacket');
        await failed();
        await tryAgain();
        // No results were drawn, so no control took focus with it.
        expect(document.querySelector('.results-layout')).toBeNull();
        expect(document.body).toHaveFocus();
    });

    it('goes to the results heading as edited rules are discarded and the products come back', async () => {
        const { net, user } = await downWith(EDITING);
        const panel = await screen.findByRole('complementary', { name: 'Rules' });
        await user.click(await within(panel).findByRole('button', { name: 'Add a rule' }));
        await user.type(
            within(panel).getByRole('combobox', { name: 'Product' }),
            nth(cards(), -1, 'a jacket').getAttribute('data-sku') ?? ''
        );
        await user.click(within(panel).getByRole('button', { name: 'Save rule' }));
        await regionSaying('status', /Rule saved/, panel);
        await settled();
        await user.click(button('Rules'));
        net.searches = false;
        await sortByPrice(user);
        await failed();
        await waitFor(async () => expect(await tryAgain()).toHaveFocus());
        net.searches = true;
        await user.click(button('Discard your rules'));
        await user.click(button('Yes, discard'));
        await waitFor(() =>
            expect(screen.queryByText(/Your edited rules are in effect/)).toBeNull()
        );
        await settled();
        await waitFor(() => expect(heading()).toHaveFocus());
        expect(heading()).toHaveTextContent('jacket');
    });
});
