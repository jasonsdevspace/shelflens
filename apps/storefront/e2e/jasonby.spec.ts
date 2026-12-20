import { readdirSync, readFileSync } from 'node:fs';
import { sep } from 'node:path';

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
 * The store as Jasonby, the page at jasonby/. It and the store open each other on the search the
 * visitor is on, from a bar that looks the same on both. It draws its own tokens over the store's,
 * and its logo, its line and its headings hold when the store does not start, in forced colors and
 * at a phone's width with large text. Its header is a dark band in both themes, read in the order
 * it is seen, and Explain ranking and Rules move between the strip and the results with focus kept.
 */

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
/** The bar that links the demo's designs, and one of its links. */
const designs = (page: Page) => page.getByRole('navigation', { name: 'Demo design' });
const design = (page: Page, name: string) => designs(page).getByRole('link', { name, exact: true });
const brand = (page: Page, name: string) =>
    page.getByRole('banner').getByRole('link', { name, exact: true });

/**
 * The colors a sheet of tokens sets for both themes, as the browser writes them, read from the
 * sheet so a change to either look needs none here.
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
 * The words of an element that are on more than one line, each broken to fit. A line may end after
 * a hyphen, so a word with one is read in its halves.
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

/**
 * What a heading runs into: its own box, where a letter is drawn past its side, and whatever stands
 * beside it or below it in the page, where the two are drawn over each other.
 */
const crowded = (element: Locator) =>
    element.evaluate((title) => {
        const words = document.createRange();
        words.selectNodeContents(title);
        const drawn = [...words.getClientRects()];
        const box = title.getBoundingClientRect();
        const found = drawn.some((line) => line.left < box.left - 1 || line.right > box.right + 1)
            ? ['its own box']
            : [];
        for (const other of document.querySelectorAll('main :is(p, button, select, li, svg, a)')) {
            if (other.contains(title) || title.contains(other) || !other.checkVisibility())
                continue;
            const { left, right, top, bottom, width } = other.getBoundingClientRect();
            if (width <= 1) continue;
            const over = drawn.some(
                (line) =>
                    line.left < right - 1 &&
                    line.right > left + 1 &&
                    line.top + line.height / 4 < bottom &&
                    line.bottom - line.height / 4 > top
            );
            if (over) found.push(other.textContent.trim().slice(0, 40) || other.localName);
        }
        return found;
    });

test('each design opens the other on the same search, filters, sort and product', async ({
    page,
}) => {
    await page.goto('/jasonby/?q=jacket');
    await expect(heading(page)).toContainText('results for "jacket"');
    await page.getByRole('button', { name: 'Filters' }).click();
    const filters = page.getByRole('dialog', { name: 'Filters' });
    await filters.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first().check();
    await expect(page).toHaveURL(/\?q=jacket&brand=/);
    await page.keyboard.press('Escape');
    const first = cards(page).getByRole('link').first();
    const name = (await first.locator('.dk-row-title').textContent()) ?? '';
    await first.click();
    await expect(heading(page)).toHaveText(name);
    await expect(page).toHaveTitle(`${name}, Jasonby, a made-up brand on ShelfLens`);
    await expect(page.getByRole('button', { name: 'Tour' })).toHaveCount(0);
    const opened = new URL(page.url()).search;
    expect(opened).toMatch(/^\?q=jacket&brand=.+&product=/);

    await design(page, 'Default').click();
    await expect(page).toHaveURL(`/${opened}`);
    await expect(brand(page, 'ShelfLens')).toBeVisible();
    await expect(design(page, 'Default')).toHaveAttribute('aria-current', 'page');
    await expect(heading(page)).toHaveText(name);

    await design(page, 'Jasonby').click();
    await expect(page).toHaveURL(`/jasonby/${opened}`);
    await expect(heading(page)).toHaveText(name);

    // From here it is the page that changes, so a link written once would lead to the old search.
    await page.getByRole('button', { name: 'Back to results' }).click();
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.fill('boot');
    await search.press('Enter');
    await expect(heading(page)).toContainText('results for "boot"');
    await page.getByRole('combobox', { name: 'Sort by' }).selectOption('price-asc');
    await expect(page).toHaveURL('/jasonby/?q=boot&sort=price-asc');
    await expect(design(page, 'Default')).toHaveJSProperty(
        'href',
        new URL('/?q=boot&sort=price-asc', page.url()).href
    );

    await design(page, 'Default').click();
    await expect(page).toHaveURL('/?q=boot&sort=price-asc');
    await expect(heading(page)).toContainText('results for "boot"');
    await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveValue('price-asc');
    await expect(page.getByRole('main').getByText('a made-up brand')).toHaveCount(0);
    await design(page, 'Jasonby').click();
    await expect(page).toHaveURL('/jasonby/?q=boot&sort=price-asc');
    await expect(design(page, 'Jasonby')).toHaveAttribute('aria-current', 'page');
});

