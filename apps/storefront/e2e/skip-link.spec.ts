import {
    answers,
    audit,
    cards,
    expect,
    holdAnswers,
    type Locator,
    type Page,
    reasonsOf,
    setTextSize,
    settle,
    test,
} from './support.js';

/*
 * "Skip to content", the first stop on both designs and on the page for a visitor's own products:
 * where it leads on the opening page, results, nothing found, a failure and a product, what it
 * leaves alone, and a press before the script runs. Then a press on plain text after it, which Tab goes on from and not from the top.
 */

const DESIGNS = ['/', '/jasonby/'] as const;

const skip = (page: Page) => page.getByRole('link', { name: 'Skip to content' });
const main = (page: Page) => page.getByRole('main');
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

/** Presses Tab, which is expected to land on the first control in the main part. */
const tabsToFirstControl = async (page: Page) => {
    await page.keyboard.press('Tab');
    const first = await main(page).evaluate((part) => {
        const controls = part.querySelectorAll(
            'a[href], button:enabled, input:enabled, select:enabled, [tabindex="0"]'
        );
        const [drawn] = [...controls].filter((control) => control.checkVisibility());
        return drawn !== undefined && drawn === document.activeElement;
    });
    expect(first, 'focus on the first control in the main part').toBe(true);
};

/** The address, and how many steps the history holds. */
const place = (page: Page) =>
    page.evaluate(() => ({ address: window.location.href, steps: window.history.length }));

const useLink = async (page: Page) => {
    await skip(page).focus();
    await page.keyboard.press('Enter');
    await expect(main(page)).toBeFocused();
};

for (const design of DESIGNS) {
    for (const [state, search, fails] of [
        ['the opening page', '', false],
        ['results', '?q=jacket&color=Black', false],
        ['nothing found', '?q=zzqqxx', false],
        ['a failure', '?q=jacket#fail', true],
    ] as const) {
        test(`${design} leads past its top on ${state}, moving nothing and leaving the address`, async ({
            page,
        }) => {
            await holdAnswers(page);
            await page.goto(`${design}${search}`);
            await expect(
                fails
                    ? page.getByRole('button', { name: 'Try again' })
                    : page.locator('[aria-busy="false"]').first()
            ).toBeVisible();
            // Tab reaches Try again once the callout's words are in.
            if (fails) await expect(page.getByRole('alert')).toContainText('could not be loaded');
            const before = await place(page);
            const drawn = () =>
                page.evaluate(() =>
                    ['nav', 'header', 'main'].map((part) => {
                        const { x, y, width } =
                            document.querySelector(part)?.getBoundingClientRect() ?? {};
                        return [x, y, width];
                    })
                );
            const still = await drawn();
            await page.keyboard.press('Tab');
            await expect(skip(page)).toBeFocused();
            await expect(skip(page)).toBeInViewport({ ratio: 1 });
            expect(await drawn()).toEqual(still);
            await page.keyboard.press('Enter');
            await expect(main(page)).toBeFocused();
            expect(await place(page)).toEqual(before);
            await tabsToFirstControl(page);
        });
    }

    test(`${design} leads to a product, and leaves its card, Back and Member as they were`, async ({
        page,
    }) => {
        // A product opened by its address has focus on its name, past the link.
        await page.goto(`${design}?product=SL-00001`);
        await expect(heading(page)).toBeFocused();
        await useLink(page);
        await tabsToFirstControl(page);

        await page.goto(`${design}?q=jacket`);
        const card = cards(page).first().getByRole('link');
        await expect(card).toBeVisible();
        await useLink(page);
        await card.press('Enter');
        await expect(heading(page)).toBeFocused();
        await useLink(page);
        await tabsToFirstControl(page);
        await page.goBack();
        await expect(card).toBeFocused();

        const viewer = page.getByRole('combobox', { name: 'Shopping as' });
        await viewer.selectOption('member');
        await useLink(page);
        await page
            .getByRole('navigation', { name: 'Demo design' })
            .getByRole('link', { name: design === '/' ? 'Jasonby' : 'Default' })
            .click();
        await page.waitForURL((url) => url.pathname !== design);
        await expect(viewer).toHaveValue('member');
    });

    test(`${design} returns to the card on Back with focus still where the link led`, async ({
        page,
    }) => {
        await page.goto(`${design}?q=jacket`);
        const card = cards(page).nth(2).getByRole('link');
        await expect(card).toBeVisible();
        await card.press('Enter');
        await expect(heading(page)).toBeFocused();
        await useLink(page);
        await page.goBack();
        await expect(card).toBeFocused();
        // After a use of the link that Back did not follow, it leaves focus a visitor has moved on.
        await card.press('Enter');
        await expect(heading(page)).toBeFocused();
        await useLink(page);
        const search = page.getByRole('combobox', { name: 'Search the store' });
        await search.focus();
        await page.goBack();
        await expect(cards(page).first()).toBeVisible();
        await expect(search).toBeFocused();
    });

    test(`${design} has the link before its script runs, and keeps the place it led to`, async ({
        page,
    }) => {
        let run = () => {};
        const script = new Promise<void>((resolve) => {
            run = resolve;
        });
        await page.route('**/assets/*.js', async (route) => {
            await script;
            await route.continue();
        });
        await page.goto(`${design}?q=jacket`, { waitUntil: 'commit' });
        await expect(skip(page)).toBeAttached();
        await page.keyboard.press('Tab');
        await expect(skip(page)).toBeFocused();
        // A second page, where the link is pressed before the script runs.
        const early = await page.context().newPage();
        await early.route('**/assets/*.js', async (route) => {
            await script;
            await route.continue();
        });
        await early.goto(`${design}?q=jacket`, { waitUntil: 'commit' });
        await expect(skip(early)).toBeAttached();
        await early.keyboard.press('Tab');
        await early.keyboard.press('Enter');
        run();
        await expect(cards(page).first()).toBeVisible();
        // The script's start leaves focus on the link, and the link still works.
        await expect(skip(page)).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(main(page)).toBeFocused();
        // A press before the script is the browser's own, and the next Tab goes on from there.
        await expect(cards(early).first()).toBeVisible();
        await tabsToFirstControl(early);
    });

    test(`${design} gives Try again focus when a choice fails after the link`, async ({ page }) => {
        await holdAnswers(page);
        await page.goto(`${design}?q=jacket`);
        await expect(cards(page).first()).toBeVisible();
        await useLink(page);
        if (design === '/jasonby/') await page.getByRole('button', { name: /^Brand/ }).click();
        await answers(page, 'fail');
        await page
            .getByRole('group', { name: design === '/' ? 'Brand' : 'Filter by brand' })
            .getByRole('checkbox')
            .first()
            .click();
        await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused();
    });
}

