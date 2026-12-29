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

for (const { where, address } of [
    { where: 'in the store', address: '/' },
    { where: 'in the store as another brand', address: '/jasonby/' },
]) {
    test(`keeps the words of a failure in view under recent searches, ${where}`, async ({
        page,
    }) => {
        await page.addInitScript(() => {
            localStorage.setItem(
                'shelflens.recent',
                JSON.stringify(['boots', 'boot socks', 'book bag'])
            );
        });
        await holdAnswers(page, 'suggestions');
        await page.setViewportSize({ width: 320, height: 640 });
        await setTextSize(page, 2);
        await page.goto(address);
        await answers(page, 'fail');
        const search = page.getByRole('combobox', { name: 'Search the store' });
        await search.pressSequentially('bo');
        const note = page.locator('.searchbox-note');
        await expect(note).toHaveText(FAILED);
        await settle(page);
        // At least its first line, which says there is more to scroll to where it is not whole.
        const seen = await note.evaluate((words) => {
            const box = words.closest('.searchbox-popover')?.getBoundingClientRect();
            const { top, height } = words.getBoundingClientRect();
            const line = Number.parseFloat(getComputedStyle(words.children[0] ?? words).lineHeight);
            return box ? { shows: box.bottom - top, height, line } : undefined;
        });
        expect(seen?.shows).toBeGreaterThanOrEqual(seen?.line ?? Infinity);
        // The arrow keys reach every recent search, each in view above the words.
        for (const phrase of ['boots', 'boot socks', 'book bag']) {
            await search.press('ArrowDown');
            const option = page.getByRole('option', { name: phrase, exact: true });
            await expect(option).toHaveAttribute('aria-selected', 'true');
            await expect(option).toBeInViewport({ ratio: 0.5 });
        }
        // Tab goes to the clear button, which comes before the list.
        await search.press('Tab');
        await expect(page.getByRole('button', { name: 'Clear recent searches' })).toBeFocused();
    });
}

test('closes the suggestions when Tab leaves by way of a list that scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 240 });
    await page.goto('/');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.pressSequentially('jacket');
    const popover = page.locator('.searchbox-popover');
    await expect(page.locator('.searchbox-option').first()).toBeVisible();
    expect(await popover.evaluate((box) => box.scrollHeight - box.clientHeight)).toBeGreaterThan(0);
    // Some browsers stop at the list on the way out, since it scrolls, and others leave at once.
    await search.press('Tab');
    await page.keyboard.press('Tab');
    await expect(popover).toBeHidden();
    await expect(search).toHaveAttribute('aria-expanded', 'false');
});
