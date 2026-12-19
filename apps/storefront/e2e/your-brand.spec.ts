import { readFileSync } from 'node:fs';

import {
    audit,
    cards,
    expect,
    type Locator,
    type Page,
    setTextSize,
    settle,
    shippedCatalog,
    smallTargets,
    test,
} from './support.js';

/*
 * The store as Jasonby, the page at your-brand/. It opens ShelfLens on the search the visitor is
 * on, and no other page links to it. It draws its own tokens over the store's, and its logo, its
 * line and its headings hold when the store does not start, in forced colors and at a phone's width
 * with large text.
 */

const SHELFLENS = 'See this page as ShelfLens';

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const footerLink = (page: Page, name: string) =>
    page.getByRole('contentinfo').getByRole('link', { name });
const lineLink = (page: Page) => page.getByRole('main').getByRole('link', { name: SHELFLENS });
const brand = (page: Page, name: string) =>
    page.getByRole('banner').getByRole('link', { name, exact: true });

/**
 * The colors a sheet of tokens sets for both themes, as the browser writes them, read from the sheet
 * so a change to either look needs none here.
 */
const colorsIn = (sheet: string) => {
    const css = readFileSync(new URL(`../src/${sheet}`, import.meta.url), 'utf8');
    const rgb = (hex: string) =>
        `rgb(${[0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;
    return new Map(
        [...css.matchAll(/(--dk-[\w-]+): light-dark\(#([\da-f]{6}), #([\da-f]{6})\);/gi)].map(
            ([, name = '', light = '', dark = '']) =>
                [name, { light: rgb(light), dark: rgb(dark) }] as const
        )
    );
};

/** The color each token draws on the page, as the browser resolves it on the page's body. */
const drawn = (page: Page, tokens: readonly string[]) =>
    page.evaluate((names) => {
        const probe = document.createElement('i');
        document.body.append(probe);
        const colors = names.map((name) => {
            probe.style.backgroundColor = `var(${name})`;
            return getComputedStyle(probe).backgroundColor;
        });
        probe.remove();
        return colors;
    }, tokens);

/**
 * The words of an element that are on more than one line, each broken to fit. A line may end after a
 * hyphen, so a word with one is read in its halves.
 */
const brokenWords = (element: Locator) =>
    element.evaluate((title) => {
        const texts = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
        const found: string[] = [];
        for (let text = texts.nextNode(); text; text = texts.nextNode()) {
            for (const word of (text.textContent ?? '').matchAll(/[^\s-]+-?/g)) {
                const range = document.createRange();
                range.setStart(text, word.index);
                range.setEnd(text, word.index + word[0].length);
                if (range.getClientRects().length > 1) found.push(word[0]);
            }
        }
        return found;
    });

test('the page opens ShelfLens on the same search, filters and product, as the visitor changes them', async ({
    page,
}) => {
    await page.goto('/your-brand/?q=jacket');
    await expect(heading(page)).toContainText('results for "jacket"');
    await page.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first().check();
    await expect(page).toHaveURL(/\?q=jacket&brand=/);
    const first = cards(page).getByRole('link').first();
    const name = (await first.locator('.dk-row-title').textContent()) ?? '';
    await first.click();
    await expect(heading(page)).toHaveText(name);
    await expect(page).toHaveTitle(`${name}, Jasonby, a made-up brand on ShelfLens`);
    await expect(page.getByRole('button', { name: 'Tour' })).toHaveCount(0);
    const opened = new URL(page.url()).search;
    expect(opened).toMatch(/^\?q=jacket&brand=.+&product=/);

    await footerLink(page, SHELFLENS).click();
    await expect(page).toHaveURL(`/${opened}`);
    await expect(brand(page, 'ShelfLens')).toBeVisible();
    await expect(heading(page)).toHaveText(name);

    // Everything since is a change on the page, so a link written once would lead to the old search.
    await page.goBack();
    await page.getByRole('button', { name: 'Back to results' }).click();
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.fill('boot');
    await search.press('Enter');
    await expect(heading(page)).toContainText('results for "boot"');
    await page.getByRole('combobox', { name: 'Sort by' }).selectOption('price-asc');
    await expect(page).toHaveURL('/your-brand/?q=boot&sort=price-asc');
    await expect(footerLink(page, SHELFLENS)).toHaveAttribute('href', '/?q=boot&sort=price-asc');

    await lineLink(page).click();
    await expect(page).toHaveURL('/?q=boot&sort=price-asc');
    await expect(heading(page)).toContainText('results for "boot"');
    await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveValue('price-asc');
    await expect(page.getByRole('main').getByText('a made-up brand')).toHaveCount(0);
});

test('nothing the site serves leads to the page, and it asks search engines to leave it out', async ({
    page,
}) => {
    for (const path of [
        '/',
        '/?q=jacket',
        '/about/',
        '/privacy/',
        '/try/',
        '/widget/',
        '/try/widget/',
    ]) {
        await page.goto(path);
        await expect(page.getByRole('contentinfo')).toBeVisible();
        await expect(page.locator('a[href*="your-brand"]'), path).toHaveCount(0);
        await expect(page.locator('meta[name="robots"]'), path).toHaveCount(0);
    }
    await page.goto('/your-brand/');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
});

test("Jasonby's tokens win over the store's own, in both themes", async ({ page }) => {
    // Both looks set these on the root, so whichever sheet loads last is the one drawn.
    const store = colorsIn('tokens.css');
    const jasonby = colorsIn('your-brand/tokens.css');
    const both = [...store.keys()].filter((name) => jasonby.has(name));
    expect(both.length).toBeGreaterThan(0);
    for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        const looks = [
            ['/', store],
            ['/your-brand/', jasonby],
        ] as const;
        for (const [path, look] of looks) {
            await page.goto(path);
            await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
            expect(await drawn(page, both), `${path} in the ${theme} theme`).toEqual(
                both.map((name) => look.get(name)?.[theme])
            );
        }
    }
    expect(both.map((name) => jasonby.get(name))).not.toEqual(both.map((name) => store.get(name)));
});

test("a store that does not start says so under Jasonby's name, with the way back", async ({
    page,
    context,
}) => {
    // The worker fetches the catalog while it installs. Refusing it fails the install.
    await context.route('**/catalog.json', (route) => route.abort());
    await page.goto('/your-brand/?q=jacket');
    await expect(
        page.getByRole('alert').getByRole('heading', { name: 'The store could not start' })
    ).toBeVisible();
    await expect(brand(page, 'Jasonby')).toBeVisible();
    await expect(footerLink(page, SHELFLENS)).toHaveAttribute('href', '/?q=jacket');
    await audit(page);
});

test('both headings take the sign face and a size for the screen', async ({ page }) => {
    await page.goto('/your-brand/');
    for (const [width, rem] of [
        [390, 1.5],
        [1280, 2.25],
    ] as const) {
        await page.setViewportSize({ width, height: 800 });
        for (const search of ['?q=jacket', '?product=SL-00001']) {
            await page.goto(`/your-brand/${search}`);
            await expect(heading(page)).toBeVisible();
            await expect(heading(page)).toHaveCSS('font-size', `${String(rem * 16)}px`);
            await expect(heading(page)).toHaveCSS('font-family', /^"?DIN Alternate/);
        }
    }
});

test('in the dark theme the ring, the stars and the current category are yellow, and buttons are not', async ({
    page,
}) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/your-brand/?category=shoes');
    await expect(heading(page)).toContainText('Shoes');
    const yellow = 'rgb(255, 200, 46)';
    const current = page.getByRole('navigation', { name: 'Categories' }).locator('[aria-current]');
    await expect(current).toHaveCSS('border-bottom-color', yellow);
    await expect(page.locator('.stars-solid').first()).toHaveCSS('stroke', yellow);
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus-visible')).toHaveCSS('outline-color', yellow);
    await expect(lineLink(page)).toHaveCSS('color', 'rgb(247, 245, 234)');
});

test("the search field's hint is in the quiet text in both themes", async ({ page }) => {
    const quiet = colorsIn('your-brand/tokens.css').get('--dk-muted');
    for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto('/your-brand/');
        const hint = await page
            .getByRole('combobox', { name: 'Search the store' })
            .evaluate((field) => {
                const { color, opacity } = getComputedStyle(field, '::placeholder');
                return { color, opacity };
            });
        expect(hint, theme).toEqual({ color: quiet?.[theme], opacity: '1' });
    }
});

test('in forced colors the name takes the link’s color and the mark keeps its own', async ({
    page,
}) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/your-brand/');
    await expect(heading(page)).toBeVisible();
    const drawn = await brand(page, 'Jasonby').evaluate((link) => ({
        link: getComputedStyle(link).color,
        fills: [...link.querySelectorAll('svg > *')].map((part) => getComputedStyle(part).fill),
    }));
    expect(drawn.fills).toEqual(['rgb(255, 200, 46)', 'rgb(23, 24, 18)', drawn.link]);
    expect(drawn.link).not.toBe('rgb(23, 24, 18)');
});

/**
 * Opens the list on a phrase, and waits for a product in it. The box is emptied first, which takes
 * the last phrase's products away, so the ones waited for are this phrase's.
 */
const suggest = async (page: Page, phrase: string) => {
    const box = page.getByRole('combobox', { name: 'Search the store' });
    const list = page.getByRole('listbox', { name: 'Suggestions' });
    const products = page.locator('.jasonby-product');
    await box.fill('');
    await expect(products).toHaveCount(0);
    await box.fill(phrase);
    await expect(products.first()).toBeVisible();
    return list;
};

test("a suggested product's color keeps an edge and its own fill in both themes and in forced colors", async ({
    page,
}) => {
    const edge = colorsIn('your-brand/tokens.css').get('--dk-control');
    for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto('/your-brand/');
        const color = (await suggest(page, 'boot')).locator('.jasonby-color').first();
        await expect(color, theme).toHaveCSS('border-top-color', edge?.[theme] ?? '');
        await expect(color, theme).toHaveCSS('border-top-width', '1px');
        await audit(page);
    }
    const fill = page.locator('.jasonby-color rect').first();
    const own = await fill.evaluate((rect) => getComputedStyle(rect).fill);
    await page.emulateMedia({ forcedColors: 'active' });
    await expect(fill).toHaveCSS('fill', own);
});

test('at 320 pixels with text at twice its size, every word of a suggestion is whole', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/your-brand/');
    await setTextSize(page, 2);
    await expect(page.locator('html')).toHaveCSS('font-size', '32px');
    // The brands with the longest words, products with no rating, and member prices.
    await page.getByRole('combobox', { name: 'Shopping as' }).selectOption('member');
    for (const [phrase, shown] of [
        ['brightwater', ['Brightwater']],
        ['quillfeather', ['Quillfeather', 'No ratings yet']],
        ['boot', ['Member price']],
    ] as const) {
        const list = await suggest(page, phrase);
        await settle(page);
        for (const words of shown) {
            await expect(list.getByText(words).first(), phrase).toBeVisible();
        }
        expect(await brokenWords(list), phrase).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    }
});

test('at 320 pixels with text at twice its size, the logo and the headings fit whole', async ({
    page,
    request,
}) => {
    // A long search, and the product with the longest name in the catalog.
    const { products } = await shippedCatalog(request);
    const longest = products.reduce((a, b) => (b.name.length > a.name.length ? b : a));
    await page.setViewportSize({ width: 320, height: 640 });
    for (const search of [
        '?q=waterproof+insulated+mountaineering+jacket',
        `?product=${longest.sku}`,
    ]) {
        await page.goto(`/your-brand/${search}`);
        await expect(heading(page)).toBeVisible();
        await setTextSize(page, 2);
        await settle(page);
        const wide = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(wide, search).toBeLessThanOrEqual(320);
        expect(await brokenWords(heading(page)), search).toEqual([]);
        const logo = await brand(page, 'Jasonby').locator('svg').boundingBox();
        expect(logo, search).not.toBeNull();
        expect((logo?.x ?? 0) + (logo?.width ?? 0), search).toBeLessThanOrEqual(320);
        // The whole drawing, scaled to the room it has.
        expect((logo?.width ?? 0) / (logo?.height ?? 1), search).toBeCloseTo(124 / 32, 1);
        await expect(lineLink(page)).toBeVisible();
        expect(await smallTargets(page, '.masthead'), search).toEqual([]);
        expect(await smallTargets(page, '.jasonby-line'), search).toEqual([]);
        await setTextSize(page, 1);
    }
});
