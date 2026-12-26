import { audit, expect, type Page, settle, test } from './support.js';

/*
 * The not-found page. GitHub Pages serves the build's 404.html, with a status of 404, for any
 * address the site has no page at, however deep, so each address here is answered the same way.
 */

const FILE = 'apps/storefront/dist/404.html';

/** The one way on that leaves the site, answered here so that no test calls the live site. */
const PROJECTS = 'https://jasonsdevspace.com/projects/';

/** Answers every address under a folder that is not there as GitHub Pages does. */
const answerUnknown = (page: Page) =>
    page.route(/\/(?:jasonby\/)?no-such-page\//, (route) =>
        route.fulfill({ status: 404, contentType: 'text/html; charset=utf-8', path: FILE })
    );

const answerProjects = (page: Page) =>
    page.route(PROJECTS, (route) =>
        route.fulfill({ contentType: 'text/html', body: '<h1>Projects</h1>' })
    );

const heading = (page: Page) => page.getByRole('heading', { level: 1 });

for (const address of ['/no-such-page/', '/no-such-page/a/b/c', '/jasonby/no-such-page/']) {
    test(`${address} says the page is not found, and each way on from it opens its page`, async ({
        page,
        baseURL,
    }) => {
        const asked: string[] = [];
        page.on('request', (request) => asked.push(`${request.resourceType()} ${request.url()}`));
        await answerUnknown(page);
        await answerProjects(page);
        const answer = await page.goto(address);
        expect(answer?.status()).toBe(404);
        await expect(heading(page)).toHaveText('Page not found');
        await expect(page).toHaveTitle('Page not found, ShelfLens');
        await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
        // The store's sheet has loaded, since the strip is drawn as a bar with a rule under it.
        await expect(page.locator('.dk-strip')).toHaveCSS('border-bottom-style', 'solid');
        // Its script attaches the theme switch, and sends nothing, since the address was typed.
        await expect(page.getByRole('radiogroup', { name: 'Theme' })).toBeVisible();
        expect(asked.filter((request) => /^(?:fetch|xhr|ping)/.test(request))).toEqual([]);

        const ways = page.getByRole('main').getByRole('link');
        await expect(ways).toHaveText([
            'Open the demo',
            'How it works',
            'Make the store your own',
            'Search your own products',
            'More projects by Jason Poteet',
        ]);
        const hrefs = await ways.evaluateAll((links) =>
            links.map((link) => (link instanceof HTMLAnchorElement ? link.href : ''))
        );
        const site = new URL(baseURL ?? '').origin;
        expect(hrefs).toEqual([
            `${site}/`,
            `${site}/about/`,
            `${site}/customize/`,
            `${site}/try/`,
            PROJECTS,
        ]);
        for (const [at, href] of hrefs.entries()) {
            await page.goto(address);
            await ways.nth(at).click();
            await expect(page).toHaveURL(href);
            await expect(heading(page)).toBeVisible();
            // The page gone to is told the site it came from and never the address typed.
            expect(await page.evaluate(() => document.referrer)).toBe(`${site}/`);
        }
    });
}

/**
 * Plausible's tracker counts nothing on localhost or under an automated browser, so the built site
 * is answered here under a made-up address, by a browser that does not say it is automated.
 */
test('counts no visit where the page on privacy is counted', async ({ page, request, baseURL }) => {
    const site = 'https://shelflens.example';
    await page.addInitScript(() =>
        Object.defineProperty(navigator, 'webdriver', { get: () => false })
    );
    const counted: string[] = [];
    await page.route('https://plausible.io/**', (route) => {
        counted.push(route.request().postData() ?? '');
        return route.fulfill({ status: 202, body: 'ok' });
    });
    await page.route(`${site}/**`, async (route) => {
        const { pathname } = new URL(route.request().url());
        if (pathname.startsWith('/no-such-page/')) {
            return route.fulfill({
                status: 404,
                contentType: 'text/html; charset=utf-8',
                path: FILE,
            });
        }
        return route.fulfill({ response: await request.get(new URL(pathname, baseURL).href) });
    });

    await page.goto(`${site}/no-such-page/typed`);
    await expect(page.getByRole('radiogroup', { name: 'Theme' })).toBeVisible();
    await page.goto(`${site}/privacy/`);
    // The count of the page on privacy arrives, so the counter runs here, and it is the only one.
    await expect.poll(() => counted.length).toBeGreaterThan(0);
    expect(counted.filter((sent) => !sent.includes('/privacy/'))).toEqual([]);
});

