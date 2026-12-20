import type { Locator } from '@playwright/test';

import { expect, type Page, test } from './support.js';

/*
 * The parts of the store whose look a reader would notice going wrong,
 * each compared with a screenshot taken in Playwright's Linux image, in
 * the light and the dark theme. A part, not the page, so a change to the
 * catalog or the copy elsewhere does not move every picture.
 *
 * Each test is tagged with the screens it is taken on: the store's suggestions
 * and the widget on the desktop, the filters drawer on the phone, and the
 * masthead, the toolbar, the cards, the product, the tour and Jasonby's page,
 * its suggestions among them, on both.
 * Both mastheads and the store's suggestions are taken in forced colors as well.
 *
 * These run only in CI's screenshot job, which sets VISUAL. A run with no
 * picture to compare with fails and keeps what it took, to look at and
 * commit. Taking them again is `npm run screenshots:accept` with the run.
 */

/**
 * The page as it settles: what the test waits for is there, which a page
 * still loading has not drawn, then nothing is busy and the fonts are in.
 */
const settle = async (page: Page, ready: Locator) => {
    await expect(ready).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
};

const resultsFor = (page: Page, phrase: string) =>
    page.getByRole('heading', { level: 1, name: new RegExp(`results? for "${phrase}"`) });

for (const colorScheme of ['light', 'dark'] as const) {
    test.describe(`in the ${colorScheme} theme`, () => {
        test.beforeEach(async ({ page }) => {
            await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        });

        test(
            'the masthead, with the chosen category on its rule',
            { tag: ['@desktop', '@phone'] },
            async ({ page }) => {
                await page.goto('/?category=shoes');
                await settle(page, page.getByRole('heading', { level: 1, name: /^Shoes, / }));
                await expect(page.locator('.masthead')).toHaveScreenshot(
                    `masthead-${colorScheme}.png`
                );
            }
        );

        test('the results toolbar', { tag: ['@desktop', '@phone'] }, async ({ page }) => {
            await page.goto('/?q=jacket');
            await settle(page, resultsFor(page, 'jacket'));
            await expect(page.locator('.results-toolbar')).toHaveScreenshot(
                `toolbar-${colorScheme}.png`
            );
        });

        test(
            'a product, from its name to its sizes and colors',
            { tag: ['@desktop', '@phone'] },
            async ({ page }) => {
                await page.goto('/?product=SL-00241');
                await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
                await settle(page, page.getByRole('table', { name: 'Sizes and colors' }));
                // Soft, so a run that finds the first changed still takes the second.
                await expect
                    .soft(page.locator('.product-head'))
                    .toHaveScreenshot(`product-head-${colorScheme}.png`);
                await expect
                    .soft(page.getByRole('table', { name: 'Sizes and colors' }))
                    .toHaveScreenshot(`variants-${colorScheme}.png`);
            }
        );

        test(
            'the first card in explain mode, and a card with focus',
            { tag: ['@desktop', '@phone'] },
            async ({ page }) => {
                await page.goto('/?q=jacket&explain=1');
                await settle(
                    page,
                    page.getByRole('list', { name: 'Why this is result 1', exact: true })
                );
                const first = page
                    .getByRole('list', { name: 'Products' })
                    .getByRole('listitem')
                    .first();
                // Soft, so a run that finds the first changed still takes the second.
                await expect.soft(first).toHaveScreenshot(`card-explained-${colorScheme}.png`);
                await page.goto('/?q=jacket');
                await settle(page, resultsFor(page, 'jacket'));
                const card = page.getByRole('list', { name: 'Products' }).getByRole('link').first();
                await card.focus();
                // The focus ring is drawn outside the card, so the picture takes in a margin around it.
                const box = await card.boundingBox();
                if (!box) throw new Error('the first card has no box to photograph');
                const margin = 6;
                await expect.soft(page).toHaveScreenshot(`card-focused-${colorScheme}.png`, {
                    clip: {
                        x: box.x - margin,
                        y: box.y - margin,
                        width: box.width + margin * 2,
                        height: box.height + margin * 2,
                    },
                });
            }
        );

        test(
            "Jasonby's masthead, its heading with its line, its controls and its first card",
            { tag: ['@desktop', '@phone'] },
            async ({ page }) => {
                await page.goto('/your-brand/?category=shoes');
                await settle(page, page.getByRole('heading', { level: 1, name: /^Shoes, / }));
                // Soft, so a run that finds the first changed still takes the others.
                for (const [part, name] of [
                    [page.getByRole('banner'), 'masthead'],
                    [page.locator('.jasonby-title'), 'heading'],
                    [page.locator('.jasonby-bar').first(), 'toolbar'],
                    [
                        page.getByRole('list', { name: 'Products' }).getByRole('listitem').first(),
                        'card',
                    ],
                ] as const) {
                    await expect.soft(part).toHaveScreenshot(`jasonby-${name}-${colorScheme}.png`);
                }
            }
        );

        test(
            "a product's colors, name and facts on Jasonby's page",
            { tag: ['@desktop', '@phone'] },
            async ({ page }) => {
                await page.goto('/your-brand/?product=SL-00241');
                await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
                await settle(page, page.getByRole('table', { name: 'Sizes and colors' }));
                await expect(page.locator('.jasonby-view')).toHaveScreenshot(
                    `jasonby-product-head-${colorScheme}.png`
                );
            }
        );

        test('the suggestions', { tag: '@desktop' }, async ({ page }) => {
            await page.goto('/');
            await page.getByRole('combobox', { name: 'Search the store' }).fill('jack');
            const popover = page.locator('.searchbox-popover');
            await settle(page, popover.getByRole('option').first());
            await expect(popover).toHaveScreenshot(`suggestions-${colorScheme}.png`);
        });

        test(
            "the suggestions on Jasonby's page",
            { tag: ['@desktop', '@phone'] },
            async ({ page }) => {
                await page.goto('/your-brand/');
                await page.getByRole('combobox', { name: 'Search the store' }).fill('jack');
                const popover = page.locator('.searchbox-popover');
                await settle(page, popover.getByRole('option').first());
                await expect(popover).toHaveScreenshot(`jasonby-suggestions-${colorScheme}.png`);
            }
        );

        test('the widget on a host page', { tag: '@desktop' }, async ({ page }) => {
            await page.goto('widget/');
            await page.getByRole('combobox', { name: 'Search the store' }).fill('jack');
            await settle(page, page.getByRole('option').first());
            // The page around the box, since its list opens past the box's own edges.
            await expect(page.locator('main')).toHaveScreenshot(`widget-${colorScheme}.png`);
        });

        test.describe('on a first visit', () => {
            test.use({ tourSeen: false });

            test(
                'the tour at its first stop',
                { tag: ['@desktop', '@phone'] },
                async ({ page }) => {
                    await page.goto('/');
                    const tour = page.getByRole('complementary', { name: 'Tour' });
                    // A phone offers the tour in a short bar first, and opens it on Start.
                    const start = tour.getByRole('button', { name: 'Start' });
                    const title = tour.getByRole('heading', { level: 2 });
                    await expect(start.or(title)).toBeVisible();
                    if (await start.isVisible()) await start.click();
                    // A tap leaves the pointer over the sheet, so it is moved off before the picture.
                    await page.mouse.move(0, 0);
                    await settle(page, title);
                    await expect(tour).toHaveScreenshot(`tour-${colorScheme}.png`);
                }
            );
        });

        test('the filters drawer', { tag: '@phone' }, async ({ page }) => {
            await page.goto('/?category=shoes');
            await settle(page, page.getByRole('heading', { level: 1, name: /^Shoes, / }));
            await page.getByRole('button', { name: 'Filters' }).click();
            // The tap leaves the pointer over a row, so it is moved off before the picture.
            await page.mouse.move(0, 0);
            await settle(page, page.getByRole('dialog', { name: 'Filters' }));
            await expect(page.getByRole('dialog', { name: 'Filters' })).toHaveScreenshot(
                `drawer-${colorScheme}.png`
            );
        });
    });
}

