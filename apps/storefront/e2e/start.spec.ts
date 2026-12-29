import type { Locator } from '@playwright/test';

import { audit, expect, PACKED_CATALOG, setTextSize, shippedCatalog, test } from './support.js';

/*
 * A first visit and the page around the store: the worker taking over, the frame drawn before the script, a catalog that does not download, the pointer, and the explainer beside it.
 */

test('a first visit reaches suggestions, results and a product, with no audit findings', async ({
    page,
}) => {
    await page.goto('/');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await expect(search).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        /^All products, [\d,]+ products$/
    );
    await audit(page);

    await search.fill('trail ru');
    const option = page.getByRole('option', { name: 'trail runner', exact: true });
    await expect(option).toBeVisible();
    await expect(search).toHaveAttribute('aria-expanded', 'true');
    await audit(page);

    await search.press('ArrowDown');
    await search.press('ArrowDown');
    await search.press('Enter');
    await expect(page).toHaveURL(/\?q=trail\+runner$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(
        'results for "trail runner"'
    );
    await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveValue('relevance');

    const first = page.getByRole('list', { name: 'Products' }).getByRole('link').first();
    const name = (await first.locator('.dk-row-title').textContent()) ?? '';
    await first.click();
    await expect(page).toHaveURL(/product=/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
    await audit(page);

    await page.getByRole('button', { name: 'Back to results' }).click();
    await expect(page).toHaveURL(/\?q=trail\+runner$/);
});

test('says whose work it is before anything else, and follows the theme the portfolio saved', async ({
    page,
}) => {
    await page.addInitScript(() => localStorage.setItem('theme', 'dark'));
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        /^All products, [\d,]+ products$/
    );
    const strip = page.getByRole('navigation', { name: 'Portfolio' });
    // The strip's first link leads to the portfolio and names its author, the one place on the
    // page that does, since the footer leaves whose work this is to the strip.
    const work = strip.getByRole('link').first();
    await expect(work).toHaveAttribute('href', 'https://jasonsdevspace.com/');
    await expect(work).toHaveAccessibleName('Jason Poteet');
    await expect(
        page.getByRole('contentinfo').locator('a[href="https://jasonsdevspace.com/"]')
    ).toHaveCount(0);
    await expect(strip.getByRole('link', { name: 'Source on GitHub' })).toBeVisible();
    // The way back comes next after the link past the top, before the storefront's own chrome.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(work).toBeFocused();

    // The saved choice wins over the system, with no flash: the attribute is set before paint.
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(background).toBe('rgb(18, 18, 18)');

    await expect(
        page.getByRole('contentinfo').getByRole('link', { name: 'Privacy', exact: true })
    ).toHaveAttribute('href', '/privacy/');
    await audit(page);
});

test('the strip and the brand are in the page itself, and a browser without JavaScript is told what to do', async ({
    browser,
}) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    // Turning scripts off here leaves the browser parsing as though they ran, so the
    // line for a browser without JavaScript is checked in the markup.
    const noScript = page.locator('noscript');
    for (const [path, brand] of [
        ['/', 'ShelfLens'],
        ['/try/', 'ShelfLens'],
        ['/jasonby/', 'Jasonby'],
    ] as const) {
        await page.goto(path);
        await expect(page.getByRole('navigation', { name: 'Portfolio' })).toBeVisible();
        const banner = page.getByRole('banner');
        await expect(banner.getByRole('link', { name: brand, exact: true })).toBeVisible();
        // The way to each design is in the HTML too, on the pages that have more than one.
        const designs = page.getByRole('navigation', { name: 'Demo design' }).getByRole('link');
        const hrefs = await designs.evaluateAll((links: HTMLAnchorElement[]) =>
            links.map((link) => new URL(link.href).pathname)
        );
        expect(hrefs, path).toEqual(path === '/try/' ? [] : ['/', '/jasonby/']);
        expect(await noScript.textContent()).toContain('ShelfLens needs JavaScript.');
    }
    await page.goto('/widget/');
    // The search box's line where the box goes, and the theme switch's in the footer.
    const lines = await noScript.allTextContents();
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('The search box needs JavaScript.');
    expect(lines[1]).toContain('With scripts on, a Theme switch sits here.');
    // The kit's sheet takes the waiting line out when scripts are off, with no style of the page's.
    await expect(page.locator('.dk-waiting')).toHaveCSS('display', 'none');
    expect(await page.locator('head style').count()).toBe(0);
    await context.close();
});

