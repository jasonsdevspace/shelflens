import type { Page } from '@playwright/test';

import { answers, audit, expect, holdAnswers, setTextSize, settle, test } from './support.js';

/*
 * What the search box shows when the store's suggestions cannot be loaded, wherever the box is used,
 * on the narrowest phone the pages promise to fit with text at twice its size.
 */

const FAILED = 'Suggestions could not be loaded. You can still search.';

/** Opens the page for a visitor's own products and loads the sample, so its box is there. */
const openSample = async (page: Page) => {
    await page.goto('/try/');
    await page.getByRole('button', { name: 'Try it with a sample of 200 products' }).click();
    await page.getByRole('button', { name: 'Search 200 products' }).click();
};

for (const { where, open } of [
    { where: 'in the store', open: (page: Page) => page.goto('/') },
    { where: 'in the store as another brand', open: (page: Page) => page.goto('/jasonby/') },
    { where: 'over a visitor’s own products', open: openSample },
    { where: 'on another site’s page', open: (page: Page) => page.goto('/widget/') },
]) {
    test(`says in the box that suggestions could not be loaded, ${where}`, async ({ page }) => {
        await holdAnswers(page, 'suggestions');
        await page.setViewportSize({ width: 320, height: 640 });
        await setTextSize(page, 2);
        await open(page);
        const search = page.getByRole('combobox', { name: 'Search the store' });
        await expect(search).toBeVisible();
        await search.focus();
        await settle(page);
        const place = () =>
            search.evaluate((box) => ({
                box: box.getBoundingClientRect().top,
                page: document.documentElement.scrollHeight,
            }));
        const before = await place();
        await answers(page, 'fail');
        await search.pressSequentially('bo');

        const note = page.locator('.searchbox-note');
        await expect(note).toHaveText(FAILED);
        await expect(note).toBeInViewport({ ratio: 1 });
        await expect(search).toHaveAttribute('aria-expanded', 'false');
        // Whole, with nothing to scroll to in its box, and the page where it was.
        const cut = await note.evaluate((words) => {
            const box = words.closest('.searchbox-popover');
            return box
                ? Math.max(box.scrollWidth - box.clientWidth, box.scrollHeight - box.clientHeight)
                : undefined;
        });
        expect(cut).toBe(0);
        expect(await place()).toEqual(before);
        await audit(page);

        // A press on the words leaves the box as it is.
        await note.click();
        await expect(search).toBeFocused();
        await expect(note).toBeVisible();

        await answers(page, 'come');
        await search.pressSequentially('o');
        await expect(page.locator('.searchbox-option').first()).toBeVisible();
        await expect(note).toHaveCount(0);
    });
}
