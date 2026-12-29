import type { Locator, Page } from '@playwright/test';

import { STOPS } from '../src/tour/stops.js';
import { audit, expect, setTextSize, settle, smallTargets, test } from './support.js';

// The tour's own tests are the first visit the others are not.
test.use({ tourSeen: false });

/*
 * The tour on a first visit: it opens itself, each stop leads somewhere,
 * and once finished it stays closed until asked for.
 */

test('opens on a first visit, walks every stop, and stays closed once finished', async ({
    page,
}) => {
    await page.goto('/');
    const tour = page.getByRole('complementary', { name: 'Tour' });
    await expect(tour).toBeVisible();
    await expect(tour).toContainText('Stop 1 of');
    await audit(page);
    expect(await smallTargets(page, '.tour')).toEqual([]);

    // The cache key stop, the fifth, lands on the product only members may see.
    for (let next = 0; next < 4; next += 1) {
        await tour.getByRole('button', { name: 'Next' }).click();
    }
    await expect(tour).toContainText('The cache that forgets who is asking');
    await tour.getByRole('link', { name: 'Try it' }).click();
    await expect(page).toHaveURL(/product=SL-00008/);
    await expect(page.getByText(/There is no product/)).toBeVisible();
    await page.getByRole('combobox', { name: 'Shopping as' }).selectOption('member');
    // A member is shown the product, marked as theirs alone.
    const main = page.getByRole('main');
    await expect(main.getByText('Members only')).toBeVisible();
    await expect(main.getByText(/There is no product/)).toBeHidden();
    await expect(tour).toBeVisible();

    // Every stop after the fifth is one Next away, and the last says Finish in place of Next.
    for (let next = 5; next < STOPS.length; next += 1) {
        await expect(tour.getByRole('button', { name: 'Finish' })).toHaveCount(0);
        await tour.getByRole('button', { name: 'Next' }).click();
    }
    await expect(tour).toContainText(`Stop ${String(STOPS.length)} of ${String(STOPS.length)}`);
    await expect(tour.getByRole('button', { name: 'Next' })).toHaveCount(0);
    await tour.getByRole('button', { name: 'Finish' }).click();
    await expect(tour).toBeHidden();

    await page.reload();
    await expect(page.getByRole('combobox', { name: 'Search the store' })).toBeVisible();
    await expect(tour).toBeHidden();
    await page.getByRole('button', { name: 'Tour' }).click();
    await expect(tour).toBeVisible();
});

/*
 * What each stop's body says the page shows, seen on the page its "Try it"
 * leads to. Each presses "Try it" itself, and looks in the page's main
 * region, since the tour quotes some of the same words.
 */
type Landing = (page: Page, main: Locator, tryIt: () => Promise<void>) => Promise<void>;
const after =
    (check: (page: Page, main: Locator) => Promise<void>): Landing =>
    async (page, main, tryIt) => {
        await tryIt();
        await check(page, main);
    };
