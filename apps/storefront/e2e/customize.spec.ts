import { DESIGNS } from '../src/app/designs.js';
import { audit, expect, type Page, settle, test } from './support.js';

/*
 * The guide on making the store a brand's own: the way past its top and back to the keyboard's
 * place in it, its copy buttons, and what it is without script. Then the line every design but the
 * store's own shows, which leads to it.
 */

const GUIDE = '/customize/';

/** Whether focus is on something after the element given, in the order the page is read. */
const focusFollows = (page: Page, selector: string) =>
    page.locator(selector).evaluate((element) => {
        const active = document.activeElement;
        return (
            active !== null &&
            active !== document.body &&
            (element.compareDocumentPosition(active) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
        );
    });

test('the skip link carries the next Tab to the first link of the guide', async ({ page }) => {
    await page.goto(GUIDE);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('main').getByRole('link').first()).toBeFocused();
});

test('Tab goes on from text pressed down the page, and not from the top', async ({ page }) => {
    await page.goto(GUIDE);
    const text = page.locator('#layout + p');
    await text.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await settle(page);
    await text.click({ position: { x: 4, y: 4 } });
    await page.keyboard.press('Tab');
    expect(await focusFollows(page, '#layout + p')).toBe(true);
});

test('each copy button copies the sample under it', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'only Chromium lets a test read the clipboard');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(GUIDE);
    const samples = await page.locator('pre').allTextContents();
    await expect(page.getByRole('button', { name: /^Copy / })).toHaveCount(samples.length);
    // By class, since a button just pressed is called "Copied" for a moment.
    const buttons = page.locator('.dk-copy');
    for (const [at, sample] of samples.entries()) {
        await buttons.nth(at).click();
        await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(sample);
    }
});

test('marks the section in view in the contents beside the text', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(GUIDE);
    const contents = page.getByRole('navigation', { name: 'On this page' });
    await contents.getByRole('link', { name: 'Product cards' }).click();
    await expect(contents.locator('[aria-current="location"]')).toHaveText('Product cards');
});

test.describe('without script', () => {
    test.use({ javaScriptEnabled: false });

    test('the guide reads whole, with no button that does nothing', async ({ page }) => {
        await page.goto(GUIDE);
        await expect(page.locator('pre').first()).toBeVisible();
        await expect(page.locator('main button:visible')).toHaveCount(0);
        await page.getByRole('link', { name: 'Filters', exact: true }).click();
        await expect(page.getByRole('heading', { name: 'The filters' })).toBeInViewport();
    });
});

for (const colorScheme of ['light', 'dark'] as const) {
    test(`the guide passes axe in the ${colorScheme} theme, on a phone and beside its contents`, async ({
        page,
    }) => {
        await page.emulateMedia({ colorScheme });
        for (const width of [390, 1280]) {
            await page.setViewportSize({ width, height: 800 });
            await page.goto(GUIDE);
            await settle(page);
            await audit(page);
        }
    });
}

/** The designs a visitor can switch to, the store's own first. */
const OTHERS = DESIGNS.slice(1);

for (const { name, path } of OTHERS) {
    test(`${name} says its brand is made up and leads to the guide`, async ({ page }) => {
        for (const search of ['', '?product=SL-00001']) {
            await page.goto(`/${path}${search}`);
            const line = page.getByRole('main').getByText(`${name} is a made-up brand.`);
            await expect(line, search).toBeVisible();
            await expect(line).toHaveText(`${name} is a made-up brand. See how it's built`);
        }
        await page.getByRole('link', { name: "See how it's built" }).click();
        await expect(page).toHaveURL(new RegExp(`${GUIDE}$`));
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Make the store your own');
    });
}

test('a card drawn from the store’s own content keeps its words clear of its square', async ({
    page,
}) => {
    await page.goto('/?q=jacket');
    const list = page.getByRole('list', { name: 'Products' });
    await expect(list.getByRole('listitem').first()).toBeVisible();
    // The class the list wears on a page that draws its own cards, which is all that sets it apart.
    await list.evaluate((element) => {
        element.classList.replace('dk-rows-pictures-beside', 'dk-rows-pictures-flush');
    });
    const covered = await list.evaluate(
        (element) =>
            [...element.querySelectorAll('a')].filter((card) => {
                const square = card.querySelector('.dk-row-picture')?.getBoundingClientRect();
                const words = card.querySelector('.dk-row-text')?.getBoundingClientRect();
                if (!square || !words) throw new Error('expected a square and words in each card');
                return square.bottom > words.top + 1 && square.right > words.left + 1;
            }).length
    );
    expect(covered).toBe(0);
});
