import { readFileSync } from 'node:fs';

import type { Locator, Request } from '@playwright/test';

import { audit, expect, type Page, reasonsOf, setTextSize, test } from './support.js';

/*
 * A visitor's own catalog, through the worker registered for try/.
 *
 * The sample file the build writes is loaded as a visitor would load it,
 * by picking it, and searched with everything the demo has: suggestions,
 * a filter, a sort, a second page, a product and explain mode. Every
 * request the page makes is to its own origin, so nothing in the file
 * leaves the browser, and the demo beside it is untouched afterwards.
 */

const SAMPLE = new URL('../dist/try/sample-products.csv', import.meta.url).pathname;

/** Every request a page makes, for checking where they went. */
const recordRequests = (page: Page): Request[] => {
    const requests: Request[] = [];
    page.on('request', (request) => requests.push(request));
    return requests;
};

const loadSample = async (page: Page) => {
    await page.goto('try/');
    await expect(
        page.getByRole('heading', { level: 1, name: 'Search your own products' })
    ).toBeVisible();
    await page.getByLabel('Choose a file').setInputFiles(SAMPLE);
    await expect(
        page.getByRole('heading', { level: 1, name: 'What is in sample-products.csv' })
    ).toBeVisible();
    await page.getByRole('button', { name: 'Search 200 products' }).click();
    await expect(page.getByText('the 200 products you loaded')).toBeVisible();
};

test('keeps the footer’s link to the try page marked as the current page once a catalog loads', async ({
    page,
}) => {
    await loadSample(page);
    await expect(
        page.getByRole('contentinfo').getByRole('link', { name: 'Search your own products' })
    ).toHaveAttribute('aria-current', 'page');
});

test('searches a visitor’s file with everything the demo has, without it leaving the browser', async ({
    page,
}) => {
    const requests = recordRequests(page);
    await page.goto('try/');
    await expect(page.getByText('Nothing is uploaded')).toBeVisible();
    await audit(page);

    await page.getByLabel('Choose a file').setInputFiles(SAMPLE);
    await expect(
        page.getByRole('heading', { level: 1, name: 'What is in sample-products.csv' })
    ).toBeFocused();
    await expect(page.getByText('200 rows and 13 columns.')).toBeVisible();
    await audit(page);
    await page.getByRole('button', { name: 'Search 200 products' }).click();
    await expect(page.getByText('the 200 products you loaded')).toBeVisible();
    // Focus follows the press to the results, rather than dropping to the top of the page.
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.fill('bag');
    await expect(page.getByRole('listbox').getByRole('option').first()).toBeVisible();
    await search.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "bag"');
    await audit(page);

    await page.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first().check();
    await expect(page).toHaveURL(/brand=/);
    await page.getByRole('combobox', { name: 'Sort by' }).selectOption('price-asc');
    await expect(page).toHaveURL(/sort=price-asc/);

    // The store over a visitor's catalog opens on every product, which runs to pages.
    await page.goto('try/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        /^All products, [\d,]+ products$/
    );
    const pages = page.getByRole('navigation', { name: 'Pages' });
    await pages.getByRole('button', { name: 'Page 2', exact: true }).click();
    await expect(page).toHaveURL(/page=2/);

    await page.getByRole('button', { name: 'Explain ranking' }).click();
    await expect(page).toHaveURL(/explain/);
    // The address changes before the products do, so the first one is read once they are in.
    await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');
    const first = page.getByRole('list', { name: 'Products' }).getByRole('link').first();
    const name = (await first.locator('.dk-row-title').textContent()) ?? '';
    await first.click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);

    const file = readFileSync(SAMPLE, 'utf8');
    const origin = new URL(page.url()).origin;
    expect(
        requests.map((request) => new URL(request.url()).origin).filter((at) => at !== origin)
    ).toEqual([]);
    // The file's contents went to this page's own worker and nowhere else: the catalog,
    // and the clicks the store records on its products.
    const carrying = requests.filter((request) => (request.postData() ?? '').includes('SL-00'));
    const paths = carrying.map((request) => new URL(request.url()).pathname);
    expect(paths).toContain('/try/catalog');
    expect(paths.filter((path) => !path.startsWith('/try/'))).toEqual([]);
    expect(file).toContain('SL-00001');
});