test('a switch on a product lands at the top, and a product opened from it in view', async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 664 });
    const focused = page.locator(':focus');
    for (const [from, to, name] of [
        ['/', '/jasonby/', 'Jasonby'],
        ['/jasonby/', '/', 'Default'],
    ] as const) {
        await page.goto(`${from}?product=SL-00141`);
        await expect(heading(page)).toBeFocused();
        await design(page, name).click();
        await expect(page).toHaveURL(`${to}?product=SL-00141`);
        await expect(heading(page)).toBeFocused();
        await settle(page);
        // Everything that says which design this is stays on screen.
        expect(await page.evaluate(() => window.scrollY), to).toBe(0);
        await expect(designs(page)).toBeInViewport({ ratio: 1 });

        // One opened from it is the visitor's own step down the page, so its name comes to them.
        const first = (await heading(page).textContent()) ?? '';
        await page.getByRole('main').locator('a[href*="product="]').last().click();
        await expect(heading(page)).not.toHaveText(first);
        await expect(heading(page)).toBeFocused();
        await expect(heading(page)).toBeInViewport();
        await page.goBack();
        await expect(heading(page)).toHaveText(first);
        await expect(heading(page)).toBeFocused();
        await expect(heading(page)).toBeInViewport();
    }

    // A product that is not there takes focus the same way.
    await page.goto('/jasonby/?product=SL-99999');
    await expect(focused).toContainText('There is no product');
    await settle(page);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('a member is still a member in the other design, and a guest again after a reload', async ({
    page,
}) => {
    const viewer = page.getByRole('combobox', { name: 'Shopping as' });
    await page.goto('/?q=jacket');
    await viewer.selectOption('member');
    await expect(page.locator('.card-member').first()).toHaveText('Member price');
    await design(page, 'Jasonby').click();
    await expect(brand(page, 'Jasonby')).toBeVisible();
    await expect(viewer).toHaveValue('member');
    await expect(page.getByRole('main').getByText('Member price').first()).toBeVisible();
    // Nothing of it stays in the address, so an address copied from the browser opens as a guest.
    await expect(page).toHaveURL('/jasonby/?q=jacket');
    await design(page, 'Default').click();
    await expect(brand(page, 'ShelfLens')).toBeVisible();
    await expect(viewer).toHaveValue('member');
    await page.reload();
    await expect(viewer).toHaveValue('guest');
});

test('the bar of designs has its own colors, the same on both pages and in both themes', async ({
    page,
}) => {
    const drawn = [];
    for (const path of ['/', '/jasonby/']) {
        for (const theme of ['light', 'dark'] as const) {
            await page.emulateMedia({ colorScheme: theme });
            await page.goto(path);
            await expect(cards(page).first()).toBeVisible();
            const other = designs(page).locator('a:not([aria-current])');
            await other.focus();
            drawn.push(
                await designs(page).evaluate((bar) => {
                    const of = (part: string, ...names: string[]) => {
                        const element = bar.querySelector(part);
                        if (!element) throw new Error(`expected ${part} in the bar`);
                        const style = getComputedStyle(element);
                        return names.map((name) => style.getPropertyValue(name));
                    };
                    return {
                        bar: getComputedStyle(bar).backgroundColor,
                        label: of('strong', 'color', 'font-size'),
                        current: of('[aria-current]', 'color', 'border-top-color', 'border-radius'),
                        other: of(
                            'a:not([aria-current])',
                            'color',
                            'background-color',
                            'border-radius',
                            'outline-color',
                            'outline-style'
                        ),
                    };
                })
            );
        }
    }
    const [first, ...rest] = drawn;
    expect(rest).toEqual(rest.map(() => first));
});

test('the label and each button of the bar stand in one place on both designs', async ({
    page,
}) => {
    for (const [width, scale] of [
        [1920, 1],
        [1280, 1],
        [1280, 2],
        [768, 1],
        [390, 1],
        [390, 2],
        [320, 1],
        [320, 2],
    ] as const) {
        const at = `at ${String(width)}, ${String(scale)} times the text`;
        await page.setViewportSize({ width, height: 640 });
        const places = [];
        for (const path of ['/', '/jasonby/']) {
            await page.goto(path);
            await expect(heading(page)).toBeVisible();
            await setTextSize(page, scale);
            await settle(page);
            places.push(
                await designs(page).evaluate((bar) =>
                    [...bar.querySelectorAll('strong, a')].map((part) => {
                        const { left, width } = part.getBoundingClientRect();
                        const round = (length: number) => Math.round(length * 10) / 10;
                        return { part: part.textContent, left: round(left), width: round(width) };
                    })
                )
            );
        }
        const [store, jasonby] = places;
        expect(jasonby, at).toEqual(store);
    }
});

