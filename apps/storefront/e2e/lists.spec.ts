import type { Locator } from '@playwright/test';

import { audit, expect, type Page, rulesPanel, test } from './support.js';

/*
 * Every list the store draws without markers writes its list role. Safari with VoiceOver stops
 * announcing a list, and how many it holds, once a sheet takes its markers off, unless the role is
 * written out. Each page is walked in the states that draw lists only some of the time, on a wide
 * screen and on a phone, and every unmarked list found is named if it goes without the role.
 */

/**
 * Each list on the page, in its shadow roots too, that draws no marker on any item and writes no
 * role, named by its tag, its classes and its label. A list given another role, such as a
 * listbox, is not a list to a screen reader, so it is left alone.
 */
const unmarkedWithoutRole = (page: Page): Promise<string[]> =>
    page.evaluate(() => {
        // A marker with no content, no color or no size is as good as none.
        const blank = new Set(['none', '""', "''"]);
        const marked = (item: Element): boolean => {
            const style = getComputedStyle(item);
            const marker = getComputedStyle(item, '::marker');
            return (
                style.display.includes('list-item') &&
                (style.listStyleType !== 'none' || style.listStyleImage !== 'none') &&
                !blank.has(marker.content) &&
                !/^rgba\(.*,\s*0\)$|^transparent$/.test(marker.color) &&
                parseFloat(marker.fontSize) > 0
            );
        };
        const lists: Element[] = [];
        const walk = (root: Document | ShadowRoot) => {
            lists.push(...root.querySelectorAll('ul, ol'));
            for (const element of root.querySelectorAll('*')) {
                if (element.shadowRoot) walk(element.shadowRoot);
            }
        };
        walk(document);
        return lists
            .filter((list) => !list.hasAttribute('role'))
            .filter((list) => {
                const items = [...list.children].filter((child) => child.tagName === 'LI');
                return items.length === 0
                    ? getComputedStyle(list).listStyleType === 'none'
                    : !items.some(marked);
            })
            .map((list) => {
                const classes = [...list.classList].map((name) => `.${name}`).join('');
                // A number in a label stands for every list like it, such as each card's explanation.
                const label = list.getAttribute('aria-label')?.replace(/\d+/g, 'N');
                return `${list.tagName.toLowerCase()}${classes}${label ? ` "${label}"` : ''}`;
            });
    });

/** Gathers what each state of a page finds, so a run names every list missed, not the first. */
const gather = () => {
    const found = new Set<string>();
    return {
        look: async (page: Page) => {
            for (const list of await unmarkedWithoutRole(page)) found.add(list);
        },
        found: () => [...found].sort(),
    };
};

/** The pages a row of page numbers names, in order, each gap spread into the pages it skips. */
const pagesSaid = async (pages: Locator): Promise<number[]> => {
    const said = await pages
        .locator('.dk-page-numbers > *')
        .evaluateAll((parts) =>
            parts.map((part) => part.getAttribute('aria-label') ?? part.textContent)
        );
    return said.flatMap((words) => {
        const read = /^Pages? (\d+)(?: to (\d+))?(?: skipped)?$/.exec(words);
        if (!read) throw new Error(`the row of page numbers says "${words}"`);
        const from = Number(read[1]);
        const to = Number(read[2] ?? from);
        return Array.from({ length: to - from + 1 }, (_, index) => from + index);
    });
};

test('the start page writes the role on every list it draws without markers', async ({ page }) => {
    const lists = gather();
    await page.goto('./');
    await expect(page.getByRole('navigation', { name: 'Categories' })).toBeVisible();
    await lists.look(page);
    expect(lists.found()).toEqual([]);
});

