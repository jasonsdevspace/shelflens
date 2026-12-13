import { execFileSync } from 'node:child_process';

import { expect, test } from './support.js';

/*
 * The footer at the end of every page the build serves: a line of links, then what the site counts
 * of a visit and a link to the privacy page, which is marked as the current page there alone.
 */

/**
 * Every page the build serves, as the address it is served at. Each is an index.html the app keeps
 * in git, and asked of git, so a page not yet added is walked too, and a report or a build that
 * writes one of its own is left out.
 */
const PAGES = execFileSync(
    'git',
    ['ls-files', '--cached', '--others', '--exclude-standard', '*index.html'],
    { cwd: new URL('..', import.meta.url), encoding: 'utf8' }
)
    .split('\n')
    .filter((path) => path.length > 0)
    .map((path) => `/${path.replace(/index\.html$/, '')}`)
    .sort();

test('walks the store, the explainer, the privacy page, the try page and both widget pages', () => {
    expect(PAGES).toEqual(
        expect.arrayContaining(['/', '/about/', '/privacy/', '/try/', '/try/widget/', '/widget/'])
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
