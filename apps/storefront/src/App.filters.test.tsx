import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { jasonbyLayout } from './jasonby/Jasonby.jsx';
import { nth } from './test/dom.js';
import { network } from './test/network.js';
import { cards, catalog, heading, open, settled } from './test/store.jsx';

/*
 * The filters, over the real store, in each place a page puts them: ShelfLens's column, the drawer,
 * and the panel under each of Jasonby's buttons. What a filter offers, counts and does to the
 * address is the same in all three, so one set of tests is read over each.
 */

const JASONBY = { parts: { layout: jasonbyLayout } };

/**
 * The panel under a kind's button, shown by hand, since jsdom opens no popover. Where it opens and
 * what it does with focus is for the browser tests.
 */
const panelOf = (title: string): HTMLElement => {
    const panel = document.querySelector<HTMLElement>(
        `[popover][aria-label="Filter by ${title.toLowerCase()}"]`
    );
    if (!panel) throw new Error(`expected a panel for ${title}`);
    panel.style.display = 'block';
    return panel;
};

// jsdom has none of a popover's functions, and the row closes its panel as a link in it is pressed.
const closed = vi.fn();
beforeAll(() => {
    Object.defineProperty(HTMLElement.prototype, 'hidePopover', {
        value: closed,
        configurable: true,
    });
});

const PLACES = [
    ['the column', {}, () => document.body],
    ['the drawer', JASONBY, () => screen.getByRole('dialog', { name: 'Filters' })],
    ['the row', JASONBY, panelOf],
] as const;

