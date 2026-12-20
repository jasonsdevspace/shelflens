import { readFile } from 'node:fs/promises';

import { expect, type Page, test } from './support.js';

/*
 * Every page carries a Content Security Policy that allows only its own
 * origin, its one inline script and a connection to Plausible. Anything the
 * page does that the policy refuses shows up as a violation, so the store,
 * the explainer, the widget and the page for a visitor's catalog are each
 * used here with every violation collected, and none is allowed. Each page's
 * tab icon is loaded under the same policy.
 */

const watch = async (page: Page): Promise<string[]> => {
    const refused: string[] = [];
    page.on('console', (message) => {
        if (/Content Security Policy/i.test(message.text())) refused.push(message.text());
    });
    await page.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (event) => {
            console.error(
                `Content Security Policy refused ${event.violatedDirective}: ${event.blockedURI}`
            );
        });
    });
    return refused;
};

test('the store in both looks, the explainer, the widget and the try page run within their policy', async ({
    page,
}) => {
    const refused = await watch(page);

    await page.goto('./');
    await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
        'content',
        /script-src 'self' 'sha256-/
    );
    // Visit counts are sent to Plausible, and nothing else leaves for another origin.
    await expect(page.locator('meta[http-equiv="Content-Security-Policy"]')).toHaveAttribute(
        'content',
        /connect-src 'self' https:\/\/plausible\.io;/
    );
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.fill('jack');
    await expect(page.getByRole('listbox')).toBeVisible();
    await search.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "jack"');
    await page.goto('./?q=jacket&explain=1&rules=1');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "jacket"');
    await page.goto('./?product=SL-00001');
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

    await page.goto('jasonby/?q=jacket');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "jacket"');

    await page.goto('about/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.goto('privacy/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await page.goto('widget/');
    const box = page.getByRole('combobox', { name: 'Search the store' });
    await box.fill('jack');
    await expect(page.getByRole('listbox')).toBeVisible();

    await page.goto('try/');
    await page.getByRole('button', { name: 'Try it with a sample of 200 products' }).click();
    await expect(
        page.getByRole('heading', { level: 1, name: 'What is in sample-products.csv' })
    ).toBeVisible();
    await page.goto('try/widget/');
    await expect(page.locator('#shelflens-search')).toBeVisible();

    expect(refused).toEqual([]);
});

test('the widget styles its box within the policy where a browser cannot share a stylesheet', async ({
    page,
}) => {
    const refused = await watch(page);
    // As an older browser: no constructed stylesheets, so the widget writes a style element.
    await page.addInitScript(() => {
        Reflect.deleteProperty(CSSStyleSheet.prototype, 'replaceSync');
    });
    await page.goto('widget/');
    const box = page.getByRole('combobox', { name: 'Search the store' });
    await box.fill('jack');
    await expect(page.getByRole('listbox')).toBeVisible();
    const styled = await page.locator('#shelflens-search').evaluate((host) => {
        const shadow = host.shadowRoot;
        const input = shadow?.querySelector('input');
        return {
            elements: shadow?.querySelectorAll('style').length ?? 0,
            width: input ? getComputedStyle(input).width : '',
        };
    });
    expect(styled.elements).toBeGreaterThan(0);
    // The stylesheet applied: the input takes the width of its box, not the browser's default.
    expect(Number.parseFloat(styled.width)).toBeGreaterThan(200);
    expect(refused).toEqual([]);
});

test('hands the next page the site and never the search', async ({ page }) => {
    await page.goto('./?q=wool+jacket');
    await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'strict-origin');
    // The portfolio shares the store's origin, so a link to it would otherwise carry the search.
    await page.evaluate(() => {
        const link = document.createElement('a');
        link.href = 'about/';
        document.body.append(link);
        link.click();
    });
    await page.waitForURL(/about\/$/);
    const referrer = await page.evaluate(() => document.referrer);
    expect(referrer).toBe(`${new URL(page.url()).origin}/`);
    expect(referrer).not.toContain('jacket');
});

/** Each page a visitor opens, with the drawing its tab shows, from the storefront's folder. */
const ICONS = [
    ['./', 'icon.svg'],
    ['about/', 'icon.svg'],
    ['customize/', 'icon.svg'],
    ['privacy/', 'icon.svg'],
    ['404.html', 'icon.svg'],
    ['try/', 'icon.svg'],
    ['widget/', 'icon.svg'],
    ['try/widget/', 'icon.svg'],
    ['jasonby/', 'jasonby/icon.svg'],
] as const;

for (const [address, drawing] of ICONS) {
    test(`${address} names its own brand's icon for its tab, and it loads with nothing logged`, async ({
        page,
    }) => {
        const logged: string[] = [];
        page.on('console', (message) => {
            // The pages for a visitor's catalog ask whether one is kept, and a browser logs the 404
            // that says none is.
            if (!message.location().url.endsWith('/try/catalog')) logged.push(message.text());
        });
        page.on('pageerror', (error) => logged.push(error.message));
        await page.goto(address);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        const icon = page.locator('link[rel="icon"]');
        await expect(icon).toHaveAttribute('type', 'image/svg+xml');
        const served = await icon.evaluate(async (link) => {
            if (!(link instanceof HTMLLinkElement)) throw new Error('expected a link');
            // An image is held to the same part of the policy as a tab's icon.
            const image = new Image();
            image.src = link.href;
            await image.decode();
            const answer = await fetch(link.href);
            return {
                // A file of the site's, where an address that holds the drawing has no origin.
                origin: new URL(link.href).origin,
                ok: answer.ok,
                type: answer.headers.get('content-type'),
                drawing: await answer.text(),
            };
        });
        expect(served).toEqual({
            origin: new URL(page.url()).origin,
            ok: true,
            type: 'image/svg+xml',
            drawing: await readFile(`apps/storefront/${drawing}`, 'utf8'),
        });
        expect(logged).toEqual([]);
    });
}
