import { STOPS } from '../src/tour/stops.js';
import {
    audit,
    expect,
    expectSaidOnce,
    type Locator,
    openAndListen,
    type Page,
    resultsHeading,
    setTextSize,
    settle,
    test,
} from './support.js';

/*
 * The same storefront on a phone: the facets are a drawer, and the popover
 * takes the width of the screen.
 */

test('the facets open in a drawer, narrow the results, and close back to them', async ({
    page,
}) => {
    await page.goto('/?category=shoes');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Shoes, \d+ products$/);
    await expect(page.getByRole('group', { name: 'Brand' })).toBeHidden();

    const open = page.getByRole('button', { name: /^(all )?filters/i });
    // The heading comes first, then the button, on its own line under it.
    const headingBox = await page.getByRole('heading', { level: 1 }).boundingBox();
    const openBox = await open.boundingBox();
    if (!headingBox || !openBox) throw new Error('expected the heading and the button on screen');
    expect(openBox.y).toBeGreaterThanOrEqual(headingBox.y + headingBox.height);
    await open.click();
    const drawer = page.getByRole('dialog', { name: 'Filters' });
    await expect(drawer).toBeVisible();
    // The kit's panel opens on its title, so a screen reader says its name first.
    await expect(drawer.getByRole('heading', { name: 'Filters' })).toBeFocused();
    // Outside the results, so their dimming while the next answer loads never reaches it.
    expect(await drawer.evaluate((panel) => panel.closest('.results-main'))).toBeNull();

    const brand = drawer.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first();
    await brand.check();
    await expect(page).toHaveURL(/brand=/);
    await expect(drawer.getByRole('button', { name: /Show \d+ results/ })).toBeVisible();
    await audit(page);

    await drawer.getByRole('button', { name: /Show \d+ results/ }).click();
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('button', { name: /^(all )?filters/i })).toBeFocused();
    await expect(page.getByRole('button', { name: /^(all )?filters/i })).toContainText('1');
});

/** The store's own page and one that arranges its results, whose drawers open from the other side. */
const LOOKS = [
    { look: 'ShelfLens', at: '/', scrimAtEnd: true },
    { look: 'Jasonby', at: '/jasonby/', scrimAtEnd: false },
] as const;

/** Opens the filters drawer and waits for it to finish sliding in, as a tap on its scrim asks. */
const openFilters = async (page: Page) => {
    await page.getByRole('button', { name: /^(all )?filters/i }).click();
    const drawer = page.getByRole('dialog', { name: 'Filters' });
    await expect(drawer.getByRole('heading', { name: 'Filters' })).toBeFocused();
    await drawer.evaluate((dialog) =>
        Promise.all(dialog.getAnimations().map((animation) => animation.finished))
    );
    return drawer;
};

/** The drawer's foot, whose height decides how much of the options shows above it. */
const footOf = (drawer: Locator) => drawer.locator('.dk-dialog-actions');

for (const { look, at } of LOOKS)
    for (const width of [320, 390])
        test(`a quick second tap in the drawer lands on the next option, on ${look} at ${width} pixels`, async ({
            page,
        }) => {
            await page.setViewportSize({ width, height: 640 });
            await page.goto(`${at}?category=shoes`);
            const drawer = await openFilters(page);
            const brands = drawer.getByRole('group', { name: 'Brand' }).getByRole('checkbox');
            const foot = footOf(drawer);
            const top = async (part: Locator) => (await part.boundingBox())?.y ?? Number.NaN;

            // The second brand is the last option above the foot, where a foot that grew would land.
            await brands.nth(1).evaluate((option) => {
                const panel = option.closest('dialog');
                const actions = panel?.querySelector('.dk-dialog-actions');
                if (!panel || !actions) throw new Error('expected the drawer around the option');
                panel.scrollTop +=
                    option.getBoundingClientRect().bottom -
                    actions.getBoundingClientRect().top +
                    12;
            });
            const placeOf = async (part: Locator) => {
                const box = await part.boundingBox();
                if (!box) throw new Error('expected it on the screen');
                return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
            };
            const first = await placeOf(brands.first());
            const second = await placeOf(brands.nth(1));
            // Pressed by place and not by name, as a finger already on its way lands, and since a
            // press by name can scroll the drawer first.
            const press = ({ x, y }: typeof first) => page.mouse.click(x, y);
            const before = { option: await top(brands.nth(1)), foot: await top(foot) };
            expect(before.option).toBeLessThan(before.foot);

            await press(first);
            const clear = drawer.getByRole('button', { name: 'Clear all filters' });
            await expect(clear).toBeEnabled();
            expect({ option: await top(brands.nth(1)), foot: await top(foot) }).toEqual(before);
            await press(second);
            await expect(brands.first()).toBeChecked();
            await expect(brands.nth(1)).toBeChecked();

            // Clearing moves nothing either, from part of the way down the options.
            await drawer.evaluate((panel) => panel.scrollBy({ top: 200, behavior: 'instant' }));
            const down = { option: await top(brands.nth(1)), foot: await top(foot) };
            expect(down.option).toBeLessThan(before.option);
            await press(await placeOf(clear));
            await expect(brands.first()).not.toBeChecked();
            await expect(clear).toBeDisabled();
            await expect(clear).toBeFocused();
            expect({ option: await top(brands.nth(1)), foot: await top(foot) }).toEqual(down);
        });

