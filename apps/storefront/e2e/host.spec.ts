import { expect, type Page, setTextSize, settle, test } from './support.js';

/*
 * The two made-up host pages at larger text. What they throw at the search box, a banner stacked
 * over everything and a box that clips, never hides a control with focus or the words that stand in
 * for the search box.
 */

const PAGES = [
    ["the demo's host page", '/widget/'],
    ["the host page over a visitor's own products", '/try/widget/'],
] as const;
const SIZES = [320, 390, 1280].flatMap((width) => [1, 1.5, 2].map((scale) => ({ width, scale })));

const resize = async (page: Page, { width, scale }: (typeof SIZES)[number]) => {
    await page.setViewportSize({ width, height: 640 });
    await setTextSize(page, scale);
    await settle(page);
};

/** The control with focus, by its words, and whether the banner covers any of it. */
const focused = (page: Page) =>
    page.evaluate(() => {
        let at = document.activeElement;
        while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
        const banner = document.querySelector('.host-banner');
        if (!at || at === document.body || !banner) return undefined;
        const [control, over] = [at.getBoundingClientRect(), banner.getBoundingClientRect()];
        return {
            name: at.getAttribute('aria-label') ?? (at.textContent || at.tagName),
            covered:
                control.left < over.right &&
                control.right > over.left &&
                control.top < over.bottom &&
                control.bottom > over.top,
        };
    });

for (const [name, path] of PAGES) {
    test(`the banner covers no control that takes focus on ${name}`, async ({ page }) => {
        await page.goto(path);
        const ready = page
            .getByRole('combobox', { name: 'Search the store' })
            .or(page.getByRole('link', { name: 'Choose a file' }));
        await expect(ready).toBeVisible();
        for (const size of SIZES) {
            await resize(page, size);
            await page.locator('#main-content').evaluate((main) => {
                main.blur();
                window.scrollTo(0, 0);
            });
            for (const key of ['Tab', 'Shift+Tab']) {
                const covered: string[] = [];
                let steps = 0;
                await page.keyboard.press(key);
                for (let at = await focused(page); at && steps < 40; at = await focused(page)) {
                    if (at.covered) covered.push(at.name);
                    steps += 1;
                    await page.keyboard.press(key);
                }
                // The page's own links, its button and the box or the link in its place.
                expect(steps).toBeGreaterThan(8);
                expect(covered, `${key} at ${size.width} and ${size.scale * 100}%`).toEqual([]);
            }
        }
    });

    test(`the words in place of the search box are whole on ${name}`, async ({ page }) => {
        // The page over a visitor's products has none loaded, and the demo's cannot start.
        if (path === '/widget/') await page.route('**/widget.js', (route) => route.abort());
        await page.goto(path);
        const notice = page.locator('#shelflens-search p');
        await expect(notice).toHaveText(/none is loaded yet|could not start/);
        for (const size of SIZES) {
            await resize(page, size);
            const cut = await page.locator('.host-clip').evaluate((clip) => ({
                down: clip.scrollHeight - clip.clientHeight,
                across: clip.scrollWidth - clip.clientWidth,
            }));
            expect(cut, `at ${size.width} and ${size.scale * 100}%`).toEqual({
                down: 0,
                across: 0,
            });
        }
    });
}

test('the suggestions open over the banner under the search box', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/widget/');
    await page.getByRole('combobox', { name: 'Search the store' }).fill('boot');
    await expect(page.getByRole('listbox', { name: 'Suggestions' })).toBeVisible();
    const over = await page.locator('.host-banner').evaluate((banner) => {
        const { left, top, width, height } = banner.getBoundingClientRect();
        return document.elementFromPoint(left + width / 2, top + height / 2)?.id;
    });
    expect(over).toBe('shelflens-search');
});
