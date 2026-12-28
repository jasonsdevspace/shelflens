import { expect, type Locator, test } from './support.js';

/*
 * The filters keep their places while a shopper chooses among them. Only the counts change, so a
 * second tap already on its way lands on the option it was aimed at.
 */

/** The store's own page and one that arranges its results. */
const LOOKS = [
    { look: 'ShelfLens', at: '/' },
    { look: 'Jasonby', at: '/jasonby/' },
] as const;

/** Each option and group title in the filters, by name, with where it stands and its row's words. */
const read = (filters: Locator) =>
    filters.evaluate((panel) => {
        const top = panel.getBoundingClientRect().top - panel.scrollTop;
        return [...panel.querySelectorAll('.facet-title, .facet-option, .facet-links a')].map(
            (part) => {
                const words = part.textContent;
                return {
                    name: words.replace(/[\d,]+, [\d,]+ results?$/, ''),
                    top: Math.round(part.getBoundingClientRect().top - top),
                    words,
                };
            }
        );
    });
const placesOf = (parts: Awaited<ReturnType<typeof read>>) =>
    parts.map(({ name, top }) => ({ name, top }));

for (const { look, at } of LOOKS)
    test(`ticking a brand and a color moves no option, on ${look} on a phone`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(`${at}?category=clothing`);
        await page.getByRole('button', { name: /^(all )?filters/i }).click();
        const drawer = page.getByRole('dialog', { name: 'Filters' });
        const done = drawer.getByRole('button', { name: /^Show \d+ results?$/ });
        await expect(done).toBeVisible();
        await drawer.getByRole('button', { name: /^Show all \d+ brands$/ }).click();
        await drawer.getByRole('button', { name: /^Show all \d+ sizes$/ }).click();
        const before = await read(drawer);

        for (const [group, choice] of [
            ['Brand', 'Ridgeback'],
            ['Color', 'Black'],
        ] as const) {
            const said = await done.textContent();
            const option = drawer
                .getByRole('group', { name: group })
                .getByRole('checkbox', { name: choice });
            await option.check();
            await expect(done).not.toHaveText(said ?? '');
            const after = await read(drawer);
            expect(placesOf(after)).toEqual(placesOf(before));
            expect(after).not.toEqual(before);
        }

        // What these two leave with nothing stays, says so and is off, and keeps focus.
        const off = drawer.locator('.facet-option [aria-disabled="true"]').first();
        await off.focus();
        const address = page.url();
        await off.press('Space');
        await expect(off).not.toBeChecked();
        await expect(off).toBeFocused();
        await expect(off).toHaveAccessibleName(/, 0 results$/);
        const link = drawer.locator('.facet-links [aria-disabled="true"]').first();
        await expect(link).toHaveAccessibleName(/, 0 results$/);
        await link.focus();
        await link.press('Enter');
        await expect(link).toBeFocused();
        expect(page.url()).toBe(address);

        // Cleared, every option is back as it was, counts and all.
        await drawer.getByRole('button', { name: 'Clear all filters' }).click();
        await expect.poll(() => read(drawer)).toEqual(before);
    });

test('the filters beside the results keep their order through a product and Back', async ({
    page,
}) => {
    await page.goto('/?category=shoes');
    const filters = page.getByRole('form', { name: 'Narrow the results' });
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toHaveText(/^Shoes, /);
    const before = placesOf(await read(filters));
    const said = await heading.textContent();
    await filters.getByRole('checkbox', { name: 'Harbor & Pine' }).check();
    await expect(heading).not.toHaveText(said ?? '');
    expect(placesOf(await read(filters))).toEqual(before);

    await page.getByRole('list', { name: 'Products' }).getByRole('link').first().click();
    await expect(filters).toBeHidden();
    await page.goBack();
    await expect(filters).toBeVisible();
    expect(placesOf(await read(filters))).toEqual(before);
});

test('taking the last filter off by hand moves no brand on a page opened with filters on', async ({
    page,
}) => {
    await page.goto('/?category=shoes&brand=Brightwater&color=Black');
    const brands = page.getByRole('group', { name: 'Brand' });
    const colors = page.getByRole('group', { name: 'Color' });
    const heading = page.getByRole('heading', { level: 1 });
    const order = () => brands.locator('.facet-label').allTextContents();
    await expect(brands).toBeVisible();
    const before = await order();
    for (const option of [
        colors.getByRole('checkbox', { name: 'Black' }),
        brands.getByRole('checkbox', { name: 'Brightwater' }),
    ]) {
        const said = await heading.textContent();
        await option.uncheck();
        await expect(heading).not.toHaveText(said ?? '');
        expect((await order()).slice(0, before.length)).toEqual(before);
    }
    // Cleared by the button, with no finger on the lists, they sort by count again.
    await brands.getByRole('checkbox', { name: 'Brightwater' }).check();
    await page
        .getByRole('button', { name: /^Clear all/ })
        .first()
        .click();
    await expect.poll(order).not.toEqual(before);
});

test('a new search puts its own most common values first', async ({ page }) => {
    const colors = page.getByRole('group', { name: 'Color' });
    const order = () => colors.locator('.facet-label').allTextContents();
    await page.goto('/?q=jacket');
    await expect(colors).toBeVisible();
    const fresh = await order();
    await page.goto('/?category=shoes');
    await expect(colors).toBeVisible();
    expect(await order()).not.toEqual(fresh);
    await page.getByRole('combobox', { name: 'Search the store' }).fill('jacket');
    await page.getByRole('combobox', { name: 'Search the store' }).press('Enter');
    await expect(page).toHaveURL(/q=jacket/);
    await expect.poll(order).toEqual(fresh);
});