test('the drawer’s foot keeps its height however many results it names', async ({ page }) => {
    // The narrowest phone, where the two buttons are closest to needing a second row.
    await page.setViewportSize({ width: 320, height: 640 });
    const heightWith = async (search: string, words: RegExp) => {
        await page.goto(`/${search}`);
        const drawer = await openFilters(page);
        await expect(drawer.getByRole('button', { name: words })).toBeVisible();
        return (await footOf(drawer).boundingBox())?.height;
    };
    const many = await heightWith('', /^Show [\d,]{3,} results$/);
    expect(many).toBeGreaterThan(0);
    const few = '?category=shoes&brand=Cobble+Lane&color=Olive&rating=4';
    expect(await heightWith(few, /^Show \d results?$/)).toBe(many);
});

for (const { look, at } of LOOKS)
    test(`the drawer’s buttons fit the narrowest phone at twice the text size, on ${look}`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto(`${at}?category=shoes`);
        await setTextSize(page, 2);
        const drawer = await openFilters(page);
        const foot = await footOf(drawer).boundingBox();
        expect(foot).not.toBeNull();
        for (const name of ['Clear all filters', /^Show [\d,]+ results$/]) {
            const button = await drawer.getByRole('button', { name }).boundingBox();
            expect(button?.x).toBeGreaterThanOrEqual(foot?.x ?? Number.NaN);
        }
    });

test('the drawer is modal, and Tab never leaves it for the page behind', async ({ page }) => {
    await page.goto('/?category=shoes');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Shoes, \d+ products$/);
    const drawer = await openFilters(page);
    expect(await drawer.evaluate((dialog) => dialog.matches(':modal'))).toBe(true);
    /*
     * Where focus is: in the drawer, the dialog itself included, since Chrome lets a panel that
     * scrolls take focus, or on the browser's own controls, where the page has no focus at all.
     * Focus left on the page's body while the page has focus is lost, and anything else is the
     * page behind.
     */
    const where = () =>
        page.evaluate(() => {
            const active = document.activeElement;
            if (!document.hasFocus()) return 'browser';
            if (!active || active === document.body) return 'body';
            return active.closest('dialog[open]') ? 'drawer' : 'page';
        });
    const close = drawer.getByRole('button', { name: 'Close' });
    const show = drawer.getByRole('button', { name: /Show \d+ results/ });

    // From the title, Tab goes on to the first control in the drawer.
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();

    // Past the last control, Tab wraps to the first or leaves for the browser's own controls,
    // and the Tab after that comes back into the drawer. Shift+Tab past the first does the same
    // the other way.
    for (const [from, key] of [
        [show, 'Tab'],
        [close, 'Shift+Tab'],
    ] as const) {
        await from.focus();
        const seen: string[] = [];
        for (let step = 0; step < 3; step += 1) {
            await page.keyboard.press(key);
            seen.push(await where());
        }
        expect(seen, key).not.toContain('body');
        expect(seen, key).not.toContain('page');
        expect(seen.at(-1), key).toBe('drawer');
    }

    // Once round everything in the drawer both ways, focus is never lost or on the page behind.
    const stops = await drawer.evaluate(
        (dialog) => dialog.querySelectorAll('a[href], button, input, select').length
    );
    for (const key of ['Tab', 'Shift+Tab']) {
        for (let step = 0; step < stops + 2; step += 1) {
            await page.keyboard.press(key);
            expect(['drawer', 'browser'], `${key} ${String(step + 1)}`).toContain(await where());
        }
    }
    await expect(drawer).toBeVisible();
});

for (const [way, close] of [
    ['Escape', (page: Page) => page.keyboard.press('Escape')],
    [
        'its Close',
        (page: Page) =>
            page
                .getByRole('dialog', { name: 'Filters' })
                .getByRole('button', { name: 'Close' })
                .click(),
    ],
    [
        'its Show results',
        (page: Page) =>
            page
                .getByRole('dialog', { name: 'Filters' })
                .getByRole('button', { name: /Show \d+ results/ })
                .click(),
    ],
    [
        'a tap on the scrim',
        async (page: Page, scrimAtEnd: boolean) => {
            const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
            await page.mouse.click(scrimAtEnd ? width - 10 : 10, height / 2);
        },
    ],
] as const) {
    for (const { look, at, scrimAtEnd } of LOOKS) {
        test(`the drawer closes on ${way} and hands focus back to its button, on ${look}`, async ({
            page,
        }) => {
            await page.goto(`${at}?category=shoes`);
            await expect(page.getByRole('heading', { level: 1 })).toHaveText(
                /^Shoes, \d+ products$/
            );
            const drawer = await openFilters(page);
            await close(page, scrimAtEnd);
            await expect(drawer).toBeHidden();
            await expect(page.getByRole('button', { name: /^(all )?filters/i })).toBeFocused();
        });
    }
}

