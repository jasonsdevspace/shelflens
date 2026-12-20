import { audit, cards, expect, type Page, setTextSize, settle, test } from './support.js';

/*
 * The results as Jasonby arranges them: every filter in a drawer at every width, the products on
 * the whole width, and one line for Filters, Sort and the chips. What is read is in the order it is
 * seen, a second row of products shows on a laptop, and focus holds its place through a failure, a
 * choice in the drawer and a zoom.
 */

const THREE = '?q=jacket&brand=Northwind&brand=Ridgeback&color=Black';

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const filtersButton = (page: Page) => page.getByRole('button', { name: /^Filters/ });
const drawerOf = (page: Page) => page.getByRole('dialog', { name: 'Filters' });

const open = async (page: Page, search: string, width = 1280, height = 900) => {
    await page.setViewportSize({ width, height });
    await page.goto(`/your-brand/${search}`);
    await expect(cards(page).first()).toBeVisible();
    await settle(page);
};

const openDrawer = async (page: Page) => {
    await filtersButton(page).click();
    await expect(drawerOf(page).getByRole('heading', { name: 'Filters' })).toBeFocused();
    return drawerOf(page);
};

/** Has each request for results fail or wait while the page asks for that, and answers the rest. */
const holdAnswers = (page: Page) =>
    page.addInitScript(() => {
        const answer = window.fetch.bind(window);
        const asked = () => document.documentElement.dataset['answers'] ?? window.location.hash;
        window.fetch = async (input, init) => {
            const url =
                typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            if (!decodeURIComponent(url).includes('"pageSize"')) return answer(input, init);
            while (asked().endsWith('wait')) await new Promise((next) => setTimeout(next, 20));
            return asked().endsWith('fail')
                ? new Response('unavailable', { status: 503 })
                : answer(input, init);
        };
    });
const answers = (page: Page, how: 'wait' | 'fail' | 'come') =>
    page.evaluate((next) => {
        document.documentElement.dataset['answers'] = next;
    }, how);

/** How many products each row has, and how many of the rows are whole on the screen. */
const rows = (page: Page) =>
    cards(page).evaluateAll((items) => {
        const tops = new Map<number, number[]>();
        for (const item of items) {
            const { top, bottom } = item.getBoundingClientRect();
            const row = Math.round(top);
            tops.set(row, [...(tops.get(row) ?? []), bottom]);
        }
        const found = [...tops.values()];
        return {
            across: found[0]?.length,
            whole: found.filter((bottoms) => Math.max(...bottoms) <= window.innerHeight).length,
        };
    });

test('two whole rows of four show on a laptop, with no filter and with one', async ({ page }) => {
    for (const search of ['?q=jacket', '?q=jacket&color=Rust']) {
        await open(page, search);
        const shown = await rows(page);
        expect(shown.across, search).toBe(4);
        expect(shown.whole, search).toBeGreaterThanOrEqual(2);
    }
});

test('two products stand side by side at 320 pixels, and one with text at twice its size', async ({
    page,
}) => {
    await open(page, '?q=jacket', 320);
    expect((await rows(page)).across).toBe(2);
    await setTextSize(page, 2);
    await expect.poll(async () => (await rows(page)).across).toBe(1);
});