test('the store takes over the waiting lines from its first HTML rather than drawing them again', async ({
    browser,
}) => {
    const context = await browser.newContext();
    try {
        // The worker fetches the catalog while it installs, so the store waits on it.
        await context.route(PACKED_CATALOG, () => undefined);
        const page = await context.newPage();
        // Every waiting line taken out of the page from its first HTML on.
        await page.addInitScript(() => {
            const removed: string[] = [];
            Object.assign(window, { removedLines: removed });
            new MutationObserver((records) => {
                for (const record of records)
                    for (const node of record.removedNodes)
                        if (
                            node instanceof Element &&
                            (node.matches('.dk-waiting') || node.querySelector('.dk-waiting'))
                        )
                            removed.push(node.outerHTML);
            }).observe(document, { childList: true, subtree: true });
        });
        await page.goto('/');
        // React marks each element it hydrates, so the line from the HTML is the one it holds.
        const lines = page.locator('.dk-waiting');
        await expect(lines).toHaveCount(3);
        await expect
            .poll(() =>
                lines.evaluateAll((all) =>
                    all.every((line) => Object.keys(line).some((key) => key.startsWith('__react')))
                )
            )
            .toBe(true);
        await expect(
            page.getByRole('status').filter({ hasText: 'Preparing the store.' })
        ).toBeVisible();
        expect(await page.evaluate((): unknown => Reflect.get(window, 'removedLines'))).toEqual([]);
    } finally {
        // The held catalog is let go, so the context closes.
        await context.unrouteAll({ behavior: 'ignoreErrors' });
        await context.close();
    }
});

test('a catalog that does not download ends the wait, and the store starts on a second try', async ({
    page,
    context,
}) => {
    // The worker fetches the catalog while it installs. Refusing it fails the install.
    await context.route(PACKED_CATALOG, (route) => route.abort());
    await page.goto('/');
    const alert = page.getByRole('alert');
    await expect(
        alert.getByRole('heading', { level: 1, name: 'The store could not start' })
    ).toBeVisible();
    await expect(alert).toContainText('Check your connection and try again.');
    await expect(page.getByText('Preparing the store.')).toBeHidden();
    await audit(page);

    await context.unroute(PACKED_CATALOG);
    await alert.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('combobox', { name: 'Search the store' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        /^All products, [\d,]+ products$/
    );
});

test('whatever can be clicked shows the pointer, and a control that is off shows the arrow', async ({
    page,
}) => {
    await page.goto('/?category=shoes');
    const cursor = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).cursor);
    expect(await cursor(page.getByRole('combobox', { name: 'Sort by' }))).toBe('pointer');
    expect(await cursor(page.getByRole('combobox', { name: 'Shopping as' }))).toBe('pointer');
    const brand = page.getByRole('group', { name: 'Brand' });
    expect(await cursor(brand.locator('label').first())).toBe('pointer');
    const previous = page.getByRole('button', { name: 'Previous' });
    await expect(previous).toBeDisabled();
    expect(await cursor(previous)).toBe('default');
    expect(await cursor(page.getByRole('button', { name: 'Next' }))).toBe('pointer');
    // The page the visitor is on is not a link to anywhere, so it keeps the arrow.
    const pages = page.getByRole('navigation', { name: 'Pages' });
    expect(await cursor(pages.locator('[aria-current="page"]'))).toBe('default');
    expect(await cursor(pages.getByRole('button', { name: 'Page 2', exact: true }))).toBe(
        'pointer'
    );
});

test('the explainer reads without the store, audits clean, and sends a reader in with the tour closed', async ({
    page,
    browser,
}) => {
    await page.goto('/about/');
    await expect(page).toHaveTitle('How ShelfLens works');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('How ShelfLens works');
    await expect(page.getByRole('navigation', { name: 'Portfolio' })).toContainText('How it works');
    await audit(page);

    // The skip link is the first stop, and lands on the content.
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await skip.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();

    // A story's link opens the store in its state, and the tour stays closed. In a
    // context of its own, with nothing marking the tour seen ahead of the page.
    const context = await browser.newContext();
    try {
        const fresh = await context.newPage();
        await fresh.goto('/about/');
        await fresh.getByRole('link', { name: /Open the product a guest cannot see/ }).click();
        await expect(fresh).toHaveURL(/\?product=SL-00008$/);
        await expect(fresh.getByText(/There is no product/)).toBeVisible();
        await expect(fresh.getByRole('button', { name: 'Tour' })).toHaveAttribute(
            'aria-expanded',
            'false'
        );
        await fresh.goBack();
        await expect(fresh).toHaveURL(/\/about\/$/);
    } finally {
        await context.close();
    }
});