/** The typing stops lead to the empty box, so search first and "Try it" has somewhere to bring the page back from. */
const empty: Landing = async (page, _, tryIt) => {
    const box = page.getByRole('combobox', { name: 'Search the store' });
    await box.fill('boot');
    await box.press('Enter');
    await expect(page).toHaveURL(/q=boot/);
    await tryIt();
    await expect.poll(() => new URL(page.url()).search).toBe('');
    await expect(box).toHaveValue('');
};
const LANDINGS: Readonly<Record<string, Landing>> = {
    stale: empty,
    debounce: empty,
    combobox: empty,
    recent: empty,
    'cache-key': after((_, main) => expect(main.getByText(/There is no product/)).toBeVisible()),
    // The catalog's "Café" is indexed folded, so the typed "cafe" matches it.
    normalization: after(async (_, main) => {
        const card = main
            .getByRole('listitem')
            .filter({ hasText: /Café Racer Jacket/ })
            .first();
        await expect(card.getByText('"cafe" matched "cafe" in the name')).toBeVisible();
    }),
    facets: after((page) => expect(page.getByRole('group', { name: 'Brand' })).toBeVisible()),
    url: after(async (page) => {
        await expect(page.getByRole('checkbox', { name: /^Ridgeback/ })).toBeChecked();
        await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveValue('price-asc');
    }),
    paging: after((_, main) =>
        expect(main.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page')
    ),
    edges: after((_, main) => expect(main.getByText(/past the last page/)).toBeVisible()),
    rules: after(async (_, main) => {
        await expect(main.getByText(/Featured jackets/).first()).toBeVisible();
        await expect(main.getByRole('button', { name: 'Sort by relevance' })).toBeVisible();
    }),
    explain: after((_, main) =>
        expect(main.getByText(/"jackit" is one typo away from "jacket"/).first()).toBeVisible()
    ),
    'rules-editor': after((_, main) =>
        expect(main.getByRole('button', { name: 'Add a rule' })).toBeVisible()
    ),
    // Open a jacket and reload: the next visit counts the open.
    popularity: async (page, main, tryIt) => {
        await tryIt();
        await main.getByRole('list', { name: 'Products' }).getByRole('link').nth(2).click();
        await expect(page).toHaveURL(/product=/);
        await page.goBack();
        await page.reload();
        await expect(page.locator('.results-layout')).toHaveAttribute('aria-busy', 'false');
        await expect(
            main
                .getByRole('list', { name: /^Why this is result \d+$/ })
                .filter({ hasText: 'Opened from the results in 1 earlier visit' })
        ).toHaveCount(1);
    },
    nothing: after((_, main) => expect(main.getByText(/Showing results for/)).toBeVisible()),
    prices: after(async (page, main) => {
        await expect(page.getByRole('combobox', { name: 'Sort by' })).toHaveValue('price-desc');
        await expect(main.getByText(/\$[\d,.]+ to \$[\d,.]+/).first()).toBeVisible();
    }),
    // The walk has opened a jacket by now, so the rail may already say what was viewed with
    // this product. A browser that has viewed nothing gets the category's most rated.
    'cold-start': after(async (page, main) => {
        await expect(page).toHaveURL(/product=SL-00001/);
        await expect(
            main.getByRole('heading', { name: /^(Most rated in |Viewed with this product)/ })
        ).toBeVisible();
        const browser = page.context().browser();
        if (!browser) throw new Error('expected the page to have a browser');
        const fresh = await browser.newContext({ baseURL: new URL('/', page.url()).href });
        try {
            const first = await fresh.newPage();
            await first.goto(new URL(page.url()).search);
            await expect(
                first.getByRole('main').getByRole('heading', { name: /^Most rated in / })
            ).toBeVisible();
        } finally {
            await fresh.close();
        }
    }),
    telemetry: empty,
};

/**
 * Whether focus is on an element `selector` names, and whether that element is under the tour,
 * even in part. Both are read in one go, since a page can swap the focused view for another and
 * leave focus on the body between two separate reads.
 */
const focusUnderTour = (page: Page, selector: string) =>
    page.evaluate((target) => {
        const element = document.activeElement;
        const focused = element?.matches(target) ?? false;
        const box = element?.getBoundingClientRect();
        const tour = document.querySelector('.tour')?.getBoundingClientRect();
        const covered =
            box !== undefined &&
            tour !== undefined &&
            box.right > tour.left &&
            box.left < tour.right &&
            box.bottom > tour.top &&
            box.top < tour.bottom;
        return { focused, covered };
    }, selector);

test('stands the tour off the page in the dark theme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect(page.getByRole('complementary', { name: 'Tour' })).toBeVisible();
    const backgrounds = await page.evaluate(() => {
        // The raised token as a color, drawn on an element of its own.
        const probe = document.body.appendChild(document.createElement('div'));
        probe.style.background = 'var(--dk-raised)';
        const raised = getComputedStyle(probe).backgroundColor;
        probe.remove();
        // What a button is seen on: its own ground, or the first one under it that is drawn.
        const seenOn = (element: Element | null): string => {
            for (let at = element; at; at = at.parentElement) {
                const color = getComputedStyle(at).backgroundColor;
                if (color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') return color;
            }
            return getComputedStyle(document.body).backgroundColor;
        };
        return {
            raised,
            page: getComputedStyle(document.body).backgroundColor,
            tour: getComputedStyle(document.querySelector('.tour') ?? document.body)
                .backgroundColor,
            button: seenOn(document.querySelector('.tour-nav .dk-button:not(.dk-button-accent)')),
        };
    });
    expect(backgrounds.tour).toBe(backgrounds.raised);
    // Its buttons sit on the panel, not in wells of the page's color.
    expect(backgrounds.button).toBe(backgrounds.raised);
    expect(backgrounds.raised).not.toBe(backgrounds.page);
});

// A phone's width without a phone's zooming out, so only the sheet's own layout is measured.
test('fits the bar and every stop across a phone-wide sheet with text at twice its size', async ({
    page,
}) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto('/');
    const tour = page.getByRole('complementary', { name: 'Tour' });
    await expect(tour).toContainText('A tour of what to try');
    // As a visitor's own larger text sets it.
    await setTextSize(page, 2);
    const barSideways = await page.evaluate(() => {
        const bar = document.querySelector('.tour-offer');
        const answers = document.querySelector('.tour-offer-actions')?.getBoundingClientRect();
        return (
            bar === null ||
            answers === undefined ||
            answers.right > bar.getBoundingClientRect().right
        );
    });
    expect(barSideways, 'the bar').toBe(false);
    await tour.getByRole('button', { name: 'Start' }).click();
    await expect(tour).toContainText('Stop 1 of');
    for (let stop = 1; stop <= STOPS.length; stop += 1) {
        await expect(tour).toContainText(`Stop ${String(stop)} of`);
        // The buttons change from stop to stop, so each stop's targets are measured.
        expect(await smallTargets(page, '.tour'), `targets at stop ${String(stop)}`).toEqual([]);
        const sideways = await page.evaluate(() => {
            const sheet = document.querySelector('.tour');
            return sheet !== null && sheet.scrollWidth > sheet.clientWidth;
        });
        expect(sideways, `sideways at stop ${String(stop)}`).toBe(false);
        if (stop < STOPS.length) await tour.getByRole('button', { name: 'Next' }).click();
    }
});