test('the drawer keeps what it holds until it is out of sight, and when it is opened again first', async ({
    page,
}) => {
    await page.goto('/?category=shoes');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Shoes, \d+ products$/);
    const drawer = await openFilters(page);
    // The motion is held where it starts, so nothing rests on how fast the test runs.
    const closed = () =>
        drawer.evaluate(async (dialog: HTMLDialogElement) => {
            const closing = new Promise((resolve) => {
                dialog.addEventListener('close', resolve, { once: true });
            });
            dialog.close();
            const moving = dialog.getAnimations();
            for (const motion of moving) motion.pause();
            await closing;
            await new Promise((resolve) => setTimeout(resolve, 100));
            return moving.length;
        });
    const letGo = () =>
        drawer.evaluate((dialog) => {
            for (const motion of dialog.getAnimations()) motion.finish();
        });
    const brands = drawer.locator('.drawer-body fieldset');

    expect(await closed(), 'the drawer moves as it closes').toBeGreaterThan(0);
    await expect(brands).not.toHaveCount(0);
    await letGo();
    await expect(brands).toHaveCount(0);

    await openFilters(page);
    await closed();
    await page.getByRole('button', { name: /^(all )?filters/i }).click();
    await letGo();
    await expect(drawer.getByRole('heading', { name: 'Filters' })).toBeFocused();
    await expect(brands).not.toHaveCount(0);
});

test('the popover opens under the box, fits the screen and works from the keyboard', async ({
    page,
}) => {
    await page.goto('/');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.tap();
    await search.fill('boot');
    const listbox = page.getByRole('listbox', { name: 'Suggestions' });
    await expect(listbox).toBeVisible();
    const box = await listbox.boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();
    if (box && viewport) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
        expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
        // The search box shares its row with the brand, but the list takes the screen's width,
        // so a product's name, price and swatch have room.
        const field = await search.boundingBox();
        expect(field?.width ?? 0).toBeLessThan(320);
        expect(box.width).toBeGreaterThan(viewport.width - 40);
        // Under the box, where the list fits, since the box sits at the top of the store.
        expect(box.y).toBeGreaterThanOrEqual((field?.y ?? Infinity) + (field?.height ?? 0));
    }
    await search.press('ArrowDown');
    await search.press('Enter');
    await expect(page).toHaveURL(/\?q=/);
});

/*
 * Most phones draw their keyboard over the page: the window keeps its height, and only the part of
 * it the visitor sees gets shorter. No keyboard opens here, so what the browser reports of that
 * part is made shorter by hand, as the phone would report it.
 */
for (const { look, at } of LOOKS) {
    test(`the suggestions end above a keyboard drawn over the page, on ${look}`, async ({
        page,
    }) => {
        await page.goto(at);
        const search = page.getByRole('combobox', { name: 'Search the store' });
        await search.tap();
        await search.fill('jack');
        await expect(
            page.getByRole('listbox', { name: 'Suggestions' }).getByRole('option').first()
        ).toBeVisible();
        const popover = page.locator('.searchbox-popover');
        const foot = () => popover.evaluate((list) => list.getBoundingClientRect().bottom);
        const tall = await page.evaluate(() => window.innerHeight);
        const seen = Math.round(tall / 2);
        // With no keyboard the list runs on past where one would start.
        await expect.poll(foot).toBeGreaterThan(seen);
        await page.evaluate((height) => {
            Object.defineProperty(VisualViewport.prototype, 'height', { get: () => height });
            window.visualViewport?.dispatchEvent(new Event('resize'));
        }, seen);
        await expect.poll(foot).toBeLessThanOrEqual(seen);
        // On whichever side of the box it opened, it starts on the screen and has room for a
        // suggestion, in a window as tall as it was.
        const drawn = await popover.boundingBox();
        const field = await search.boundingBox();
        expect(drawn?.y).toBeGreaterThanOrEqual(0);
        expect(drawn?.height).toBeGreaterThan(field?.height ?? Infinity);
        expect(await page.evaluate(() => window.innerHeight)).toBe(tall);
    });
}

