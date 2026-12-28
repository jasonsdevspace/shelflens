import { audit, brokenWords, expect, type Page, setTextSize, settle, test } from './support.js';

/*
 * No page reaches past the screen at a phone's width or wider, at text
 * sizes up to twice the usual, set as a visitor's own larger text sets it,
 * so the layouts that larger text brings on are the ones measured. 400%
 * zoom on a 1280 window is 320 wide at the usual size, so it is among them.
 * The things that may scroll sideways are the table of sizes and colors,
 * inside its own frame, and a block of code, whose lines would change if
 * they broke. Each can be reached from the keyboard to be scrolled.
 */

const WIDTHS = [320, 360, 375, 390, 412, 768, 1280];
const TEXT_SCALES = [1, 1.25, 1.5, 2];

const PAGES = [
    ['the home page', '/'],
    ['a search with Explain ranking on', '/?q=jacket&explain=1'],
    ['the rules editor', '/?q=jacket&explain=1&rules=1'],
    ['a second page of results', '/?q=boot&page=2'],
    ['a product', '/?product=SL-00001'],
    ['a search that found nothing', '/?q=zzqx%20jacket'],
    ["Jasonby's page", '/jasonby/'],
    ["a search on Jasonby's page with Explain ranking on", '/jasonby/?q=jacket&explain=1'],
    ["the rules editor on Jasonby's page", '/jasonby/?q=jacket&explain=1&rules=1'],
    ["a second page of results on Jasonby's page", '/jasonby/?q=boot&page=2'],
    ["a product on Jasonby's page", '/jasonby/?product=SL-00001'],
    ["a search that found nothing on Jasonby's page", '/jasonby/?q=zzqx%20jacket'],
    ['the about page', '/about/'],
    ['the guide to a design of your own', '/customize/'],
    ['the privacy page', '/privacy/'],
    ['the not-found page', '/404.html'],
    ["the page for a visitor's own catalog", '/try/'],
    ["the search box on another site's page", '/widget/'],
    ["the search box on another site's page, over a visitor's own catalog", '/try/widget/'],
] as const;

/** The pages served as a document of their own, which are what a visit before the script sees. */
const SHELLS = [
    ['the store', '/'],
    ["Jasonby's page", '/jasonby/'],
    ['the about page', '/about/'],
    ['the guide to a design of your own', '/customize/'],
    ['the privacy page', '/privacy/'],
    ['the not-found page', '/404.html'],
    ["the page for a visitor's own catalog", '/try/'],
] as const;

/*
 * Cut off on purpose, so not a fault: the filled part of a rating's stars,
 * and a choice a select shortens with its ellipsis. Text kept for a screen
 * reader alone is drawn a pixel wide, and is passed over by its size, as is
 * a control drawn unseen over another to take its clicks.
 */
const CLIPPED_ON_PURPOSE = ['stars-fill', 'dk-select'];

/**
 * What reaches past the screen as the page is drawn: the page itself, any
 * box drawn past its right edge, the tour's fixed sheet among them, and any
 * text cut off by a box too narrow for it. A box inside a frame that scrolls
 * or clips on purpose is that frame's to hold.
 */