test('the demo beside it keeps its own catalog once a visitor’s is loaded', async ({ page }) => {
    await loadSample(page);
    await page.goto('./');
    await page.getByRole('combobox', { name: 'Search the store' }).fill('ridgeback');
    await page.getByRole('combobox', { name: 'Search the store' }).press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "ridgeback"');
    await expect(page.getByText('your own catalog')).toHaveCount(0);
});

test('removes a loaded catalog, and is back where a file is chosen', async ({ page }) => {
    await loadSample(page);
    await page.getByRole('button', { name: 'Remove your products' }).click();
    await expect(
        page.getByRole('heading', { level: 1, name: 'Search your own products' })
    ).toBeVisible();
    await page.reload();
    await expect(
        page.getByRole('heading', { level: 1, name: 'Search your own products' })
    ).toBeVisible();
});

test('removing the products removes the searches made over them, and none made in the store', async ({
    page,
}) => {
    const searchFor = async (tab: Page, phrase: string) => {
        const box = tab.getByRole('combobox', { name: 'Search the store' });
        await box.fill(phrase);
        await box.press('Enter');
        await expect(tab.getByRole('heading', { level: 1 })).toContainText(
            `results for "${phrase}"`
        );
    };
    const kept = (tab: Page, key: string) =>
        tab.evaluate((name) => localStorage.getItem(name), key);

    await page.goto('./');
    await searchFor(page, 'boots');
    await expect.poll(() => kept(page, 'shelflens.recent')).toContain('boots');
    await loadSample(page);
    await searchFor(page, 'bag');
    await expect.poll(() => kept(page, 'shelflens.try.recent')).toContain('bag');

    // Another tab over the same products, which removes them while this one still shows the search.
    const other = await page.context().newPage();
    await other.goto('try/');
    await other.getByRole('button', { name: 'Remove your products' }).click();
    await expect(
        other.getByRole('heading', { level: 1, name: 'Search your own products' })
    ).toBeVisible();
    for (const tab of [page, other]) {
        expect(await kept(tab, 'shelflens.try.recent')).toBeNull();
        expect(await kept(tab, 'shelflens.recent')).toContain('boots');
    }
    // The box in the first tab no longer offers it, and loading products again does not either.
    await page.bringToFront();
    const box = page.getByRole('combobox', { name: 'Search the store' });
    await box.fill('');
    await expect(page.getByRole('option', { name: 'bag' })).toHaveCount(0);
    // A search made there before it hears the products are gone is kept, and goes once it does.
    await searchFor(page, 'bag');
    await expect.poll(() => kept(page, 'shelflens.try.recent')).toContain('bag');
    // Headless Chromium fires no focus when a tab is brought back.
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(
        page.getByRole('heading', { level: 1, name: 'Search your own products' })
    ).toBeVisible();
    expect(await kept(page, 'shelflens.try.recent')).toBeNull();
    await loadSample(other);
    await other.getByRole('combobox', { name: 'Search the store' }).focus();
    await expect(other.getByRole('option', { name: 'bag' })).toHaveCount(0);
});

