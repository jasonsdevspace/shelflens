import { readdirSync } from 'node:fs';
import { sep } from 'node:path';

import { expect, test } from './support.js';

/*
 * The footer at the end of every page the build serves: a line of links, then what the site counts
 * of a visit and a link to the privacy page, which is marked as the current page there alone, then
 * the theme switch.
 */

/**
 * Every page the build serves, as the address it is served at. Each is an HTML file in the
 * build the preview serves, so a page the build adds is walked too, and a file the build never writes is
 * not.
 */
const PAGES = readdirSync(new URL('../dist/', import.meta.url), { recursive: true })
    .map((path) => path.toString().split(sep).join('/'))
    .filter((path) => path.endsWith('.html'))
    .map((path) => `/${path.replace(/index\.html$/, '')}`)
    .sort();

test('walks the store in both looks, the explainer, the guide, the privacy page, the try page, both widget pages and the not-found page', () => {
    expect(PAGES).toEqual(
        expect.arrayContaining([
            '/',
            '/404.html',
            '/about/',
            '/customize/',
            '/privacy/',
            '/try/',
            '/try/widget/',
            '/widget/',
            '/jasonby/',
        ])
    );
});

for (const path of PAGES) {
    test(`ends ${path} on the footer's links, its notice and privacy link, and the theme switch`, async ({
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
        ]);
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

        const theme = footer.getByRole('radiogroup', { name: 'Theme' });
        await expect(theme.getByRole('radio')).toHaveCount(3);
        await expect(footer.locator('> :not(noscript)').last()).toHaveClass('dk-theme-switch');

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
