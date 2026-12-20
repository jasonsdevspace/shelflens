import { audit, cards, expect, type Page, setTextSize, settle, test } from './support.js';

/*
 * A product's card as Jasonby draws it: a field of its colors run to the card's edges over the
 * words, on the results and under a product, and a short field beside them in explain mode.
 */

const open = async (page: Page, search: string, width = 1280, height = 900) => {
    await page.setViewportSize({ width, height });
    await page.goto(`/your-brand/${search}`);
    await expect(cards(page).first()).toBeVisible();
    await settle(page);
};

/** Shops as a member, and waits for a card that says what a guest pays. */
const asMember = async (page: Page) => {
    await page.getByRole('combobox', { name: 'Shopping as' }).selectOption('member');
    await expect(
        page
            .locator('li')
            .getByText(/^Member price, guests pay \$/)
            .first()
    ).toBeVisible();
    await settle(page);
};

const fields = (page: Page) => cards(page).locator('svg.dk-row-picture');

const sidewaysScroll = (page: Page) =>
    page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** Where the first card that has a rating puts its price, its rating and its own inner edges. */
const firstPrice = (page: Page) =>
    cards(page)
        .filter({ has: page.locator('.jasonby-star') })
        .first()
        .evaluate((card) => {
            const box = (part: string) => {
                const found = card.querySelector(part)?.getBoundingClientRect();
                if (!found) throw new Error(`expected ${part} in the card`);
                return found;
            };
            const words = box('.dk-row-text');
            const price = box('.jasonby-cost > span');
            const rating = box('.jasonby-rated');
            return {
                sameLine: rating.top < price.bottom && price.top < rating.bottom,
                fromLeft: Math.abs(rating.left - words.left),
                fromRight: Math.abs(words.right - rating.right),
            };
        });

test('two whole rows of four show on a laptop, to a guest and to a member', async ({ page }) => {
    await open(page, '?q=jacket');
    const rows = () =>
        cards(page).evaluateAll((items) => {
            const boxes = items.map((item) => item.getBoundingClientRect());
            const tops = [...new Set(boxes.map(({ top }) => Math.round(top)))];
            const second = boxes.filter(({ top }) => Math.round(top) === tops[1]);
            return {
                across: second.length,
                whole: Math.max(...second.map(({ bottom }) => bottom)) <= window.innerHeight,
            };
        });
    expect(await rows()).toEqual({ across: 4, whole: true });
    await asMember(page);
    // A member's card has a line more, so how wide the letters are decides whether the row fits. It
    // is held in Arial, which a machine has or draws in a face of the same widths.
    await page.evaluate(() => {
        document.documentElement.style.setProperty('--dk-font-sans', 'Arial');
    });
    await settle(page);
    expect(await rows()).toEqual({ across: 4, whole: true });
});

test("the field is twice as wide as it is tall and runs to the card's edges", async ({ page }) => {
    for (const width of [1280, 390]) {
        await open(page, '?q=jacket', width);
        const found = await fields(page)
            .first()
            .evaluate((field) => {
                const box = field.getBoundingClientRect();
                const card = field.closest('li')?.getBoundingClientRect();
                return {
                    shape: box.width / box.height,
                    inside: Math.max(
                        box.left - (card?.left ?? 0),
                        box.top - (card?.top ?? 0),
                        (card?.right ?? 0) - box.right
                    ),
                };
            });
        expect(found.shape, String(width)).toBeCloseTo(2, 1);
        // No further in than the card's own edge.
        expect(found.inside, String(width)).toBeLessThanOrEqual(1.5);
    }
});

test('the rating ends at the card’s edge beside the price, and starts the next line where it does not fit', async ({
    page,
}) => {
    await open(page, '?q=jacket');
    const wide = await firstPrice(page);
    expect(wide.sameLine).toBe(true);
    expect(wide.fromRight).toBeLessThanOrEqual(1);
    await open(page, '?q=jacket', 320);
    const narrow = await firstPrice(page);
    expect(narrow.sameLine).toBe(false);
    expect(narrow.fromLeft).toBeLessThanOrEqual(1);
});

test('a range of what guests pay is not cut between two lines of a member’s card', async ({
    page,
}) => {
    for (const width of [1280, 390]) {
        await open(page, '?q=jacket', width);
        await asMember(page);
        const cut = await cards(page)
            .getByText(/^Member price, guests pay .+ to /)
            .evaluateAll((lines) =>
                lines.map((line) => {
                    const words = line.firstChild;
                    if (!(words instanceof Text)) throw new Error('expected the line in words');
                    const range = document.createRange();
                    range.setStart(words, words.data.indexOf('$'));
                    range.setEnd(words, words.length);
                    const tops = [...range.getClientRects()].map(({ top }) => Math.round(top));
                    return new Set(tops).size > 1;
                })
            );
        expect(cut.length, String(width)).toBeGreaterThan(0);
        expect(cut, String(width)).not.toContain(true);
    }
});