test('loading other products clears the searches made over the last, and the same file keeps them', async ({
    page,
}) => {
    const kept = (key: string) => page.evaluate((name) => localStorage.getItem(name), key);
    const box = page.getByRole('combobox', { name: 'Search the store' });
    const searched = page.getByRole('option', { name: 'bag', exact: true });
    await page.goto('./');
    await page.evaluate(() => localStorage.setItem('shelflens.recent', '["boots"]'));
    await loadSample(page);
    await box.fill('bag');
    await box.press('Enter');
    await expect.poll(() => kept('shelflens.try.recent')).toContain('bag');

    await page.getByRole('button', { name: 'Choose another file' }).click();
    await page.getByLabel('Choose a file').setInputFiles(SAMPLE);
    await page.getByRole('button', { name: 'Search 200 products' }).click();
    await expect(page.getByText('the 200 products you loaded')).toBeVisible();
    await box.focus();
    await expect(searched).toBeVisible();

    // The first of the sample's products, as a file of their own.
    const few = readFileSync(SAMPLE, 'utf8').split('\n').slice(0, 6).join('\n');
    await page.getByRole('button', { name: 'Choose another file' }).click();
    await page
        .getByLabel('Choose a file')
        .setInputFiles({ name: 'few.csv', mimeType: 'text/csv', buffer: Buffer.from(few) });
    await page.getByRole('button', { name: 'Search 5 products' }).click();
    await expect(page.getByText('the 5 products you loaded')).toBeVisible();
    for (const address of ['try/', 'try/widget/']) {
        await page.goto(address);
        await box.click();
        await expect(box).toBeFocused();
        await expect(page.getByRole('button', { name: 'Clear recent searches' })).toHaveCount(0);
        await expect(searched).toHaveCount(0);
    }
    expect(await kept('shelflens.try.recent')).toBeNull();
    expect(await kept('shelflens.recent')).toBe('["boots"]');
});

test('sends nothing where the worker is gone as a file is searched, and says so', async ({
    page,
    browserName,
}) => {
    test.skip(browserName !== 'chromium', 'only Chromium lets a test take the worker away');
    await page.goto('try/');
    await page.getByLabel('Choose a file').setInputFiles(SAMPLE);
    const search = page.getByRole('button', { name: 'Search 200 products' });
    await expect(search).toBeVisible();

    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.setBypassServiceWorker', { bypass: true });
    const answered: string[] = [];
    page.on('response', (response) => answered.push(response.request().method()));
    const refused = page.waitForEvent('requestfailed', (request) => request.method() === 'PUT');
    await search.click();
    await refused;
    await expect(page.getByRole('alert')).toContainText('The store could not be reached');
    expect(answered).not.toContain('PUT');

    // Nothing is lost by it. The same press works once the worker answers again.
    await session.send('Network.setBypassServiceWorker', { bypass: false });
    await search.click();
    await expect(page.getByText('the 200 products you loaded')).toBeVisible();
});

test("the browser's Back leaves the screen for another file, and after Forward the screen matches the address", async ({
    page,
}) => {
    const box = page.getByRole('combobox', { name: 'Search the store' });
    const loaded = page.getByText('the 200 products you loaded');
    const chooser = page.getByRole('heading', { level: 1, name: 'Search your own products' });
    await loadSample(page);
    for (const phrase of ['bag', 'boots']) {
        await box.fill(phrase);
        await box.press('Enter');
        await expect(page).toHaveURL(new RegExp(`q=${phrase}$`));
    }
    await page.getByRole('button', { name: 'Choose another file' }).click();
    await expect(chooser).toBeVisible();

    await page.goBack();
    await expect(loaded).toBeVisible();
    await expect(page).toHaveURL(/q=boots$/);
    await expect(box).toHaveValue('boots');

    // The step holds the address of the store's first page, so that is what it shows.
    await page.goForward();
    await expect(page).toHaveURL(/try\/$/);
    await expect(loaded).toBeVisible();
    await expect(box).toHaveValue('');

    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(/q=bag$/);
    await expect(box).toHaveValue('bag');
});