const pastTheEdge = (page: Page, onPurpose: readonly string[]) =>
    page.evaluate((allowed) => {
        const width = document.documentElement.clientWidth;
        const named = (element: Element) =>
            `${element.tagName.toLowerCase()}.${element.className}`.trim();
        /** Whether a box between it and the page scrolls or clips it, and so holds it. */
        const held = (element: Element) => {
            for (let at = element.parentElement; at; at = at.parentElement) {
                if (getComputedStyle(at).overflowX !== 'visible') return true;
            }
            return false;
        };
        const drawnPast = (element: Element) => {
            const box = element.getBoundingClientRect();
            return box.width > 0 && box.right > width + 1 && !held(element);
        };
        const overflowing = (element: Element) => element.scrollWidth > element.clientWidth + 1;
        /**
         * A box whose own text runs out past it, as a word too long for its line does. The box
         * ends inside the screen, but what it holds does not. A control draws its own content.
         */
        const spills = (element: Element, overflowX: string) =>
            overflowX === 'visible' &&
            element.clientWidth > 0 &&
            !element.matches('input, select, textarea, button, svg, svg *') &&
            overflowing(element) &&
            element.getBoundingClientRect().left + element.scrollWidth > width + 1;
        /** A box that scrolls sideways is a fault of its own, but for the table's frame and code. */
        const scrollsSideways = (element: Element, overflowX: string) =>
            (overflowX === 'auto' || overflowX === 'scroll') &&
            overflowing(element) &&
            !element.matches('.dk-table-scroll, pre');
        // A text field scrolls its own text, as a visitor types past its end.
        const cutsOff = (element: Element, overflowX: string, opacity: string) =>
            (overflowX === 'hidden' || overflowX === 'clip') &&
            opacity !== '0' &&
            !element.matches('input, textarea') &&
            element.clientWidth > 1 &&
            overflowing(element) &&
            !allowed.some((name) => element.classList.contains(name));

        const found: string[] = [];
        if (document.documentElement.scrollWidth > width) {
            found.push(`the page is ${String(document.documentElement.scrollWidth)} wide`);
        }
        for (const element of document.querySelectorAll('body *')) {
            const { overflowX, opacity } = getComputedStyle(element);
            if (drawnPast(element)) {
                const right = Math.round(element.getBoundingClientRect().right);
                found.push(`${named(element)} ends at ${String(right)}`);
            }
            if (scrollsSideways(element, overflowX))
                found.push(`${named(element)} scrolls sideways`);
            if (cutsOff(element, overflowX, opacity))
                found.push(`${named(element)} cuts off its content`);
            if (spills(element, overflowX)) found.push(`${named(element)} spills past the screen`);
        }
        return found;
    }, onPurpose);

/** Every width and text size at which something reaches past the screen, with what it was. */
const overflows = async (page: Page, scripts = true): Promise<string[]> => {
    const found: string[] = [];
    for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        for (const scale of TEXT_SCALES) {
            await setTextSize(page, scale);
            // Without a script nothing reacts to the change, and nothing would run a frame to wait on.
            if (scripts) await settle(page);
            for (const what of await pastTheEdge(page, CLIPPED_ON_PURPOSE)) {
                found.push(`${String(width)} wide at ${String(scale * 100)}%: ${what}`);
            }
        }
    }
    await setTextSize(page, 1);
    return found;
};

