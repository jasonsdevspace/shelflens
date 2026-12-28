import { expect, expectSaidOnce, openAndListen, resultsHeading, test } from './support.js';

/*
 * What a screen reader hears of the results as a shopper changes them. Each landed answer is said
 * on the design kit's status line, but a shopper stepping through a facet's options with the arrow
 * keys lands an answer at every press, and hearing each one buries the one they stop on. So the
 * line says the answer once the shopper pauses, while the page itself follows every step, and an
 * answer that comes back in the same words is said again.
 */

test('says the results once a shopper stops stepping through a facet, not at every step', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const lines = await openAndListen(page, './?q=jacket');
    const options = page.getByRole('group', { name: 'Price' }).getByRole('radio');
    await options.first().focus();
    await page.keyboard.press('Space');
    // A tenth of a second apart, far inside the time the line waits to settle, so while the
    // answers land as quickly as the presses, no step stays long enough to be said.
    for (let step = 0; step < 3; step += 1) {
        await page.waitForTimeout(100);
        await page.keyboard.press('ArrowDown');
    }
    await expect(options.nth(3)).toBeChecked();
    expectSaidOnce(await lines.sinceLast(), 'page', await resultsHeading(page));
});

test('says the results again when a sort brings back the same words', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const lines = await openAndListen(page, './?q=jacket');
    const before = await resultsHeading(page);
    await page.getByRole('combobox', { name: 'Sort by' }).selectOption('price-asc');
    await expect.poll(() => page.evaluate(() => window.location.search)).toContain('sort=');
    expectSaidOnce(await lines.sinceLast(), 'page', before);
});

test("typing a rule's name says nothing of the results, and changing what it does says them", async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const lines = await openAndListen(page, './?q=jacket&explain=1&rules=1');
    const panel = page.getByRole('complementary', { name: 'Rules' });
    await panel.getByRole('button', { name: 'Add a rule' }).click();
    const sku = await page.locator('.results-main [data-sku]').last().getAttribute('data-sku');
    await panel.getByRole('combobox', { name: 'Product', exact: true }).fill(sku ?? '');
    // The preview is said once, so the rule is sound before its name is typed.
    const previewed = await lines.sinceLast();
    expectSaidOnce(previewed, 'page', await resultsHeading(page));

    const name = panel.getByRole('textbox', { name: 'Name', exact: true });
    for (const letter of 'Top') {
        await name.press(letter);
        // Longer than the line waits to settle, as a slow typist pauses.
        expect(await lines.sinceLast()).toEqual([]);
    }
    await expect(name).toHaveValue('Top');

    // A boost moves the product and finds as many, so the same words are said again.
    await panel.getByRole('radio', { name: /^Boost/ }).check();
    expect(await lines.sinceLast()).toEqual(previewed);
});
