import {
    answers,
    audit,
    cards,
    expect,
    expectSaidOnce,
    holdAnswers,
    type Locator,
    openAndListen,
    type Page,
    resultsHeading,
    setTextSize,
    settle,
    smallTargets,
    test,
} from './support.js';

/*
 * Jasonby's row of filters on a wide screen: a button for each kind, over a panel of its choices.
 * Where the row shows and where one button stands for it, at every width around the change. Then
 * the panel, through a choice, an answer on its way, a failure and each way out of it.
 */

const JACKETS = '?q=jacket';
/** A choice of every kind that counts, so each button is as wide as it is likely to be. */
const ONE_OF_EACH = '?category=shoes&brand=Northwind&color=Black&size=9&price=-100&rating=3';

const open = async (page: Page, search = JACKETS, width = 1280) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/jasonby/${search}`);
    await expect(cards(page).first()).toBeVisible();
    await settle(page);
};

const kinds = (page: Page) => page.getByRole('group', { name: 'Narrow the results' });
const button = (page: Page, title: string) =>
    kinds(page).getByRole('button', { name: new RegExp(`^${title}`) });
const panelOf = (page: Page, title: string) =>
    page.getByRole('group', { name: `Filter by ${title.toLowerCase()}` });
const allFilters = (page: Page) => page.getByRole('button', { name: /^All filters/ });

const openPanel = async (page: Page, title: string) => {
    await button(page, title).click();
    await expect(panelOf(page, title)).toBeVisible();
    return panelOf(page, title);
};

/**
 * How the filters stand at each of a run of widths: the one button or the row, whether its buttons
 * are on one line, where Sort by is, and whether the page reaches past the screen. Sort by is beside
 * the buttons, or alone on the line under them at its far end, or neither.
 */
const forms = async (page: Page, widths: readonly number[]) => {
    const found: {
        width: number;
        row: boolean;
        oneLine: boolean;
        sort: 'beside' | 'under' | 'neither';
        past: boolean;
    }[] = [];
    for (const width of widths) {
        await page.setViewportSize({ width, height: 800 });
        await settle(page);
        const form = await page.locator('.filter-row').evaluate((line) => {
            const boxOf = (part: Element | null) => {
                if (!part) throw new Error('expected every part of the line');
                return part.getBoundingClientRect();
            };
            const middleOf = ({ top, bottom }: DOMRect) => (top + bottom) / 2;
            const buttons = [
                ...line.querySelectorAll(':scope > .drawer > button, .filter-kinds > button'),
            ]
                .filter((button) => button.checkVisibility())
                .map(boxOf);
            const middles = buttons.map(middleOf);
            const top = Math.min(...middles);
            const sort = boxOf(line.querySelector(':scope > .sort'));
            const chips = line.querySelector(':scope > .dk-pills');
            const beside = Math.abs(middleOf(boxOf(line.querySelector('select'))) - top) < 4;
            const under =
                buttons.every(({ bottom }) => bottom <= sort.top) &&
                (!chips || sort.bottom <= boxOf(chips).top) &&
                Math.abs(sort.right - boxOf(line).right) < 1;
            return {
                row: line.querySelector('.filter-kinds')?.checkVisibility() ?? false,
                oneLine: Math.max(...middles) - top < 4,
                sort: beside
                    ? ('beside' as const)
                    : under
                      ? ('under' as const)
                      : ('neither' as const),
                past: document.documentElement.scrollWidth > window.innerWidth,
            };
        });
        found.push({ width, ...form });
    }
    return found;
};

const run = (from: number, to: number) =>
    Array.from({ length: Math.abs(to - from) + 1 }, (_, at) => from + at * Math.sign(to - from));

for (const [name, search, scale, from] of [
    ['no filter on', JACKETS, 1, 980],
    ['one of each kind on', ONE_OF_EACH, 1, 980],
    ['one of each kind on and text at twice its size', ONE_OF_EACH, 2, 1960],
] as const) {
    test(`the filters are one line or one button at every width around the change, with ${name}`, async ({
        page,
    }) => {
        const broken: string[] = [];
        page.on('pageerror', (error) => broken.push(error.message));
        await open(page, search, from);
        await setTextSize(page, scale);
        const to = from + 60;
        const widening = await forms(page, run(from, to));
        const narrowing = await forms(page, run(to, from));
        // One change on the way, so the widths tried are the ones around it.
        expect(widening.at(0)?.row).toBe(false);
        expect(widening.at(-1)?.row).toBe(true);
        expect(widening.filter(({ row }, at) => row !== widening[at - 1]?.row)).toHaveLength(2);
        // The same at a width whichever way it was reached.
        expect(narrowing.toReversed()).toEqual(widening);
        // With a filter of each kind on, a very wide system font leaves Sort by no room beside the
        // row, so there alone it may take the next line to itself.
        const sortFits = (form: (typeof widening)[number]) =>
            form.sort === 'beside' || (search === ONE_OF_EACH && form.row && form.sort === 'under');
        expect(widening.filter((form) => !form.oneLine || form.past || !sortFits(form))).toEqual(
            []
        );
        expect(broken).toEqual([]);
    });
}

test('the row holds at 1024 pixels with one of each kind on', async ({ page }) => {
    await open(page, ONE_OF_EACH, 1024);
    await expect(kinds(page)).toBeVisible();
});

test('the Rules editor takes the row’s room, and one button stands for it from 1000 to 1920 pixels', async ({
    page,
}) => {
    await open(page);
    await expect(kinds(page)).toBeVisible();
    await page.getByRole('button', { name: 'Rules', exact: true }).click();
    await expect(page.getByRole('complementary', { name: 'Rules' })).toBeVisible();
    const widths = Array.from({ length: 24 }, (_, at) => 1000 + at * 40);
    const found = await forms(page, widths);
    expect(found.filter(({ row, past }) => row || past)).toEqual([]);
    await expect(allFilters(page)).toBeVisible();
});

test('a choice keeps the panel open and still, with focus on it, while its answer is on the way', async ({
    page,
}) => {
    await holdAnswers(page);
    await open(page);
    const panel = await openPanel(page, 'Color');
    const before = await panel.boundingBox();
    const box = panel.getByRole('checkbox').nth(1);
    await answers(page, 'wait');
    await box.click();
    await expect(page.locator('.results-layout')).toHaveClass(/is-loading/);
    await expect(panel).toBeVisible();
    await expect(box).toBeChecked();
    await expect(box).toBeFocused();
    expect(await panel.evaluate((own) => own.closest('[aria-busy="true"]'))).toBeNull();
    expect(await panel.boundingBox()).toEqual(before);
    await answers(page, 'come');
    await expect(page.locator('.results-layout')).not.toHaveClass(/is-loading/);
    await expect(button(page, 'Color')).toHaveAccessibleName('Color 1 on');
    await expect(allFilters(page)).toHaveAccessibleName(/, 1 on$/);
    await expect(panel).toBeVisible();
    await expect(box).toBeFocused();
    // The counts on the buttons and the chips under them move nothing under the pointer.
    expect(await panel.boundingBox()).toEqual(before);
});

/** The kinds' own buttons, without the ones in their panels. */
const named = (page: Page) => kinds(page).locator('> button').allTextContents();

test('the only choice of a kind, unticked, stays with its panel and focus until the answer', async ({
    page,
}) => {
    await holdAnswers(page);
    // A color the store does not have, so nothing is found and its box is all there is to undo.
    await page.goto('/jasonby/?q=jacket&color=Nowhere');
    const panel = await openPanel(page, 'Color');
    const place = () => panel.evaluate((it) => it.getBoundingClientRect().left);
    const before = await place();
    const box = panel.getByRole('checkbox', { name: 'Nowhere' });
    await answers(page, 'wait');
    await box.click();
    await expect(page.locator('.results-layout')).toHaveClass(/is-loading/);
    await expect(box).not.toBeChecked();
    await expect(box).toBeFocused();
    await answers(page, 'come');
    // The answer has every color but that one, so its box goes and focus stays in the panel.
    await expect(panel.getByRole('checkbox', { name: /^Black/ })).toBeVisible();
    await expect(box).toHaveCount(0);
    await expect(panel).toBeFocused();
    expect(await place()).toBe(before);
    expect(await named(page)).toHaveLength(1);
    // The kinds the answer brings take their places once the visitor has left the row.
    await page.keyboard.press('Escape');
    await expect(button(page, 'Color')).toBeFocused();
    expect(await named(page)).toHaveLength(1);
    await page.locator('h1').focus();
    await expect.poll(async () => (await named(page)).length).toBe(6);
});

test('a kind a choice leaves with no results keeps its button, and its choices are off', async ({
    page,
}) => {
    // No tote of this brand from $100 to $200 has a rating.
    await open(page, '?q=northwind+tote');
    const all = (await named(page)).length;
    const place = () => button(page, 'Price').evaluate((it) => it.getBoundingClientRect().left);
    const panel = await openPanel(page, 'Price');
    const before = await place();
    await panel.getByRole('radio', { name: /^\$100 to \$200/ }).click();
    await expect(button(page, 'Price')).toHaveAccessibleName('Price 1 on');
    await settle(page);
    await expect(button(page, 'Rating')).toBeVisible();
    expect(await named(page)).toHaveLength(all);
    expect(await place()).toBe(before);
    const empty = await openPanel(page, 'Rating');
    const bands = empty.getByRole('radio', { name: /stars/ });
    for (const band of await bands.all()) await expect(band).toBeDisabled();
    // An arrow reaches a band that is off and chooses nothing.
    await empty.getByRole('radio', { name: 'Any rating' }).focus();
    const address = page.url();
    await page.keyboard.press('ArrowDown');
    await expect(bands.first()).toBeFocused();
    await expect(empty.getByRole('radio', { name: 'Any rating' })).toBeChecked();
    expect(page.url()).toBe(address);
    await page.keyboard.press('Escape');
    await expect(button(page, 'Rating')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('combobox', { name: 'Sort by' })).toBeFocused();
    expect(await named(page)).toHaveLength(all);
});

test('two choices by keyboard are said once, when the results settle', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const lines = await openAndListen(page, `/jasonby/${JACKETS}`);
    await button(page, 'Color').focus();
    await page.keyboard.press('Enter');
    const boxes = panelOf(page, 'Color').getByRole('checkbox');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(page).toHaveURL(/color=.*color=/);
    await expect(boxes.nth(1)).toBeFocused();
    await expect(button(page, 'Color')).toHaveAccessibleName('Color 2 on');
    expectSaidOnce(await lines.sinceLast(), 'page', await resultsHeading(page));
});

test('a price chosen with the arrow keys keeps the panel and focus', async ({ page }) => {
    await open(page);
    const panel = await openPanel(page, 'Price');
    await page.keyboard.press('Tab');
    await expect(panel.getByRole('radio', { name: 'Any price' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(page).toHaveURL(/price=/);
    await expect(panel.getByRole('radio').nth(1)).toBeChecked();
    await expect(panel.getByRole('radio').nth(1)).toBeFocused();
    await expect(panel).toBeVisible();
});

test('a category closes the panel and puts focus back on its button', async ({ page }) => {
    await open(page);
    const panel = await openPanel(page, 'Category');
    await panel.getByRole('list', { name: 'Categories' }).getByRole('link').first().press('Enter');
    await expect(panel).toBeHidden();
    await expect(button(page, 'Category')).toBeFocused();
    await expect(page).toHaveURL(/category=/);
    await expect(page.getByRole('navigation', { name: 'Category' })).toBeVisible();
    await settle(page);
    await expect(button(page, 'Category')).toBeFocused();
});

test('Escape, Done, a press outside and Tab past the end each leave the panel', async ({
    page,
}) => {
    await open(page);
    const size = button(page, 'Size');
    let panel = await openPanel(page, 'Size');
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(size).toBeFocused();

    panel = await openPanel(page, 'Size');
    await panel.getByRole('button', { name: 'Done' }).click();
    await expect(panel).toBeHidden();
    await expect(size).toBeFocused();

    panel = await openPanel(page, 'Size');
    await page.locator('h1').click();
    await expect(panel).toBeHidden();

    panel = await openPanel(page, 'Size');
    await panel.getByRole('button', { name: 'Done' }).focus();
    await page.keyboard.press('Tab');
    await expect(panel).toBeHidden();
    await expect(button(page, 'Price')).toBeFocused();

    // One panel at a time, and the drawer in place of any.
    await openPanel(page, 'Size');
    await openPanel(page, 'Price');
    await expect(panelOf(page, 'Size')).toBeHidden();
    await allFilters(page).click();
    await expect(page.getByRole('dialog', { name: 'Filters' })).toBeVisible();
    await expect(panelOf(page, 'Price')).toBeHidden();
});

test('the row stays through a narrowing while its panel is open or focus is in it, then gives way', async ({
    page,
}) => {
    await open(page);
    const panel = await openPanel(page, 'Color');
    await page.setViewportSize({ width: 640, height: 800 });
    await settle(page);
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await expect(button(page, 'Color')).toBeFocused();
    await button(page, 'Rating').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('combobox', { name: 'Sort by' })).toBeFocused();
    await expect(kinds(page)).toBeHidden();
    await expect(allFilters(page)).toBeVisible();
});

test('a failure after a choice puts focus on Try again, and on the heading once it works', async ({
    page,
}) => {
    await holdAnswers(page);
    await open(page);
    const panel = await openPanel(page, 'Brand');
    await answers(page, 'fail');
    await panel.getByRole('checkbox').first().click();
    const retry = page.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeFocused();
    await expect(kinds(page)).toBeHidden();
    await answers(page, 'come');
    await page.keyboard.press('Enter');
    await expect(cards(page).first()).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('the way past the row is its first stop, and leads to the first product', async ({ page }) => {
    await open(page);
    await page.locator('h1').focus();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: "See how it's built" })).toBeFocused();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to results' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('group', { name: 'Results', exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cards(page).first().getByRole('link')).toBeFocused();
    // With the one button there is no row to pass.
    await page.setViewportSize({ width: 800, height: 800 });
    await settle(page);
    await expect(skip).toBeHidden();
});

for (const { name, colorScheme, forcedColors } of [
    { name: 'the light theme', colorScheme: 'light', forcedColors: 'none' },
    { name: 'the dark theme', colorScheme: 'dark', forcedColors: 'none' },
    { name: 'forced colors', colorScheme: 'light', forcedColors: 'active' },
] as const) {
    test(`the Category, Color, Price and Rating panels pass axe and the target check, in ${name}`, async ({
        page,
    }) => {
        await page.emulateMedia({ colorScheme, forcedColors, reducedMotion: 'reduce' });
        await open(page, ONE_OF_EACH);
        expect(await smallTargets(page, '.filter-line')).toEqual([]);
        for (const title of ['Category', 'Color', 'Price', 'Rating']) {
            const panel = await openPanel(page, title);
            await audit(page);
            expect(await smallTargets(page, '[popover]:popover-open'), title).toEqual([]);
            await page.keyboard.press('Escape');
            await expect(panel).toBeHidden();
        }
        // The count and the arrow are drawn in the open button's own color.
        await openPanel(page, 'Color');
        const own = button(page, 'Color');
        const colorOf = (part: Locator) => part.evaluate((it) => getComputedStyle(it).color);
        await expect
            .poll(async () => {
                const drawn = [own, own.locator('.filter-count'), own.locator('svg path')];
                return new Set(await Promise.all(drawn.map(colorOf))).size;
            })
            .toBe(1);
    });
}