test('the store links to the explainer from its strip and its footer', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('combobox', { name: 'Search the store' })).toBeVisible();
    await page
        .getByRole('navigation', { name: 'Portfolio' })
        .getByRole('link', { name: 'How it works' })
        .click();
    await expect(page).toHaveURL(/\/about\/$/);
    await page.goBack();
    await page.getByRole('contentinfo').getByRole('link', { name: 'How it works' }).click();
    await expect(page).toHaveURL(/\/about\/$/);
});

/*
 * A phone, each breakpoint either side, a laptop and a wide screen at the default text size, and a
 * reader's text at twice that size on the narrowest phone, a wider one, a tablet and a wide screen.
 * At that size the first three take the phone's layout, and on a phone the search box drops below
 * the brand and the categories wrap onto more rows. The wide screen keeps the switches beside the
 * strip's links. Both looks of the store are measured, since Jasonby's logo is wider than the
 * store's name, which wraps its masthead at widths of its own, and its strip holds other buttons.
 */
const ROOMS = [
    ...[320, 412, 768, 769, 896, 897, 1024, 1440].map((width) => ({ width, scale: 1 })),
    ...[320, 375, 768, 1920].map((width) => ({ width, scale: 2 })),
].flatMap((room) => [
    { ...room, path: '', search: 'q=jacket' },
    { ...room, path: 'jasonby/', search: 'q=jacket' },
    // A product page has no Explain ranking and no Rules, whose room the strip keeps all the same.
    { ...room, path: 'jasonby/', search: 'product=SL-00141' },
]);

for (const { width, scale, path, search } of ROOMS) {
    const at = `${String(width)} at ${String(scale * 100)}% on ${path}?${search}`;
    test(`the strip and the masthead keep the room what arrives takes, ${at}`, async ({
        browser,
        baseURL,
    }) => {
        /*
         * The page while the store is on its way, held there by a catalog that never answers, and
         * the page once the store is ready.
         */
        const heights = async (stage: 'waiting' | 'ready') => {
            const context = await browser.newContext({ viewport: { width, height: 900 } });
            try {
                // The worker fetches the catalog while it installs, so the store waits on it.
                if (stage === 'waiting') await context.route(PACKED_CATALOG, () => undefined);
                const page = await context.newPage();
                await page.goto(`${baseURL ?? ''}${path}?${search}`);
                await setTextSize(page, scale);
                if (stage === 'waiting') {
                    await expect(page.getByText('Preparing the store.')).toBeVisible();
                    await expect(page.locator('.dk-strip-room')).toBeAttached();
                }
                // The switches fit on one line in the width their section keeps for them, in this
                // font, rather than wrapping inside it, which would make the strip taller.
                const lines =
                    stage === 'ready'
                        ? await page
                              .getByRole('heading', { level: 1 })
                              .waitFor()
                              .then(() =>
                                  page
                                      .locator('.dk-strip-tools')
                                      .evaluate(
                                          (tools) =>
                                              new Set(
                                                  [
                                                      ...(tools.querySelector('.tools') ?? tools)
                                                          .children,
                                                  ].map((child) =>
                                                      Math.round(child.getBoundingClientRect().top)
                                                  )
                                              ).size
                                      )
                              )
                        : 1;
                // As wide as what arrives too, or a wider font would wrap one and not the other.
                const wide = await page
                    .locator('.dk-strip-tools')
                    .evaluate((tools) => tools.getBoundingClientRect().width);
                const measured = await page.evaluate(() =>
                    ['.dk-strip', '#root > header'].map((selector) => {
                        const part = document.querySelector(selector);
                        if (!part) throw new Error(`the page has no ${selector}`);
                        return part.getBoundingClientRect().height;
                    })
                );
                return { measured, lines, wide };
            } finally {
                // The held catalog is let go, so the context closes.
                await context.unrouteAll({ behavior: 'ignoreErrors' });
                await context.close();
            }
        };
        // While the store is on its way the room of the strip's switches and of the masthead's
        // search box and categories is kept, from the page's first HTML on. Once the store is
        // ready, what fills each is the same height.
        const {
            measured: [waitingStrip = 0, waitingMasthead = 0],
            wide: waitingTools,
        } = await heights('waiting');
        const {
            measured: [readyStrip = 0, readyMasthead = 0],
            lines,
            wide: readyTools,
        } = await heights('ready');
        // The switches are held to one line at the default text size.
        if (scale === 1) expect(lines, `the switches' lines at ${at}`).toBe(1);
        expect(Math.abs(readyStrip - waitingStrip), `the strip at ${at}`).toBeLessThan(1);
        // A product page has no Explain ranking and no Rules, so its switches take less than their room.
        if (!search.startsWith('product')) {
            expect(readyTools, `the switches at ${at}`).toBeCloseTo(waitingTools, 0);
        }
        expect(Math.abs(readyMasthead - waitingMasthead), `the masthead at ${at}`).toBeLessThan(1);
    });
}