test('searches left from products no longer here are gone once the page opens', async ({
    page,
}) => {
    await page.goto('./');
    await page.evaluate(() => {
        for (const key of ['shelflens.try.recent', 'shelflens.recent']) {
            localStorage.setItem(key, '["bag"]');
        }
    });
    await page.goto('try/');
    await expect(
        page.getByRole('heading', { level: 1, name: 'Search your own products' })
    ).toBeVisible();
    const kept = await page.evaluate(() => [
        localStorage.getItem('shelflens.try.recent'),
        localStorage.getItem('shelflens.recent'),
    ]);
    expect(kept).toEqual([null, '["bag"]']);
});

test('takes the sample with one press', async ({ page }) => {
    await page.goto('try/');
    await page.getByRole('button', { name: 'Try it with a sample of 200 products' }).click();
    await expect(
        page.getByRole('heading', { level: 1, name: 'What is in sample-products.csv' })
    ).toBeVisible();
    // The alert for a problem is in the page before it has words, and takes no room while it waits.
    const alert = page.locator('[role="alert"]');
    await expect(alert).toHaveCount(1);
    await expect(alert).toBeEmpty();
    // A box, so it is laid out for a screen reader to read what fills it, and a pixel at most.
    const box = await alert.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.width).toBeLessThanOrEqual(1);
    expect(box?.height).toBeLessThanOrEqual(1);
});

test('puts a wrong guess right before searching, and the store shows what was chosen', async ({
    page,
}) => {
    await page.goto('try/');
    await page.getByLabel('Choose a file').setInputFiles({
        name: 'costs.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(
            'Title,Cost,Retail\nCedar Bench,$40.00,$95.00\nOak Stool,$25.00,$60.00\n'
        ),
    });
    await expect(page.getByLabel('Price', { exact: true })).toHaveValue('Cost');
    // Each guess is a dropdown and each column a checkbox, and both show the pointer.
    const cursor = (locator: Locator) => locator.evaluate((el) => getComputedStyle(el).cursor);
    expect(await cursor(page.getByLabel('Price', { exact: true }))).toBe('pointer');
    expect(await cursor(page.locator('.try-search-only label').first())).toBe('pointer');
    const preview = page.getByRole('list', { name: 'Preview' });
    await expect(preview).toContainText('$40');
    await page.getByLabel('Price', { exact: true }).selectOption('Retail');
    await expect(preview).toContainText('$95');
    await expect(preview).not.toContainText('$40');
    await audit(page);
    await page.getByRole('button', { name: 'Search 2 products' }).click();
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.fill('bench');
    await search.press('Enter');
    await expect(page.getByRole('list', { name: 'Products' })).toContainText('$95');
});

test('a column name longer than the screen stops at the edge of each field that offers it', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('try/');
    const long = 'Warehouse_reference_for_the_supplier_who_sends_this_product_each_season';
    await page.getByLabel('Choose a file').setInputFiles({
        name: 'long.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(`Title,Price,${long}\nCedar Bench,$95.00,A-1\n`),
    });
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Title');
    // Every part offers every column, so each of its fields holds the long name.
    const fields = page.locator('select');
    await expect(fields).toHaveCount(13);
    const past = await fields.evaluateAll((selects: HTMLSelectElement[]) =>
        selects
            .filter((select) => {
                const own = select.getBoundingClientRect();
                const field = select.parentElement?.getBoundingClientRect();
                return !field || own.right > field.right + 0.5 || field.right > window.innerWidth;
            })
            .map((select) => select.labels[0]?.textContent ?? select.id)
    );
    expect(past).toEqual([]);
});

test('at 320 pixels with text at twice its size, the products to check fit the screen', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('try/');
    await setTextSize(page, 2);
    await expect(page.locator('html')).toHaveCSS('font-size', '32px');
    await page.getByLabel('Choose a file').setInputFiles({
        name: 'boots.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(
            'Name,Price,Category,Colors,Product ID\nTrail Boot,$140.00,Footwear > Walking boots,"Navy, Teal, Slate, Rust",TB-1009\nCamp Mug,$12.00,Kitchen,Green,CM-2\nWool Hat,$30.00,Clothing,Oat,WH-3\n'
        ),
    });
    await expect(page.getByRole('list', { name: 'Preview' }).getByRole('listitem')).toHaveCount(3);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

