import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { expect, it } from 'vitest';

/*
 * GitHub Pages serves 404.html at whatever depth a visitor asked for. The build puts the site's
 * folder before the address of a sheet or an icon and leaves a link as it is written, so a link
 * written from the page or from the domain works on this machine and leads nowhere on the live site.
 */
it('the page for an address that has none starts every link from the folder the site is in', () => {
    const page = new DOMParser().parseFromString(
        readFileSync(join(__dirname, '..', '404.html'), 'utf8'),
        'text/html'
    );
    const links = [...page.querySelectorAll('a')].map((link) => link.getAttribute('href') ?? '');
    expect(links.length).toBeGreaterThan(0);
    expect(links.filter((href) => !/^(?:%BASE_URL%|https:\/\/|#main-content$)/.test(href))).toEqual(
        []
    );
});