test('the explainer fits a phone, with its steps stacked and nothing scrolling sideways', async ({
    page,
}) => {
    await page.goto('/about/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('How ShelfLens works');
    const steps = page.locator('.dk-steps > li');
    await expect(steps).toHaveCount(5);
    const first = await steps.nth(0).boundingBox();
    const second = await steps.nth(1).boundingBox();
    expect(second?.y ?? 0).toBeGreaterThan((first?.y ?? 0) + (first?.height ?? 0));
    const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(0);
    await audit(page);
});

test('the recent searches fit the screen and audit clean', async ({ page }) => {
    await page.goto('/?q=jacket');
    await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');
    await page.goto('/');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.tap();
    const recent = page.getByRole('listbox', { name: 'Recent searches' });
    await expect(recent).toBeVisible();
    const box = await page.locator('.searchbox-popover').boundingBox();
    const viewport = page.viewportSize();
    expect(box).not.toBeNull();
    expect(viewport).not.toBeNull();
    if (box && viewport) {
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    }
    await audit(page);
});

test('a rule half typed in the drawer survives the device turning', async ({ page }) => {
    await page.goto('/?q=jacket&explain=1&rules=1');
    await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');
    await page.getByRole('button', { name: 'Edit rules' }).tap();
    const drawer = page.getByRole('dialog', { name: 'Rules' });
    await drawer.getByRole('button', { name: 'Add a rule' }).tap();
    await drawer.getByRole('textbox', { name: 'Name', exact: true }).fill('Last first');
    // Turned sideways, the page is wider than a phone, and the panel is a column.
    await page.setViewportSize({ width: 1024, height: 600 });
    const panel = page.getByRole('complementary', { name: 'Rules' });
    await expect(panel.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(
        'Last first'
    );
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: 'Edit rules' }).tap();
    await expect(drawer.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(
        'Last first'
    );
});

test('Escape closes the drawer after a choice takes away the link that had focus', async ({
    page,
}) => {
    await page.goto('/');
    await page.getByRole('button', { name: /^(all )?filters/i }).click();
    const drawer = page.getByRole('dialog', { name: 'Filters' });
    // A category's link gives way to its children once chosen.
    await drawer.getByRole('group', { name: 'Category' }).getByRole('link').first().click();
    await expect(page).toHaveURL(/category=/);
    await expect(drawer.getByRole('heading', { name: 'Filters' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(page.getByRole('button', { name: /^(all )?filters/i })).toBeFocused();
});

test('on a phone the product name has the width of the page, under its swatch', async ({
    page,
}) => {
    await page.goto('/?product=SL-00145');
    const name = page.getByRole('heading', { level: 1 });
    await expect(name).toBeFocused();
    const swatch = await page.locator('.product-head .swatch').boundingBox();
    const box = await name.boundingBox();
    if (!swatch || !box) throw new Error('expected the swatch and the name');
    expect(box.y).toBeGreaterThanOrEqual(swatch.y + swatch.height);
    expect(await name.evaluate((el) => getComputedStyle(el).fontSize)).toBe('24px');
    // The name wraps once at most.
    const line = Number.parseFloat(await name.evaluate((el) => getComputedStyle(el).lineHeight));
    expect(box.height).toBeLessThanOrEqual(line * 2 + 1);
});

test.describe('on a first visit', () => {
    // The tour offers itself in a short bar over the bottom of the screen, and opens as a sheet on Start.
    test.use({ tourSeen: false });

    /** Tabs through the cards, checking focus stays on them and above whatever the tour draws. */
    const tabClearOfTour = async (page: Page) => {
        const links = page.getByRole('list', { name: 'Products' }).getByRole('link');
        await expect(links.first()).toBeVisible();
        await links.first().focus();
        for (let step = 0; step < 6; step += 1) {
            await page.keyboard.press('Tab');
            const where = await page.evaluate(() => ({
                onCard:
                    document.activeElement?.matches(
                        '[role="list"][aria-label="Products"] > li > a'
                    ) ?? false,
                bottom: document.activeElement?.getBoundingClientRect().bottom ?? Infinity,
                tour: document.querySelector('.tour')?.getBoundingClientRect().top ?? 0,
            }));
            // Still on the cards, and above the tour.
            expect(where.onCard, `focus after ${String(step + 1)} presses`).toBe(true);
            expect(where.bottom, `focus after ${String(step + 1)} presses`).toBeLessThanOrEqual(
                where.tour
            );
        }
    };

    test('offers the tour in a short bar, and opens the sheet on Start', async ({ page }) => {
        await page.goto('/');
        const tour = page.getByRole('complementary', { name: 'Tour' });
        await expect(tour).toContainText('A tour of what to try');
        await expect(tour.getByRole('button', { name: 'Next' })).toHaveCount(0);
        await audit(page);
        await tour.getByRole('button', { name: 'Start' }).click();
        await expect(tour).toContainText('Stop 1 of');
        await expect(tour.getByRole('button', { name: 'Close' })).toBeFocused();
    });

    /** Where the sheet and its buttons are drawn, at the stop the tour is on. */
    const drawn = (page: Page) =>
        page.evaluate(() => {
            const scroller = document.querySelector('.tour');
            const nav = document.querySelector('.tour-nav');
            const step = document.querySelector('.tour-steps .dk-button:last-child');
            const previous = document.querySelector('.tour-steps .dk-button:first-child');
            if (!scroller || !nav || !step || !previous) {
                throw new Error('expected the sheet and its buttons');
            }
            const sheet = scroller.getBoundingClientRect();
            const buttons = nav.getBoundingClientRect();
            return {
                height: Math.round(sheet.height),
                // Half the screen, or 28rem where that is less.
                cap: Math.min(
                    28 * parseFloat(getComputedStyle(document.documentElement).fontSize),
                    innerHeight / 2
                ),
                buttonsFromFoot: Math.round(innerHeight - buttons.top),
                nextRight: Math.round(step.getBoundingClientRect().right),
                previousLeft: Math.round(previous.getBoundingClientRect().left),
                sideways: scroller.scrollWidth > scroller.clientWidth,
                gapUnderButtons: Math.round(sheet.bottom - buttons.bottom),
                scrolled: scroller.scrollTop,
                pinned: getComputedStyle(nav).position === 'sticky',
            };
        });

    /** Starts the tour from the bar, and steps through every stop, measuring each. */
    const walk = async (
        page: Page,
        each: (at: Awaited<ReturnType<typeof drawn>>, stop: number) => void | Promise<void>
    ) => {
        await page.goto('/');
        const tour = page.getByRole('complementary', { name: 'Tour' });
        await tour.getByRole('button', { name: 'Start' }).click();
        for (let stop = 1; stop <= STOPS.length; stop += 1) {
            await expect(tour).toContainText(`Stop ${String(stop)} of`);
            await each(await drawn(page), stop);
            if (stop < STOPS.length) await tour.getByRole('button', { name: 'Next' }).click();
        }
    };

    test('the sheet is as tall as its stop, and its buttons hold their place from stop to stop', async ({
        page,
    }) => {
        const heights = new Set<number>();
        const feet = new Set<number>();
        const rights = new Set<number>();
        const lefts = new Set<number>();
        await walk(page, (at, stop) => {
            heights.add(at.height);
            feet.add(at.buttonsFromFoot);
            rights.add(at.nextRight);
            lefts.add(at.previousLeft);
            expect(at.height, `the sheet at stop ${String(stop)}`).toBeLessThanOrEqual(at.cap + 1);
            expect(at.pinned, `the buttons at stop ${String(stop)}`).toBe(true);
        });
        expect(heights.size, 'the heights the sheet was drawn at').toBeGreaterThan(1);
        expect([...feet], 'where the buttons stand above the foot of the screen').toHaveLength(1);
        expect([...rights], 'where Next, then Finish, ends').toHaveLength(1);
        expect([...lefts], 'where Previous starts').toHaveLength(1);
    });

    test('never shifts a page scrolled to its end as the sheet changes height', async ({
        page,
    }) => {
        await page.goto('/?q=jacket');
        const tour = page.getByRole('complementary', { name: 'Tour' });
        await tour.getByRole('button', { name: 'Start' }).click();
        for (let stop = 1; stop < STOPS.length; stop += 1) {
            await expect(tour).toContainText(`Stop ${String(stop)} of`);
            const end = await page.evaluate(() => {
                window.scrollTo(0, document.documentElement.scrollHeight);
                return window.scrollY;
            });
            await tour.getByRole('button', { name: 'Next' }).click();
            await expect(tour).toContainText(`Stop ${String(stop + 1)} of`);
            expect(await page.evaluate(() => window.scrollY), `after stop ${String(stop)}`).toBe(
                end
            );
        }
    });

    test('on the narrowest phone nothing scrolls sideways or shows under the buttons, and each stop opens at its top', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await walk(page, async (at, stop) => {
            expect(at.sideways, `sideways at stop ${String(stop)}`).toBe(false);
            expect(at.gapUnderButtons, `under the buttons at stop ${String(stop)}`).toBe(0);
            expect(at.scrolled, `scrolled at stop ${String(stop)}`).toBe(0);
            // Scrolled to its end, so the next stop has a place to be carried to.
            await page.evaluate(() => {
                const sheet = document.querySelector('.tour');
                if (sheet) sheet.scrollTop = sheet.scrollHeight;
            });
        });
    });

    test('offers the tour on one row on the narrowest phone', async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto('/');
        const bar = page.getByRole('complementary', { name: 'Tour' });
        await expect(bar).toContainText('A tour of what to try');
        const row = await page.evaluate(() => {
            const text = document.querySelector('.tour-offer-text');
            const answers = [...document.querySelectorAll('.tour-offer-actions .dk-button')];
            if (!text || answers.length !== 2) throw new Error('expected the text and two answers');
            const [start, decline] = answers.map((answer) => answer.getBoundingClientRect());
            return {
                startTop: start?.top,
                declineTop: decline?.top,
                textRight: text.getBoundingClientRect().right,
                startLeft: start?.left ?? 0,
            };
        });
        // Start and Not now on one line, beside the text rather than under it.
        expect(row.startTop).toBe(row.declineTop);
        expect(row.textRight).toBeLessThanOrEqual(row.startLeft);
    });

    test('at twice the text size the page is never zoomed out, and every control of the top bar and the tour can be tapped', async ({
        page,
    }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto('/?q=jacket');
        const tour = page.getByRole('complementary', { name: 'Tour' });
        await expect(tour).toContainText('A tour of what to try');
        // A visitor's own larger text. The setting holds for the page as loaded, and a phone's
        // browser fits the page to the screen again as it reflows, zooming out if it is wider.
        await setTextSize(page, 2);
        await settle(page);
        const zoom = () =>
            page.evaluate(() => ({ scale: window.visualViewport?.scale ?? 1, width: innerWidth }));
        expect(await zoom()).toEqual({ scale: 1, width: 320 });
        // A trial tap checks each is in view and that nothing else takes the tap at its center.
        const tappable = [
            page.getByRole('combobox', { name: 'Shopping as' }),
            page.getByRole('button', { name: 'Tour' }),
            tour.getByRole('button', { name: 'Not now' }),
            tour.getByRole('button', { name: 'Start' }),
        ];
        for (const control of tappable) await control.tap({ trial: true });
        await tour.getByRole('button', { name: 'Start' }).tap();
        await expect(tour).toContainText('Stop 1 of');
        expect(await zoom()).toEqual({ scale: 1, width: 320 });
        await tour.getByRole('button', { name: 'Close' }).tap({ trial: true });
        await tour.getByRole('link', { name: 'Try it' }).tap({ trial: true });
        await tour.getByRole('button', { name: 'Next' }).tap({ trial: true });
        // Previous is off at the first stop, so it is checked for being on screen instead.
        const previous = await tour.getByRole('button', { name: 'Previous' }).boundingBox();
        const sheet = await tour.boundingBox();
        expect(
            previous !== null &&
                sheet !== null &&
                previous.x >= 0 &&
                previous.x + previous.width <= 320 &&
                previous.y >= sheet.y &&
                previous.y + previous.height <= Math.min(640, sheet.y + sheet.height),
            'Previous is wholly on screen and inside the sheet'
        ).toBe(true);
    });

    test('Not now puts the bar away for good', async ({ page }) => {
        await page.goto('/');
        const tour = page.getByRole('complementary', { name: 'Tour' });
        await tour.getByRole('button', { name: 'Not now' }).click();
        await expect(tour).toBeHidden();
        await page.reload();
        await expect(page.getByRole('combobox', { name: 'Search the store' })).toBeVisible();
        await expect(tour).toBeHidden();
    });

    test('neither the bar nor the sheet ever covers a card that focus reaches', async ({
        page,
    }) => {
        await page.goto('?category=clothing');
        const tour = page.getByRole('complementary', { name: 'Tour' });
        await expect(tour).toContainText('A tour of what to try');
        await tabClearOfTour(page);
        await tour.getByRole('button', { name: 'Start' }).click();
        await expect(tour).toContainText('Stop 1 of');
        await tabClearOfTour(page);
    });
});

test('widening the screen with the drawer open puts focus on the results heading', async ({
    page,
}) => {
    await page.goto('/?category=shoes');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Shoes, \d+ products$/);
    const drawer = await openFilters(page);
    await drawer.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first().focus();
    // Turned on its side, a tablet is wide enough for the column, so the drawer goes with all
    // it holds.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole('complementary', { name: 'Filters' })).toBeVisible();
    await expect(drawer).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test('the filters stay open with the editor on as the screen turns, with focus where it was', async ({
    page,
}) => {
    await page.goto('/?q=jacket&explain=1&rules=1');
    await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');
    await page.getByRole('button', { name: 'Edit rules' }).tap();
    const rules = page.getByRole('dialog', { name: 'Rules' });
    await rules.getByRole('button', { name: 'Add a rule' }).tap();
    await rules.getByRole('textbox', { name: 'Name', exact: true }).fill('Last first');
    await page.keyboard.press('Escape');

    const drawer = await openFilters(page);
    const brand = drawer.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first();
    await brand.focus();
    const column = page.locator('aside[aria-label="Rules"]');
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(column.locator('input').first()).toHaveValue('Last first');
    await expect(brand).toBeFocused();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(column).toHaveCount(0);
    await expect(brand).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /^(all )?filters/i })).toBeFocused();
    await page.getByRole('button', { name: 'Edit rules' }).tap();
    await expect(rules.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue(
        'Last first'
    );
});

test('turning Rules on leaves its button where it was, so a second tap turns it off', async ({
    page,
}) => {
    const rules = page.getByRole('button', { name: 'Rules', exact: true });
    for (const width of [320, 390, 768]) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/?q=jacket');
        await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');
        const before = await rules.boundingBox();
        await rules.tap();
        await expect(page.getByRole('button', { name: 'Edit rules' })).toBeVisible();
        expect(await rules.boundingBox(), `${String(width)} pixels`).toEqual(before);
    }
});

