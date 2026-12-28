import type { BrowserContext } from '@playwright/test';

import { sampleCsv } from '../src/try/sample.js';
import { expect, type Page, test } from './support.js';

/*
 * The worker taking charge of a page it did not load, and a new build of it taking over a page
 * the last build answers, for a guest and for a member.
 */

/**
 * A test's routes do not reach the fetch of a worker's script, so the next build is the same script
 * at another address, which the browser installs as a new worker for the scope.
 */
const nextWorker = (page: Page, script = '/sw.js?build=next', scope = '/') =>
    page.evaluate(
        async ([address, under]) => {
            await navigator.serviceWorker.register(address, { type: 'module', scope: under });
        },
        [script, scope] as const
    );

/** Marks the page once a new worker has taken it over. The mark goes if the page loads again. */
const watchTakeover = (page: Page) =>
    page.evaluate(() => {
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            document.documentElement.dataset['takenOver'] = 'yes';
        });
    });

/** Resolves once the page has asked the server for itself, or has loaded again without asking. */
const askedOrReloaded = (page: Page, path: string) =>
    Promise.race([
        page.waitForResponse(
            (response) =>
                response.request().resourceType() === 'fetch' &&
                new URL(response.url()).pathname === path
        ),
        page.waitForEvent('load'),
    ]);

/** The server's page as a later release has it, for a page that asks whether it is still current. */
const releaseNewPage = (context: BrowserContext) =>
    context.route(
        (url) => url.pathname === '/' || url.pathname === '/jasonby/',
        (route) =>
            route.request().resourceType() === 'fetch'
                ? route.fulfill({
                      contentType: 'text/html',
                      body: '<script type="module" src="/assets/main-next.js"></script>',
                  })
                : route.fallback()
    );

test('a page loaded past the worker is claimed by it and can search', async ({ page }) => {
    // Each load notes whether a worker answered it, before the page's own script runs.
    await page.addInitScript(() =>
        sessionStorage.setItem(
            'controlled at load',
            String(navigator.serviceWorker.controller !== null)
        )
    );
    await page.goto('/');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await expect(search).toBeVisible();
    const controlled = () => page.evaluate(() => navigator.serviceWorker.controller !== null);
    const atLoad = () => page.evaluate(() => sessionStorage.getItem('controlled at load'));
    // Once claimed, an ordinary reload is answered by the worker.
    await expect.poll(controlled).toBe(true);
    await page.reload();
    expect(await atLoad()).toBe('true');

    // A hard reload, which the browser loads from the network rather than through the worker.
    const session = await page.context().newCDPSession(page);
    const reloaded = page.waitForEvent('load');
    await session.send('Page.reload', { ignoreCache: true });
    await reloaded;
    await session.detach();
    expect(await atLoad()).toBe('false');

    // The page asks to be claimed, and searches once it is.
    await expect.poll(controlled).toBe(true);
    await search.fill('jacket');
    await search.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "jacket"');
});

test('a new worker that takes over an older page reloads it once, and the page searches after', async ({
    page,
    context,
}) => {
    await page.goto('/');
    await expect(page.getByRole('combobox', { name: 'Search the store' })).toBeVisible();
    let loads = 0;
    page.on('load', () => {
        loads += 1;
    });
    await releaseNewPage(context);
    await nextWorker(page);

    await expect.poll(() => loads, { timeout: 15_000 }).toBe(1);
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await search.fill('jacket');
    await search.press('Enter');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "jacket"');
    expect(loads).toBe(1);
});

