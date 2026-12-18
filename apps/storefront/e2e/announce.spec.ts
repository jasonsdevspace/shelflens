import { expect, type Page, test } from './support.js';

/*
 * What a screen reader hears of the results as a shopper changes them. Each landed answer is said
 * on the design kit's status line, but a shopper stepping through a facet's options with the arrow
 * keys lands an answer at every press, and hearing each one buries the one they stop on. So the
 * line says the answer once the shopper pauses, while the page itself follows every step, and an
 * answer that comes back in the same words is said again.
 */

/** Each message the kit's status line is given is a span added to its log. */
const LINE = '.dk-visually-hidden[role="log"]';

/**
 * Once the page has said its first answer, every message from then on that the status line is
 * given, which is what a screen reader is given to say. The same words said again count again.
 */
const listen = async (page: Page) => {
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toBeVisible();
    const said = (await heading.textContent())?.trim() ?? '';
    // The arrival line has to be said before listening starts, or it would be counted.
    await expect
        .poll(() =>
            page.evaluate(
                ({ line, start }) =>
                    [...document.querySelectorAll(`${line} > *`)].some((message) =>
                        message.textContent.startsWith(start)
                    ),
                { line: LINE, start: said }
            )
        )
        .toBe(true);
    await page.evaluate((line) => {
        const log = document.querySelector(line);
        if (!log) throw new Error('expected the kit status line');
        const heard: string[] = [];
        Reflect.set(window, 'heard', heard);
        new MutationObserver((records) => {
            for (const record of records) {
                for (const node of record.addedNodes) heard.push(node.textContent?.trim() ?? '');
            }
        }).observe(log, { childList: true });
    }, LINE);
};

const heard = (page: Page) =>
    page.evaluate((): string[] => {
        const lines: unknown = Reflect.get(window, 'heard');
        return Array.isArray(lines) ? lines.map(String) : [];
    });

/**
 * What the line has said, once it has said something and a while longer than it waits to settle.
 */
const quiet = async (page: Page) => {
    await expect.poll(() => heard(page), { timeout: 5000 }).not.toEqual([]);
    await page.waitForTimeout(1500);
    return heard(page);
};

test('says the results once a shopper stops stepping through a facet, not at every step', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('./?q=jacket');
    const options = page.getByRole('group', { name: 'Price' }).getByRole('radio');
    await expect(options.nth(3)).toBeVisible();
    await listen(page);
    await options.first().focus();
    await page.keyboard.press('Space');
    // A tenth of a second apart, far inside the time the line waits to settle, so while the
    // answers land as quickly as the presses, no step stays long enough to be said.
    for (let step = 0; step < 3; step += 1) {
        await page.waitForTimeout(100);
        await page.keyboard.press('ArrowDown');
    }
    await expect(options.nth(3)).toBeChecked();
    const said = await quiet(page);
    expect(said).toHaveLength(1);
    const heading = (await page.getByRole('heading', { level: 1 }).textContent())?.trim() ?? '';
    expect(said[0]).toContain(heading);
});

test('says the results again when a sort brings back the same words', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('./?q=jacket');
    const sort = page.getByRole('combobox', { name: 'Sort by' });
    await expect(sort).toBeVisible();
    await listen(page);
    const before = (await page.getByRole('heading', { level: 1 }).textContent())?.trim() ?? '';
    await sort.selectOption('price-asc');
    await expect.poll(() => page.evaluate(() => window.location.search)).toContain('sort=');
    const said = await quiet(page);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain(before);
});

test("typing a rule's name says nothing of the results, and changing what it does says them", async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('./?q=jacket&explain=1&rules=1');
    const panel = page.getByRole('complementary', { name: 'Rules' });
    await panel.getByRole('button', { name: 'Add a rule' }).click();
    const sku = await page.locator('.results-main [data-sku]').last().getAttribute('data-sku');
    await listen(page);
    await panel.getByRole('combobox', { name: 'Product', exact: true }).fill(sku ?? '');
    // The preview is said once, so the rule is sound before its name is typed.
    const previewed = await quiet(page);
    expect(previewed).toHaveLength(1);

    const name = panel.getByRole('textbox', { name: 'Name', exact: true });
    for (const letter of 'Top') {
        await name.press(letter);
        // Longer than the line waits to settle, as a slow typist pauses.
        await page.waitForTimeout(1500);
    }
    await expect(name).toHaveValue('Top');
    expect(await heard(page)).toEqual(previewed);

    // A boost moves the product and finds as many, so the same words are said again.
    await panel.getByRole('radio', { name: /^Boost/ }).check();
    await expect.poll(() => heard(page), { timeout: 5000 }).toEqual([...previewed, ...previewed]);
});