test.describe('before the script runs', () => {
    test.use({ javaScriptEnabled: false });

    test("the masthead keeps the room of the shipped catalog's root categories", async ({
        page,
        request,
    }) => {
        const { categories } = await shippedCatalog(request);
        for (const path of ['/', '/jasonby/']) {
            await page.goto(path);
            const kept = await page
                .locator('header .dk-room-copy .dk-tab')
                .evaluateAll((tabs) => tabs.map((tab) => tab.textContent));
            expect(kept, path).toEqual(
                categories
                    .filter((category) => category.path.length === 1)
                    .map((category) => category.name)
            );
        }
    });
});

/*
 * The category tabs stand on the masthead's rule: every tab's foot is the rule's, so a resting
 * tab's own line lies on it, and the chosen tab's line covers the rule under it with nothing drawn
 * below. Read from the pixels the browser paints, in both themes and in forced colors, where the
 * chosen tab takes the system's selection color, on a wide screen and on a phone.
 */
const SCHEMES = [
    { name: 'the light theme', colorScheme: 'light', forcedColors: 'none' },
    { name: 'the dark theme', colorScheme: 'dark', forcedColors: 'none' },
    { name: 'forced colors', colorScheme: 'light', forcedColors: 'active' },
] as const;

for (const { name, colorScheme, forcedColors } of SCHEMES) {
    test(`the chosen category's line covers the masthead's rule in ${name}`, async ({
        page,
        context,
    }) => {
        await page.emulateMedia({ colorScheme, forcedColors, reducedMotion: 'reduce' });
        for (const width of [1280, 375]) {
            await page.setViewportSize({ width, height: 800 });
            await page.goto('/?category=shoes');
            await expect(page.getByRole('heading', { level: 1, name: /^Shoes, / })).toBeVisible();
            await page.evaluate(() => document.fonts.ready);
            const nav = page.getByRole('navigation', { name: 'Categories' });
            const chosen = nav.locator('a[aria-current="page"]');
            await expect(chosen).toHaveCount(1);
            const geometry = await page.evaluate(() => {
                const masthead = document.querySelector('.masthead');
                const tabs = [...document.querySelectorAll('.category-nav .dk-tab')];
                const current = document.querySelector('.category-nav [aria-current="page"]');
                if (!masthead || !current) throw new Error('no masthead or no chosen category');
                const style = getComputedStyle(current);
                const box = current.getBoundingClientRect();
                return {
                    rule: masthead.getBoundingClientRect().bottom,
                    feet: tabs.map((tab) => tab.getBoundingClientRect().bottom),
                    chosen: { left: box.left, right: box.right },
                    // The line's alpha, as a canvas paints its color over nothing.
                    opaque: (() => {
                        const canvas = document.createElement('canvas');
                        canvas.width = 1;
                        canvas.height = 1;
                        const drawing = canvas.getContext('2d');
                        if (!drawing) throw new Error('no canvas to read the line color with');
                        drawing.fillStyle = style.borderBottomColor;
                        drawing.fillRect(0, 0, 1, 1);
                        return drawing.getImageData(0, 0, 1, 1).data[3] === 255;
                    })(),
                    lineWidth: parseFloat(style.borderBottomWidth),
                    ground: getComputedStyle(document.body).backgroundColor,
                };
            });
            const at = `at ${String(width)} in ${name}`;
            for (const foot of geometry.feet) {
                expect(Math.abs(foot - geometry.rule), `a tab's foot ${at}`).toBeLessThan(0.5);
            }
            expect(geometry.lineWidth, `the chosen line's width ${at}`).toBeGreaterThan(1);
            // Rows of pixels across the page around the masthead's foot. The rule is the one row
            // drawn beside the tabs in something other than the page's ground, wherever the
            // browser snaps a rule that ends part way through a pixel. Across the chosen tab,
            // short of its ends, that row is the line's color and the row below is the page's.
            const top = Math.floor(geometry.rule) - 4;
            const picture = await page.screenshot({
                clip: { x: 0, y: top, width, height: 8 },
                animations: 'disabled',
            });
            const scratch = await context.newPage();
            const rows = await scratch.evaluate(
                async ({ png, from, to, ground }) => {
                    const image = new Image();
                    image.src = `data:image/png;base64,${png}`;
                    await image.decode();
                    const canvas = document.createElement('canvas');
                    canvas.width = image.width;
                    canvas.height = image.height;
                    const drawing = canvas.getContext('2d');
                    if (!drawing) throw new Error('no canvas to read the picture from');
                    drawing.drawImage(image, 0, 0);
                    const { data } = drawing.getImageData(0, 0, image.width, image.height);
                    const pixel = (x: number, y: number) => {
                        const at = (y * image.width + x) * 4;
                        return `rgb(${[...data.slice(at, at + 3)].join(', ')})`;
                    };
                    const row = (y: number) => [
                        ...new Set(Array.from({ length: to - from }, (_, x) => pixel(from + x, y))),
                    ];
                    const ruled = Array.from({ length: image.height }, (_, y) => y).filter(
                        (y) => pixel(1, y) !== ground
                    );
                    const [rule = 0] = ruled;
                    return {
                        ruled: ruled.length,
                        line: row(rule - 1),
                        rule: row(rule),
                        below: row(rule + 1),
                        beside: pixel(1, rule),
                    };
                },
                {
                    png: picture.toString('base64'),
                    from: Math.ceil(geometry.chosen.left) + 2,
                    to: Math.floor(geometry.chosen.right) - 2,
                    ground: geometry.ground,
                }
            );
            await scratch.close();
            expect(rows.ruled, `the rows the masthead's rule takes beside the tabs ${at}`).toBe(1);
            expect(rows.line, `the chosen line ${at}`).toHaveLength(1);
            expect(rows.rule, `the masthead's rule under the chosen tab ${at}`).toHaveLength(1);
            // An opaque line is the same color over the rule as above it. A system's selection
            // color can be translucent in forced colors, and lets the rule under it darken it.
            if (geometry.opaque)
                expect(rows.rule, `the line over the rule ${at}`).toEqual(rows.line);
            expect(rows.beside, `the masthead's rule beside the tabs ${at}`).not.toBe(rows.line[0]);
            expect(rows.below, `the row under the chosen tab ${at}`).toEqual([geometry.ground]);
        }
    });
}

