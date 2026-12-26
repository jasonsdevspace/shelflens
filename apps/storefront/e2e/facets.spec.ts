import { expect, type Page, settle, test, wheelScroll } from './support.js';

/*
 * The column beside the results on a wide screen: it never scrolls sideways, and it scrolls with
 * the page unless it fits on the screen, where it stays in view beside the results.
 */

/**
 * The text spacing WCAG 1.4.12 says a page must take without losing anything, which widens every
 * word while the column, sized in rem, stays as it is. So the facets are measured with their text
 * spaced wider than a font draws it, rather than with whichever font the machine running the test
 * has.
 */
const spaceTheText = (page: Page) =>
    // Set on each element, since the page's policy refuses a style sheet written into it.
    page.evaluate(() => {
        for (const element of document.querySelectorAll<HTMLElement>('body *')) {
            element.style.setProperty('letter-spacing', '0.12em', 'important');
            element.style.setProperty('word-spacing', '0.16em', 'important');
            element.style.setProperty('line-height', '1.5', 'important');
        }
    });

/** A store page on a wide screen of the height given, with the column named drawn. */
const openStore = async (page: Page, height: number, path = '/', name = 'Filters') => {
    await page.setViewportSize({ width: 1280, height });
    await page.goto(path);
    await page.getByRole('complementary', { name }).waitFor();
    await settle(page);
};

/** Shows every brand, color and size, so the column is as tall as it gets. */
const showEverything = async (page: Page) => {
    // Each press turns its button into "Show fewer", so the next one is the first left.
    const more = page.getByRole('button', { name: /^Show all \d+ / });
    while ((await more.count()) > 0) await more.first().click();
};

/** How tall the filters column is drawn. */
const columnHeight = (page: Page) =>
    page.getByRole('complementary', { name: 'Filters' }).evaluate((aside) => aside.clientHeight);

/**
 * How the column named is drawn, how far each facet reaches past it, and what runs past its edge. A
 * row of the kit's options, and a checkbox row lined up with it, reaches past the column by its
 * padding, which holds its ring and its highlight, so what holds the words is what is measured: an
 * element's box inside its padding and border, and each line of text, which can overflow a box
 * that keeps its width. Words written out of sight are clipped to nothing, so they are passed over.
 */
const column = (page: Page, name = 'Filters') =>
    page.evaluate((label) => {
        const aside = document.querySelector(`aside[aria-label="${label}"]`);
        if (!aside) throw new Error(`expected the ${label} column`);
        const edge = aside.getBoundingClientRect().right;
        const inner = (element: Element) => {
            const style = getComputedStyle(element);
            return (
                element.getBoundingClientRect().right -
                parseFloat(style.paddingRight) -
                parseFloat(style.borderRightWidth)
            );
        };
        return {
            runsPast: [...aside.querySelectorAll('*')]
                .filter((element) => inner(element) - edge > 0.5)
                .map((element) => `${element.tagName.toLowerCase()}.${element.className}`),
            textPast: (() => {
                const walker = document.createTreeWalker(aside, NodeFilter.SHOW_TEXT);
                const found: string[] = [];
                const range = document.createRange();
                for (let node = walker.nextNode(); node; node = walker.nextNode()) {
                    if (node.parentElement?.closest('.dk-visually-hidden')) continue;
                    range.selectNodeContents(node);
                    const right = Math.max(
                        ...[...range.getClientRects()].map((rect) => rect.right),
                        -Infinity
                    );
                    if (right - edge > 0.5) found.push(node.textContent ?? '');
                }
                return found;
            })(),
            scrollsItself: getComputedStyle(aside).overflowY !== 'visible',
            pinned: getComputedStyle(aside).position === 'sticky',
            past: [...aside.querySelectorAll('fieldset')]
                .map((facet) => facet.getBoundingClientRect().right - edge)
                .filter((past) => past > 0.5),
        };
    }, name);

test('fits every facet in the column, with the text spaced as wide as WCAG asks', async ({
    page,
}) => {
    await openStore(page, 800);
    await showEverything(page);
    await spaceTheText(page);
    expect(await column(page)).toMatchObject({ runsPast: [], textPast: [], past: [] });
});

