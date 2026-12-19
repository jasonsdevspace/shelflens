import { readdirSync } from 'node:fs';
import { sep } from 'node:path';

import { expect, test } from './support.js';

/*
 * The footer at the end of every page the build serves: a line of links, then what the site counts
 * of a visit and a link to the privacy page, which is marked as the current page there alone.
 */

/**
 * Every page the build serves, as the address it is served at. Each is an index.html in the build
 * the preview serves, so a page the build adds is walked too, and a file the build never writes is
 * not.
 */
const PAGES = readdirSync(new URL('../dist/', import.meta.url), { recursive: true })
    .map((path) => path.toString().split(sep).join('/'))
    .filter((path) => path === 'index.html' || path.endsWith('/index.html'))
    .map((path) => `/${path.replace(/index\.html$/, '')}`)
    .sort();

/** The store as Tarrowby, whose footer alone has the way to the other look. */
const TARROWBY = '/your-brand/';
const AS_SHELFLENS = 'See this page as ShelfLens';

test('walks the store in both looks, the explainer, the privacy page, the try page and both widget pages', () => {
    expect(PAGES).toEqual(
        expect.arrayContaining([
            '/',
            '/about/',
            '/privacy/',
            '/try/',
            '/try/widget/',
            '/widget/',
            TARROWBY,
        ])
    );
});

for (const path of PAGES) {
    test(`ends ${path} on the footer's links, then its notice and the link to the privacy page`, async ({
        page,
        baseURL,
    }) => {
        await page.goto(path);
        const footer = page.getByRole('contentinfo');
        await expect(footer).toBeVisible();
        await expect(footer).not.toContainText(/portfolio project/i);

        const [links, notice] = [footer.locator('p').nth(0), footer.locator('p').nth(1)];
        await expect(footer.locator('p')).toHaveCount(2);
        await expect(links.getByRole('link')).toHaveText([
            'How it works',
            'Source on GitHub',
            'MIT license',
            'Search your own products',
            ...(path === TARROWBY ? [AS_SHELFLENS] : []),
        ]);
        if (path === TARROWBY) {
            await expect(links.getByRole('link', { name: AS_SHELFLENS })).toHaveAttribute(
                'href',
                '/'
            );
        }
        await expect(notice).toHaveText(
            'The site counts visits with Plausible, without a cookie, and never counts a browser ' +
                'that sends Global Privacy Control. Privacy'
        );

        const tryLink = links.getByRole('link', { name: 'Search your own products' });
        if (path === '/try/') {
            await expect(tryLink).toHaveAttribute('aria-current', 'page');
        } else {
            await expect(tryLink).not.toHaveAttribute('aria-current');
        }

        const privacy = notice.getByRole('link');
        await expect(privacy).toHaveText('Privacy');
        expect(await privacy.evaluate((link: HTMLAnchorElement) => link.href)).toBe(
            new URL('privacy/', baseURL).href
        );
        if (path === '/privacy/') {
            await expect(privacy).toHaveAttribute('aria-current', 'page');
        } else {
            await expect(privacy).not.toHaveAttribute('aria-current');
        }
    });
}
