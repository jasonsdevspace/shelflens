import { readFileSync } from 'node:fs';

import type { Plugin } from 'vite';

/** Whether a line of the page is a tag the build wrote to load a module, or to fetch one early. */
const loadsModule = (line: string) =>
    /^\s*<(?:script|link)\b/.test(line) && /type="module"|rel="modulepreload"/.test(line);

/**
 * Leaves a page that names no script of its own without one. The store's sheet is built with the
 * visit counter's file, so the build would link that file on a page that asks only for the sheet.
 */
export const scriptlessPages = (): Plugin => ({
    name: 'shelflens-scriptless-pages',
    apply: 'build',
    transformIndexHtml: {
        // After the build has written its own tags into the page, each on a line of its own.
        order: 'post',
        handler: (html, { filename }) =>
            readFileSync(filename, 'utf8').includes('<script type="module"')
                ? html
                : html
                      .split('\n')
                      .filter((line) => !loadsModule(line))
                      .join('\n'),
    },
});
