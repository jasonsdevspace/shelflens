// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

import { browserFloor } from '@jasonsdevspace/design-kit/vite';
import { generateCatalog } from '@shelflens/catalog';
import { GOLDEN_CASES } from '@shelflens/search';
import { build, type Plugin, transform } from 'esbuild';
import { describe, expect, it } from 'vitest';

import { SCHEMA_SOURCE } from '../../../packages/api/src/generated/schema-source.js';
import { SOURCE_CONDITION } from '../../../source-condition.js';
import {
    BUDGET_BYTES,
    CATALOG_BUDGET_BYTES,
    FIXTURE_PROBE,
    JASONBY_BUDGET_BYTES,
    JASONBY_FONT_BUDGET_BYTES,
    SCHEMA_PROBE,
    TRY_BUDGET_BYTES,
    WIDGET_BUDGET_BYTES,
    WORKER_BUDGET_BYTES,
} from './budgets.js';
import { shippedRootsDefine } from './dev/shipped-roots.js';
import { DESIGN_KIT_SHEET, sheetCutter } from './dev/widget-sheets.js';
import { SCHEMA_MODULE, schemaCutter } from './dev/worker-schema.js';
import { jasonbyShapes } from './jasonby/logo.js';
import { STOPS } from './tour/stops.js';

/*
 * Each download's budget, as esbuild bundles each entry on its own, and the
 * catalog's, as the generator writes it. `npm run budget` holds the files
 * the build ships to the same budgets.
 */

/**
 * A stylesheet imported as text, as Vite answers a `?inline` import, minified by esbuild for
 * design-kit's browser floor, the widget build's CSS target. The build minifies with Lightning CSS,
 * so the figure is close to what ships rather than the same. A sheet from a package is found as the
 * package exports it, and design-kit's are cut by the step the widget's build uses.
 */
const inlineCss: Plugin = {
    name: 'inline-css',
    setup(build) {
        const cutter = sheetCutter();
        const toCut = new Set<string>();
        build.onResolve({ filter: /\.css\?inline$/ }, async (args) => {
            const path = args.path.replace(/\?inline$/, '');
            if (path.startsWith('.')) {
                return { path: resolve(args.resolveDir, path), namespace: 'inline-css' };
            }
            const found = await build.resolve(path, {
                resolveDir: args.resolveDir,
                kind: args.kind,
            });
            if (found.errors.length > 0) {
                throw new Error(
                    `${path} could not be found: ${found.errors.map((error) => error.text).join(', ')}`
                );
            }
            if (DESIGN_KIT_SHEET.test(args.path)) toCut.add(found.path);
            return { path: found.path, namespace: 'inline-css' };
        });
        build.onLoad({ filter: /.*/, namespace: 'inline-css' }, async (args) => {
            const css = await readFile(args.path, 'utf8');
            const { code } = await transform(toCut.has(args.path) ? await cutter.cut(css) : css, {
                loader: 'css',
                minify: true,
                target: browserFloor(),
            });
            return { contents: code, loader: 'text' };
        });
    },
};

/** The API's schema without its descriptions, cut by the step the worker's build uses. */
const cutSchema: Plugin = {
    name: 'cut-schema',
    setup(build) {
        const cutter = schemaCutter();
        build.onLoad({ filter: SCHEMA_MODULE }, () => ({
            contents: cutter.module(),
            loader: 'ts',
        }));
        build.onEnd(cutter.finish);
    },
};

const bundled = async (entry: string, plugins: readonly Plugin[] = []) => {
    const result = await build({
        entryPoints: [new URL(entry, import.meta.url).pathname],
        bundle: true,
        platform: 'browser',
        format: 'esm',
        minify: true,
        write: false,
        logLevel: 'silent',
        jsx: 'automatic',
        loader: { '.css': 'empty' },
        plugins: [inlineCss, ...plugins],
        define: {
            'import.meta.env.BASE_URL': '"/"',
            'import.meta.env.DEV': 'false',
            'process.env.NODE_ENV': '"production"',
            ...shippedRootsDefine(),
        },
        // Each workspace package's source, by the condition its exports name.
        conditions: [SOURCE_CONDITION],
        absWorkingDir: new URL('../../..', import.meta.url).pathname,
    });
    const [output] = result.outputFiles;
    expect(output).toBeDefined();
    return {
        code: output?.text ?? '',
        compressed: gzipSync(output?.contents ?? new Uint8Array()).length,
    };
};

describe('the schema probe', () => {
    it('is text of the schema’s descriptions', () => {
        expect(SCHEMA_SOURCE).toContain(SCHEMA_PROBE);
    });
});

describe('the fixture probe', () => {
    it('is the text of one of the golden queries', () => {
        expect(GOLDEN_CASES.map((golden) => golden.because)).toContain(FIXTURE_PROBE);
    });
});

/** Jasonby's name, which its logo, its line and its classes all carry and no other page does. */
const JASONBY_PROBE = /jasonby/i;

