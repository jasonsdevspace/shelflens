import { audit, expect, type Page, test } from './support.js';

/*
 * The page for an address that has none. GitHub Pages serves the build's 404.html there with a
 * status of 404, at whatever depth was asked for, so each address here is answered the same way.
 */

const FILE = 'apps/storefront/dist/404.html';

/** Answers every address under a folder that is not there as GitHub Pages does. */
const answerUnknown = (page: Page) =>
    page.route(/\/(?:jasonby\/)?no-such-page\//, (route) =>
        route.fulfill({ status: 404, contentType: 'text/html; charset=utf-8', path: FILE })
    );

const heading = (page: Page) => page.getByRole('heading', { level: 1 });

for (const address of ['/no-such-page/', '/no-such-page/a/b/c', '/jasonby/no-such-page/']) {
    test(`${address} says nothing is there, and each way on from it opens its page`, async ({
        page,
        baseURL,
    }) => {
        const asked: string[] = [];
        page.on('request', (request) => asked.push(`${request.resourceType()} ${request.url()}`));
        await answerUnknown(page);
        const answer = await page.goto(address);
        expect(answer?.status()).toBe(404);
        await expect(heading(page)).toHaveText('Nothing at this address');
        await expect(page).toHaveTitle('Nothing at this address, ShelfLens');
        await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
        // The store's sheet has loaded, since the strip is drawn as a bar with a rule under it.
        await expect(page.locator('.dk-strip')).toHaveCSS('border-bottom-style', 'solid');
        // No script runs, the visit counter's least of all, which would send the address typed.
        expect(asked.filter((request) => /^(?:script|fetch|xhr|ping)/.test(request))).toEqual([]);

        const ways = page.getByRole('main').getByRole('link');
        await expect(ways).toHaveText([
            'Back to the store',
            'How it works',
            'Make the store your own',
        ]);
        const hrefs = await ways.evaluateAll((links) =>
            links.map((link) => (link instanceof HTMLAnchorElement ? link.href : ''))
        );
        const site = new URL(baseURL ?? '').origin;
        expect(hrefs).toEqual([`${site}/`, `${site}/about/`, `${site}/customize/`]);
        for (const [at, href] of hrefs.entries()) {
            await page.goto(address);
            await ways.nth(at).click();
            await expect(page).toHaveURL(href);
            await expect(heading(page)).toBeVisible();
            // The page gone to is told the site it came from and never the address typed.
            expect(await page.evaluate(() => document.referrer)).toBe(`${site}/`);
        }
    });
}

test('the skip link carries the next Tab past the top to the first way on', async ({ page }) => {
    await answerUnknown(page);
    await page.goto('/no-such-page/');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Back to the store' })).toBeFocused();
});

for (const colorScheme of ['light', 'dark'] as const) {
    test(`passes axe in the ${colorScheme} theme on a phone and a wide screen`, async ({
        page,
    }) => {
        await page.emulateMedia({ colorScheme });
        await answerUnknown(page);
        for (const width of [390, 1280]) {
            await page.setViewportSize({ width, height: 800 });
            await page.goto('/no-such-page/');
            await audit(page);
        }
    });
}
