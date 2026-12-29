import { packCatalog, PACKED_CATALOG_FILE } from '@shelflens/catalog';

import { sampleCsv } from '../src/try/sample.js';
import {
    expect,
    keptEvents,
    type Locator,
    PACKED_CATALOG,
    type Page,
    shippedCatalog,
    test,
} from './support.js';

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

/** Resolves once the next worker has taken the page over, for a page that puts its reload off. */
const takeOver = async (page: Page, script?: string, scope?: string) => {
    await page.evaluate(() => {
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            document.documentElement.dataset['takenOver'] = 'yes';
        });
    });
    await nextWorker(page, script, scope);
    await expect(page.locator('html')).toHaveAttribute('data-taken-over', 'yes');
};

/**
 * Types in the search box, and waits for the suggestions for what it then holds. A request that
 * reaches the old worker just as the browser stops it for the next one starts the old one again,
 * and the next then waits until the old one is idle.
 */
const typeAndSettle = async (page: Page, search: Locator, typed: string) => {
    const answered: string[] = [];
    page.on('requestfinished', (request) => {
        answered.push(new URL(request.url()).searchParams.get('variables') ?? '');
    });
    await search.pressSequentially(typed);
    const words = await search.inputValue();
    await expect
        .poll(() => answered.some((of) => of.startsWith(`{"phrase":"${words}","limit"`)))
        .toBe(true);
};

/** Counts the times the page loads from here on. */
const countLoads = (page: Page) => {
    const seen = { loads: 0 };
    page.on('load', () => {
        seen.loads += 1;
    });
    return seen;
};

const FILE = { name: 'mine.csv', mimeType: 'text/csv', buffer: Buffer.from(sampleCsv()) };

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

test('a new worker reloads a page with nothing typed once, and the page searches after', async ({
    page,
}) => {
    await page.goto('/');
    await expect(page.getByRole('combobox', { name: 'Search the store' })).toBeVisible();
    let loads = 0;
    page.on('load', () => {
        loads += 1;
    });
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
    await context.route(PACKED_CATALOG, (route) => route.abort());
    await page.goto('about:blank');
    await page.goto('/jasonby/?q=jacket#member');
    const again = page.getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible();
    await expect(page).toHaveURL('/jasonby/?q=jacket');
    await context.unroute(PACKED_CATALOG);
    await again.click();
    await expect(viewer).toHaveValue('member');
    await expect(page).toHaveURL('/jasonby/?q=jacket');
});

for (const path of ['/', '/jasonby/'])
    test(`words typed as a new worker takes over are searched, and then the page reloads, on ${path}`, async ({
        page,
    }) => {
        await page.goto(path);
        const search = page.getByRole('combobox', { name: 'Search the store' });
        await expect(search).toBeVisible();
        await typeAndSettle(page, search, 'waterproof ja');
        const seen = countLoads(page);
        await takeOver(page);
        // Emptying the box, leaving it and another category are not the end of typing.
        await search.fill('');
        await search.blur();
        const categories = page.getByRole('navigation', { name: 'Categories' });
        await categories.getByRole('link', { name: 'Shoes' }).click();
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(/^Shoes, \d+ products$/);
        await search.focus();
        await search.pressSequentially('waterproof jacket');
        await expect(search).toHaveValue('waterproof jacket');
        expect(seen.loads).toBe(0);

        const loaded = page.waitForEvent('load');
        await search.press('Enter');
        await loaded;
        const heading = page.getByRole('heading', { level: 1 });
        await expect(heading).toContainText('results for "waterproof jacket"');
        await page.goBack();
        await expect(page).toHaveURL(/\?category=shoes$/);
        await expect(search).toHaveValue('');
        expect(seen.loads).toBe(1);
    });

test('a product picked with words typed lands the reload a new worker asked for', async ({
    page,
}) => {
    await page.goto('/');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await expect(search).toBeVisible();
    await typeAndSettle(page, search, 'jacket');
    await takeOver(page);
    const loaded = page.waitForEvent('load');
    await page.getByRole('listbox', { name: 'Suggestions' }).getByRole('option').last().click();
    await loaded;
    await expect(page).toHaveURL(/[?&]product=/);
});

test('the search already shown, sent again, lands the reload a new worker asked for', async ({
    page,
}) => {
    // The page records the search it opens with a while after, which reaches the old worker too.
    const recorded = page.waitForEvent('requestfinished', (sent) => sent.url().endsWith('/events'));
    await page.goto('/?q=jacket');
    const search = page.getByRole('combobox', { name: 'Search the store' });
    await expect(search).toHaveValue('jacket');
    await search.press('End');
    await typeAndSettle(page, search, 's');
    await recorded;
    await takeOver(page);
    await search.press('Backspace');
    const loaded = page.waitForEvent('load');
    await search.press('Enter');
    await loaded;
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "jacket"');
});

const TRY_WORKER = ['/sw.js?store=try&build=next', '/try/'] as const;

test('a file in review stays as a new worker takes over, and is searched after the reload', async ({
    page,
}) => {
    await page.goto('/try/');
    await page.getByLabel('Choose a file').setInputFiles(FILE);
    const review = page.getByRole('heading', { name: 'What is in mine.csv' });
    await expect(review).toBeVisible();
    const seen = countLoads(page);
    await takeOver(page, ...TRY_WORKER);
    await expect(review).toBeVisible();
    expect(seen.loads).toBe(0);
    // Another file in its place is still the visitor's, so the chooser stays for it too.
    await page.getByRole('button', { name: 'Choose another file' }).click();
    await page.getByLabel('Choose a file').setInputFiles(FILE);
    await expect(review).toBeVisible();
    expect(seen.loads).toBe(0);
    const loaded = page.waitForEvent('load');
    await page.getByRole('button', { name: /^Search \d+ products$/ }).click();
    await loaded;
    await expect(page.getByText(/products you loaded/)).toBeVisible();
    expect(seen.loads).toBe(1);
});