/** Whether the element `selector` names is wholly inside the part of the tour's sheet in view. */
const inSheet = (page: Page, selector: string) =>
    page.evaluate((target) => {
        const sheet = document.querySelector('.tour')?.getBoundingClientRect();
        const box = document.querySelector(target)?.getBoundingClientRect();
        return (
            sheet !== undefined &&
            box !== undefined &&
            box.top >= sheet.top - 1 &&
            box.bottom <= sheet.bottom + 1
        );
    }, selector);

// A 320 by 640 phone at 150% zoom, without a phone's zooming out, where buttons held at the
// foot of the sheet would cover the stop. A tap opens each stop at its title, and a keyboard
// visitor's focus on Next stays in view.
test.describe('on a short screen', () => {
    test.beforeEach(async ({ page }) => {
        await page.setViewportSize({ width: 213, height: 427 });
        await page.goto('/');
        await page
            .getByRole('complementary', { name: 'Tour' })
            .getByRole('button', { name: 'Start' })
            .click();
    });

    test('a tap on Next opens each stop at its title, with the buttons scrolling with it', async ({
        page,
    }) => {
        const tour = page.getByRole('complementary', { name: 'Tour' });
        for (let stop = 1; stop <= STOPS.length; stop += 1) {
            await expect(tour).toContainText(`Stop ${String(stop)} of`);
            expect(await inSheet(page, '.tour-title'), `the title at stop ${String(stop)}`).toBe(
                true
            );
            const pinned = await page.evaluate(
                () =>
                    getComputedStyle(document.querySelector('.tour-nav') ?? document.body).position
            );
            expect(pinned, `the buttons at stop ${String(stop)}`).toBe('static');
            if (stop < STOPS.length) await tour.getByRole('button', { name: 'Next' }).click();
        }
    });

    test('Next pressed from the keyboard stays in view on every stop', async ({ page }) => {
        const tour = page.getByRole('complementary', { name: 'Tour' });
        await tour.getByRole('button', { name: 'Next' }).focus();
        for (let stop = 2; stop <= STOPS.length; stop += 1) {
            await page.keyboard.press('Enter');
            await expect(tour).toContainText(`Stop ${String(stop)} of`);
            expect(
                await inSheet(page, '.tour-steps .dk-button:last-child'),
                `Next at stop ${String(stop)}`
            ).toBe(true);
        }
    });
});

test('keeps Close quiet under the pointer, so Try it stays the strong action', async ({ page }) => {
    await page.goto('/');
    const tour = page.getByRole('complementary', { name: 'Tour' });
    const close = tour.getByRole('button', { name: 'Close' });
    await close.hover();
    // No edge drawn on any side, not one drawn in a clear color, which forced colors would paint.
    const look = await close.evaluate((el) => {
        const style = getComputedStyle(el);
        return {
            edges: (['Top', 'Right', 'Bottom', 'Left'] as const).filter(
                (side) =>
                    style.getPropertyValue(`border-${side.toLowerCase()}-style`) !== 'none' &&
                    style.getPropertyValue(`border-${side.toLowerCase()}-width`) !== '0px'
            ),
            ground: style.backgroundColor,
            shadow: style.boxShadow,
        };
    });
    expect(look).toEqual({ edges: [], ground: 'rgba(0, 0, 0, 0)', shadow: 'none' });
});