test('the results are read in the order they are seen, with the chips and the demo’s buttons in place', async ({
    page,
}) => {
    /** What is read above the first product, and what is seen before the one read before it. */
    const read = () =>
        page.locator('.results-main').evaluate((main) => {
            const found = [
                ...main.querySelectorAll<HTMLElement>('h1, p > a, button, select'),
            ].filter(
                (stop) => !stop.closest('dialog, ul:has([data-sku])') && stop.checkVisibility()
            );
            return found.map((stop, at) => {
                const before = found[at - 1]?.getBoundingClientRect();
                const box = stop.getBoundingClientRect();
                const name =
                    stop.getAttribute('aria-label') ??
                    (stop.matches('select')
                        ? 'Sort by'
                        : stop.innerText.replace(/\s+|×/g, ' ').trim());
                return {
                    name: stop.matches('h1') ? 'heading' : name,
                    follows:
                        !before || box.top >= before.bottom - 1 || box.left >= before.right - 1,
                };
            });
        });
    const start = ['heading', 'See this page as ShelfLens'];
    const chips = [
        'Remove brand Northwind',
        'Remove brand Ridgeback',
        'Remove color Black',
        'Clear all',
    ];
    const editing = ['Explain ranking', 'Rules', 'Edit rules'];
    for (const [width, search, controls] of [
        [1280, THREE, [...chips]],
        [800, `${THREE}&explain=1&rules=1`, [...chips, 'Explain ranking', 'Rules']],
        [390, `${THREE}&explain=1&rules=1`, [...chips, ...editing]],
        [390, '?q=jacket&explain=1&rules=1', editing],
    ] as const) {
        await open(page, search, width);
        const seen = await read();
        const named = seen.map(({ name }) => name);
        const label = `${String(width)} ${search}`;
        expect(named.slice(0, 2), label).toEqual(start);
        expect(named[2], label).toMatch(/^Filters/);
        expect(named.slice(3, 4 + controls.length), label).toEqual(['Sort by', ...controls]);
        expect(
            seen.filter(({ follows }) => !follows),
            label
        ).toEqual([]);
    }
});

test('the brand’s line is at the end of a short heading’s line, and under the start of a long one', async ({
    page,
}) => {
    const line = page.locator('.jasonby-title > .jasonby-line');
    const at = () =>
        line.evaluate((own) => {
            const title = own.parentElement?.getBoundingClientRect();
            const beside = own.previousElementSibling?.getBoundingClientRect();
            const box = own.getBoundingClientRect();
            if (!title || !beside) throw new Error('expected the line beside its heading');
            return {
                under: box.top >= beside.bottom - 1,
                atStart: Math.abs(box.left - beside.left) <= 1,
                atEnd: Math.abs(box.right - title.right) <= 1,
            };
        });
    const long = 'waterproof insulated jacket for long wet winter walks over the hills and back';
    // A short heading leaves room for the line at 1280 in any font, and at 800 only in some, so
    // there the line's place is held to whether it fits.
    for (const [width, words, wraps] of [
        [800, 'boot', undefined],
        [800, long, true],
        [1280, 'boot', false],
        [1280, long, true],
    ] as const) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/your-brand/?q=${encodeURIComponent(words)}`);
        await expect(heading(page)).toContainText(words);
        await settle(page);
        const { under, atStart, atEnd } = await at();
        const label = `${String(width)} ${words}`;
        if (wraps !== undefined) expect(under, label).toBe(wraps);
        expect({ atStart, atEnd }, label).toEqual({ atStart: under, atEnd: !under });
    }
});

test('focus on the brand’s line stays while the results load, are found, fail and are found again', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await holdAnswers(page);
    await page.goto('/your-brand/?q=jacket#wait');
    await expect(page.getByText('Loading products.')).toBeVisible();
    const link = page.getByRole('main').getByRole('link', { name: 'See this page as ShelfLens' });
    await link.focus();
    await answers(page, 'come');
    await expect(cards(page).first()).toBeVisible();
    await settle(page);
    await expect(link).toBeFocused();

    // A search the address brings, as Back does, so no press asks for focus.
    const search = (to: string) =>
        page.evaluate((next) => {
            window.history.pushState(null, '', next);
            window.dispatchEvent(new PopStateEvent('popstate'));
        }, to);
    await answers(page, 'fail');
    await search('/your-brand/?q=jacket&sort=price-desc');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await settle(page);
    await expect(link).toBeFocused();
    await answers(page, 'come');
    await search('/your-brand/?q=jacket&sort=price-asc');
    await expect(cards(page).first()).toBeVisible();
    await settle(page);
    await expect(link).toBeFocused();
});

for (const [look, at] of [
    ['ShelfLens', '/'],
    ['Jasonby', '/your-brand/'],
] as const) {
    test(`after a first failure, Try again alone moves focus as the results load, on ${look}`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 1280, height: 900 });
        await holdAnswers(page);
        const loading = page
            .getByRole('main')
            .locator('section')
            .filter({
                has: page.getByText('Loading products.'),
            });
        const box = page.getByRole('combobox', { name: 'Search the store' });
        const category = page.getByRole('banner').getByRole('link', { name: 'Shoes' });
        const retry = page.getByRole('button', { name: 'Try again' });
        for (const [way, ask, waits, found] of [
            [
                'a new search',
                async () => {
                    await box.fill('boot');
                    await box.press('Enter');
                },
                box,
                box,
            ],
            ['a category', () => category.press('Enter'), category, heading(page)],
            ['Try again', () => retry.press('Enter'), loading.last(), heading(page)],
        ] as const) {
            await page.goto('about:blank');
            await page.goto(`${at}?q=jacket#fail`);
            await expect(retry, way).toBeVisible();
            await answers(page, 'wait');
            await ask();
            await expect(loading.last(), way).toBeVisible();
            await settle(page);
            await expect(waits, way).toBeFocused();
            await answers(page, 'come');
            await expect(cards(page).first(), way).toBeVisible();
            await settle(page);
            await expect(found, way).toBeFocused();
        }
    });
}

