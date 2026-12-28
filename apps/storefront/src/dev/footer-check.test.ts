// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { checkFooter, THEME_SWITCH } from './footer-check.js';

const FOOTER = '<footer class="dk-footer">';

describe("the theme switch's place in a page written by hand", () => {
    it('is last in its footer, and a page with no footer of its own has none', () => {
        checkFooter(`${FOOTER}<p>Links</p>\n    ${THEME_SWITCH}\n</footer>`, '/about/index.html');
        checkFooter('<div id="root"></div>', '/index.html');
    });

    it.each([
        ['is missing', `${FOOTER}<p>Links</p></footer>`],
        ['is there twice', `${FOOTER}${THEME_SWITCH}${THEME_SWITCH}</footer>`],
        ['is not last', `${FOOTER}${THEME_SWITCH}<p>Links</p></footer>`],
        ['is outside the footer', `${THEME_SWITCH}${FOOTER}<p>Links</p></footer>`],
        ['is in a page with no footer', THEME_SWITCH],
    ])('fails the build where it %s', (_, html) => {
        expect(() => {
            checkFooter(html, '/about/index.html');
        }).toThrow('/about/index.html needs <!-- theme-switch --> once, last in its footer');
    });
});