/*
 * The Close ends the tour's head row with its × on the content edge, in line with the stop's words
 * below it, and its target reaches into the sheet's padding without leaving the sheet.
 */
for (const width of [1280, 375]) {
    for (const scale of [1, 2]) {
        test(`sets Close's × on the tour's content edge, ${String(width)} wide at ${String(scale)} times the text`, async ({
            page,
        }) => {
            await page.setViewportSize({ width, height: 800 });
            await page.goto('/');
            const tour = page.getByRole('complementary', { name: 'Tour' });
            // A phone offers the tour before it opens a stop.
            if (width < 769) await tour.getByRole('button', { name: 'Start' }).click();
            await expect(tour).toContainText('Stop 1 of');
            await setTextSize(page, scale);
            await settle(page);
            const drawn = await tour.getByRole('button', { name: 'Close' }).evaluate((button) => {
                const sheet = button.closest('.tour');
                const mark = button.querySelector('[aria-hidden="true"]');
                if (!sheet || !mark) throw new Error('no sheet or no mark');
                const box = sheet.getBoundingClientRect();
                const inner = box.left + sheet.clientLeft + sheet.clientWidth;
                const range = document.createRange();
                range.selectNodeContents(mark);
                return {
                    edge: inner - parseFloat(getComputedStyle(sheet).paddingRight),
                    mark: range.getBoundingClientRect().right,
                    inner,
                    target: button.getBoundingClientRect().right,
                };
            });
            expect(
                Math.abs(drawn.edge - drawn.mark),
                'the × on the content edge'
            ).toBeLessThanOrEqual(0.5);
            expect(drawn.target, 'the target inside the sheet').toBeLessThanOrEqual(
                drawn.inner + 0.5
            );
        });
    }
}

test('keeps focus on Previous when it reaches the first stop', async ({ page }) => {
    await page.goto('/');
    const tour = page.getByRole('complementary', { name: 'Tour' });
    await tour.getByRole('button', { name: 'Next' }).click();
    const previous = tour.getByRole('button', { name: 'Previous' });
    await previous.focus();
    await page.keyboard.press('Enter');
    await expect(tour).toContainText('Stop 1 of');
    await expect(previous).toBeFocused();
    await expect(previous).toHaveAttribute('aria-disabled', 'true');
});

test('lands every stop on the page its body describes', async ({ page }) => {
    expect(Object.keys(LANDINGS).sort()).toEqual(
        STOPS.filter((stop) => stop.to !== undefined)
            .map((stop) => stop.id)
            .sort()
    );
    await page.goto('/');
    const tour = page.getByRole('complementary', { name: 'Tour' });
    const main = page.getByRole('main');
    const shown = async () =>
        Number(/Stop (\d+) of/.exec((await tour.textContent()) ?? '')?.[1] ?? 0);
    for (const [index, stop] of STOPS.entries()) {
        // A reload opens the tour at its first stop, so walk back to this one.
        while ((await shown()) < index + 1) {
            await tour.getByRole('button', { name: 'Next' }).click();
        }
        await expect(tour, stop.id).toContainText(`Stop ${String(index + 1)} of`);
        await expect(tour, stop.id).toContainText(stop.title);
        const landing = LANDINGS[stop.id];
        if (landing) {
            const tryIt = async () => {
                await tour.getByRole('link', { name: 'Try it' }).click();
                // The box judged is the one read with focus on the target. A page still loading
                // can replace its focused view and leave focus on the body for a moment, and the
                // body's box always meets the tour.
                let landed = { focused: false, covered: false };
                await expect
                    .poll(async () => {
                        landed = await focusUnderTour(page, stop.focus ?? 'h1');
                        return landed.focused;
                    }, `${stop.id} takes focus`)
                    .toBe(true);
                expect(landed.covered, `${stop.id} is clear of the tour`).toBe(false);
            };
            await test.step(stop.id, () => landing(page, main, tryIt));
        } else {
            await expect(tour.getByRole('link', { name: 'Try it' })).toHaveCount(0);
        }
    }
});