test('a member stays one as the page reloads itself, and is a guest after a reload of their own', async ({
    page,
    context,
}) => {
    const viewer = page.getByRole('combobox', { name: 'Shopping as' });
    const designs = page.getByRole('navigation', { name: 'Demo design' });
    await page.goto('/?q=jacket');
    await viewer.selectOption('member');
    await designs.getByRole('link', { name: 'Jasonby' }).click();
    await expect(page).toHaveURL('/jasonby/?q=jacket');
    await expect(viewer).toHaveValue('member');

    // A new build takes over once the page is in use, well after the store was ready.
    const loaded = page.waitForEvent('load');
    await releaseNewPage(context);
    await nextWorker(page);
    await loaded;
    await expect(viewer).toHaveValue('member');
    await expect(page).toHaveURL('/jasonby/?q=jacket');

    await page.reload();
    await expect(viewer).toHaveValue('guest');

    // A switch to a page whose store does not start, which "Try again" loads afresh.
    await page.evaluate(async () => {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((registration) => registration.unregister()));
    });
    await context.route('**/catalog.json', (route) => route.abort());
    await page.goto('about:blank');
    await page.goto('/jasonby/?q=jacket#member');
    const again = page.getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible();
    await expect(page).toHaveURL('/jasonby/?q=jacket');
    await context.unroute('**/catalog.json');
    await again.click();
    await expect(viewer).toHaveValue('member');
    await expect(page).toHaveURL('/jasonby/?q=jacket');
});

for (const path of ['/', '/jasonby/'])
    test(`a new worker leaves a page of its own build as it was, with the words typed in it, on ${path}`, async ({
        page,
    }) => {
        await page.goto(path);
        const search = page.getByRole('combobox', { name: 'Search the store' });
        await expect(search).toBeVisible();
        const decided = askedOrReloaded(page, path);
        await watchTakeover(page);
        await search.pressSequentially('waterproof ja');
        await nextWorker(page);
        await decided;
        await expect(page.locator('html')).toHaveAttribute('data-taken-over', 'yes');
        await search.pressSequentially('cket');
        await search.press('Enter');
        await expect(page.getByRole('heading', { level: 1 })).toContainText(
            'results for "waterproof jacket"'
        );
        // Gone with the page, had it loaded again.
        await expect(page.locator('html')).toHaveAttribute('data-taken-over', 'yes');
    });

test("a new worker leaves a file in review on the page for a visitor's own products", async ({
    page,
}) => {
    await page.goto('/try/');
    await page.getByLabel('Choose a file').setInputFiles({
        name: 'mine.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(sampleCsv()),
    });
    const review = page.getByRole('heading', { name: 'What is in mine.csv' });
    await expect(review).toBeVisible();
    await watchTakeover(page);
    const decided = askedOrReloaded(page, '/try/');
    await nextWorker(page, '/sw.js?store=try&build=next', '/try/');
    await decided;
    await expect(page.locator('html')).toHaveAttribute('data-taken-over', 'yes');
    await page.getByRole('button', { name: /^Search \d+ products$/ }).click();
    await expect(page.getByText(/products you loaded/)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-taken-over', 'yes');
});

test('a new worker reloads a page of its own build that is showing a failure', async ({ page }) => {
    // The page keeps the browser's fetch from the moment it opens, so the failure is staged before.
    await page.addInitScript(() => {
        const real = window.fetch.bind(window);
        window.fetch = (input, init) =>
            document.documentElement.dataset['failing'] === 'yes' &&
            new Request(input).url.includes('graphql')
                ? Promise.resolve(new Response('{}', { status: 404 }))
                : real(input, init);
    });
    await page.goto('/');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await expect(search).toBeVisible();
    await page.evaluate(() => {
        document.documentElement.dataset['failing'] = 'yes';
    });
    await search.fill('jacket');
    await search.press('Enter');
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    const loaded = page.waitForEvent('load');
    await nextWorker(page);
    await loaded;
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "jacket"');
});

test('a new worker reloads a page of its own build whose store holds other rules', async ({
    page,
    context,
}) => {
    await page.goto('/?q=jacket');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "jacket"');
    await context.route('**/rules.json', (route) => route.fulfill({ json: { rules: [] } }));
    const loaded = page.waitForEvent('load');
    await nextWorker(page);
    await loaded;
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "jacket"');
});