/** Four products of a made-up file, which the demo's catalog does not have, so the store searched can only be the visitor's. */
const BENCHES = {
    name: 'benches.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
        'Title,Price\nCedar Bench,$95.00\nOak Bench,$80.00\nPine Bench,$60.00\nWalnut Bench,$120.00\n'
    ),
};

/** The same benches with one more, a different file, so loading it replaces the products. */
const MORE_BENCHES = {
    ...BENCHES,
    name: 'more-benches.csv',
    buffer: Buffer.from(`${BENCHES.buffer.toString()}Birch Bench,$70.00\n`),
};

const loadBenches = async (page: Page) => {
    await page.goto('try/');
    await page.getByLabel('Choose a file').setInputFiles(BENCHES);
    await page.getByRole('button', { name: 'Search 4 products' }).click();
    await expect(page.getByText('the 4 products you loaded')).toBeVisible();
};

test('keeps the way past the filters out of sight until it takes focus, under the bar about a visitor’s products', async ({
    page,
}) => {
    // The bar about the visitor's products sets the column high on the page, where a link
    // waiting above the column would still be on the page, over the masthead.
    await loadBenches(page);
    await page.goto('try/?q=bench');
    const skip = page.getByRole('link', { name: 'Skip to results' });
    await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');
    const drawnAt = () =>
        skip.evaluate((link) => {
            const box = link.getBoundingClientRect();
            const atCenter = document.elementFromPoint(
                box.x + box.width / 2,
                box.y + box.height / 2
            );
            return atCenter === link || link.contains(atCenter);
        });
    expect(await drawnAt()).toBe(false);
    await page.getByRole('button', { name: 'Choose another file' }).click({ trial: true });
    await skip.focus();
    expect(await drawnAt()).toBe(true);
});

test('a visitor pins their own product, sees why it ranked, keeps it across a visit, and is asked before a new file takes it', async ({
    page,
}) => {
    await loadBenches(page);
    await page.goto('try/?q=bench&explain=1');
    const cards = page.getByRole('list', { name: 'Products' }).getByRole('link');
    const layout = page.locator('.results-layout');
    const order = () =>
        cards.evaluateAll((links) => links.map((link) => link.getAttribute('data-sku')));
    await expect(layout).toHaveAttribute('aria-busy', 'false');
    await expect.poll(order).toHaveLength(4);
    const before = await order();
    const last = before[before.length - 1] ?? '';

    await page.getByRole('button', { name: 'Rules', exact: true }).click();
    const panel = page.getByRole('complementary', { name: 'Rules' });
    await panel.getByRole('button', { name: 'Add a rule' }).click();
    await panel.getByRole('textbox', { name: 'Name', exact: true }).fill('My bench first');
    await panel.getByRole('combobox', { name: 'Product', exact: true }).fill(last);
    await expect(page.getByText('Previewing a draft')).toBeVisible();
    await expect(reasonsOf(page, last)).toContainText('Pinned to the top by rule');
    await audit(page);

    await panel.getByRole('button', { name: 'Save rule' }).click();
    await expect(panel.getByRole('status')).toContainText('Rule saved. The store is now version');
    await expect.poll(async () => (await order())[0]).toBe(last);

    // The visitor's rules are kept by the worker for try/, so they outlive the
    // page, and the demo's store, asked directly, has none of its own edited.
    await page.reload();
    await expect.poll(async () => (await order())[0]).toBe(last);
    await page.goto('./');
    await expect(page.getByRole('combobox', { name: 'Search the store' })).toBeVisible();
    const demoRules = await page.evaluate(async () => {
        const response = await fetch('rules');
        const body: unknown = await response.json();
        return body;
    });
    expect(demoRules).toMatchObject({ edited: false });

    // Another file replaces these products and their rules, so the page asks
    // when it would load one, and keeping them goes back to them.
    await page.goto('try/?q=bench');
    await page.getByRole('button', { name: 'Choose another file' }).click();
    await page.getByLabel('Choose a file').setInputFiles(MORE_BENCHES);
    await page.getByRole('button', { name: 'Search 5 products' }).click();
    await expect(page.getByText(/Searching this file replaces your products/)).toBeVisible();
    await audit(page);
    await page.getByRole('button', { name: 'Keep my products' }).click();
    await expect(page.getByText('the 4 products you loaded')).toBeVisible();
    await expect(page).toHaveURL(/try\/\?q=bench$/);
    await expect.poll(async () => (await order())[0]).toBe(last);

    await page.getByRole('button', { name: 'Choose another file' }).click();
    await page.getByLabel('Choose a file').setInputFiles(MORE_BENCHES);
    await page.getByRole('button', { name: 'Search 5 products' }).click();
    await page.getByRole('button', { name: 'Yes, search this file' }).click();
    await expect(page.getByText('the 5 products you loaded')).toBeVisible();
    await page.goto('try/?q=bench');
    await expect.poll(order).toHaveLength(5);
    expect((await order())[0]).not.toBe(last);
    await expect(
        page.locator('.dk-callout', { hasText: 'Your edited rules are in effect' })
    ).toBeHidden();
});