test('a drawer that goes while focus waits to leave a link an answer took puts focus on the results heading', async ({
    page,
}) => {
    await page.addInitScript(() => {
        // Once the test holds answers, the answer for a category waits until the test lets it
        // through. Answers asked for before then go straight through.
        const answer = window.fetch.bind(window);
        let gate: Promise<void> | undefined;
        window.addEventListener('hold-answer', () => {
            gate = new Promise<void>((resolve) => {
                window.addEventListener('release-answer', () => resolve(), { once: true });
            });
        });
        window.fetch = async (input, init) => {
            const url =
                typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
            if (gate && decodeURIComponent(url).includes('"attribute":"CATEGORY"')) await gate;
            return answer(input, init);
        };
        // The kit moves focus off a control taken away only after frames, so the frames are held
        // while the screen widens, and the drawer goes before focus has moved.
        const frame = window.requestAnimationFrame.bind(window);
        const cancel = window.cancelAnimationFrame.bind(window);
        let held: Map<number, FrameRequestCallback> | undefined;
        const sent = new Map<number, number>();
        let next = 0;
        window.addEventListener('hold-frames', () => {
            held = new Map();
        });
        window.addEventListener('release-frames', () => {
            const waiting = held ?? new Map<number, FrameRequestCallback>();
            held = undefined;
            for (const [handle, callback] of waiting) sent.set(handle, frame(callback));
        });
        window.requestAnimationFrame = (callback) => {
            if (!held) return frame(callback);
            next -= 1;
            held.set(next, callback);
            return next;
        };
        window.cancelAnimationFrame = (handle) => {
            if (held?.delete(handle)) return;
            cancel(sent.get(handle) ?? handle);
        };
    });
    await page.goto('/');
    await page.getByRole('button', { name: /^(all )?filters/i }).click();
    const drawer = page.getByRole('dialog', { name: 'Filters' });
    const link = drawer.getByRole('group', { name: 'Category' }).getByRole('link').first();
    // The link stays while its answer is held, and keeps focus.
    await page.evaluate(() => window.dispatchEvent(new Event('hold-answer')));
    await link.click();
    await expect(page).toHaveURL(/category=/);
    await expect(link).toBeFocused();
    await page.evaluate(() => window.dispatchEvent(new Event('hold-frames')));
    // The answer takes the link away with focus in it, and the kit waits on a frame to move it.
    const gone = await link.elementHandle();
    await page.evaluate(() => window.dispatchEvent(new Event('release-answer')));
    // Polled on a timer rather than on frames, since the page's frames are held.
    await page.waitForFunction((element) => !element.isConnected, gone, { polling: 50 });
    // Not a behavior under test: with the frames held, focus has not moved yet, which is the
    // moment this test sets up for the drawer to go.
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    // Turned on its side, the phone is wide enough for the column, and the drawer goes before the
    // kit has moved focus.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.getByRole('complementary', { name: 'Filters' })).toBeVisible();
    await expect(drawer).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new Event('release-frames')));
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

