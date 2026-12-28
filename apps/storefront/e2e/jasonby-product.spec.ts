import {
    answers,
    audit,
    cards,
    expect,
    holdAnswers,
    type Page,
    setTextSize,
    settle,
    test,
} from './support.js';

/*
 * A product as Jasonby arranges it: its colors beside its name on a wide screen and over it on a
 * phone, read in one order, with the related products in whole rows, and both the colors and the
 * name on a phone's screen, held either way, wherever the page stood as it opened.
 */

const JACKET = '?q=jacket&color=Rust&product=SL-00141';
const OUT_OF_STOCK = '?product=SL-00145';

const name = (page: Page) => page.locator('#product-heading');
const related = (page: Page) => page.locator('.jasonby-rail').getByRole('listitem');

const open = async (page: Page, width: number, height = 900, search = JACKET) => {
    await page.setViewportSize({ width, height });
    await page.goto(`/jasonby/${search}`);
    await expect(related(page).first()).toBeVisible();
    await settle(page);
};

/** How many related products each row has. */
const rows = (page: Page) =>
    related(page).evaluateAll((items) => {
        const tops = items.map((item) => Math.round(item.getBoundingClientRect().top));
        return [...new Set(tops)].map((row) => tops.filter((top) => top === row).length);
    });

/**
 * Where the colors and the name stand, once the name has focus. The name draws no ring, and the few
 * pixels one would take are counted under it.
 */
const onScreen = async (page: Page) => {
    await expect(name(page)).toBeFocused();
    await settle(page);
    return page.evaluate(() => {
        const box = (selector: string) => {
            const found = document.querySelector(selector);
            if (!found) throw new Error(`expected ${selector}`);
            const { outlineOffset, outlineWidth } = getComputedStyle(found);
            const ring = parseFloat(outlineOffset) + parseFloat(outlineWidth);
            const { top, bottom } = found.getBoundingClientRect();
            return { top, bottom: bottom + ring };
        };
        return {
            colorsTop: box('.jasonby-picture').top,
            below: box('#product-heading').bottom - window.innerHeight,
        };
    });
};

test('the colors stand beside the name on a wide screen and over it on a phone, at 4 to 3', async ({
    page,
}) => {
    for (const [width, beside] of [
        [1280, true],
        [390, false],
    ] as const) {
        await open(page, width);
        const colors = await page.locator('.jasonby-picture').boundingBox();
        const title = await name(page).boundingBox();
        if (!colors || !title) throw new Error('expected the colors and the name');
        expect(colors.width / colors.height, String(width)).toBeCloseTo(4 / 3, 1);
        if (beside) {
            expect(title.x).toBeGreaterThan(colors.x + colors.width);
            expect(title.y).toBeLessThan(colors.y + colors.height);
        } else {
            expect(title.y).toBeGreaterThan(colors.y + colors.height);
        }
    }
});

test('the page is read in the order it is seen at both widths, the brand’s line first', async ({
    page,
}) => {
    for (const width of [1280, 390]) {
        await open(page, width);
        const read = await page.getByRole('main').evaluate((main) =>
            [
                ...main.querySelectorAll(
                    'p, h1, h2, table, li, button:not([hidden]), svg.jasonby-picture'
                ),
            ].map((part) => ({
                part: part.matches('li, button, svg, table')
                    ? part.tagName.toLowerCase()
                    : part.textContent.replace(/\s+/g, ' ').trim(),
                top: part.getBoundingClientRect().top,
                left: part.getBoundingClientRect().left,
            }))
        );
        expect(
            read.map(({ part }) => part),
            String(width)
        ).toEqual([
            "Jasonby is a made-up brand. See how it's built",
            'button',
            'svg',
            'Clothing / Outerwear',
            'Ridgeback Relaxed Puffer Jacket',
            expect.stringContaining('Ridgeback'),
            '$345 to $360',
            expect.stringMatching(/^Top rated ?, Comes in Rust, Heather Gray and Mustard$/),
            expect.stringContaining('puffer jacket'),
            'Sizes and colors',
            'table',
            'Most rated in Outerwear',
            ...Array<string>(6).fill('li'),
        ]);
        // Each is further down than the one before it, or at the end of its line.
        for (const [at, { part, top, left }] of read.entries()) {
            const before = read[at - 1];
            if (before) expect(top > before.top - 1 || left > before.left, part).toBe(true);
        }
    }
});

test('related products stand three across, two on a phone and one in large text, none left alone', async ({
    page,
}) => {
    for (const [width, expected] of [
        [1600, [3, 3]],
        [1280, [3, 3]],
        [800, [3, 3]],
        [390, [2, 2, 2]],
        [320, [2, 2, 2]],
    ] as const) {
        await open(page, width);
        expect(await rows(page), String(width)).toEqual(expected);
    }
    await setTextSize(page, 2);
    await settle(page);
    expect(await rows(page)).toEqual([1, 1, 1, 1, 1, 1]);
});