/** The links Tab walks through the cards, and how many presses the walk takes. */
const CARD_LINKS = '[role="list"][aria-label="Products"] > li > a';
const TAB_STEPS = 12;

// Wide enough for the box in the corner and too short for it.
test.describe('on a phone held sideways', () => {
    const UPRIGHT = { width: 390, height: 844 };
    const SIDEWAYS = { width: 844, height: 390 };
    test.use({ viewport: SIDEWAYS, hasTouch: true });

    const start = async (page: Page) => {
        const tour = page.getByRole('complementary', { name: 'Tour' });
        await expect(tour).toContainText('A tour of what to try');
        await expect(tour.getByRole('button', { name: 'Next' })).toHaveCount(0);
        await tour.getByRole('button', { name: 'Start' }).click();
        return tour;
    };

    test('offers the bar, and opens every stop with its buttons in view and the rest in reach', async ({
        page,
    }) => {
        await page.goto('/');
        const tour = await start(page);
        await expect(tour).toHaveCSS('overflow-y', 'auto');
        for (let stop = 1; stop <= STOPS.length; stop += 1) {
            const at = `at stop ${String(stop)}`;
            await expect(tour).toContainText(`Stop ${String(stop)} of`);
            const box = await tour.boundingBox();
            expect(box?.y, `the tour's top ${at}`).toBeGreaterThanOrEqual(0);
            for (const part of ['.tour-head .dk-button', '.tour-title', '.tour-nav']) {
                expect(await inSheet(page, part), `${part} ${at}`).toBe(true);
            }
            const bar = await tour.locator('.tour-progress').boundingBox();
            expect(bar?.height, `the progress bar ${at}`).toBeGreaterThan(0);
            await tour
                .locator('.tour-test')
                .evaluate((last) => last.scrollIntoView({ block: 'end' }));
            expect(await inSheet(page, '.tour-test'), `the last words ${at}`).toBe(true);
            expect(await inSheet(page, '.tour-nav'), `the buttons beside them ${at}`).toBe(true);
            if (stop < STOPS.length) await tour.getByRole('button', { name: 'Next' }).click();
        }
    });

    for (const [name, first] of [
        ['', SIDEWAYS],
        [', once an open tour is turned with the phone', UPRIGHT],
    ] as const) {
        test(`most of a card that takes focus shows above the tour${name}`, async ({ page }) => {
            await page.setViewportSize(first);
            await page.goto('?category=clothing');
            await start(page);
            await page.setViewportSize(SIDEWAYS);
            await page.locator(CARD_LINKS).first().focus();
            for (let step = 0; step < TAB_STEPS; step += 1) {
                await page.keyboard.press('Tab');
                const { onCard, seen } = await page.evaluate((cards) => {
                    const card = document.activeElement?.getBoundingClientRect() ?? new DOMRect();
                    const top = document.querySelector('.tour')?.getBoundingClientRect().top ?? 0;
                    return {
                        onCard: document.activeElement?.matches(cards) ?? false,
                        seen: (Math.min(card.bottom, top) - Math.max(card.top, 0)) / card.height,
                    };
                }, CARD_LINKS);
                expect(onCard, `focus after ${String(step + 1)} presses`).toBe(true);
                expect(seen, `focus after ${String(step + 1)} presses`).toBeGreaterThan(0.75);
            }
        });
    }

    test('the rules beside the results can be reached above the tour', async ({ page }) => {
        await page.goto('?q=jacket&rules=1');
        const tour = await start(page);
        const add = page.getByRole('button', { name: 'Add a rule' });
        await add.scrollIntoViewIfNeeded();
        await add.focus();
        await expect
            .poll(async () => {
                const [button, sheet] = [await add.boundingBox(), await tour.boundingBox()];
                return button && sheet ? sheet.y - (button.y + button.height) : -1;
            })
            .toBeGreaterThanOrEqual(0);

        // The way past the column still shows at its top.
        const column = page.locator('.results-side');
        await column.getByRole('link', { name: 'Skip to results' }).focus();
        const inColumn = await column.evaluate((side) => {
            const link = document.activeElement?.getBoundingClientRect() ?? new DOMRect();
            const { top, bottom } = side.getBoundingClientRect();
            return link.height > 0 && link.top >= top - 1 && link.bottom <= bottom;
        });
        expect(inColumn).toBe(true);

        // A column that grows past the screen leaves the page where it was, since it was not held.
        await expect(column).toHaveClass(/is-pinned/);
        await add.focus();
        await column.evaluate((side) => window.scrollBy(0, side.getBoundingClientRect().top + 60));
        const before = await page.evaluate(() => window.scrollY);
        expect(before).toBeGreaterThan(0);
        // Pressed in place, since Playwright's own press can scroll first.
        await column
            .getByRole('button', { name: 'Show every rule' })
            .evaluate((button) => button instanceof HTMLElement && button.click());
        await expect(column).not.toHaveClass(/is-pinned/);
        await settle(page);
        expect(await page.evaluate(() => window.scrollY)).toBe(before);
    });
});

