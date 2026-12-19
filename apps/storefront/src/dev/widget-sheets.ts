import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';
import { type Selector, transform } from 'lightningcss';
import type { Plugin } from 'vite';

import { SOURCE_CONDITION } from '../../../../source-condition.js';

/*
 * The widget loads design-kit's sheets into its shadow root, where a rule meets only the widget's
 * own markup. This leaves out each rule that asks for a `dk-` class the widget's script never
 * writes, so a piece design-kit gains costs the widget little until the widget uses it. Custom
 * properties and keyframes stay, used or not. The classes are read from the script, design-kit's
 * own components included, so there is no list to keep. The widget's build and the test of its size
 * both cut the sheets here.
 */

/**
 * A design-kit sheet imported as text, by the name it is imported under, wherever it is installed.
 */
export const DESIGN_KIT_SHEET = /^@jasonsdevspace\/design-kit\/[^?]+\.css\?inline$/;

/**
 * Whether a script may write a class. A name the script goes on to add to, in a template or with a
 * `+`, counts as every class that starts with it, so one built on `dk-` alone counts as them all.
 * Every class that is not design-kit's counts as written.
 */
export const writtenIn = (script: string): ((name: string) => boolean) => {
    const whole = new Set<string>();
    const starts: string[] = [];
    for (const { 0: name, index } of script.matchAll(/(?<![\w-])dk-[\w-]*/g)) {
        whole.add(name);
        const next = script.slice(index + name.length);
        if (name.endsWith('-') || /^(?:\$\{|["'`]\s*\+)/.test(next)) starts.push(name);
    }
    return (name) =>
        !name.startsWith('dk-') ||
        whole.has(name) ||
        starts.some((start) => name.startsWith(start));
};

/**
 * Whether a selector could match markup that wears only the classes written. What `:not()` rules
 * out never counts against it, nor does a pseudo-class this does not look inside.
 */
const canMatch = (selector: Selector, written: (name: string) => boolean): boolean =>
    selector.every((part) => {
        if (part.type === 'class') return written(part.name);
        if (part.type !== 'pseudo-class') return true;
        if (part.kind !== 'is' && part.kind !== 'where' && part.kind !== 'has') return true;
        return part.selectors.some((inner) => canMatch(inner, written));
    });

/**
 * A sheet without the rules that ask for a class not written, and how many went. A rule stays whole
 * when any selector in its list could match, and so does one that asks for no class. A block left
 * with nothing in it is dropped when the sheet is minified, by the build and by the test of its size
 * alike, and an emptied layer keeps its place among the others.
 */
export const cutSheet = (
    css: string,
    written: (name: string) => boolean
): { readonly css: string; readonly cut: number } => {
    let cut = 0;
    const { code } = transform({
        filename: 'sheet.css',
        code: Buffer.from(css),
        visitor: {
            Rule: {
                style: (rule) => {
                    if (rule.value.selectors.some((one) => canMatch(one, written))) return;
                    cut += 1;
                    return [];
                },
            },
        },
    });
    return { css: code.toString(), cut };
};

/** The widget's script, bundled without its sheets, which is where its classes are read. */
const widgetScript = async (): Promise<string> => {
    const { outputFiles } = await build({
        entryPoints: [fileURLToPath(new URL('../widget/index.tsx', import.meta.url))],
        bundle: true,
        format: 'esm',
        minify: true,
        write: false,
        logLevel: 'silent',
        jsx: 'automatic',
        define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env.DEV': 'false' },
        // Each workspace package's source, by the condition its exports name.
        conditions: [SOURCE_CONDITION],
        plugins: [
            {
                name: 'no-sheets',
                setup: (bundle) => {
                    bundle.onResolve({ filter: /\.css\?inline$/ }, ({ path }) => ({
                        path,
                        namespace: 'no-sheets',
                    }));
                    bundle.onLoad({ filter: /.*/, namespace: 'no-sheets' }, () => ({
                        contents: '',
                    }));
                },
            },
        ],
    });
    return outputFiles.map(({ text }) => text).join('\n');
};

/**
 * Cuts the sheets of one build, over one bundle of the script. `finish` fails a build that cut
 * nothing, which would otherwise ship every sheet whole.
 */
export const sheetCutter = (script: () => Promise<string> = widgetScript) => {
    let written: Promise<(name: string) => boolean> | undefined;
    let total = 0;
    return {
        cut: async (css: string): Promise<string> => {
            written ??= script().then(writtenIn);
            const sheet = cutSheet(css, await written);
            total += sheet.cut;
            return sheet.css;
        },
        finish: () => {
            if (total === 0) {
                throw new Error(
                    'No design-kit rule was left out of the widget. Either its sheets were not found by the name they are imported under, or its script builds a class on dk- alone, which keeps them all.'
                );
            }
        },
    };
};

/**
 * Vite's plugin for the widget's build: design-kit's sheets without the rules for classes it never
 * writes.
 */
export const widgetSheets = (): Plugin => {
    const cutter = sheetCutter();
    const sheets = new Set<string>();
    return {
        name: 'widget-sheets',
        enforce: 'pre',
        resolveId: {
            filter: { id: DESIGN_KIT_SHEET },
            async handler(source, importer) {
                const found = await this.resolve(source, importer, { skipSelf: true });
                if (found) sheets.add(found.id);
                return found;
            },
        },
        async transform(css, id) {
            return sheets.has(id) ? { code: await cutter.cut(css), map: null } : null;
        },
        buildEnd(error) {
            if (!error) cutter.finish();
        },
    };
};