test('each color keeps an edge in both themes, and its own fill in forced colors', async ({
    page,
}) => {
    const colors = fields(page).locator('rect');
    for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme });
        await open(page, '?q=jacket');
        // A control's edge, which the tokens' own test holds to 3 to 1 on the card in both themes.
        const edge = await page.evaluate(() => {
            const probe = document.createElement('i');
            probe.style.color = 'var(--dk-control)';
            document.body.append(probe);
            const { color } = getComputedStyle(probe);
            probe.remove();
            return color;
        });
        const strokes = await colors.evaluateAll((rects) => [
            ...new Set(rects.map((rect) => getComputedStyle(rect).stroke)),
        ]);
        expect(strokes, colorScheme).toEqual([edge]);
    }
    const fills = () =>
        colors.evaluateAll((rects) => rects.map((rect) => getComputedStyle(rect).fill));
    const own = await fills();
    await page.emulateMedia({ forcedColors: 'active' });
    expect(await fills()).toEqual(own);
    await cards(page).first().getByRole('link').focus();
    await page.keyboard.press('Tab');
    const ringed = cards(page).nth(1).getByRole('link');
    await expect(ringed).toBeFocused();
    await expect(ringed).toHaveCSS('outline-style', 'solid');
    await expect(cards(page).getByText('Top rated').first()).toHaveCSS('border-top-style', 'solid');
});

test('a card is read whole, its name first and every color last', async ({ page }) => {
    await open(page, '?q=jacket&color=Rust');
    const read = [
        'Ridgeback Relaxed Puffer Jacket',
        '\\$345 to \\$360',
        '5\\.0 out of 5, from 544 ratings',
        'Top rated',
        'Comes in Rust, Heather Gray and Mustard',
    ];
    // Chromium reads a space before the pause between two facts on lines of their own.
    await expect(
        cards(page).getByRole('link', { name: /^Ridgeback Relaxed Puffer Jacket/ })
    ).toHaveAccessibleName(new RegExp(`^${read.join(' ?, ')}$`));
});

test('in explain mode the cards stand in one column, each with a short field beside its words', async ({
    page,
}) => {
    for (const width of [1280, 800, 390, 320]) {
        await open(page, '?q=jacket&explain=1', width);
        const found = await cards(page).evaluateAll((items) =>
            items.map((card, at) => {
                const field = card.querySelector('svg.dk-row-picture')?.getBoundingClientRect();
                const words = card.querySelector('.dk-row-text')?.getBoundingClientRect();
                if (!field || !words) throw new Error('expected a field and words');
                const above = items[at - 1]?.getBoundingClientRect().bottom ?? 0;
                return {
                    shape: field.width / field.height,
                    height: Math.round(field.height),
                    beside: words.left >= field.right,
                    below: card.getBoundingClientRect().top >= above,
                };
            })
        );
        const label = String(width);
        expect(found[0]?.shape, label).toBeCloseTo(2, 1);
        expect(new Set(found.map(({ height }) => height)).size, label).toBe(1);
        expect(
            found.filter(({ beside, below }) => !beside || !below),
            label
        ).toEqual([]);
    }
});

test('nothing scrolls sideways at 320 pixels with text at twice its size', async ({ page }) => {
    for (const search of ['?q=jacket', '?q=jacket&explain=1', '?q=zzqx']) {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto(`/your-brand/${search}`);
        await expect(page.locator('svg.dk-row-picture').first()).toBeVisible();
        await setTextSize(page, 2);
        await settle(page);
        await asMember(page);
        expect(await sidewaysScroll(page), search).toBeLessThanOrEqual(0);
    }
});

for (const colorScheme of ['light', 'dark'] as const) {
    test(`the cards pass axe for a member, in explain mode, with nothing found and under a product, in the ${colorScheme} theme`, async ({
        page,
    }) => {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        for (const search of ['?q=jacket', '?q=jacket&explain=1', '?q=zzqx', '?product=SL-00241']) {
            await page.goto(`/your-brand/${search}`);
            await expect(page.locator('a svg.dk-row-picture').first()).toBeVisible();
            await asMember(page);
            await audit(page);
        }
    });
}
