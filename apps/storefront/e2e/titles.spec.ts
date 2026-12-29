import type { Page } from '@playwright/test';

import { cards, expect, test } from './support.js';

/* What the browser tab, the history and a bookmark call the results on each page that has them. */

const SAMPLE = new URL('../dist/try/sample-products.csv', import.meta.url).pathname;

const loadSample = async (page: Page) => {
    await page.getByLabel('Choose a file').setInputFiles(SAMPLE);
    await page.getByRole('button', { name: 'Search 200 products' }).click();
};

const PAGES = [
    { what: 'the store', address: './', own: 'ShelfLens' },
    {
        what: 'the store as another brand',
        address: 'jasonby/',
        own: 'Jasonby, a made-up brand on ShelfLens',
    },
    {
        what: 'the page for a visitor’s own products',
        address: 'try/',
        own: 'Search your own products with ShelfLens',
        ready: loadSample,
    },
];

for (const { what, address, own, ready } of PAGES) {
    test(`names a search and a category in the title of ${what}, and again on the way back`, async ({
        page,
    }) => {
        await page.goto(address);
        await ready?.(page);
        await expect(cards(page).first()).toBeVisible();
        await expect(page).toHaveTitle(own);
        const search = page.getByRole('combobox', { name: 'Search the store' });
        await search.fill('jacket');
        await search.press('Enter');
        await expect(page).toHaveTitle(`jacket, search, ${own}`);

        const link = page
            .getByRole('navigation', { name: 'Categories' })
            .getByRole('link', { name: /^(?!All)/ })
            .first();
        const category = (await link.textContent())?.trim() ?? '';
        await link.click();
        await expect(page).toHaveURL(/category=/);
        const inCategory = new URL(page.url()).searchParams.has('q')
            ? `jacket, search in ${category}, ${own}`
            : `${category}, ${own}`;
        await expect(page).toHaveTitle(inCategory);
        await page.goBack();
        await expect(page).toHaveTitle(`jacket, search, ${own}`);
        await page.goForward();
        await expect(page).toHaveTitle(inCategory);
    });
}