for (const { title, opener, path, choose } of [
    {
        title: 'Filters',
        opener: /filters/i,
        path: '?category=shoes',
        choose: (drawer: Locator) =>
            drawer.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first().check(),
    },
    {
        // A rule that pins a product leaves the count as it was, and the results it made are
        // still said.
        title: 'Rules',
        opener: 'Edit rules',
        path: '?q=jacket&explain=1&rules=1',
        choose: async (drawer: Locator, page: Page) => {
            const sku = await page
                .locator('.results-main [data-sku]')
                .last()
                .getAttribute('data-sku');
            await drawer.getByRole('button', { name: 'Add a rule' }).click();
            await drawer.getByRole('combobox', { name: 'Product', exact: true }).fill(sku ?? '');
            await expect(page.getByText('Previewing a draft')).toBeAttached();
        },
    },
] as const) {
    for (const { look, at } of LOOKS) {
        test(`a choice in the ${title} drawer is said inside it, and on the page's line once it closes, on ${look}`, async ({
            page,
        }) => {
            const lines = await openAndListen(page, `${at}${path}`);
            await page.getByRole('button', { name: opener }).click();
            const drawer = page.getByRole('dialog', { name: title });
            await expect(drawer.getByRole('heading', { name: title, exact: true })).toBeFocused();
            // The title is what is read as the drawer opens, so no line speaks over it.
            expect(await lines.sinceLast()).toEqual([]);

            await choose(drawer, page);
            expectSaidOnce(await lines.sinceLast(), 'drawer', await resultsHeading(page));

            await page.keyboard.press('Escape');
            await expect(drawer).toBeHidden();
            expectSaidOnce(await lines.sinceLast(), 'page', await resultsHeading(page));
        });
    }
}