describe.each(PLACES)('a filter in %s', (place, look, within_) => {
    /** Opens the store at a search with the filters in reach, and a way to find each by its title. */
    const openIn = async (search = '') => {
        const user = await open(search, look);
        await settled();
        if (place === 'the drawer') {
            await user.click(screen.getByRole('button', { name: /^All filters/ }));
        }
        return {
            user,
            facet: (title: string) => within(within_(title)).getByRole('group', { name: title }),
        };
    };

    it('shows six of a long list, with the rest a click away and a ticked one never hidden', async () => {
        const { user, facet } = await openIn();
        const brands = () => within(facet('Brand')).getAllByRole('checkbox');
        expect(brands()).toHaveLength(6);
        const more = within(facet('Brand')).getByRole('button', { name: /Show all \d+ brands/ });
        expect(more).toHaveAttribute('aria-expanded', 'false');
        await user.click(more);
        expect(brands().length).toBeGreaterThan(6);
        const last = brands().at(-1);
        if (!last) throw new Error('expected a brand');
        await user.click(last);
        await settled();
        await user.click(within(facet('Brand')).getByRole('button', { name: 'Show fewer brands' }));
        expect(brands()).toHaveLength(7);
        const kept = brands().at(-1);
        if (!kept) throw new Error('expected the ticked brand');
        expect(kept).toBeChecked();
        // Unticking it leaves it in place, under the same focus, until the list is folded again.
        await user.click(kept);
        await settled();
        expect(brands()).toHaveLength(7);
        expect(brands().at(-1)).not.toBeChecked();
        expect(within(facet('Brand')).getByRole('button', { name: /Show all/ })).toHaveAttribute(
            'aria-controls',
            facet('Brand').id
        );
    });

    it('filters by a brand and keeps counting the other brands', async () => {
        const { user, facet } = await openIn();
        const boxes = within(facet('Brand')).getAllByRole('checkbox');
        const [first] = boxes;
        if (!first) throw new Error('expected a brand');
        const brand = first.getAttribute('value') ?? '';
        const countsBefore = boxes.map((box) => box.parentElement?.textContent);

        await user.click(first);
        await settled();

        expect(new URLSearchParams(window.location.search).getAll('brand')).toEqual([brand]);
        expect(first).toBeChecked();
        for (const card of cards()) expect(card).toHaveTextContent(brand);
        // Disjunctive counts: every other brand still has a count, the same as before.
        const countsAfter = within(facet('Brand'))
            .getAllByRole('checkbox')
            .map((box) => box.parentElement?.textContent);
        expect(countsAfter).toEqual(countsBefore);
    });

    it('narrows to a ticked size, as many products as the size counted', async () => {
        const { user, facet } = await openIn();
        const size = nth(within(facet('Size')).getAllByRole('checkbox'), 0, 'a size');
        const counted = /, ([\d,]+) results?$/.exec(size.closest('label')?.textContent ?? '')?.[1];
        if (counted === undefined) throw new Error('the size should say how many it counts');
        await user.click(size);
        await settled();
        expect(new URLSearchParams(window.location.search).getAll('size')).toEqual([
            size.getAttribute('value'),
        ]);
        expect(heading()).toHaveTextContent(new RegExp(`^All products, ${counted} products?$`));
    });

    it('offers a category and the way up as links to their pages, and follows a plain click in place', async () => {
        const { user, facet } = await openIn('?category=clothing');
        await settled();
        const group = facet('Category');
        const child = catalog.categories.find(
            (category) => category.path[0] === 'clothing' && category.path.length === 2
        );
        if (!child) throw new Error('expected a child of clothing');
        const link = within(group).getByRole('link', {
            name: new RegExp(`^${child.name}, \\d+ results?$`),
        });
        // A real link, so it can open in a new tab, be copied, and be read as a link.
        expect(link).toHaveAttribute('href', `?category=${child.id}`);
        expect(within(group).getByRole('link', { name: 'All categories' })).toHaveAttribute(
            'href',
            '?'
        );
        // A click with a modifier is the browser's, for a new tab or window, so the page leaves it
        // alone and stays where it is.
        expect(fireEvent.click(link, { ctrlKey: true })).toBe(true);
        expect(window.location.search).toBe('?category=clothing');
        await user.click(link);
        await settled();
        expect(window.location.search).toBe(`?category=${child.id}`);
    });

    it('keeps the category group at a category with no children, with the way up above it', async () => {
        const { user, facet } = await openIn('?category=outerwear');
        await settled();
        const group = facet('Category');
        expect(within(group).getByText('Outerwear')).toHaveAttribute('aria-current', 'location');
        await user.click(within(group).getByRole('link', { name: 'Clothing' }));
        await settled();
        expect(window.location.search).toBe('?category=clothing');
        // From a root category the way up is to every category, with the category left out.
        await user.click(within(facet('Category')).getByRole('link', { name: 'All categories' }));
        await settled();
        expect(window.location.search).toBe('');
    });

    it('shows the stars of each rating band, and says the band in words alone', async () => {
        const { facet } = await openIn();
        const four = within(facet('Rating')).getByRole('radio', {
            name: /^4 stars and up, \d+ results?$/,
        });
        const row = four.closest('label');
        expect(row?.querySelector('.stars')).toHaveAttribute('aria-hidden', 'true');
    });

    it('keeps an order of the shopper’s own on the way up to every category', async () => {
        const { user, facet } = await openIn('?category=clothing&sort=price-asc');
        await settled();
        const up = within(facet('Category')).getByRole('link', { name: 'All categories' });
        expect(up).toHaveAttribute('href', '?sort=price-asc');
        await user.click(up);
        await settled();
        expect(window.location.search).toBe('?sort=price-asc');
    });

    it('drops a category’s own order with the category, on the way up to every category', async () => {
        const { user, facet } = await openIn('?category=clothing&sort=position');
        await settled();
        await user.click(within(facet('Category')).getByRole('link', { name: 'All categories' }));
        await settled();
        expect(window.location.search).toBe('');
    });

    it('shows a rating the address chose that no band counts, checked, as its chip does', async () => {
        const { facet } = await openIn('?rating=5');
        await settled();
        expect(
            within(facet('Rating')).getByRole('radio', { name: '5 stars and up' })
        ).toBeChecked();
        expect(
            screen.getByRole('button', { name: 'Remove rating 5 stars and up' })
        ).toBeInTheDocument();
    });

    it.each([
        ['Color', '?color=Nowhere', 'checkbox', 'Nowhere'],
        ['Rating', '?color=Nowhere&rating=5', 'radio', '5 stars and up'],
    ] as const)(
        'keeps the one choice of %s as it is turned off, until the answer is in',
        async (title, search, role, name) => {
            const net = network();
            const { user, facet } = await openIn(search);
            const choice = within(facet(title)).getByRole(role, { name });
            const off = role === 'radio' ? { name: 'Any rating' } : { name };
            net.holds = () => true;
            await user.click(within(facet(title)).getByRole(role, off));
            expect(choice).toBeInTheDocument();
            expect(choice).not.toBeChecked();
            net.holds = () => false;
            net.landed();
            await settled();
            expect(choice).not.toBeInTheDocument();
        }
    );

    it('lets a choice at 0 go through while the answer that may bring it back is on the way', async () => {
        const net = network();
        const { user, facet } = await openIn('?category=clothing');
        for (const title of ['Brand', 'Size']) {
            await user.click(within(facet(title)).getByRole('button', { name: /^Show all/ }));
        }
        const pick = (title: string, name: RegExp) =>
            within(facet(title)).getByRole('checkbox', { name });
        await user.click(pick('Brand', /^Ridgeback/));
        await settled();
        await user.click(pick('Color', /^Black/));
        await settled();
        const size = nth(
            within(facet('Size')).getAllByRole('checkbox', { name: /, 0 results$/ }),
            0,
            'a size with no results'
        );
        await user.click(size);
        await settled();
        expect(size).not.toBeChecked();

        net.holds = () => true;
        await user.click(pick('Brand', /^Ridgeback/));
        await user.click(size);
        expect(size).toBeChecked();
        net.holds = () => false;
        net.landed();
        await settled();
        expect(size).toBeChecked();
    });

    it('undoes a filter with the back button', async () => {
        const { user, facet } = await openIn();
        await user.click(nth(within(facet('Color')).getAllByRole('checkbox'), 0, 'a color'));
        await settled();
        expect(window.location.search).toMatch(/^\?color=/);

        act(() => {
            window.history.back();
        });
        // The browser moves back on a task of its own, so the address is waited for.
        await waitFor(() => expect(window.location.search).toBe(''));
        await settled();
        expect(within(facet('Color')).getAllByRole('checkbox')[0]).not.toBeChecked();
    });

    it('keeps a ticked filter in its group, checked, when nothing else in the group matches', async () => {
        const { facet } = await openIn('?color=Nowhere');
        const nowhere = within(facet('Color')).getByRole('checkbox', { name: /Nowhere/ });
        expect(nowhere).toBeChecked();
        // The answer gave it no count, so none is made up.
        expect(nowhere.parentElement?.querySelector('.hint')).toBeNull();
    });
});