test('the tour never covers a card that focus reaches', async ({ page }) => {
    await page.goto('?category=clothing');
    await expect(page.getByRole('complementary', { name: 'Tour' })).toBeVisible();
    // Some of the cards Tab reaches start out under the tour, so keeping them clear is the test.
    await expect(page.locator(CARD_LINKS).nth(TAB_STEPS)).toBeVisible();
    const under = await page.evaluate(
        ({ cards, steps }) => {
            const tour = document.querySelector('.tour')?.getBoundingClientRect();
            if (!tour) return 0;
            return [...document.querySelectorAll(cards)].slice(0, steps + 1).filter((card) => {
                const box = card.getBoundingClientRect();
                return (
                    box.right > tour.left &&
                    box.left < tour.right &&
                    box.bottom > tour.top &&
                    box.top < tour.bottom
                );
            }).length;
        },
        { cards: CARD_LINKS, steps: TAB_STEPS }
    );
    expect(under).toBeGreaterThan(0);
    await page.locator(CARD_LINKS).first().focus();
    for (let step = 0; step < TAB_STEPS; step += 1) {
        await page.keyboard.press('Tab');
        const where = await page.evaluate((cards) => {
            const focused = document.activeElement?.getBoundingClientRect();
            const tour = document.querySelector('.tour')?.getBoundingClientRect();
            const overlaps =
                focused !== undefined &&
                tour !== undefined &&
                focused.right > tour.left &&
                focused.left < tour.right &&
                focused.bottom > tour.top &&
                focused.top < tour.bottom;
            return {
                onCard: document.activeElement?.matches(cards) ?? false,
                overlaps,
            };
        }, CARD_LINKS);
        // Still on the cards, and none of it under the tour.
        expect(where.onCard, `focus after ${String(step + 1)} presses`).toBe(true);
        expect(where.overlaps, `focus after ${String(step + 1)} presses`).toBe(false);
    }
});

/*
 * The tour is fixed over the end of the page, where the footer's theme switch is the last control.
 * On a phone it is a bar across the bottom, and on a wide screen at twice the text it reaches the
 * switch.
 */
for (const { name, width, scale } of [
    { name: 'a phone', width: 390, scale: 1 },
    { name: 'a phone at twice the text size', width: 390, scale: 2 },
    { name: 'a wide screen at twice the text size', width: 1280, scale: 2 },
]) {
    test(`never covers the footer's theme switch as focus reaches it on ${name}`, async ({
        page,
    }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto('/');
        const tour = page.getByRole('complementary', { name: 'Tour' });
        await expect(tour).toBeVisible();
        if (scale !== 1) await setTextSize(page, scale);
        await settle(page);
        const footer = page.getByRole('contentinfo');
        await footer.getByRole('link', { name: 'Privacy' }).focus();
        await page.keyboard.press('Tab');
        const chosen = footer.getByRole('radio', { name: 'System' });
        await expect(chosen).toBeFocused();
        await expect
            .poll(() =>
                chosen.evaluate((input) => {
                    const box = (input.closest('label') ?? input).getBoundingClientRect();
                    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
                    const top = document.elementFromPoint(x, y);
                    return top !== null && input.closest('label')?.contains(top) === true;
                })
            )
            .toBe(true);
    });
}

test('starting the tour at the end of the page leaves the page where it was', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const start = page
        .getByRole('complementary', { name: 'Tour' })
        .getByRole('button', { name: 'Start' });
    await expect(start).toBeVisible();
    await settle(page);
    const scrolled = () => page.evaluate(() => Math.round(window.scrollY));
    await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
    });
    const before = await scrolled();
    expect(before).toBeGreaterThan(0);
    await start.click();
    await expect(page.getByRole('complementary', { name: 'Tour' })).toContainText('Stop 1 of');
    await settle(page);
    expect(await scrolled()).toBe(before);
});
