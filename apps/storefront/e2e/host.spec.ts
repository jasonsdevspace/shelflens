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

/** The control with focus, by its name, and whether a banner covers any of it. */
const focused = (page: Page) =>
    page.evaluate(() => {
        let at = document.activeElement;
        while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
        const banners = [...document.querySelectorAll('.host-banner')];
        if (!at || at === document.body || banners.length === 0) return undefined;
        const control = at.getBoundingClientRect();
        const label = at instanceof HTMLInputElement ? at.labels?.[0]?.textContent : undefined;
        return {
            name: at.getAttribute('aria-label') ?? label ?? at.textContent,
            covered: banners.some((banner) => {
                const over = banner.getBoundingClientRect();
                return (
                    control.left < over.right &&
                    control.right > over.left &&
                    control.top < over.bottom &&
                    control.bottom > over.top
                );
            }),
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
                const reached: string[] = [];
                await page.keyboard.press(key);
                for (
                    let at = await focused(page);
                    at && reached.length < 40;
                    at = await focused(page)
                ) {
                    if (at.covered) covered.push(at.name);
                    reached.push(at.name.trim());
                    await page.keyboard.press(key);
                }
                // Past the search box, or the link in its place, to the last control on the way.
                const last = key === 'Tab' ? 'System' : 'Skip to content';
                expect(reached).toEqual(
                    expect.arrayContaining([
                        path === '/widget/' ? 'Search the store' : 'Choose a file',
                        last,
                    ])
                );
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

// The list opens below the box in the first window and above it in the others.
for (const { width, height, scale } of [
    { width: 1280, height: 900, scale: 1 },
    { width: 1280, height: 900, scale: 2 },
    { width: 390, height: 844, scale: 1 },
]) {
    test(`the suggestions open over a banner, ${width} by ${height} at ${scale * 100}%`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height });
        await page.goto('/widget/');
        const search = page.getByRole('combobox', { name: 'Search the store' });
        await expect(search).toBeVisible();
        await setTextSize(page, scale);
        await settle(page);
        await search.fill('boot');
        const list = page.getByRole('listbox', { name: 'Suggestions' });
        await expect(list.getByRole('option').first()).toBeVisible();
        const over = await page.locator('.host-banner').evaluateAll((banners) =>
            banners.map((banner) => {
                const { left, top, width: wide, height: tall } = banner.getBoundingClientRect();
                return document.elementFromPoint(left + wide / 2, top + tall / 2)?.id;
            })
        );
        expect(over).toContain('shelflens-search');
    });
}