test('the results write the role on every list they draw without markers, filtered, explained, paged and with the rules open', async ({
    page,
    isMobile,
}) => {
    const lists = gather();
    await page.goto('./?q=jacket&explain=1&rules=1');
    const layout = page.locator('.results-layout');
    await expect(layout).toHaveAttribute('aria-busy', 'false');
    await expect(
        page.getByRole('list', { name: 'Why this is result 1', exact: true })
    ).toBeVisible();
    // The page numbers are the kit's row of buttons rather than a list, so what the row says is
    // what tells a visitor how far the pages go: every page from the first to the last, in order,
    // named by its button or by the gap that skips it.
    const pages = page.getByRole('navigation', { name: 'Pages' });
    const total = Number(
        /of (\d+)$/.exec(await pages.getByText(/^Page \d+ of \d+$/).innerText())?.[1]
    );
    expect(total).toBeGreaterThan(1);
    expect(await pagesSaid(pages)).toEqual(Array.from({ length: total }, (_, index) => index + 1));
    await expect(pages.locator('[aria-current="page"]')).toHaveAccessibleName('Page 1');
    await lists.look(page);

    const rules = await rulesPanel(page, isMobile);
    await expect(rules.getByRole('list', { name: 'Rules that apply' })).toBeVisible();
    await lists.look(page);
    await rules.getByRole('button', { name: 'Show every rule' }).click();
    await expect(rules.getByRole('list', { name: 'Every rule' })).toBeVisible();
    await lists.look(page);
    await audit(page);

    // A category with its way up and the categories under it, and a filter on.
    await page.goto('./?category=shoes');
    await expect(layout).toHaveAttribute('aria-busy', 'false');
    if (isMobile) await page.getByRole('button', { name: 'Filters' }).click();
    const filters = isMobile
        ? page.getByRole('dialog', { name: 'Filters' })
        : page.getByRole('complementary', { name: 'Filters' });
    const category = filters.getByRole('group', { name: 'Category' });
    const under = category.getByRole('list', { name: 'Categories' });
    await expect(under).toBeVisible();
    await expect(category.getByRole('list', { name: 'Up' })).toBeVisible();
    await lists.look(page);
    await under.getByRole('link').first().click();
    await expect(page).toHaveURL(/category=(?!shoes)/);
    await expect(layout).toHaveAttribute('aria-busy', 'false');
    // On a phone the drawer stays open on the way down a category.
    const brand = filters.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first();
    const chosen = await brand.getAttribute('value');
    await brand.check();
    await expect(page).toHaveURL(/brand=/);
    await expect(layout).toHaveAttribute('aria-busy', 'false');
    await lists.look(page);
    if (isMobile) await filters.getByRole('button', { name: /Show \d+ results/ }).click();
    await expect(page.getByRole('list', { name: 'Filters on' })).toBeVisible();
    // A chip's name says what pressing it does, with the filter's own words in it.
    await expect(
        page
            .getByRole('list', { name: 'Filters on' })
            .getByRole('button', { name: `Remove brand ${chosen}`, exact: true })
    ).toBeVisible();
    await lists.look(page);

    expect(lists.found()).toEqual([]);

    // The breadcrumbs stay a list inside the navigation that names them.
    const crumbs = page.getByRole('navigation', { name: 'Category' });
    await expect(crumbs.getByRole('list')).toHaveAttribute('role', 'list');
    await expect(crumbs.getByRole('listitem')).toHaveCount(3);
    await audit(page);
});

test('a product page writes the role on every list it draws without markers', async ({ page }) => {
    const lists = gather();
    await page.goto('./?product=SL-00001');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // The rail under the product, a section named by its heading.
    await expect(
        page.getByRole('region', { name: /Most rated|Viewed with/ }).getByRole('list')
    ).toBeVisible();
    await lists.look(page);
    expect(lists.found()).toEqual([]);
});

test('the try page writes the role on every list it draws without markers, with its preview, the rows left out, its store and its widget', async ({
    page,
}) => {
    const lists = gather();
    await page.goto('try/');
    await page.getByLabel('Choose a file').setInputFiles({
        name: 'benches.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('Title,Price\nCedar Bench,$95.00\nOak Bench,$80.00\n,$60.00\n'),
    });
    await expect(page.getByRole('list', { name: 'Preview' })).toBeVisible();
    // The row without a name is left out, and the list that says so is opened.
    await page.getByText('1 row is left out').click();
    await expect(page.getByText(/^row \d+:/)).toBeVisible();
    await lists.look(page);
    await audit(page);

    await page.getByRole('button', { name: /^Search \d+ products$/ }).click();
    await expect(page.getByRole('list', { name: 'Products' })).toBeVisible();
    await lists.look(page);
    await page.goto('try/widget/');
    await page.getByRole('combobox', { name: 'Search the store' }).fill('bench');
    await expect(page.getByRole('listbox', { name: 'Suggestions' })).toBeVisible();
    await lists.look(page);
    expect(lists.found()).toEqual([]);
});

test('the about page, the guide, the page for no address and the widget’s page write the role on every list they draw without markers', async ({
    page,
}) => {
    const lists = gather();
    for (const path of ['about/', 'customize/', '404.html']) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await lists.look(page);
    }
    await page.goto('widget/');
    await page.getByRole('combobox', { name: 'Search the store' }).fill('boot');
    await expect(page.getByRole('listbox', { name: 'Suggestions' })).toBeVisible();
    await lists.look(page);
    expect(lists.found()).toEqual([]);
});