describe('the row of filters', () => {
    const buttons = () =>
        within(screen.getByRole('group', { name: 'Narrow the results' })).getAllByRole('button');
    const names = () => buttons().map((button) => button.textContent);

    it('has a button for each kind that has choices, in the store’s order', async () => {
        await open('', JASONBY);
        await settled();
        expect(names()).toEqual(['Category', 'Brand', 'Color', 'Size', 'Price', 'Rating']);
    });

    it('leaves out a kind with no choices, and keeps one whose only choice is on', async () => {
        await open('?q=jacket&color=Nowhere', JASONBY);
        await settled();
        expect(buttons().map((button) => button.textContent)).toEqual(['Color1 on 1']);
        expect(panelOf('Color')).toBeInTheDocument();
    });

    it('says how many of a kind are on, in words, and nothing where none is', async () => {
        await open('?brand=Northwind&brand=Ridgeback&color=Black&price=-200&rating=1', JASONBY);
        await settled();
        for (const [title, name] of [
            ['Category', /^Category$/],
            ['Brand', /^Brand ?2 on$/],
            ['Color', /^Color ?1 on$/],
            ['Size', /^Size$/],
            ['Price', /^Price ?1 on$/],
            ['Rating', /^Rating ?1 on$/],
        ] as const) {
            const button = buttons().find(({ textContent }) => textContent.startsWith(title));
            expect(button, title).toHaveAccessibleName(name);
        }
        expect(screen.getByRole('button', { name: /^All filters/ })).toHaveAccessibleName(
            /^All filters ?, 5 on$/
        );
    });

    it('closes the panel as a link in it is followed, and not for a tick or a click with a modifier', async () => {
        const user = await open('?category=clothing', JASONBY);
        await settled();
        closed.mockClear();
        const link = within(panelOf('Category')).getByRole('link', { name: 'All categories' });
        fireEvent.click(link, { ctrlKey: true });
        await user.click(nth(within(panelOf('Brand')).getAllByRole('checkbox'), 0, 'a brand'));
        await settled();
        expect(closed).not.toHaveBeenCalled();
        await user.click(within(panelOf('Category')).getByRole('link', { name: 'All categories' }));
        expect(closed.mock.contexts).toEqual([panelOf('Category')]);
    });

    it('leads past the filters to the results', async () => {
        const user = await open('', JASONBY);
        await settled();
        const address = window.location.href;
        await user.click(screen.getByRole('link', { name: 'Skip to results' }));
        expect(screen.getByRole('group', { name: 'Results' })).toHaveFocus();
        expect(window.location.href).toBe(address);
    });

    it('is not on a page that has its filters in the column', async () => {
        await open();
        await settled();
        expect(screen.queryByRole('group', { name: 'Narrow the results' })).toBeNull();
        expect(document.querySelectorAll('[popover]')).toHaveLength(0);
    });
});