test('discarding a visitor’s rules gives back the order the engine chose', async ({ page }) => {
    await loadBenches(page);
    await page.goto('try/?q=bench');
    const cards = page.getByRole('list', { name: 'Products' }).getByRole('link');
    const layout = page.locator('.results-layout');
    const order = () =>
        cards.evaluateAll((links) => links.map((link) => link.getAttribute('data-sku')));
    await expect(layout).toHaveAttribute('aria-busy', 'false');
    // Every bench, before anything is read from the order.
    await expect(cards).toHaveCount(4);
    const before = await order();
    const last = before[before.length - 1] ?? '';
    await page.getByRole('button', { name: 'Rules', exact: true }).click();
    const panel = page.getByRole('complementary', { name: 'Rules' });
    await panel.getByRole('button', { name: 'Add a rule' }).click();
    await panel.getByRole('textbox', { name: 'Name', exact: true }).fill('My bench first');
    await panel.getByRole('combobox', { name: 'Product', exact: true }).fill(last);
    await panel.getByRole('button', { name: 'Save rule' }).click();
    await expect(panel.getByRole('status')).toContainText('Rule saved');
    // The rule moved the last bench first, so getting the order back proves something.
    await expect.poll(async () => (await order())[0]).toBe(last);
    const notice = page.locator('.dk-callout', { hasText: 'Your edited rules are in effect' });
    await notice.getByRole('button', { name: 'Discard your rules' }).click();
    await notice.getByRole('button', { name: 'Yes, discard' }).click();
    await expect(notice).toBeHidden();
    await expect.poll(order).toEqual(before);
});

test('a tab whose products were removed in another says so when it is back, rather than failing to search', async ({
    page,
}) => {
    await loadBenches(page);
    const other = await page.context().newPage();
    await other.goto('try/');
    await expect(other.getByText('the 4 products you loaded')).toBeVisible();
    await other.getByRole('button', { name: 'Remove your products' }).click();
    await expect(
        other.getByRole('heading', { level: 1, name: 'Search your own products' })
    ).toBeVisible();
    await page.bringToFront();
    // Headless Chromium fires no focus when a tab is brought back, so the test fires the one a
    // browser does when the visitor returns to it.
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(
        page.getByRole('heading', { level: 1, name: 'Search your own products' })
    ).toBeVisible();
    await expect(
        page.locator('p.dk-muted', {
            hasText: 'Your products were removed from this browser in another tab.',
        })
    ).toBeVisible();
    await audit(page);
});