test('fits the rules column too, with the text spaced as wide', async ({ page }) => {
    await openStore(page, 800, '/?q=jacket&explain=1&rules=1', 'Rules');
    await spaceTheText(page);
    expect(await column(page, 'Rules')).toMatchObject({ runsPast: [], textPast: [] });
});

test('scrolls with the page when the column is taller than the screen', async ({ page }) => {
    await openStore(page, 700);
    await showEverything(page);
    expect(await columnHeight(page)).toBeGreaterThan(700);
    await expect.poll(async () => (await column(page)).pinned).toBe(false);
    expect((await column(page)).scrollsItself).toBe(false);
    // The last facet is reached by scrolling the page, which moves the column with it.
    const rating = page.getByRole('group', { name: 'Rating' });
    await rating.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
    await expect(rating).toBeInViewport();
});

test('stays in view beside the results when the column fits on the screen', async ({ page }) => {
    await openStore(page, 900);
    // A screen taller than the column by more than the room it keeps above and below.
    await page.setViewportSize({ width: 1280, height: (await columnHeight(page)) + 200 });
    await expect.poll(async () => (await column(page)).pinned).toBe(true);
    expect((await column(page)).scrollsItself).toBe(false);
    const filters = page.getByRole('complementary', { name: 'Filters' });
    await wheelScroll(page, 600);
    await expect(filters.getByRole('group', { name: 'Category' })).toBeInViewport();
});

/** Partway down, the column holds its room from the top. At the end, the results push it up. */
for (const { where, by } of [
    { where: 'partway down the page', by: 500 },
    { where: 'at the end of the page', by: 5000 },
]) {
    test(`keeps the column still ${where} when showing a list makes it too tall to stay in view`, async ({
        page,
    }) => {
        // Narrow enough for two columns of cards, so the results run on well past the column.
        await openStore(page, 900);
        await page.setViewportSize({ width: 820, height: (await columnHeight(page)) + 200 });
        await expect.poll(async () => (await column(page)).pinned).toBe(true);
        // The press waits for the wheel's smooth scroll to end, since one still running when the
        // column is let go carries the page on past where the column was put back. At least 400
        // down, so the column's own place is well up the page and a jump back to it would show.
        await wheelScroll(page, by, 400);
        const filters = page.getByRole('complementary', { name: 'Filters' });
        const before = await filters.boundingBox();
        if (!before) throw new Error('expected the column to be drawn before the press');
        await page.getByRole('button', { name: /^Show all \d+ colors$/ }).click();
        await expect.poll(async () => (await column(page)).pinned).toBe(false);
        // The column stays where it was on the screen, rather than jumping back to its place up the
        // page with the button the shopper pressed.
        const after = await filters.boundingBox();
        if (!after) throw new Error('expected the column to be drawn after the press');
        expect(Math.abs(after.y - before.y)).toBeLessThan(2);
    });
}

test('shows the way past the column at the top of the column, wherever the page is', async ({
    page,
}) => {
    await openStore(page, 700);
    await wheelScroll(page, 300);
    const filters = page.getByRole('complementary', { name: 'Filters' });
    const skip = filters.getByRole('link', { name: 'Skip to results' });
    await skip.focus();
    const [link, aside] = await Promise.all([skip.boundingBox(), filters.boundingBox()]);
    if (!link || !aside) throw new Error('expected the link and the column to be drawn');
    expect(link.y).toBeGreaterThanOrEqual(aside.y);
    expect(link.x).toBeGreaterThanOrEqual(aside.x);
    // At the column's top and its inset, not anywhere in it or at the page's edge.
    expect(link.y - aside.y).toBeLessThan(40);
    expect(link.x - aside.x).toBeLessThan(40);
});

test('a category’s link that gives way to its children hands focus to the results heading', async ({
    page,
}) => {
    await openStore(page, 900);
    const link = page
        .getByRole('complementary', { name: 'Filters' })
        .getByRole('group', { name: 'Category' })
        .getByRole('link')
        .first();
    await link.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/category=/);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});