test('a filter changed with the editor open on a wide screen is said in the drawer, over a preview', async ({
    page,
}) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const lines = await openAndListen(page, '/?q=jacket&explain=1&rules=1');
    const sku = await page.locator('.results-main [data-sku]').last().getAttribute('data-sku');
    const editor = page.getByRole('complementary', { name: 'Rules' });
    await editor.getByRole('button', { name: 'Add a rule' }).click();
    await editor.getByRole('combobox', { name: 'Product', exact: true }).fill(sku ?? '');
    await expect(page.getByText('Previewing a draft')).toBeVisible();
    expectSaidOnce(await lines.sinceLast(), 'page', await resultsHeading(page));

    const drawer = await openFilters(page);
    await drawer.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first().check();
    expectSaidOnce(await lines.sinceLast(), 'drawer', await resultsHeading(page));

    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    expectSaidOnce(await lines.sinceLast(), 'page', await resultsHeading(page));
    await expect(editor.getByRole('combobox', { name: 'Product', exact: true })).toHaveValue(
        sku ?? ''
    );
});

test("typing a rule's name in the drawer says nothing of the results, and changing what it does says them", async ({
    page,
}) => {
    const lines = await openAndListen(page, '/?q=jacket&explain=1&rules=1');
    const sku = await page.locator('.results-main [data-sku]').last().getAttribute('data-sku');
    await page.getByRole('button', { name: 'Edit rules' }).tap();
    const drawer = page.getByRole('dialog', { name: 'Rules' });
    await drawer.getByRole('button', { name: 'Add a rule' }).tap();
    await drawer.getByRole('combobox', { name: 'Product', exact: true }).fill(sku ?? '');
    expectSaidOnce(await lines.sinceLast(), 'drawer', await resultsHeading(page));

    const name = drawer.getByRole('textbox', { name: 'Name', exact: true });
    for (const letter of 'Top') {
        await name.press(letter);
        expect(await lines.sinceLast()).toEqual([]);
    }
    await expect(name).toHaveValue('Top');

    // A boost moves the product and finds as many, so the same words are said again.
    await drawer.getByRole('radio', { name: /^Boost/ }).check();
    expectSaidOnce(await lines.sinceLast(), 'drawer', await resultsHeading(page));
});

