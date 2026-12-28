import { PAGES } from '../src/bench/pages.js';
import { expect, test, violationsOf } from './support.js';

/*
 * Every page Lighthouse audits, audited by axe in the light theme and in
 * the dark, on the desktop and on the phone, contrast included. The dark
 * theme is where a token that fails contrast hides, and the Lighthouse audit
 * reads each page in the light theme only.
 */

for (const colorScheme of ['light', 'dark'] as const) {
    test(`every page passes axe in the ${colorScheme} theme`, async ({ page, baseURL }) => {
        test.setTimeout(90_000);
        await page.emulateMedia({ colorScheme });
        const origin = new URL(baseURL ?? 'http://localhost:4173/').origin;
        // Every page is audited before any is judged, so one failure does not hide the rest.
        const violations: string[] = [];
        for (const { path, prepare, ready } of PAGES) {
            if (prepare) await prepare(page, origin);
            await page.goto(`${origin}${path}`);
            if (ready) await ready(page);
            await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
            violations.push(...(await violationsOf(page)).map((found) => `${path}: ${found}`));
        }
        expect(violations, `axe in the ${colorScheme} theme`).toEqual([]);
    });
}

/*
 * The kit's script points the browser's bar at the ground of the theme the page draws, through the
 * theme color the page names for each scheme, so the bar follows the saved choice and not only the
 * system's scheme.
 */
for (const path of ['/', '/jasonby/']) {
    test(`the browser's bar follows the theme the page draws at ${path}`, async ({ page }) => {
        // Both metas name the ground the page draws, whatever the theme, read as the browser draws it.
        const barOf = async (theme: 'light' | 'dark') => {
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
            const bars = page.locator('meta[name="theme-color"]');
            await expect(bars).toHaveCount(2);
            const ground = await page.evaluate(
                () => getComputedStyle(document.body).backgroundColor
            );
            const contents = await bars.evaluateAll((metas) =>
                metas.map((meta) => meta.getAttribute('content') ?? '')
            );
            for (const content of contents) {
                const [r, g, b] = [1, 3, 5].map((at) => parseInt(content.slice(at, at + 2), 16));
                expect(content).toMatch(/^#[\da-f]{6}$/i);
                expect(`rgb(${String(r)}, ${String(g)}, ${String(b)})`).toBe(ground);
            }
            return contents[0];
        };
        await page.emulateMedia({ colorScheme: 'dark' });
        await page.goto(path);
        const dark = await barOf('dark');
        await page.evaluate(() => localStorage.setItem('theme', 'light'));
        await page.reload();
        const light = await barOf('light');
        expect(light).not.toBe(dark);
    });
}

/*
 * The switch last in every footer. The theme is saved for the whole address, so a choice made on
 * the portfolio is the one shown here, and one made here is read there. A page React draws and a
 * page written by hand attach it from code of their own, so each is tried.
 */
for (const path of ['/', '/about/', '/404.html']) {
    test(`the footer of ${path} shows the theme saved, and keeps the one chosen there`, async ({
        page,
    }) => {
        await page.emulateMedia({ colorScheme: 'light' });
        await page.goto('/privacy/');
        await page.evaluate(() => localStorage.setItem('theme', 'dark'));
        await page.goto(path);
        const root = page.locator('html');
        const choice = (name: string) =>
            page
                .getByRole('contentinfo')
                .getByRole('radiogroup', { name: 'Theme' })
                .getByRole('radio', { name });
        await expect(choice('Dark')).toBeChecked();
        await expect(root).toHaveAttribute('data-theme', 'dark');

        await choice('Dark').press('ArrowLeft');
        await expect(choice('Light')).toBeChecked();
        await expect(root).toHaveAttribute('data-theme', 'light');
        expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('light');

        await page.goto('/customize/');
        await expect(choice('Light')).toBeChecked();
    });
}

/** The switch is in the page from the start, so its row is kept while the script is on its way. */
test('a footer written by hand keeps its height as the theme switch is attached', async ({
    page,
}) => {
    let send = () => {};
    const held = new Promise<void>((resolve) => {
        send = resolve;
    });
    await page.route(/\/assets\/.*\.js$/, async (route) => {
        await held;
        await route.continue();
    });
    await page.goto('/about/', { waitUntil: 'commit' });
    const footer = page.getByRole('contentinfo');
    await expect(footer).toBeVisible();
    await expect(page.locator('.dk-strip')).toHaveCSS('border-bottom-style', 'solid');
    const height = async () => (await footer.boundingBox())?.height;
    const before = await height();
    await expect(footer.getByRole('radiogroup', { name: 'Theme' })).toHaveCount(0);
    send();
    await expect(footer.getByRole('radiogroup', { name: 'Theme' })).toBeVisible();
    expect(await height()).toBe(before);
});

/*
 * Paper is light and the browser drops backgrounds, so the kit prints the light theme whatever the
 * visitor chose. The host page's own rust, set by scheme rather than by theme, prints dark too.
 */
test('a host page prints its own colors in the light theme, from the dark theme', async ({
    page,
}) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/widget/');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const item = page.locator('.host ul li').first();
    await expect(item).toHaveCSS('color', 'rgb(224, 128, 95)');
    await page.emulateMedia({ media: 'print' });
    await expect(item).toHaveCSS('color', 'rgb(183, 71, 42)');
});