test('the store and Jasonby lead to each other, and search engines are asked to leave Jasonby out', async ({
    page,
}) => {
    const toJasonby = page.locator('a[href*="/jasonby/"]');
    for (const path of ['/', '/?q=jacket', '/jasonby/']) {
        await page.goto(path);
        // The links are there before the store is ready and after it, so the script leaves them be.
        await expect(designs(page).getByRole('link')).toHaveText(['Default', 'Jasonby']);
        await expect(heading(page)).toBeVisible();
        await expect(designs(page).getByRole('link')).toHaveText(['Default', 'Jasonby']);
        await expect(toJasonby, path).toHaveCount(1);
    }
    for (const path of ['/privacy/', '/try/', '/widget/', '/try/widget/']) {
        await page.goto(path);
        await expect(page.getByRole('contentinfo')).toBeVisible();
        await expect(page.locator('a[href*="jasonby"]'), path).toHaveCount(0);
    }
    for (const path of ['/', '/about/', '/privacy/', '/try/', '/widget/', '/try/widget/']) {
        await page.goto(path);
        await expect(page.locator('meta[name="robots"]'), path).toHaveCount(0);
    }
    await page.goto('/jasonby/');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
});

test("Jasonby's tokens win over the store's own, in both themes", async ({ page }) => {
    // Both looks set these on the root, so whichever sheet loads last is the one drawn.
    const store = colorsIn('tokens.css');
    const jasonby = colorsIn('jasonby/tokens.css');
    const both = [...store.keys()].filter((name) => jasonby.has(name));
    expect(both.length).toBeGreaterThan(0);
    for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        const looks = [
            ['/', store],
            ['/jasonby/', jasonby],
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
    await page.goto('/jasonby/?q=jacket');
    await expect(
        page.getByRole('alert').getByRole('heading', { name: 'The store could not start' })
    ).toBeVisible();
    await expect(brand(page, 'Jasonby')).toBeVisible();
    await expect(design(page, 'Default')).toHaveJSProperty(
        'href',
        new URL('/?q=jacket', page.url()).href
    );
    await audit(page);
});

test('both headings take the sign face and a size for the screen', async ({ page }) => {
    await page.goto('/jasonby/');
    for (const [width, rem] of [
        [390, 1.5],
        [1280, 2.25],
    ] as const) {
        await page.setViewportSize({ width, height: 800 });
        for (const search of ['?q=jacket', '?product=SL-00001']) {
            await page.goto(`/jasonby/${search}`);
            await expect(heading(page)).toBeVisible();
            await expect(heading(page)).toHaveCSS('font-size', `${String(rem * 16)}px`);
            await expect(heading(page)).toHaveCSS('font-family', /^"?DINish/);
        }
    }
});

test('in the dark theme the ring, the stars and the current category are yellow, and the word Filters is not', async ({
    page,
}) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/jasonby/?category=shoes');
    await expect(heading(page)).toContainText('Shoes');
    const yellow = 'rgb(255, 200, 46)';
    const current = page.getByRole('navigation', { name: 'Categories' }).locator('[aria-current]');
    await expect(current).toHaveCSS('border-bottom-color', yellow);
    await expect(page.locator('.jasonby-star').first()).toHaveCSS('color', yellow);
    await page.keyboard.press('Tab');
    await expect(page.locator(':focus-visible')).toHaveCSS('outline-color', yellow);
    await expect(page.getByRole('contentinfo')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Filters' })).not.toHaveCSS('color', yellow);
    // The row of five, which the suggestions draw where a card has one star.
    const list = await suggest(page, 'boot');
    await expect(list.locator('.stars-solid').first()).toHaveCSS('stroke', yellow);
});

test("the search field's hint is in the quiet text of the dark header in both themes", async ({
    page,
}) => {
    const quiet = colorsIn('jasonby/tokens.css').get('--dk-muted');
    for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto('/jasonby/');
        const hint = await page
            .getByRole('combobox', { name: 'Search the store' })
            .evaluate((field) => {
                const { color, opacity } = getComputedStyle(field, '::placeholder');
                return { color, opacity };
            });
        expect(hint, theme).toEqual({ color: quiet?.dark, opacity: '1' });
    }
});

test('in forced colors the name takes the link’s color and the mark keeps its own', async ({
    page,
}) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/jasonby/');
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
    for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto('/jasonby/');
        const color = (await suggest(page, 'boot')).locator('.jasonby-color').first();
        // A control's edge, in the colors the list itself is drawn in.
        const edge = await color.evaluate((drawn) => {
            const probe = document.createElement('i');
            probe.style.color = 'var(--dk-control)';
            drawn.parentElement?.append(probe);
            const { color: control } = getComputedStyle(probe);
            probe.remove();
            return control;
        });
        await expect(color, theme).toHaveCSS('border-top-color', edge);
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
    await page.goto('/jasonby/');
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

/** Whether the headings' own face is in, which is served with the page under this name. */
const faceIsIn = (page: Page) =>
    page.evaluate(() =>
        [...document.fonts].some(
            ({ family, status }) => family.replaceAll('"', '') === 'DINish' && status === 'loaded'
        )
    );

test('nothing moves on the page as the face of its headings arrives late', async ({ page }) => {
    for (const search of ['', '?q=lightweight+jacket', '?product=SL-00001']) {
        for (const width of [320, 412, 768, 1280]) {
            const at = `${search || 'every product'} at ${String(width)}`;
            await page.setViewportSize({ width, height: 900 });
            let send = () => {};
            const held = new Promise<void>((done) => (send = done));
            await page.route('**/*.woff2', async (route) => {
                await held;
                await route.continue();
            });
            // The load waits for the file, which is held until the headings have been read.
            await page.goto(`/jasonby/${search}`, { waitUntil: 'commit' });
            await expect(heading(page), at).toBeVisible();
            await expect(page.getByRole('contentinfo'), at).toBeVisible();
            await settle(page);
            const places = () =>
                page
                    .getByRole('main')
                    .locator('*')
                    .evaluateAll((parts) => parts.map((part) => part.getBoundingClientRect().top));
            expect(await faceIsIn(page), at).toBe(false);
            const before = await places();
            send();
            await expect.poll(() => faceIsIn(page), at).toBe(true);
            await settle(page);
            const after = await places();
            expect(after.length, at).toBe(before.length);
            const moved = after.map((top, index) => Math.abs(top - (before[index] ?? 0)));
            expect(Math.max(...moved), at).toBeLessThanOrEqual(1);
            await page.unroute('**/*.woff2');
        }
    }
});

test('the headings are whole where their file is refused', async ({ page }) => {
    let refused = 0;
    await page.route('**/*.woff2', async (route) => {
        refused += 1;
        await route.abort();
    });
    for (const search of ['?q=waterproof+insulated+jacket', '?product=SL-00001']) {
        for (const width of [320, 1280]) {
            const at = `${search} at ${String(width)}`;
            await page.setViewportSize({ width, height: 900 });
            await page.goto(`/jasonby/${search}`);
            await expect(heading(page), at).toBeVisible();
            await settle(page);
            expect(refused, at).toBeGreaterThan(0);
            expect(await faceIsIn(page), at).toBe(false);
            expect(await brokenWords(heading(page)), at).toEqual([]);
            expect(await crowded(heading(page)), at).toEqual([]);
            const wide = await page.evaluate(() => document.documentElement.scrollWidth);
            expect(wide, at).toBeLessThanOrEqual(width);
        }
    }
});

test('the face of the headings is one file, asked for early, once, and by this page alone', async ({
    page,
}) => {
    const dist = new URL('../dist/', import.meta.url);
    const built = (file: string) => readFileSync(new URL(file, dist), 'utf8');
    const FONT = /[\w./-]+\.(?:woff2?|[ot]tf)\b|data:(?:font|application\/(?:x-)?font)[^,]*/g;
    const naming = readdirSync(dist, { recursive: true, encoding: 'utf8' })
        .map((file) => file.split(sep).join('/'))
        .filter((file) => /\.(?:html|css|js)$/.test(file))
        .map((file) => [file, new Set(built(file).match(FONT) ?? [])] as const)
        .filter(([, fonts]) => fonts.size > 0);
    expect(naming.map(([file]) => file.replace(/-[\w-]+(?=\.css$)/, '')).sort()).toEqual([
        'assets/jasonby.css',
        'jasonby/index.html',
    ]);
    // Both name the one address, or the page would ask for the file twice.
    const named = naming.flatMap(([, fonts]) => [...fonts]);
    expect(new Set(named.map((font) => font.replace(/^.*assets\//, ''))).size).toBe(1);

    const asked: string[] = [];
    page.on('request', (request) => {
        if (request.resourceType() === 'font') asked.push(new URL(request.url()).pathname);
    });
    await page.goto('/jasonby/?product=SL-00001');
    await expect(heading(page)).toBeVisible();
    await expect.poll(() => faceIsIn(page)).toBe(true);
    // The page's script asks for the faces that stand in too, each by the name its sheet gives it.
    const unasked = await page.evaluate(() =>
        [...document.fonts].filter(({ status }) => status === 'unloaded').map((face) => face.family)
    );
    expect(unasked).toEqual([]);
    const preload = page.locator('link[rel="preload"][as="font"]');
    await expect(preload).toHaveCount(1);
    expect(asked).toEqual([await preload.getAttribute('href')]);
    // Every heading is drawn in it, the product's name and the quiet words after a count alike.
    await page.goto('/jasonby/');
    await expect(heading(page)).toHaveCSS('font-family', /^"?DINish/);
});

/*
 * The faces a heading can be drawn in: the page's own, the ones that stand in for it until it
 * arrives, the device's own where it has neither of those, and one wider and one narrower, each
 * with the one a Linux machine has in its place.
 */
const FACES = [
    ['its own face', undefined],
    ['the faces that stand in for it', "'Jasonby Arial', 'Jasonby Roboto', sans-serif"],
    ['the face of the device', 'sans-serif'],
    ['a wider face', "Verdana, 'DejaVu Sans', sans-serif"],
    ['a narrower face', "'Arial Narrow', 'Liberation Sans Narrow', sans-serif"],
] as const;

for (const [face, family, of] of FACES.flatMap(([name, stack]) => [
    [name, stack, 'a long search'] as const,
    [name, stack, 'the longest name of a product'] as const,
])) {
    test(`the logo is whole and ${of} keeps to its room in ${face}`, async ({ page, request }) => {
        const { products } = await shippedCatalog(request);
        const longest = products.reduce((a, b) => (b.name.length > a.name.length ? b : a));
        const search =
            of === 'a long search'
                ? '?q=waterproof+insulated+mountaineering+jacket'
                : `?product=${longest.sku}`;
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto(`/jasonby/${search}`);
        await expect(heading(page)).toBeVisible();
        await page.evaluate((given) => {
            const { style } = document.documentElement;
            if (given) style.setProperty('--dk-display-font', given);
            else style.removeProperty('--dk-display-font');
        }, family);
        await expect.poll(() => faceIsIn(page)).toBe(true);
        for (const [width, scale] of [
            [1280, 1],
            [1280, 2],
            [390, 1],
            [390, 2],
            [320, 1],
            [320, 2],
        ] as const) {
            const at = `at ${String(width)}, ${String(scale)} times the text`;
            await page.setViewportSize({ width, height: 640 });
            await setTextSize(page, scale);
            await settle(page);
            const wide = await page.evaluate(() => document.documentElement.scrollWidth);
            expect(wide, at).toBeLessThanOrEqual(width);
            // A word may break in the wider face, and in no other here.
            if (face !== 'a wider face') {
                expect(await brokenWords(heading(page)), at).toEqual([]);
            }
            // No letter reaches past the heading's box or is cut off by it, and nothing beside
            // the heading or below it is drawn over.
            expect(await crowded(heading(page)), at).toEqual([]);
            const logo = await brand(page, 'Jasonby').locator('svg').boundingBox();
            expect(logo, at).not.toBeNull();
            expect((logo?.x ?? 0) + (logo?.width ?? 0), at).toBeLessThanOrEqual(width);
            // The whole drawing, scaled to the room it has.
            expect((logo?.width ?? 0) / (logo?.height ?? 1), at).toBeCloseTo(124 / 32, 1);
            await expect(page.locator('.jasonby-line')).toBeVisible();
            expect(await smallTargets(page, '#root > header'), at).toEqual([]);
            expect(await smallTargets(page, '.designs'), at).toEqual([]);
        }
    });
}

test('the strip, the bar of designs and the header are read in the order they are seen', async ({
    page,
}) => {
    // What the keyboard stops at in the strip and the header, in the order it is written, and
    // whether each is seen further along the line of the one before it, or on a line below.
    const stops = () =>
        page.evaluate(() => {
            const found = [
                ...document.querySelectorAll<HTMLElement>(
                    ['.dk-strip', '.designs', '#root > header']
                        .map((part) => `${part} :is(a, button, select, input)`)
                        .join()
                ),
            ].filter((stop) => stop.checkVisibility({ visibilityProperty: true }));
            return found.map((stop, i) => {
                const name = stop.matches('select, input')
                    ? (stop.getAttribute('placeholder') ??
                      stop.closest('label')?.firstChild?.textContent ??
                      stop.tagName)
                    : stop.textContent.trim();
                const before = found[i - 1]?.getBoundingClientRect();
                const box = stop.getBoundingClientRect();
                const follows =
                    !before || box.top >= before.bottom - 1 || box.left >= before.right - 1;
                return { name, follows };
            });
        });
    const strip = ['Jason Poteet', 'How it works', 'Source on GitHub', 'Shopping as'];
    const header = ['Jasonby', 'Clothing', 'Shoes', 'Accessories', 'Search the store'];
    for (const [width, switches] of [
        [320, []],
        [800, []],
        [1280, ['Explain ranking', 'Rules']],
    ] as const) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/jasonby/?q=jacket');
        await expect(cards(page).first()).toBeVisible();
        const seen = await stops();
        expect(
            seen.map(({ name }) => name),
            String(width)
        ).toEqual([...strip, ...switches, 'Default', 'Jasonby', ...header]);
        expect(
            seen.filter(({ follows }) => !follows),
            String(width)
        ).toEqual([]);
    }
});

test('Rules keeps focus as the editor opens, and a zoom in and back keeps a half typed rule', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/jasonby/?q=jacket');
    await expect(cards(page).first()).toBeVisible();
    const strip = page.getByRole('region', { name: 'Demo' });
    const column = page.locator('aside[aria-label="Rules"]');
    const name = column.getByRole('textbox', { name: 'Name', exact: true });
    const rules = strip.getByRole('button', { name: 'Rules', exact: true });
    await rules.press('Enter');
    await expect(column).toBeVisible();
    await expect(rules).toBeFocused();
    await expect(rules).toHaveAttribute('aria-pressed', 'true');
    await column.getByRole('button', { name: 'Add a rule' }).click();
    await name.fill('Last first');

    const main = page.getByRole('main');
    for (const button of ['Rules', 'Explain ranking']) {
        // Half the width is what a zoom to twice the size leaves, and takes both buttons with it.
        await strip.getByRole('button', { name: button, exact: true }).focus();
        await page.setViewportSize({ width: 640, height: 400 });
        await expect(strip.getByRole('button', { name: button, exact: true })).toHaveCount(0);
        await expect(heading(page)).toBeFocused();
        await expect(main.getByRole('button', { name: 'Edit rules' })).toBeVisible();

        await main.getByRole('button', { name: button, exact: true }).focus();
        await page.setViewportSize({ width: 1280, height: 800 });
        await expect(main.getByRole('button', { name: button, exact: true })).toHaveCount(0);
        await expect(heading(page)).toBeFocused();
        await expect(name).toHaveValue('Last first');
    }

    // The editor goes into a drawer, and what was typed in it with it.
    await name.focus();
    await page.setViewportSize({ width: 640, height: 400 });
    await expect(column).toHaveCount(0);
    await expect(heading(page)).toBeFocused();
    await main.getByRole('button', { name: 'Edit rules' }).click();
    await expect(
        page
            .getByRole('dialog', { name: 'Rules' })
            .getByRole('textbox', { name: 'Name', exact: true })
    ).toHaveValue('Last first');
});

test('a zoom with focus on a button of the strip leaves focus on the page where there are no results', async ({
    page,
}) => {
    // The products' first answer fails or never comes, or a later search's fails.
    await page.addInitScript(() => {
        const answer = window.fetch.bind(window);
        window.fetch = (input, init) => {
            const url =
                typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            if (!decodeURIComponent(url).includes('"pageSize"')) return answer(input, init);
            if (url.includes('jacket') && window.location.hash === '#later') {
                return answer(input, init);
            }
            return window.location.hash === '#loading'
                ? new Promise<Response>(() => undefined)
                : Promise.resolve(new Response('unavailable', { status: 503 }));
        };
    });
    const main = page.getByRole('main');
    const strip = page.getByRole('region', { name: 'Demo' });
    const retry = main.getByRole('button', { name: 'Try again' });
    for (const [stage, drawn, goes] of [
        ['failed', retry, retry],
        ['later', retry, retry],
        ['loading', main.getByText('Loading products.'), brand(page, 'Jasonby')],
    ] as const) {
        await page.goto('about:blank');
        await page.setViewportSize({ width: 1280, height: 800 });
        await page.goto(`/jasonby/?q=jacket#${stage}`);
        if (stage === 'later') {
            await expect(cards(page).first()).toBeVisible();
            const search = page.getByRole('combobox', { name: 'Search the store' });
            await search.fill('boot');
            await search.press('Enter');
        }
        await expect(drawn, stage).toBeVisible();
        const rules = strip.getByRole('button', { name: 'Rules', exact: true });
        await rules.focus();
        await page.setViewportSize({ width: 640, height: 400 });
        await expect(rules, stage).toHaveCount(0);
        await expect(goes, stage).toBeFocused();
        await page.setViewportSize({ width: 1280, height: 800 });
        await expect(rules, stage).toBeVisible();
        await expect(goes, stage).toBeFocused();
    }
});

test('a whole product shows among the suggestions above a phone\u2019s keyboard', async ({
    page,
}) => {
    // The height each phone leaves over its keyboard.
    for (const [width, height] of [
        [320, 315],
        [390, 508],
    ] as const) {
        await page.setViewportSize({ width, height });
        await page.goto('/jasonby/');
        const list = await suggest(page, 'jacket');
        await settle(page);
        await expect(list.getByRole('option').first()).toBeInViewport({ ratio: 1 });
    }
});

test('at 320 pixels with text at twice its size, the hint is whole and the arrows reach every suggestion', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 315 });
    await page.goto('/jasonby/');
    await setTextSize(page, 2);
    await expect(page.locator('html')).toHaveCSS('font-size', '32px');
    const field = page.getByRole('combobox', { name: 'Search the store' });
    const room = await field.evaluate((input) => {
        if (!(input instanceof HTMLInputElement)) throw new Error('expected a field');
        const style = getComputedStyle(input);
        const { font } = getComputedStyle(input, '::placeholder');
        const hint = document.createElement('span');
        hint.textContent = input.placeholder;
        hint.style.cssText = `position: fixed; white-space: nowrap; font: ${font}`;
        document.body.append(hint);
        const needs = hint.getBoundingClientRect().width;
        hint.remove();
        const has =
            input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        return has - needs;
    });
    expect(room).toBeGreaterThanOrEqual(0);

    // Pressed first, as a visitor does, which brings the field to where the list opens under it.
    await field.click();
    const options = (await suggest(page, 'jacket')).getByRole('option');
    await settle(page);
    // The field and a keyboard leave too little for a whole product at this size. The first shows
    // the first line of its name whole, and its price scrolls into view with the rest.
    const first = options.first();
    const line = await first.locator('.dk-row-title').evaluate((name) => {
        const range = document.createRange();
        range.selectNodeContents(name);
        const [box] = range.getClientRects();
        // What scrolls the suggestions cuts a line off at its foot, before the screen does.
        let scrolls = name.parentElement;
        while (scrolls && getComputedStyle(scrolls).overflowY === 'visible') {
            scrolls = scrolls.parentElement;
        }
        if (!box || !scrolls) throw new Error('expected the name in a list that scrolls');
        const foot = Math.min(scrolls.getBoundingClientRect().bottom, window.innerHeight);
        return { bottom: box.bottom, foot };
    });
    expect(line.bottom).toBeLessThanOrEqual(line.foot);
    const price = first.locator('.jasonby-price').first();
    await price.evaluate((drawn) => drawn.scrollIntoView({ block: 'nearest' }));
    await expect(price).toBeInViewport({ ratio: 0.9 });
    // The arrows bring each into view in turn.
    for (let i = 0; i < (await options.count()); i += 1) {
        await page.keyboard.press('ArrowDown');
        await expect(options.nth(i)).toHaveAttribute('aria-selected', 'true');
        await expect(options.nth(i).locator('.dk-row-title')).toBeInViewport();
    }
});

test('the header is a dark band in both themes, its focus ring seen on it, and paper stays light', async ({
    page,
}) => {
    const colors = colorsIn('jasonby/tokens.css');
    const band = 'rgb(23, 24, 18)';
    for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme, media: 'screen' });
        await page.goto('/jasonby/?category=shoes');
        await expect(heading(page)).toContainText('Shoes');
        const header = page.getByRole('banner').locator('> *');
        await expect(header, theme).toHaveCSS('background-color', band);
        await expect(brand(page, 'Jasonby'), theme).toHaveCSS(
            'color',
            colors.get('--dk-fg')?.dark ?? ''
        );
        // The resting categories draw no line, and the current one's is yellow.
        const tabs = page.getByRole('navigation', { name: 'Categories' });
        await expect(tabs.getByRole('link', { name: 'Shoes' }), theme).toHaveCSS(
            'border-bottom-color',
            'rgb(255, 200, 46)'
        );
        await expect(tabs.getByRole('link', { name: 'Clothing' }), theme).toHaveCSS(
            'border-bottom-color',
            'rgba(0, 0, 0, 0)'
        );
        const field = page.getByRole('combobox', { name: 'Search the store' });
        await field.focus();
        await expect(field, theme).toHaveCSS('outline-color', 'rgb(255, 200, 46)');
        await audit(page);

        await page.emulateMedia({ colorScheme: theme, media: 'print' });
        await expect(header, theme).toHaveCSS(
            'background-color',
            colors.get('--dk-bg')?.light ?? ''
        );
        await expect(brand(page, 'Jasonby'), theme).toHaveCSS(
            'color',
            colors.get('--dk-fg')?.light ?? ''
        );
    }
});

