import { audit, cards, expect, type Page, smallTargets, test } from './support.js';

/*
 * The results as the design kit's tiles: in columns beside the filters, in one column in explain
 * mode, each one link named by its product first, and lined up with the results' heading.
 */

/** The list of products, as axe takes a part of the page to check. */
const PRODUCTS = '[role="list"][aria-label="Products"]';

/** Text as a pattern that matches it alone. */
const literally = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The results for a phrase, settled, in explain mode where asked. */
const openResults = async (page: Page, explain: boolean) => {
    await page.goto(explain ? '/?q=jacket&explain=1' : '/?q=jacket');
    await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');
    if (explain) {
        await expect(
            page.getByRole('list', { name: 'Why this is result 1', exact: true })
        ).toBeVisible();
    }
};

/** Where each tile starts and ends across the page and down it, in the order they are written. */
const tileBoxes = (page: Page) =>
    cards(page)
        .getByRole('link')
        .evaluateAll((links) =>
            links.map((link) => {
                const { left, right, top } = link.getBoundingClientRect();
                return { left, right, top };
            })
        );

/** Where the results' heading and the list start across the page. */
const startsOf = (page: Page) =>
    page.evaluate(() => ({
        heading: document.querySelector('h1')?.getBoundingClientRect().left,
        list: document.querySelector('[aria-label="Products"]')?.getBoundingClientRect().left,
    }));

test('each card is one link, named by its product first with a pause after it', async ({
    page,
}) => {
    await openResults(page, false);
    const first = cards(page).first().getByRole('link');
    const name = (await first.locator('.dk-row-title').textContent()) ?? '';
    const brand = (await first.locator('.dk-row-detail').first().textContent()) ?? '';
    expect(name.length).toBeGreaterThan(0);
    // The hidden comma is a box of its own, so a browser may set a space before it as well as after.
    await expect(first).toHaveAccessibleName(
        new RegExp(`^${literally(name)} ?, ${literally(brand)} `)
    );
    await expect(cards(page).first().getByRole('link')).toHaveCount(1);
});

test('the cards flow into columns, lined up with the heading', async ({ page }) => {
    await openResults(page, false);
    const boxes = await tileBoxes(page);
    const firstLine = boxes.filter((box) => box.top === boxes[0]?.top);
    expect(firstLine.length).toBeGreaterThan(1);
    // In the order they are written, left to right along the line.
    expect(firstLine.map((box) => box.left)).toEqual(
        [...firstLine.map((box) => box.left)].sort((a, b) => a - b)
    );
    const { heading, list } = await startsOf(page);
    expect(boxes[0]?.left).toBe(heading);
    expect(boxes[0]?.left).toBe(list);
    await audit(page);
    expect(await smallTargets(page, PRODUCTS)).toEqual([]);
});

test('explain mode stands the cards in one column, each with its reasons under it', async ({
    page,
}) => {
    await openResults(page, true);
    const boxes = await tileBoxes(page);
    expect(boxes.length).toBeGreaterThan(1);
    const { heading } = await startsOf(page);
    for (const box of boxes) expect(box.left).toBe(heading);
    expect(new Set(boxes.map((box) => box.right)).size).toBe(1);
    const tops = boxes.map((box) => box.top);
    expect(tops).toEqual([...tops].sort((a, b) => a - b));
    // The reasons follow each card's link, inside the same item.
    const first = cards(page).first();
    const link = await first.getByRole('link').boundingBox();
    const reasons = await first
        .getByRole('list', { name: 'Why this is result 1', exact: true })
        .boundingBox();
    expect(reasons?.y).toBeGreaterThanOrEqual((link?.y ?? 0) + (link?.height ?? 0));
    await audit(page);
    expect(await smallTargets(page, PRODUCTS)).toEqual([]);
});

/*
 * The results heading and its buttons are the kit's title row, so the category trail above takes
 * the kit's smallest step from it, as it would from the heading alone, and the store's sheet sets
 * nothing between the two.
 */
test('the category trail sits the kit’s smallest step above the results heading’s row', async ({
    page,
}) => {
    await page.goto('./?category=shoes');
    await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');
    const trail = page.getByRole('navigation', { name: 'Category' });
    await expect(trail).toBeVisible();
    const { gap, step, first } = await trail.evaluate((nav) => {
        const row = nav.nextElementSibling;
        if (!row) throw new Error('expected a row after the trail');
        // The kit's step as this part of the page resolves it, in pixels.
        const probe = document.createElement('div');
        probe.style.marginTop = 'var(--dk-space-1)';
        row.before(probe);
        const resolved = getComputedStyle(probe).marginTop;
        probe.remove();
        return {
            gap: row.getBoundingClientRect().top - nav.getBoundingClientRect().bottom,
            step: parseFloat(resolved),
            first: `${row.localName} > ${row.firstElementChild?.localName ?? 'nothing'}`,
        };
    });
    expect(step).toBeGreaterThan(0);
    expect(gap).toBeCloseTo(step, 1);
    expect(first).toBe('header > h1');
});