/*
 * Forced colors paint every edge in a system color, so the masthead is taken there too: the chosen
 * category in the selection's colors over the rule, and the resting ones on it. The suggestions are
 * taken with the one the arrows reached outlined in the system's highlight.
 */
test.describe('in forced colors', () => {
    test.beforeEach(async ({ page }) => {
        await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' });
    });

    test(
        'the masthead, with the chosen category on its rule',
        { tag: ['@desktop', '@phone'] },
        async ({ page }) => {
            await page.goto('/?category=shoes');
            await settle(page, page.getByRole('heading', { level: 1, name: /^Shoes, / }));
            await expect(page.locator('.masthead')).toHaveScreenshot('masthead-forced.png');
        }
    );

    test("Jasonby's masthead", { tag: ['@desktop', '@phone'] }, async ({ page }) => {
        await page.goto('/your-brand/?category=shoes');
        await settle(page, page.getByRole('heading', { level: 1, name: /^Shoes, / }));
        await expect(page.getByRole('banner')).toHaveScreenshot('jasonby-masthead-forced.png');
    });

    test(
        'the suggestions, with the one the arrows reached',
        { tag: '@desktop' },
        async ({ page }) => {
            await page.goto('/');
            const search = page.getByRole('combobox', { name: 'Search the store' });
            await search.fill('jack');
            const popover = page.locator('.searchbox-popover');
            await settle(page, popover.getByRole('option').first());
            // The pointer is moved off the list, so only the arrows choose the option marked.
            await page.mouse.move(0, 0);
            await search.press('ArrowDown');
            await expect(popover.locator('[aria-selected="true"]')).toHaveCount(1);
            await expect(popover).toHaveScreenshot('suggestions-forced.png');
        }
    );
});
