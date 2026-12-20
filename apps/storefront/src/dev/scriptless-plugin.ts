import { readFileSync } from 'node:fs';

import type { Plugin } from 'vite';

const MODULE =
    /\s*<(?:script|link)\b[^>]*(?:type="module"|rel="modulepreload")[^>]*>(?:<\/script>)?/g;

/**
 * Leaves a page that names no script of its own without one. The store's sheet is built with the
 * visit counter's file, so the build would link that file on a page that asks only for the sheet.
 */
export const scriptlessPages = (): Plugin => ({
    name: 'shelflens-scriptless-pages',
    apply: 'build',
    transformIndexHtml: {
        // After the build has written its own links into the page.
        order: 'post',
        handler: (html, { filename }) =>
            readFileSync(filename, 'utf8').includes('<script type="module"')
                ? html
                : html.replace(MODULE, ''),
    },
});