test('the table and the related products stand equally far under what is over them', async ({
    page,
}) => {
    for (const search of [JACKET, OUT_OF_STOCK]) {
        for (const width of [1280, 800, 390]) {
            await open(page, width, 900, search);
            const under = await page.evaluate(() => {
                const edge = (selector: string, side: 'top' | 'bottom') => {
                    const found = document.querySelector(selector);
                    if (!found) throw new Error(`expected ${selector}`);
                    return found.getBoundingClientRect()[side];
                };
                const over = Math.max(
                    edge('.jasonby-picture', 'bottom'),
                    edge('.product-description', 'bottom')
                );
                return {
                    table: edge('#product-variants', 'top') - over,
                    related:
                        edge('.jasonby-rail h2', 'top') -
                        edge('.jasonby-view ~ .dk-table-scroll', 'bottom'),
                };
            });
            const label = `${search} at ${String(width)}`;
            expect.soft(Math.abs(under.table - under.related), label).toBeLessThanOrEqual(1);
        }
    }
});

test('the rating of a related product ends at its card’s edge', async ({ page }) => {
    for (const width of [1600, 1280]) {
        await open(page, width);
        const short = await related(page).evaluateAll((items) =>
            items.map((item) => {
                const right = (part: string) =>
                    item.querySelector(part)?.getBoundingClientRect().right ?? NaN;
                return Math.abs(right('.dk-row-text') - right('.jasonby-rated'));
            })
        );
        expect(Math.max(...short), String(width)).toBeLessThanOrEqual(1);
    }
});

test('the colors and the whole name are on screen as a product opens on a phone held sideways', async ({
    page,
}) => {
    await page.setViewportSize({ width: 740, height: 360 });
    await page.goto('/jasonby/?q=jacket');
    await cards(page).first().getByRole('link').focus();
    await page.keyboard.press('Enter');
    const opened = await onScreen(page);
    expect.soft(opened.colorsTop).toBeGreaterThanOrEqual(0);
    expect.soft(opened.below).toBeLessThanOrEqual(0);
});

test('the facts of a product with no color have the width of the page', async ({ page }) => {
    for (const width of [1280, 390, 320]) {
        await open(page, width);
        await page.locator('.jasonby-picture').evaluate((colors) => colors.remove());
        const view = await page.locator('.jasonby-view').boundingBox();
        const facts = await page.locator('.jasonby-view > div').boundingBox();
        if (!view || !facts) throw new Error('expected the facts');
        expect(facts.width, String(width)).toBeCloseTo(view.width, 0);
    }
});

// On a screen this short the name alone can be in view with the colors above it, out of sight.
test('the colors and the whole name are on screen on a phone, from a card and from a related product', async ({
    page,
}) => {
    await page.setViewportSize({ width: 375, height: 553 });
    for (const at of [2, 5]) {
        await page.goto('/jasonby/?q=jacket');
        await cards(page).nth(at).getByRole('link').focus();
        await page.keyboard.press('Enter');
        const opened = await onScreen(page);
        expect.soft(opened.colorsTop, `card ${String(at)}`).toBeGreaterThanOrEqual(0);
        expect.soft(opened.below, `card ${String(at)}`).toBeLessThanOrEqual(0);
    }
    const last = related(page).last();
    const next = (await last.locator('.dk-row-title').textContent()) ?? '';
    await last.getByRole('link').focus();
    await page.keyboard.press('Enter');
    await expect(name(page)).toHaveText(next);
    const followed = await onScreen(page);
    expect.soft(followed.colorsTop, 'from a related product').toBeGreaterThanOrEqual(0);
    expect.soft(followed.below, 'from a related product').toBeLessThanOrEqual(0);
});

for (const colorScheme of ['light', 'dark'] as const) {
    test(`a product, one that fails and one that is not there pass axe, in the ${colorScheme} theme`, async ({
        page,
    }) => {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await open(page, 1280);
        await audit(page);
        await page.goto('/jasonby/?product=SL-00000');
        await expect(page.getByRole('heading', { name: 'No such product' })).toBeVisible();
        await audit(page);
        await holdAnswers(page, 'product');
        await page.goto('about:blank');
        await page.goto('/jasonby/?product=SL-00141#fail');
        await expect(
            page.getByRole('heading', { name: 'This product could not be loaded.' })
        ).toBeVisible();
        await audit(page);
        await answers(page, 'come');
        await page.getByRole('button', { name: 'Try again' }).press('Enter');
        await expect(name(page)).toBeFocused();
    });
}
