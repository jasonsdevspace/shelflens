import { sampleCsv } from '../src/try/sample.js';
import { audit, expect, type Page, test } from './support.js';

/*
 * The part of the page for a visitor's catalog that reads a file, which loads on its own: what the
 * page waits for it, and what it says where that part does not load.
 */

const READER = '**/assets/reader-*.js';
const FILE = { name: 'mine.csv', mimeType: 'text/csv', buffer: Buffer.from(sampleCsv()) };

const heading = (page: Page) =>
    page.getByRole('heading', { level: 1, name: 'Search your own products' });

/** Loads the sample as an earlier visit would have, so the browser keeps it. */
const keepSample = async (page: Page) => {
    await page.goto('/try/');
    await page.getByLabel('Choose a file').setInputFiles(FILE);
    await page.getByRole('button', { name: 'Search 200 products' }).click();
    await expect(page.getByText('the 200 products you loaded')).toBeVisible();
};

/** Holds the part back from here on. What it returns says how each request for it is answered. */
const holdReader = async (page: Page) => {
    let answer: (how: 'come' | 'fail') => void = () => undefined;
    const answered = new Promise<'come' | 'fail'>((resolve) => {
        answer = resolve;
    });
    let asked = 0;
    await page.route(READER, async (route) => {
        asked += 1;
        await ((await answered) === 'come' ? route.continue() : route.abort());
    });
    return { answer, asked: () => asked };
};

test('a first visit is offered a file only once the page can read one', async ({ page }) => {
    const reader = await holdReader(page);
    await page.goto('/try/');
    await expect.poll(reader.asked).toBe(1);
    // The worker answers for the page by now, so only the part that reads a file is left.
    await page.waitForFunction(async () => {
        await navigator.serviceWorker.ready;
        return navigator.serviceWorker.controller?.state === 'activated';
    });
    await expect(page.getByText('Preparing the store')).toBeVisible();
    await expect(heading(page)).toBeHidden();
    reader.answer('come');
    await expect(heading(page)).toBeVisible();
    await page.getByLabel('Choose a file').setInputFiles(FILE);
    await expect(page.getByRole('heading', { name: 'What is in mine.csv' })).toBeVisible();
});

test('a first visit whose page cannot read a file says the store could not start', async ({
    page,
}) => {
    const reader = await holdReader(page);
    reader.answer('fail');
    await page.goto('/try/');
    await expect(page.getByRole('alert')).toContainText('The store could not start');
    expect(reader.asked()).toBe(1);
    await page.unroute(READER);
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(heading(page)).toBeVisible();
});

test('kept products are searched without the part that reads a file, and another file says to reload', async ({
    page,
}) => {
    await keepSample(page);
    const reader = await holdReader(page);
    await page.reload();
    await expect(page.getByText('the 200 products you loaded')).toBeVisible();
    await expect.poll(reader.asked).toBe(1);

    // A file chosen before it comes waits for it, and the words take its place where it fails.
    await page.getByRole('button', { name: 'Choose another file' }).click();
    await page.getByLabel('Choose a file').setInputFiles(FILE);
    await expect(page.locator('p').getByText('Reading mine.csv.')).toBeVisible();
    reader.answer('fail');
    await expect(page.getByRole('alert')).toContainText('it cannot read a file');
    await expect(heading(page)).toBeFocused();
    await expect(page.getByLabel('Choose a file')).toBeHidden();
    await audit(page);

    await page.getByRole('button', { name: 'Back to your products' }).click();
    await expect(page.getByText('the 200 products you loaded')).toBeVisible();
    await page.getByRole('button', { name: 'Choose another file' }).click();
    await expect(heading(page)).toBeFocused();
    await page.unroute(READER);
    await page.getByRole('button', { name: 'Reload the page' }).click();
    await expect(page.getByText('the 200 products you loaded')).toBeVisible();
    await page.getByRole('button', { name: 'Choose another file' }).click();
    await expect(page.getByLabel('Choose a file')).toBeAttached();
});

test('focus goes to the heading where the ways to choose a file go from under it', async ({
    page,
}) => {
    await keepSample(page);
    const reader = await holdReader(page);
    await page.reload();
    await page.getByRole('button', { name: 'Choose another file' }).click();
    await expect(heading(page)).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Choose a file')).toBeFocused();
    reader.answer('fail');
    await expect(page.getByRole('alert')).toContainText('it cannot read a file');
    await expect(heading(page)).toBeFocused();
});