test('the page for a visitor’s own products has the link before a file and after one', async ({
    page,
}) => {
    await page.goto('/try/');
    await expect(heading(page)).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(skip(page)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(main(page)).toBeFocused();
    await tabsToFirstControl(page);
    await page.getByRole('button', { name: 'Try it with a sample of 200 products' }).click();
    await page.getByRole('button', { name: /^Search \d+ products$/ }).click();
    await expect(cards(page).first()).toBeVisible();
    await useLink(page);
    await tabsToFirstControl(page);
});

/** Presses the plain text given, then Tab, which is to land after the text and not before it. */
const tabsOnFrom = async (page: Page, text: Locator) => {
    await text.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await settle(page);
    const top = await page.evaluate(() => window.scrollY);
    expect(top, 'the text is down the page').toBeGreaterThan(0);
    await text.click({ position: { x: 4, y: 4 } });
    await page.keyboard.press('Tab');
    await settle(page);
    const after = await text.evaluate((element) => {
        const active = document.activeElement;
        return (
            active !== null &&
            (element.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
        );
    });
    expect(after, 'focus goes on past the text').toBe(true);
};

for (const [where, address, text] of [
    ['a product', '/?product=SL-00001', (page: Page) => page.locator('#rail-heading')],
    [
        'a Jasonby product',
        '/jasonby/?product=SL-00001',
        (page: Page) => page.locator('#rail-heading'),
    ],
    [
        'a Jasonby card',
        '/jasonby/?q=jacket&explain=1',
        async (page: Page) =>
            reasonsOf(
                page,
                (await cards(page).nth(9).getByRole('link').getAttribute('data-sku')) ?? ''
            )
                .getByRole('listitem')
                .first(),
    ],
] as const) {
    test(`Tab goes on from plain text pressed in ${where}, after the link too`, async ({
        page,
    }) => {
        await page.setViewportSize({ width: 1280, height: 600 });
        await page.goto(address);
        await expect(page.locator('main a[data-sku]').first()).toBeVisible();
        await tabsOnFrom(page, await text(page));
        // The link to the nearest part, which is the products on a page with a row of filters.
        const past = page.getByRole('link', { name: /^Skip to/ }).last();
        await past.focus();
        await page.keyboard.press('Enter');
        await tabsOnFrom(page, await text(page));
    });
}

for (const design of DESIGNS) {
    for (const { name, width, media, scale } of [
        { name: 'the light theme', width: 390, media: { colorScheme: 'light' }, scale: 1 },
        { name: 'the dark theme', width: 390, media: { colorScheme: 'dark' }, scale: 1 },
        { name: 'forced colors', width: 390, media: { forcedColors: 'active' }, scale: 1 },
        { name: 'text at twice its size', width: 320, media: {}, scale: 2 },
    ] as const) {
        test(`${design} passes axe and fits the screen with the link showing, in ${name}`, async ({
            page,
        }) => {
            await page.emulateMedia(media);
            await page.setViewportSize({ width, height: 800 });
            await page.goto(`${design}?q=jacket`);
            await expect(cards(page).first()).toBeVisible();
            await setTextSize(page, scale);
            await settle(page);
            await page.keyboard.press('Tab');
            await expect(skip(page)).toBeInViewport({ ratio: 1 });
            expect(
                await page.evaluate(() => document.documentElement.scrollWidth)
            ).toBeLessThanOrEqual(width);
            await audit(page);
        });
    }
}