for (const [name, path] of PAGES) {
    test(`${name} never reaches past the screen, whatever the width and text size`, async ({
        page,
    }) => {
        await page.goto(path);
        await expect(page.locator('h1').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        expect(await overflows(page)).toEqual([]);
    });
}

/** The file the try page offers as a sample, as the build writes it. */
const SAMPLE = new URL('../dist/try/sample-products.csv', import.meta.url).pathname;

/** Opens a drawer by its button, and waits for it to finish sliding in, since it starts off screen. */
const openDrawer = async (page: Page, button: string | RegExp, title: string) => {
    await page.getByRole('button', { name: button }).click();
    const drawer = page.getByRole('dialog', { name: title });
    await expect(drawer.getByRole('heading', { name: title }).first()).toBeVisible();
    await drawer.evaluate((dialog) =>
        Promise.all(dialog.getAnimations().map(({ finished }) => finished))
    );
    // The page under an open drawer is clipped, so a drawer wider than the screen is not found with
    // what reaches past it, and one that hangs from the right would run off the left.
    const box = await drawer.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
    return drawer;
};

const openFilters = async (page: Page) => {
    const drawer = await openDrawer(page, /filters/i, 'Filters');
    await expect(drawer.getByRole('group', { name: 'Brand' })).toBeVisible();
};

const openRules = async (page: Page) => {
    const drawer = await openDrawer(page, 'Edit rules', 'Rules');
    await expect(drawer.getByRole('list', { name: 'Rules that apply' })).toBeVisible();
    return drawer;
};

/** What a visitor opens on a page, each with how it is opened, since no address opens it. */
const OPENED = [
    ['the open filters panel', '/?q=jacket', openFilters],
    ["the open filters panel on Jasonby's page", '/jasonby/?q=jacket', openFilters],
    ['the open rules panel', '/?q=jacket&explain=1&rules=1', openRules],
    [
        'a rule that cannot be saved yet, with its problems',
        '/?q=jacket&explain=1&rules=1',
        async (page: Page) => {
            const drawer = await openRules(page);
            await drawer.getByRole('button', { name: 'Add a rule' }).click();
            await drawer.getByRole('textbox', { name: 'Search words' }).fill('');
            await drawer.getByRole('button', { name: 'Save rule' }).click();
            await expect(drawer.getByText('Say which searches this rule applies to')).toBeVisible();
            await expect(drawer.getByText('Name at least one product.')).toBeVisible();
        },
    ],
    [
        "the step that matches a file's columns",
        '/try/',
        async (page: Page) => {
            await page.getByLabel('Choose a file').setInputFiles(SAMPLE);
            await expect(page.getByRole('button', { name: 'Search 200 products' })).toBeVisible();
        },
    ],
] as const;

for (const [name, path, open] of OPENED) {
    test(`${name} never reaches past a narrow phone with text at twice its size`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto(path);
        await expect(page.locator('h1').first()).toBeVisible();
        await page.waitForLoadState('networkidle');
        await setTextSize(page, 2);
        await expect(page.locator('html')).toHaveCSS('font-size', '32px');
        await open(page);
        await settle(page);
        expect(await pastTheEdge(page, CLIPPED_ON_PURPOSE)).toEqual([]);
    });
}

test.describe('before the store is ready', () => {
    test.use({ javaScriptEnabled: false });

    for (const [name, path] of SHELLS) {
        test(`${name} keeps its room without reaching past the screen`, async ({ page }) => {
            await page.goto(path);
            expect(await overflows(page, false)).toEqual([]);
        });
    }
});

test.describe('with the tour showing', () => {
    test.use({ tourSeen: false });

    test('the bar that offers it, then the tour, stay within the screen', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto('/?q=jacket');
        const tour = page.getByRole('complementary', { name: 'Tour' });
        await expect(tour).toContainText('A tour of what to try');
        expect(await overflows(page)).toEqual([]);
        await page.setViewportSize({ width: 320, height: 640 });
        await settle(page);
        await tour.getByRole('button', { name: 'Start' }).click();
        await expect(tour).toContainText('Stop 1 of');
        expect(await overflows(page)).toEqual([]);
    });
});

test('the only sideways scrolling is the table of sizes and colors, in a frame the keyboard scrolls', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/?product=SL-00001');
    await expect(page.getByRole('heading', { name: 'Sizes and colors' })).toBeVisible();
    await setTextSize(page, 2);
    await settle(page);
    const frame = page.getByRole('region', { name: 'Sizes and colors' });
    await expect(frame).toBeVisible();
    const scrollers = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>('body *')]
            .filter((element) => {
                const { overflowX } = getComputedStyle(element);
                return (
                    (overflowX === 'auto' || overflowX === 'scroll') &&
                    element.scrollWidth > element.clientWidth
                );
            })
            .map((element) => element.className)
    );
    expect(scrollers).toEqual(['dk-table-scroll']);
    await frame.focus();
    await expect(frame).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => frame.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
});