test('a new worker leaves the list of files open, and the words that say why a file was refused', async ({
    page,
}) => {
    await page.goto('/try/');
    const choosing = page.waitForEvent('filechooser');
    await page.getByText('Choose a file', { exact: true }).click();
    const chooser = await choosing;
    const seen = countLoads(page);
    await takeOver(page, ...TRY_WORKER);
    await chooser.setFiles({ name: 'mine.csv', mimeType: 'text/csv', buffer: Buffer.from('') });
    await expect(page.getByRole('alert')).toContainText(/mine\.csv|empty|no /i);
    expect(seen.loads).toBe(0);
});

test('Try again on a page a new worker has taken over loads the page again', async ({ page }) => {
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
    const again = page.getByRole('button', { name: 'Try again' });
    await expect(again).toBeVisible();
    await search.pressSequentially('s');
    await takeOver(page);
    const loaded = page.waitForEvent('load');
    await again.click();
    await loaded;
    await expect(page.getByRole('heading', { level: 1 })).toContainText('results for "jacket"');
});

test('the site ships the catalog packed for its worker, and whole for a worker from before', async ({
    page,
    request,
}) => {
    const asked: string[] = [];
    page.context().on('request', (sent) => asked.push(new URL(sent.url()).pathname));
    await page.goto('/');
    await expect(page.getByRole('combobox', { name: 'Search the store' })).toBeVisible();
    expect(asked).toContain(`/${PACKED_CATALOG_FILE}`);
    expect(asked).not.toContain('/catalog.json');
    // A worker still in a returning visitor's browser starts again from the whole catalog, so the
    // site goes on shipping it, and both files hold the same store.
    const packed = await request.get(`/${PACKED_CATALOG_FILE}`);
    expect(await packed.json()).toEqual(packCatalog(await shippedCatalog(request)));
});

for (const [store, address] of [
    ['the store', './'],
    ['the page for a visitor’s own products', 'try/'],
] as const) {
    test(`a page load on the paths of the API is left to the network, on ${store}`, async ({
        page,
    }) => {
        await page.goto(address);
        await expect
            .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
            .toBe(true);
        for (const path of [
            'graphql',
            'events',
            'rules',
            ...(address === 'try/' ? ['catalog'] : []),
        ]) {
            // The page's own request still goes to the worker, so the path is one it answers.
            const [asked] = await Promise.all([
                page.waitForResponse((response) => response.url().endsWith(`/${path}`)),
                page.evaluate((at) => fetch(at).then(() => undefined), path),
            ]);
            expect(asked.fromServiceWorker()).toBe(true);
            const load = await page.goto(address + path);
            expect(load?.fromServiceWorker()).toBe(false);
            await page.goto(address);
        }
    });
}

/**
 * Sends the site a form from a tab on an origin of its own, as any other site can. A form writes a
 * field as its name, an equals sign and its value, so the body is given in the two parts around it.
 */
const postFromAnotherSite = async (page: Page, action: string, body: readonly [string, string]) => {
    const other = await page.context().newPage();
    await other.goto('http://127.0.0.1:4175/');
    const answered = other.waitForResponse((response) => response.request().method() === 'POST');
    await other.evaluate(
        ([to, [name, value]]) => {
            const form = document.createElement('form');
            Object.assign(form, { method: 'post', enctype: 'text/plain', action: to });
            const input = document.createElement('input');
            Object.assign(input, { type: 'hidden', name, value });
            form.append(input);
            document.body.append(form);
            // After this script is done, since the page it runs in goes with the form.
            setTimeout(() => form.submit(), 0);
        },
        [action, body] as const
    );
    await answered;
    await page.bringToFront();
};

for (const [store, address] of [
    ['the store', 'http://localhost:4173/'],
    ['the page for a visitor’s own products', 'http://localhost:4173/try/'],
] as const) {
    test(`a form on another site changes no saved rule, on ${store}`, async ({ page }) => {
        await page.goto(address);
        if (address.endsWith('try/')) {
            // Rules are saved over products, so some are loaded first.
            const sample = 'Try it with a sample of 200 products';
            await page.getByRole('button', { name: sample }).click();
            await page.getByRole('button', { name: 'Search 200 products' }).click();
        }
        await expect(page.getByRole('combobox', { name: 'Search the store' })).toBeVisible();
        const rulesNow = () => page.evaluate(() => fetch('rules').then((now) => now.text()));
        const status = await page.evaluate(async () => {
            const lift = { attribute: { name: 'brand', value: 'Ridgeback' }, weight: 2 };
            const body = JSON.stringify({ rules: [{ id: 'mine', boost: [lift] }] });
            return (await fetch('rules', { method: 'POST', body })).status;
        });
        expect(status).toBe(204);
        const saved = await rulesNow();
        expect(saved).toContain('"mine"');

        await postFromAnotherSite(page, `${address}rules`, ['{"rules":[],"more":"', '"}']);
        expect(await rulesNow()).toBe(saved);
    });
}

test('a form on another site adds no event', async ({ page }) => {
    await page.goto('http://localhost:4173/?q=lamp');
    const phrases = async () => (await keptEvents(page)).map(({ phrase }) => phrase);
    await expect.poll(phrases).toEqual(['lamp']);
    await postFromAnotherSite(page, 'http://localhost:4173/events', [
        `[{"id":"planted","kind":"search","at":${String(Date.now())},"phrase":"a`,
        'b"}]',
    ]);
    expect(await phrases()).toEqual(['lamp']);
});
