import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

/*
 * GitHub Pages serves 404.html at whatever depth a visitor asked for. The build puts the site's
 * folder before the address of a sheet or an icon and leaves a link as it is written, so a link
 * written from the page or from the domain works on this machine and leads nowhere on the live site.
 */
describe('the not-found page', () => {
    const page = new DOMParser().parseFromString(
        readFileSync(join(__dirname, '..', '404.html'), 'utf8'),
        'text/html'
    );
    const hrefsIn = (part: ParentNode) =>
        [...part.querySelectorAll('a')].map((link) => link.getAttribute('href') ?? '');

    it('starts every link to the demo from the folder the site is in', () => {
        const links = hrefsIn(page);
        expect(links.length).toBeGreaterThan(0);
        expect(
            links.filter((href) => !/^(?:%BASE_URL%|https:\/\/|#main-content$)/.test(href))
        ).toEqual([]);
    });

    it('leads off the site from its main part only to my other projects', () => {
        const main = page.querySelector('main');
        if (!main) throw new Error('expected the page to have a main part');
        expect(hrefsIn(main).filter((href) => !href.startsWith('%BASE_URL%'))).toEqual([
            'https://jasonsdevspace.com/projects/',
        ]);
    });
});
