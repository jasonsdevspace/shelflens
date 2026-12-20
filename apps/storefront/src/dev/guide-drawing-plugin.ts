import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { normalizePath, type Plugin, runnerImport } from 'vite';

import { shippedRootsDefine } from './shipped-roots.js';

const DRAWING = fileURLToPath(new URL('../customize/Drawing.tsx', import.meta.url));
/** Written as Vite names a file, with forward slashes on Windows too. */
const SHEET = normalizePath(fileURLToPath(new URL('../customize/drawing.css', import.meta.url)));

/** Where the guide holds a card, named by which one it is. */
const CARD = /<!-- card: (\w+) -->/g;
/** Where the drawing's sheet holds one of a design's own, named by its path. */
const FROM = /\/\* from: (\S+) \*\//g;
/** Where the drawing's sheet says how much of the five stars is filled. */
const FILLED = '/* filled */';

type Drawing = typeof import('../customize/Drawing.jsx');

/**
 * Draws the guide's cards from the code and the sheets the store runs, so a change to either changes
 * the drawing. A card goes in the page where a comment names it. A design's sheet goes in the rule
 * that asks for it, with what it sets on the page set on the drawing instead.
 */
export const guideDrawing = (): Plugin => {
    let base = '/';
    let building = false;
    let filledIn = false;
    const load = () =>
        runnerImport<Drawing>(DRAWING, {
            configFile: false,
            base,
            define: shippedRootsDefine(),
            logLevel: 'silent',
        }).then(({ module }) => module);
    return {
        name: 'shelflens-guide-drawing',
        // Before Vite reads the sheet as CSS.
        enforce: 'pre',
        configResolved: (config) => {
            base = config.base;
            building = config.command === 'build';
        },
        async transform(code, id) {
            if (id.split('?')[0] !== SHEET) return null;
            // A sheet with none of them would draw Jasonby's cards as the store's, and say nothing.
            if (!code.includes(FILLED) || code.search(FROM) === -1) {
                this.error("the guide's drawing has no place for the sheets it is drawn from");
            }
            const { FILLED: filled } = await load();
            filledIn = true;
            return code
                .replace(FILLED, () => `width: ${filled};`)
                .replace(FROM, (_, path: string) => {
                    const file = resolve(dirname(SHEET), path);
                    this.addWatchFile(file);
                    return readFileSync(file, 'utf8')
                        .replace(/\/\*[\s\S]*?\*\//g, '')
                        .replaceAll(':root', '&');
                });
        },
        buildEnd(error) {
            if (building && !error && !filledIn) {
                this.error("the guide's drawing never took the sheets it is drawn from");
            }
        },
        transformIndexHtml: {
            order: 'pre',
            handler: async (html) => {
                if (html.search(CARD) === -1) return html;
                const { CARDS } = await load();
                return html.replace(CARD, (_, name: string) => {
                    const card = CARDS[name];
                    if (card === undefined) throw new Error(`the guide asks for no card "${name}"`);
                    return card;
                });
            },
        },
    };
};