test("the suggestions open from the dark header in the page's own colors", async ({ page }) => {
    const colors = colorsIn('jasonby/tokens.css');
    for (const theme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: theme });
        await page.goto('/jasonby/');
        const list = await suggest(page, 'boot');
        const own = (token: string) => colors.get(token)?.[theme] ?? '';
        const popover = page.locator('[popover]', { has: list });
        await expect(popover, theme).toHaveCSS('background-color', own('--dk-raised'));
        await expect(popover, theme).toHaveCSS('border-top-color', own('--dk-line'));
        await expect(popover, theme).toHaveCSS('color', own('--dk-fg'));
        await expect(list.locator('.jasonby-facts').first(), theme).toHaveCSS(
            'color',
            own('--dk-muted')
        );
        await audit(page);
    }
});

test('the header lines up: the names level with the logo and the field, the line on its foot, the field to the column', async ({
    page,
}) => {
    const box = async (part: Locator) => {
        const drawn = await part.boundingBox();
        if (!drawn) throw new Error('expected the part to be drawn');
        return { ...drawn, middle: drawn.y + drawn.height / 2, bottom: drawn.y + drawn.height };
    };
    const field = page.getByRole('combobox', { name: 'Search the store' });
    const shoes = page.getByRole('navigation', { name: 'Categories' }).getByRole('link', {
        name: 'Shoes',
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/jasonby/?category=shoes');
    await expect(heading(page)).toContainText('Shoes');
    const logo = await box(brand(page, 'Jasonby').locator('svg'));
    const word = await box(shoes.locator('.dk-tab-label'));
    expect(Math.abs(word.middle - logo.middle)).toBeLessThanOrEqual(1.5);
    expect(Math.abs((await box(field)).middle - logo.middle)).toBeLessThanOrEqual(1.5);
    const header = await box(page.getByRole('banner'));
    expect(Math.abs((await box(shoes)).bottom - header.bottom)).toBeLessThanOrEqual(1);

    // Where the header is a line for each piece, the field runs to both edges of the column.
    for (const width of [390, 700, 768]) {
        await page.setViewportSize({ width, height: 800 });
        await settle(page);
        const drawn = await box(field);
        const link = await box(brand(page, 'Jasonby'));
        expect(drawn.x, String(width)).toBeCloseTo(link.x, 0);
        expect(width - (drawn.x + drawn.width), String(width)).toBeCloseTo(drawn.x, 0);
    }
});

test('the J of the logo is whole but for one cut through its stem', async ({ page }) => {
    await page.goto('/jasonby/');
    const stem = await brand(page, 'Jasonby')
        .locator('svg > path:not(.jasonby-name)')
        .evaluate((mark) => {
            if (!(mark instanceof SVGGeometryElement)) throw new Error('expected a drawing');
            const svg = mark.ownerSVGElement;
            if (!svg) throw new Error('expected the drawing in an svg');
            const { x, y, width } = mark.getBBox();
            // Down the middle of the stem, at the end of the J, from its top to where it curves.
            const runs: boolean[] = [];
            for (let at = y + 0.1; at < svg.viewBox.baseVal.height / 2 + 2; at += 0.1) {
                const point = svg.createSVGPoint();
                point.x = x + width - 3;
                point.y = at;
                const inside = mark.isPointInFill(point);
                if (inside !== runs.at(-1)) runs.push(inside);
            }
            return runs;
        });
    expect(stem).toEqual([true, false, true]);
});

test('the logo keeps its size beside the text, at each width and at twice the text', async ({
    page,
}) => {
    const ems = async () => {
        const logo = brand(page, 'Jasonby').locator('svg');
        return logo.evaluate(
            (svg) =>
                svg.getBoundingClientRect().width /
                parseFloat(getComputedStyle(document.documentElement).fontSize)
        );
    };
    const found: number[] = [];
    for (const width of [1280, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/jasonby/');
        await expect(heading(page)).toBeVisible();
        found.push(await ems());
        await setTextSize(page, 2);
        await settle(page);
        found.push(await ems());
        await setTextSize(page, 1);
    }
    const [first = 0] = found;
    for (const size of found) expect(size).toBeCloseTo(first, 1);
});

test('the page names an icon for its tab that its policy lets in, and the store names none', async ({
    page,
}) => {
    const icon = page.locator('link[rel="icon"]');
    await page.goto('/jasonby/');
    await expect(icon).toHaveAttribute('type', 'image/svg+xml');
    const answered = await icon.evaluate(async (link) => {
        if (!(link instanceof HTMLLinkElement)) throw new Error('expected a link');
        // An image is held to the same part of the policy as a tab's icon.
        const image = new Image();
        image.src = link.href;
        await image.decode();
        const { ok, headers } = await fetch(link.href);
        return { ok, type: headers.get('content-type') };
    });
    expect(answered).toEqual({ ok: true, type: 'image/svg+xml' });
    await page.goto('/');
    await expect(heading(page)).toBeVisible();
    await expect(icon).toHaveCount(0);
});

test('the N and the B of the logo stand as far apart as they are drawn', async ({ page }) => {
    await page.goto('/jasonby/');
    const gap = await page.locator('.jasonby-name').evaluate((name) => {
        if (!(name instanceof SVGGeometryElement)) throw new Error('expected a drawing');
        const svg = name.ownerSVGElement;
        if (!svg) throw new Error('expected the drawing in an svg');
        // Along the foot of the letters, where both have an upright stem.
        const inside = (x: number) => {
            const point = svg.createSVGPoint();
            point.x = x;
            point.y = 22;
            return name.isPointInFill(point);
        };
        let from = 96;
        while (inside(from)) from += 0.01;
        let to = from;
        while (!inside(to) && to < 110) to += 0.01;
        return to - from;
    });
    expect(gap).toBeCloseTo(2.9, 1);
});