test('two filters ticked in one opening are said once, counted on the buttons, and keep focus', async ({
    page,
}) => {
    await open(page, '?category=shoes');
    const drawer = await openDrawer(page);
    const line = drawer.getByRole('log');
    const brands = drawer.getByRole('group', { name: 'Brand' }).getByRole('checkbox');
    await brands.nth(0).focus();
    await page.keyboard.press('Space');
    await brands.nth(1).focus();
    await page.keyboard.press('Space');
    await expect(page).toHaveURL(/brand=.*brand=/);
    await expect(brands.nth(1)).toBeFocused();
    const count = /\d+/.exec((await heading(page).textContent()) ?? '')?.[0] ?? '';
    // Longer than the line waits to settle, so a second saying of it would be there.
    await expect.poll(async () => (await line.textContent()) ?? '').toContain(count);
    await page.waitForTimeout(1500);
    await expect(line.locator('> *')).toHaveCount(1);
    await expect(drawer.getByRole('button', { name: `Show ${count} results` })).toBeVisible();
    await expect(brands.nth(1)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /^Filters ?, 2 on$/ })).toBeFocused();
});

test('a category chosen in the drawer puts focus on the drawer’s heading', async ({ page }) => {
    await open(page, '?category=shoes');
    const drawer = await openDrawer(page);
    await drawer.getByRole('list', { name: 'Categories' }).getByRole('link').first().press('Enter');
    await expect(page).not.toHaveURL(/category=shoes$/);
    await expect(drawer.getByRole('heading', { name: 'Filters' })).toBeFocused();
});

test('the filters’ drawer stays open with focus kept through a zoom in and back', async ({
    page,
}) => {
    for (const search of ['?q=jacket', '?q=jacket&explain=1&rules=1']) {
        await open(page, search);
        const drawer = await openDrawer(page);
        const brand = drawer.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first();
        await brand.focus();
        for (const width of [640, 1280]) {
            await page.setViewportSize({ width, height: 800 });
            await settle(page);
            await expect(drawer, `${search} at ${String(width)}`).toBeVisible();
            await expect(brand, `${search} at ${String(width)}`).toBeFocused();
        }
        await page.keyboard.press('Escape');
        await expect(filtersButton(page)).toBeFocused();
    }
});

for (const colorScheme of ['light', 'dark'] as const) {
    test(`the drawer, nothing found and a failure pass axe, in the ${colorScheme} theme`, async ({
        page,
    }) => {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await open(page, THREE);
        await audit(page);
        await openDrawer(page);
        await audit(page);
        await page.goto('/your-brand/?q=zzzzzz');
        await expect(heading(page)).toContainText('0 results');
        await audit(page);
        await holdAnswers(page);
        await page.goto('about:blank');
        await page.goto('/your-brand/?q=jacket#fail');
        await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
        await audit(page);
    });
}