test('the three root categories keep to one row at 375 wide', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/?category=shoes');
    await expect(page.getByRole('heading', { level: 1, name: /^Shoes, / })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const tabs = page.getByRole('navigation', { name: 'Categories' }).getByRole('link');
    await expect(tabs).toHaveCount(3);
    const tops = await tabs.evaluateAll((links) =>
        links.map((link) => Math.round(link.getBoundingClientRect().top))
    );
    expect(new Set(tops).size, `the rows the categories take: ${tops.join(', ')}`).toBe(1);
});

/*
 * The masthead's height is its row's, laid out at the masthead's width, whatever width a font gives
 * the search box on its own. A box sized by its font, as an input is before the page sizes it,
 * must not wrap the row while its height is measured and leave the masthead taller than its room.
 * The page sizes the box to its row, so the width that changes is the one the box asks for on its
 * own, read with the page's width and the field's stretch and cap taken off it for the moment.
 */
test('the masthead keeps its height whatever width the font gives the search box', async ({
    page,
}) => {
    for (const width of [1280, 375]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/?category=shoes');
        await expect(page.getByRole('heading', { level: 1, name: /^Shoes, / })).toBeVisible();
        const height = () =>
            page
                .locator('.masthead')
                .evaluate((masthead) => masthead.getBoundingClientRect().height);
        const box = page.getByRole('combobox', { name: 'Search the store' });
        const asked = () =>
            box.evaluate((input) => {
                if (!(input instanceof HTMLElement)) throw new Error('the search box is not drawn');
                input.style.width = 'auto';
                input.style.justifySelf = 'start';
                input.style.maxWidth = 'none';
                const own = input.getBoundingClientRect().width;
                input.style.width = '';
                input.style.justifySelf = '';
                input.style.maxWidth = '';
                return own;
            });
        const kept = await height();
        const widths = [await asked()];
        for (const size of [2, 60]) {
            await box.evaluate((input, chars) => {
                if (input instanceof HTMLInputElement) input.size = chars;
            }, size);
            widths.push(await asked());
            expect(
                Math.abs((await height()) - kept),
                `the masthead at ${String(width)} with a box ${String(size)} characters wide`
            ).toBeLessThan(1);
        }
        expect(new Set(widths).size, `the widths the box asked for: ${widths.join(', ')}`).toBe(3);
    }
});
