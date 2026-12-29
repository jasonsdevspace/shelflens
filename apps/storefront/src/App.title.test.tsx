import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { alertSaying, nth } from './test/dom.js';
import { network } from './test/network.js';
import { cards, catalog, heading, open, settled } from './test/store.jsx';

/* What the browser tab, the history and a bookmark call each page of the store. */

const root = nth(
    catalog.categories.filter((category) => category.path.length === 1),
    0,
    'a root category'
);

const titled = (title: string) => waitFor(() => expect(document.title).toBe(title));

/** Goes to another search as Back and Forward do. */
const go = (search: string) => {
    act(() => {
        window.history.pushState(null, '', `/${search}`);
        window.dispatchEvent(new PopStateEvent('popstate'));
    });
};

beforeEach(() => {
    document.title = 'ShelfLens';
});

describe('the title', () => {
    it.each([
        { page: 'the whole store', search: '', title: 'ShelfLens' },
        { page: 'the whole store’s second page', search: '?page=2', title: 'ShelfLens' },
        { page: 'a search', search: '?q=jacket', title: 'jacket, search, ShelfLens' },
        {
            page: 'a search with filters and a sort',
            search: '?q=jacket&sort=price-asc&rating=1',
            title: 'jacket, search, ShelfLens',
        },
        {
            page: 'a search that finds nothing',
            search: '?q=zzqxw',
            title: 'zzqxw, search, ShelfLens',
        },
        { page: 'a category', search: `?category=${root.id}`, title: `${root.name}, ShelfLens` },
        {
            page: 'a search in a category',
            search: `?q=jacket&category=${root.id}`,
            title: `jacket, search in ${root.name}, ShelfLens`,
        },
        {
            page: 'a later page',
            search: `?category=${root.id}&page=2`,
            title: `${root.name}, page 2, ShelfLens`,
        },
    ])('names $page', async ({ search, title }) => {
        await open(search);
        await settled();
        await titled(title);
    });

    it('tells a search from the category of the same name', async () => {
        await open(`?q=${root.name}`);
        await titled(`${root.name}, search, ShelfLens`);
        go(`?category=${root.id}`);
        await titled(`${root.name}, ShelfLens`);
        go('');
        await titled('ShelfLens');
    });

    it('changes once the answer lands, and not before', async () => {
        const net = network();
        await open('?q=jacket');
        await titled('jacket, search, ShelfLens');
        net.holds = () => true;
        go(`?category=${root.id}`);
        await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).not.toBeNull());
        expect(document.title).toBe('jacket, search, ShelfLens');
        net.landed();
        await titled(`${root.name}, ShelfLens`);
    });

    it.each([
        { where: 'on its own', rules: '' },
        { where: 'with the rules open', rules: '&rules=1' },
    ])('names a search that failed $where, as the address does', async ({ rules }) => {
        const net = network();
        await open(`?q=jacket${rules}`);
        await titled('jacket, search, ShelfLens');
        net.searches = false;
        go(`?q=jacket&category=${root.id}${rules}`);
        await alertSaying(/The products could not be loaded/);
        await titled(`jacket, search in ${root.name}, ShelfLens`);
    });

    it('gives a product opened from a search its own, and the search its title back', async () => {
        const user = await open('?q=jacket');
        await titled('jacket, search, ShelfLens');
        const first = nth(cards(), 0, 'a jacket');
        const name = first.querySelector('.dk-row-title')?.textContent ?? '';
        await user.click(first);
        await waitFor(() => expect(heading()).toHaveTextContent(name));
        await titled(`${name}, ShelfLens`);
        await user.click(screen.getByRole('button', { name: 'Back to results' }));
        await titled('jacket, search, ShelfLens');
    });
});