test('the skip link carries the next Tab past the top to the first way on', async ({ page }) => {
    await answerUnknown(page);
    await page.goto('/no-such-page/');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Open the demo' })).toBeFocused();
});

for (const colorScheme of ['light', 'dark'] as const) {
    test(`passes axe in the ${colorScheme} theme on a phone and a wide screen`, async ({
        page,
    }) => {
        await page.emulateMedia({ colorScheme });
        await answerUnknown(page);
        for (const width of [390, 1280]) {
            await page.setViewportSize({ width, height: 800 });
            await page.goto('/no-such-page/');
            await audit(page);
        }
    });
}

/**
 * The lowest contrast between a shape and any color that lies under at least a tenth of it, from a
 * picture with the shape and one without. A color's contrast is the highest of its pixels, since
 * those on the shape's edges are blended. It runs in the page, so it uses nothing from outside
 * itself.
 */
const lowestContrast = async (pictures: readonly [string, string]): Promise<number> => {
    const pixelsOf = async (png: string) => {
        const image = new Image();
        image.src = `data:image/png;base64,${png}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const drawn = canvas.getContext('2d');
        if (!drawn) throw new Error('no canvas to read the picture from');
        drawn.drawImage(image, 0, 0);
        const { data } = drawn.getImageData(0, 0, image.width, image.height);
        return Array.from({ length: data.length / 4 }, (_, at) => [
            ...data.slice(at * 4, at * 4 + 3),
        ]);
    };
    const luminance = (pixel: readonly number[]) => {
        const [r = 0, g = 0, b = 0] = pixel.map((part) => {
            const c = part / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [shown, hidden] = [await pixelsOf(pictures[0]), await pixelsOf(pictures[1])];
    const under = new Map<string, number[]>();
    for (const [at, before] of hidden.entries()) {
        const after = shown[at] ?? before;
        if (String(after) === String(before)) continue;
        const [low = 0, high = 0] = [luminance(after), luminance(before)].sort((a, b) => a - b);
        const color = String(before);
        const ratios = under.get(color) ?? [];
        ratios.push((high + 0.05) / (low + 0.05));
        under.set(color, ratios);
    }
    const colors = [...under.values()];
    const covered = colors.reduce((sum, { length }) => sum + length, 0);
    // A shape that changes no pixel is not seen at all.
    if (covered === 0) return 1;
    return Math.min(
        ...colors
            .filter(({ length }) => length >= covered / 10)
            .map((found) => found.reduce((highest, ratio) => Math.max(highest, ratio), 1))
    );
};

/**
 * Whether the heading, the lead and each button come before the drawing in the source, and whether
 * each stands above it or beside it on the screen.
 */
const heroLayout = (page: Page) =>
    page.getByRole('main').evaluate((main) => {
        const drawing = main.querySelector('svg[role="img"]');
        const words = ['h1', '.dk-lead', '.dk-actions a:first-child', '.dk-actions a:last-child'];
        if (!drawing) throw new Error('expected a drawing in the main part');
        const drawn = drawing.getBoundingClientRect();
        return words.map((selector) => {
            const part = main.querySelector(selector);
            if (!part) throw new Error(`expected ${selector} in the main part`);
            const box = part.getBoundingClientRect();
            const follows = part.compareDocumentPosition(drawing);
            return {
                part: selector,
                readFirst: Boolean(follows & Node.DOCUMENT_POSITION_FOLLOWING),
                above: box.bottom <= drawn.top,
                beside: box.right <= drawn.left,
            };
        });
    });

test('the heading and the first button are in sight on a phone without a scroll', async ({
    page,
}) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await answerUnknown(page);
    await page.goto('/no-such-page/');
    await expect(heading(page)).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('link', { name: 'Open the demo' })).toBeInViewport({ ratio: 1 });
});

test('the words and both buttons come before the drawing, over it until they stand beside it', async ({
    page,
}) => {
    await answerUnknown(page);
    await page.goto('/no-such-page/');
    // The two stand side by side from 48rem.
    for (const [width, where] of [
        [320, 'above'],
        [390, 'above'],
        [767, 'above'],
        [768, 'beside'],
        [1280, 'beside'],
    ] as const) {
        await page.setViewportSize({ width, height: 800 });
        await settle(page);
        const misplaced = (await heroLayout(page)).filter(
            (part) => !part.readFirst || !part[where]
        );
        expect(misplaced, `parts not ${where} the drawing at ${String(width)}`).toEqual([]);
    }
});

test('the drawing says what it shows, over its caption', async ({ page }) => {
    await answerUnknown(page);
    await page.goto('/no-such-page/');
    const figure = page.getByRole('main').getByRole('figure');
    await expect(
        figure.getByRole('img', {
            name: 'Two shelves of boxes with one space empty, marked by a dashed outline, and a magnifying glass over it.',
        })
    ).toBeVisible();
    await expect(figure.getByText('This spot on the shelf is empty.')).toBeVisible();
});

/**
 * How far each shape of the drawing stands out from what is under it, read from the pixels with the
 * shape and without it. Where it lies over more than one color, such as the glass's handle over
 * the shelf and the ground, the lowest contrast counts, leaving out a color that lies under less
 * than a tenth of the shape. A shape with an edge is judged by the edge alone, since a fill in a
 * tint or in the page's own ground is not what shows it.
 */
const shapeContrasts = async (page: Page): Promise<number[]> => {
    const drawing = page.getByRole('main').getByRole('img');
    const picture = async () => (await drawing.screenshot()).toString('base64');
    const contrasts: number[] = [];
    for (const shape of await drawing.locator('path, circle').all()) {
        await shape.evaluate((element: SVGElement) => {
            if (getComputedStyle(element).stroke !== 'none') element.style.fill = 'none';
        });
        const shown = await picture();
        await shape.evaluate((element: SVGElement) => {
            element.style.visibility = 'hidden';
        });
        const hidden = await picture();
        await shape.evaluate((element: SVGElement) => {
            element.style.visibility = '';
            element.style.fill = '';
        });
        contrasts.push(await page.evaluate(lowestContrast, [shown, hidden] as const));
    }
    return contrasts;
};

/*
 * In forced colors the page's ground is the system's, whichever theme is saved. The browser draws
 * it white or black here, by the color scheme it is given, so each theme is drawn over both.
 */
for (const saved of ['light', 'dark'] as const) {
    test(`every shape of the drawing stands out with the ${saved} theme saved, in forced colors too`, async ({
        page,
    }) => {
        await page.addInitScript((theme) => localStorage.setItem('theme', theme), saved);
        await answerUnknown(page);
        for (const media of [
            { colorScheme: saved, forcedColors: 'none' },
            { colorScheme: 'light', forcedColors: 'active' },
            { colorScheme: 'dark', forcedColors: 'active' },
        ] as const) {
            await page.emulateMedia(media);
            await page.goto('/no-such-page/');
            await expect(page.locator('html')).toHaveAttribute('data-theme', saved);
            const contrasts = await shapeContrasts(page);
            const at = `${JSON.stringify(media)}: ${contrasts.map((ratio) => ratio.toFixed(2)).join(', ')}`;
            expect(contrasts.length, at).toBeGreaterThan(0);
            expect(Math.min(...contrasts), at).toBeGreaterThanOrEqual(3);
        }
    });
}
