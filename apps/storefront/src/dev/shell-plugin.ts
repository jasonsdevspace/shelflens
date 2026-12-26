import { fileURLToPath } from 'node:url';

import { type Plugin, runnerImport } from 'vite';

import { checkFooter, THEME_SWITCH } from './footer-check.js';
import { shippedRootsDefine } from './shipped-roots.js';

/**
 * Puts each page's first screen into the page at build time, from the same
 * components and copy the script uses. The store's pages get the portfolio
 * strip, the brand and the waiting lines in their root element, and the
 * script hydrates that markup. The widget pages get a waiting line where
 * the search box goes. Every page written by hand gets the theme switch last
 * in its footer.
 */
const ROOT = '<div id="root"><!-- page-shell --></div>';
/**
 * The element a widget page mounts the search box in, which also marks it as a widget page, before
 * the shell fills it and after.
 */
export const WIDGET_MOUNT = '<div id="shelflens-search">';
/** Where a widget page mounts the search box, still waiting for the shell's loading line. */
const WIDGET = `${WIDGET_MOUNT}<!-- widget-waiting --></div>`;
const SHELL = fileURLToPath(new URL('../app/shell.tsx', import.meta.url));

type Shell = typeof import('../app/shell.jsx');

export const pageShell = (): Plugin => {
    let base = '/';
    let building = false;
    let built: Promise<Shell> | undefined;
    // Loaded through Vite, so the components see the site's base and the build's constants as they
    // do in the page.
    const load = () =>
        runnerImport<Shell>(SHELL, {
            configFile: false,
            base,
            define: shippedRootsDefine(),
            logLevel: 'silent',
        }).then(({ module }) => module);
    // Once for a build. Afresh for each page the dev server sends, so an edit shows.
    const shell = () => (building ? (built ??= load()) : load());
    return {
        name: 'shelflens-page-shell',
        configResolved: (config) => {
            base = config.base;
            building = config.command === 'build';
        },
        transformIndexHtml: {
            order: 'pre',
            handler: async (html, { path }) => {
                checkFooter(html, path);
                if (![ROOT, WIDGET, THEME_SWITCH].some((place) => html.includes(place)))
                    return html;
                const { firstScreen, THEME_SWITCH: themeSwitch, WIDGET_WAITING } = await shell();
                return html
                    .replace(ROOT, () => `<div id="root">${firstScreen(path)}</div>`)
                    .replace(WIDGET, () => `${WIDGET_MOUNT}${WIDGET_WAITING}</div>`)
                    .replace(THEME_SWITCH, () => themeSwitch);
            },
        },
    };
};
