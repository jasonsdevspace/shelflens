import { audit, expect, expectActiveOutlined, settle, test } from './support.js';

/*
 * Finding things: a category, every sort, a search that finds nothing and the line that says so, what was searched before, and the named operations the browser may keep.
 */

test('browsing a category sorts by position, and a facet narrows the results in the URL', async ({
    page,
}) => {
    await page.goto('/?category=shoes');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Shoes, \d+ products$/);
    await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveValue('position');

    const brand = page.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first();
    const brandName = await brand.getAttribute('value');
    await brand.check();
    await expect(page).toHaveURL(
        new RegExp(`brand=${encodeURIComponent(brandName ?? '').replace(/%20/g, '\\+')}`)
    );
    await expect(brand).toBeChecked();
    await audit(page);

    await page.goBack();
    await expect(page).toHaveURL(/\?category=shoes$/);
    await expect(brand).not.toBeChecked();
});

test('every sort answers, and the results stay', async ({ page }) => {
    await page.goto('/?q=jacket');
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toContainText('results for "jacket"');
    const sort = page.getByRole('combobox', { name: 'Sort by' });
    const options = await sort
        .locator('option')
        .evaluateAll((all) =>
            all.flatMap((option) => (option instanceof HTMLOptionElement ? [option.value] : []))
        );
    for (const option of options) {
        await sort.selectOption(option);
        await expect(page).toHaveURL(new RegExp(`sort=${option}`));
        await expect(heading).toContainText('results for "jacket"');
        await expect(page.getByRole('alert')).toHaveCount(0);
    }
});

test('nothing matched still shows a page: a shorter phrase with results, or a spelling', async ({
    page,
}) => {
    await page.goto('/?q=zzqx jacket');
    await expect(page.getByRole('heading', { level: 2 })).toHaveText(
        'Showing results for "jacket" instead'
    );
    await expect(
        page.getByRole('list', { name: 'Results for "jacket"' }).getByRole('link').first()
    ).toBeVisible();
    await audit(page);

    await page.goto('/?q=jakkett');
    await page.getByRole('link', { name: 'jacket', exact: true }).click();
    await expect(page).toHaveURL(/\?q=jacket$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "jacket"');
});

test('the line that says what to try is the kit empty state, its words on the heading line', async ({
    page,
}) => {
    for (const width of [320, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/?q=zzqx');
        const line = page.locator('.dk-empty').getByText('Try another spelling');
        await expect(line).toBeVisible();
        const heading = await page.getByRole('heading', { level: 1 }).boundingBox();
        const words = await line.boundingBox();
        if (heading === null || words === null)
            throw new Error('The heading or the line has no box');
        expect(words.x).toBe(heading.x);
        expect(
            await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
        ).toBe(true);
        await audit(page);
    }
});

test('what this browser searched before is offered on the next visit, filtered as you type, and cleared from the box', async ({
    page,
}) => {
    await page.goto('/?q=jacket');
    await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.fill('boot');
    await search.press('Enter');
    await expect(page).toHaveURL(/q=boot/);
    await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');

    await page.goto('/');
    await search.click();
    const recent = page.getByRole('listbox', { name: 'Recent searches' });
    await expect(recent).toBeVisible();
    await expect(recent.getByRole('option')).toHaveText(['boot', 'jacket']);
    await audit(page);
    await search.fill('j');
    await expect(recent.getByRole('option')).toHaveText(['jacket']);
    await search.fill('');
    await page.getByRole('button', { name: 'Clear recent searches' }).click();
    await expect(search).toBeFocused();
    // Said rather than shown: the role leaves out what a screen reader cannot reach, and hidden
    // text has no width, which Playwright counts as not visible.
    await expect(
        page.getByRole('log').filter({ hasText: 'Recent searches cleared' })
    ).toBeAttached();
    await expect(recent).toBeHidden();
    await page.reload();
    await search.click();
    await expect(search).toHaveAttribute('aria-expanded', 'false');
});

test('a suggestion reached by the arrows keeps its highlight when the list opens under a resting pointer', async ({
    page,
}) => {
    await page.addInitScript(() => {
        localStorage.setItem('shelflens.recent', JSON.stringify(['boots']));
    });
    await page.goto('/?q=jacket');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "jacket"');
    const box = page.getByRole('combobox', { name: 'Search the store' });
    const product = page.getByRole('option', { name: /\$/ }).first();
    // Where a product is drawn, found once, and the pointer left there with the list closed.
    await box.fill('boot');
    const place = await product.boundingBox();
    await box.press('Escape');
    await box.fill('');
    await expect(product).toBeHidden();
    await page.mouse.move((place?.x ?? 0) + 40, (place?.y ?? 0) + 20);

    await box.pressSequentially('boot');
    await box.press('ArrowDown');
    await expect(product).toBeVisible();
    await settle(page);
    await expect(page.locator('[role="option"][aria-selected="true"]')).toHaveText('boots');
    await box.press('Enter');
    await expect(page).toHaveURL(/\?q=boots$/);
});

test('answers travel as named operations the browser may keep', async ({ page }) => {
    await page.goto('/?category=shoes');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Shoes, \d+ products$/);
    const answered = page.waitForResponse(
        (response) => response.url().includes('op=') && response.url().includes('v=')
    );
    await page.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first().check();
    const response = await answered;
    expect(response.request().method()).toBe('GET');
    expect(response.headers()['cache-control']).toBe('public, max-age=300');
});

test('marks the suggestion the arrows reach with an outline in the system’s highlight in forced colors', async ({
    page,
}) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/');
    await page.mouse.move(0, 0);
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.fill('boot');
    await expect(page.getByRole('listbox', { name: 'Suggestions' })).toBeVisible();
    await search.press('ArrowDown');
    await expectActiveOutlined(page);
});