test('the table of sizes and colors is a region the keyboard reaches where it fits too', async ({
    page,
}) => {
    await page.goto('/?product=SL-00001');
    await expect(page.getByRole('heading', { name: 'Sizes and colors' })).toBeVisible();
    await settle(page);
    const frame = page.getByRole('region', { name: 'Sizes and colors' });
    await expect(frame).toBeVisible();
    expect(await frame.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(
        false
    );
    await expect(frame).toHaveAttribute('tabindex', '0');
    await expect(frame.getByRole('table', { name: 'Sizes and colors' })).toBeVisible();
});

for (const [name, path] of [
    ['the store', '/'],
    ["another site's page", '/widget/'],
] as const) {
    test(`every suggested product's name is whole on ${name} at a phone's width, with text at its usual size and at twice it`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto(path);
        const box = page.getByRole('combobox', { name: 'Search the store' });
        const list = page.getByRole('listbox', { name: 'Suggestions' });
        const names = list.locator('.searchbox-product-name');
        for (const scale of [1, 2]) {
            await setTextSize(page, scale);
            // Names of four and five words, then the brand with the longest one.
            for (const phrase of ['jack', 'quillfeather']) {
                await box.fill('');
                await expect(names).toHaveCount(0);
                await box.fill(phrase);
                await expect(names.first()).toBeVisible();
                await settle(page);
                const at = `${phrase} at ${String(scale * 100)}%`;
                const cut = await names.evaluateAll((all) =>
                    all
                        .filter((shown) => shown.scrollWidth > shown.clientWidth)
                        .map((shown) => shown.textContent)
                );
                expect(cut, at).toEqual([]);
                expect(await brokenWords(list), at).toEqual([]);
                expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
            }
        }
    });
}

// A test for each page, so a page added here brings time of its own.
for (const [name, path] of PAGES) {
    test(`${name} audits clean at a phone width with text at twice its size`, async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto(path);
        await expect(page.locator('h1').first()).toBeVisible();
        const rem = () =>
            page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
        const before = await rem();
        // A size set before the page loads is lost as it loads.
        await setTextSize(page, 2);
        await expect.poll(rem).toBe(before * 2);
        await settle(page);
        await audit(page);
    });
}

/*
 * The same pages at the narrowest phone and the largest text, each with the heading that arrives
 * last and how many times the size of the headings under it the title is, at the least. Jasonby's
 * title is in a narrower face than the headings on a product's page, so there it stands further over.
 */
for (const [name, path, last, times] of [
    ['a product', '/?product=SL-00001', '.rail h2', 1],
    ['a search that found nothing', '/?q=zzqx%20jacket', '.no-results-heading', 1],
    ["a product on Jasonby's page", '/jasonby/?product=SL-00001', '.rail h2', 1.15],
    [
        "a search that found nothing on Jasonby's page",
        '/jasonby/?q=zzqx%20jacket',
        '.no-results-heading',
        1,
    ],
] as const) {
    test(`${name} starts on the header's line, its title over the headings under it, on a narrow phone with text at twice its size`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto(path);
        await expect(page.locator(last).first()).toBeVisible();
        await setTextSize(page, 2);
        await settle(page);
        await expect(page.locator('main h1')).toBeVisible();
        const drawn = await page.evaluate(() => {
            const brand = document.querySelector('#root > header a');
            const main = document.querySelector('main');
            if (!brand || !main) throw new Error('expected a brand and a main part');
            const sizes = (selector: string) =>
                [...document.querySelectorAll(selector)]
                    .filter((heading) => heading.checkVisibility())
                    .map((heading) => parseFloat(getComputedStyle(heading).fontSize));
            return {
                header: brand.getBoundingClientRect().x,
                column:
                    main.getBoundingClientRect().x + parseFloat(getComputedStyle(main).paddingLeft),
                title: Math.min(...sizes('main h1')),
                under: Math.max(...sizes('main :is(h2, h3)')),
            };
        });
        expect.soft(drawn.column).toBeCloseTo(drawn.header, 0);
        expect.soft(drawn.title).toBeGreaterThanOrEqual(drawn.under * times);
    });
}