for (const { look, at } of LOOKS) {
    test(`a drawer opened and closed with nothing chosen says nothing, on ${look}`, async ({
        page,
    }) => {
        const lines = await openAndListen(page, `${at}?category=shoes`);
        const drawer = await openFilters(page);
        await page.keyboard.press('Escape');
        await expect(drawer).toBeHidden();
        expect(await lines.sinceLast()).toEqual([]);
    });
}

for (const { look, at } of LOOKS) {
    test(`going back to the results the drawer opened on is said inside it too, on ${look}`, async ({
        page,
    }) => {
        const lines = await openAndListen(page, `${at}?category=shoes`);
        const before = await resultsHeading(page);
        const drawer = await openFilters(page);
        const brands = drawer.getByRole('group', { name: 'Brand' });
        await brands.getByRole('checkbox').first().check();
        await lines.sinceLast();
        await brands.getByRole('checkbox', { checked: true }).click();
        expectSaidOnce(await lines.sinceLast(), 'drawer', before);
    });
}

test('widening the screen with the drawer open gives the words back to the page', async ({
    page,
}) => {
    const lines = await openAndListen(page, '/?category=shoes');
    const drawer = await openFilters(page);
    await drawer.getByRole('group', { name: 'Brand' }).getByRole('checkbox').first().check();
    expectSaidOnce(await lines.sinceLast(), 'drawer', await resultsHeading(page));

    await page.setViewportSize({ width: 1280, height: 800 });
    const column = page.getByRole('complementary', { name: 'Filters' });
    await expect(column).toBeVisible();
    await expect(drawer).toHaveCount(0);
    await lines.sinceLast();
    await column
        .getByRole('group', { name: 'Brand' })
        .getByRole('checkbox', { checked: true })
        .click();
    expectSaidOnce(await lines.sinceLast(), 'page', await resultsHeading(page));
});
