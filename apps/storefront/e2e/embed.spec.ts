import { expect, test } from './support.js';

/*
 * The widget on a page the store does not serve, against the Node server.
 *
 * The page is served by host-server.mjs from an origin of its own, loads
 * the widget's file from the demo and asks the Node server, which the
 * suite started open to that origin alone. Every request crosses an
 * origin, which is what a store's real host page does.
 */

const HOST = 'http://127.0.0.1:4175/';
const DEMO = 'http://localhost:4173/';
const API = 'http://127.0.0.1:4174/graphql';

test('mounts on a page from another origin and names no tab icon there, gets suggestions from the server, and sends a search to the store', async ({
    page,
}) => {
    // The browser's preflight is its own affair, which a test never sees. The answer
    // that follows it says which origin the server allowed, and that is seen.
    const allowedFor: string[] = [];
    page.on('response', (response) => {
        const allowed = response.headers()['access-control-allow-origin'];
        if (response.url().startsWith(API) && allowed) allowedFor.push(allowed);
    });
    await page.goto(HOST);
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await expect(search).toBeVisible();
    await search.fill('boot');
    const listbox = page.getByRole('listbox', { name: 'Suggestions' });
    await expect(listbox).toBeVisible();
    await expect(listbox.getByRole('option').first()).toBeVisible();
    expect(allowedFor).toContain(new URL(HOST).origin);
    // The tab stays the shop's, so the widget names no icon for it.
    await expect(page.locator('link[rel~="icon"]')).toHaveCount(0);
    await search.press('Enter');
    await expect(page).toHaveURL(`${DEMO}?q=boot`);
});

/** The colors each scheme draws: the kit's roles, and the store's own highlight. */
const SCHEMES = [
    {
        colorScheme: 'light',
        fg: 'rgb(26, 26, 26)',
        bg: 'rgb(255, 255, 255)',
        muted: 'rgb(92, 92, 92)',
        accent: 'rgb(31, 79, 216)',
        highlight: 'rgb(238, 242, 253)',
    },
    {
        colorScheme: 'dark',
        fg: 'rgb(240, 240, 240)',
        bg: 'rgb(18, 18, 18)',
        muted: 'rgb(165, 165, 165)',
        accent: 'rgb(143, 176, 255)',
        highlight: 'rgb(30, 42, 74)',
    },
] as const;

for (const { colorScheme, fg, bg, muted, accent, highlight } of SCHEMES) {
    test(`draws its own colors under a host that sets a ${colorScheme} color scheme`, async ({
        page,
    }) => {
        // A host themes the widget by its color scheme alone, so the widget's colors have to
        // resolve from what its own sheet holds, with nothing of the store's on the page. Each
        // is a light-dark() the widget's build leaves as written, since one rewritten into
        // switches on the page's root draws nothing inside the widget's shadow root.
        await page.addInitScript(() => {
            localStorage.setItem('shelflens.recent', JSON.stringify(['boots', 'rain jacket']));
        });
        await page.goto(HOST);
        await page.evaluate((scheme) => {
            document.documentElement.style.colorScheme = scheme;
        }, colorScheme);
        const search = page.getByRole('combobox', { name: 'Search the store' });
        await expect(search).toBeVisible();
        const frame = page.locator('.shelflens');
        expect(await frame.evaluate((el) => getComputedStyle(el).color)).toBe(fg);
        expect(await search.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(bg);

        // The kit's eyebrow and text button over the recent searches, and the store's own
        // highlight on the option the arrows reach.
        await page.mouse.move(0, 0);
        await search.focus();
        const listbox = page.getByRole('listbox', { name: 'Recent searches' });
        await expect(listbox.getByRole('option')).toHaveCount(2);
        await expect(frame.locator('.searchbox-head .dk-eyebrow')).toHaveCSS('color', muted);
        await expect(page.getByRole('button', { name: 'Clear recent searches' })).toHaveCSS(
            'color',
            accent
        );
        await search.press('ArrowDown');
        await expect(listbox.locator('[aria-selected="true"]')).toHaveCSS(
            'background-color',
            highlight
        );
    });
}

/*
 * A host's page may be opened in a browser that does not know light-dark(), since the pages the
 * widget runs on are not the store's to hold to the design kit's floor. The widget's file is served
 * with each light-dark() renamed to a function no browser knows, its feature check included, so
 * the browser treats every color the way one without it does, and the widget draws its light
 * colors whatever scheme the host sets.
 */
test('draws its light colors in a browser that does not know light-dark()', async ({ page }) => {
    await page.route(`${DEMO}widget.js`, async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replaceAll('light-dark(', 'unknown-light-dark(');
        await route.fulfill({ response, body });
    });
    await page.addInitScript(() => {
        localStorage.setItem('shelflens.recent', JSON.stringify(['boots', 'rain jacket']));
    });
    await page.goto(HOST);
    await page.evaluate(() => {
        document.documentElement.style.colorScheme = 'dark';
    });
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await expect(search).toBeVisible();
    const frame = page.locator('.shelflens');
    // The renamed file was the one served, so its colors are drawn by the light values alone.
    expect(
        await frame.evaluate((el) => getComputedStyle(el).getPropertyValue('--dk-fg').trim())
    ).toBe('#1a1a1a');
    await expect(frame).toHaveCSS('color', 'rgb(26, 26, 26)');
    await expect(search).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await page.mouse.move(0, 0);
    await search.focus();
    const listbox = page.getByRole('listbox', { name: 'Recent searches' });
    await expect(listbox.getByRole('option')).toHaveCount(2);
    await expect(frame.locator('.searchbox-popover')).toHaveCSS(
        'background-color',
        'rgb(255, 255, 255)'
    );
    await expect(frame.locator('.searchbox-head .dk-eyebrow')).toHaveCSS(
        'color',
        'rgb(92, 92, 92)'
    );
    await expect(page.getByRole('button', { name: 'Clear recent searches' })).toHaveCSS(
        'color',
        'rgb(31, 79, 216)'
    );
    await search.press('ArrowDown');
    await expect(listbox.locator('[aria-selected="true"]')).toHaveCSS(
        'background-color',
        'rgb(238, 242, 253)'
    );
});