describe('the page in a browser', () => {
    it('stays within its download budget, with nothing from GraphQL or a test in it', async () => {
        const { code, compressed } = await bundled('./main.tsx');
        expect(code).not.toMatch(JASONBY_PROBE);
        expect(code).not.toContain('GraphQLError');
        expect(code).not.toContain('buildSchema');
        expect(code).not.toContain(FIXTURE_PROBE);
        expect(compressed).toBeLessThan(BUDGET_BYTES);
    }, 60_000);

    it('keeps the page for a visitor’s catalog within its own budget, with nothing from GraphQL or a test', async () => {
        const { code, compressed } = await bundled('./try/main.tsx');
        // The page offers no tour, so it carries none of one.
        expect(STOPS.filter((stop) => code.includes(stop.title))).toEqual([]);
        expect(code).not.toMatch(JASONBY_PROBE);
        expect(code).not.toContain('GraphQLError');
        expect(code).not.toContain('buildSchema');
        expect(code).not.toContain(FIXTURE_PROBE);
        expect(compressed).toBeLessThan(TRY_BUDGET_BYTES);
    }, 60_000);

    it('keeps Jasonby’s page within its own budget, with nothing from GraphQL, a test or the tour', async () => {
        const { code, compressed } = await bundled('./jasonby/main.tsx');
        // Held here, so the pages above are searched for a name this one still carries.
        expect(code).toMatch(JASONBY_PROBE);
        // The page's HTML holds the logo's shapes, and the script reads them from there.
        for (const [, drawn = ''] of jasonbyShapes.matchAll(/ d="([^"]+)"/g)) {
            expect(code).not.toContain(drawn);
        }
        expect(STOPS.filter((stop) => code.includes(stop.title))).toEqual([]);
        expect(code).not.toContain('GraphQLError');
        expect(code).not.toContain('buildSchema');
        expect(code).not.toContain(FIXTURE_PROBE);
        expect(compressed).toBeLessThan(JASONBY_BUDGET_BYTES);
    }, 60_000);

    it('keeps the font of Jasonby’s headings within its own budget, and the one its notice says how to cut', async () => {
        const font = await readFile(
            new URL('./jasonby/font/dinish-semibold.woff2', import.meta.url)
        );
        expect(font.length).toBeLessThan(JASONBY_FONT_BUDGET_BYTES);
        const notice = await readFile(
            new URL('../public/jasonby/font/NOTICE.txt', import.meta.url),
            'utf8'
        );
        expect(notice).toContain(createHash('sha256').update(font).digest('hex'));
    });
});

describe('the widget in a host page', () => {
    it('stays within its own budget, with nothing from GraphQL or a test in it', async () => {
        const { code, compressed } = await bundled('./widget/index.tsx');
        expect(code).not.toContain('GraphQLError');
        expect(code).not.toContain('buildSchema');
        expect(code).not.toContain(FIXTURE_PROBE);
        expect(compressed).toBeLessThan(WIDGET_BUDGET_BYTES);
    }, 60_000);

    it('counts no visit, since the page that embeds it is someone else\u2019s site', async () => {
        const { code } = await bundled('./widget/index.tsx');
        expect(code).not.toContain('plausible.io');
    }, 60_000);
});

describe('the demo\u2019s own pages', () => {
    it('each count visits, a page added later included', async () => {
        // Every page the build serves but the not-found page is an index.html the app keeps in git,
        // and each names its entry. Asked of git, so a page not yet added counts, and a report or a
        // build that writes one of its own is left out.
        const app = new URL('..', import.meta.url);
        const pages = execFileSync(
            'git',
            ['ls-files', '--cached', '--others', '--exclude-standard', '*index.html'],
            {
                cwd: app,
                encoding: 'utf8',
            }
        )
            .split('\n')
            .filter((path) => path.length > 0);
        expect(pages.length).toBeGreaterThan(1);
        for (const page of pages) {
            const html = await readFile(new URL(page, app), 'utf8');
            const entry = /<script type="module" src="\/(src\/[^"]+)"/.exec(html)?.[1];
            expect(entry, page).toBeDefined();
            const { code } = await bundled(`../${entry ?? ''}`);
            expect(code, page).toContain('plausible.io');
        }
    }, 120_000);

    it('leave the not-found page uncounted, since its address could hold anything', async () => {
        const html = await readFile(new URL('../404.html', import.meta.url), 'utf8');
        const entries = [...html.matchAll(/<script type="module" src="\/src\/([^"]+)"/g)];
        expect(entries.map(([, entry]) => entry)).toEqual(['not-found/main.ts']);
        const { code } = await bundled('./not-found/main.ts');
        expect(code).not.toContain('plausible.io');
    }, 60_000);
});

describe('the service worker', () => {
    it('stays within its own budget, with no test fixture or schema description in it', async () => {
        const { code, compressed } = await bundled('./worker/sw.ts', [cutSchema]);
        expect(code).not.toContain(FIXTURE_PROBE);
        expect(code).not.toContain(SCHEMA_PROBE);
        expect(compressed).toBeLessThan(WORKER_BUDGET_BYTES);
    }, 60_000);
});

describe('the catalog the demo ships', () => {
    it('stays within its download budget', () => {
        const compressed = gzipSync(JSON.stringify(generateCatalog())).length;
        expect(compressed).toBeLessThan(CATALOG_BUDGET_BYTES);
    });
});
