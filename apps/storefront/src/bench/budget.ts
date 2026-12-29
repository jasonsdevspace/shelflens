import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

import { isRecord } from '@shelflens/api';
import { PACKED_CATALOG_FILE } from '@shelflens/catalog';

import { budgetSummary, kb, sayError, writeSummary } from '../../../../scripts/summary.mjs';
import {
    BUDGET_BYTES,
    CATALOG_BUDGET_BYTES,
    FIXTURE_PROBE,
    JASONBY_BUDGET_BYTES,
    JASONBY_FONT_BUDGET_BYTES,
    READER_BUDGET_BYTES,
    SCHEMA_PROBE,
    TRY_BUDGET_BYTES,
    WIDGET_BUDGET_BYTES,
    WORKER_BUDGET_BYTES,
} from '../budgets.js';

/**
 * The download budgets, held over the files the build ships.
 *
 *   npm run budget
 *
 * Runs after `npm run storefront`. A page is the scripts its HTML loads or
 * preloads, which is what it needs before it can answer. A chunk it imports
 * later, on demand, is not part of it. The one there is, which reads a visitor's
 * file, has a budget of its own. A page's stylesheets are measured by
 * Lighthouse with the page. The widget is the one file a host page loads, the
 * service worker the one file the browser installs, and the catalog the file
 * the store's first visit indexes. Each is compressed as a server sends it, but for
 * the font of Jasonby's headings, which is compressed already and sent as it is. A
 * file past its budget, or with anything from GraphQL in it, fails the run, and
 * so does any file that carries the golden queries, the tests' own fixture, or the
 * descriptions of the API's schema. The worker carries GraphQL by design. The
 * stylesheets of the store and of the page for a visitor's catalog are searched for
 * a color of Jasonby's, so another look costs their visitors nothing. The test
 * beside the budgets searches each entry as esbuild bundles it, which catches what a
 * download should not hold before anything is built, and holds no size.
 */

const DIST = new URL('../../dist/', import.meta.url);

if (!existsSync(DIST)) {
    sayError('Nothing is built to measure. Run `npm run storefront` first.');
    process.exit(1);
}

/** The files a built page names by the patterns given, as paths in the build. */
const loadedBy = (page: string, patterns: readonly RegExp[]): readonly string[] => {
    const html = readFileSync(new URL(page, DIST), 'utf8');
    const found = patterns
        .flatMap((pattern) => [...html.matchAll(pattern)])
        .map((match) => match[1] ?? '');
    // Served under the site's base, which the build may have set, so the path is
    // read from the assets folder down. A file from anywhere else is one this
    // check does not know how to measure, and says so.
    return [...new Set(found)].map((src) => {
        const at = src.indexOf('assets/');
        if (at === -1) {
            sayError(`${page} loads ${src}, which is not among the built assets`);
            process.exit(1);
        }
        return src.slice(at);
    });
};

/** The scripts a built page loads at once: its entry and what it preloads. */
const scriptsOf = (page: string): readonly string[] =>
    loadedBy(page, [
        /<script[^>]*\ssrc="([^"]+\.js)"/g,
        /<link rel="modulepreload"[^>]*\shref="([^"]+\.js)"/g,
    ]);

/** The stylesheets a built page loads. */
const sheetsOf = (page: string): readonly string[] =>
    loadedBy(page, [/<link rel="stylesheet"[^>]*\shref="([^"]+\.css)"/g]);

/** The fonts a built page's stylesheets name. */
const fontsOf = (page: string): readonly string[] => [
    ...new Set(
        sheetsOf(page).flatMap((file) =>
            [
                ...readFileSync(new URL(file, DIST), 'utf8').matchAll(/(assets\/[^)"']+\.woff2)/g),
            ].map((match) => match[1] ?? '')
        )
    ),
];

/** The modules that only reading a file needs, which the page for a visitor's catalog leaves out. */
const READER_MODULES = [
    'csv.ts',
    'json.ts',
    'mapping.ts',
    'MappingEditor.tsx',
    'read-file.ts',
    'Review.tsx',
    'to-catalog.ts',
    'values.ts',
];

/** The built scripts that hold a module of the part that reads a file, by their source maps. */
const holding = (module: string): readonly string[] =>
    readdirSync(new URL('assets/', DIST))
        .filter((name) => name.endsWith('.js.map'))
        .filter((name) => {
            const map: unknown = JSON.parse(readFileSync(new URL(`assets/${name}`, DIST), 'utf8'));
            return (
                isRecord(map) &&
                Array.isArray(map['sources']) &&
                map['sources'].some((source) => String(source).endsWith(`/src/try/${module}`))
            );
        })
        .map((name) => `assets/${name.replace(/\.map$/, '')}`);

const readerHeldBy = READER_MODULES.map((module) => ({ module, files: holding(module) }));

/**
 * The ground Jasonby's page sets, as the build writes it in the sheet that page loads and the store
 * does not, so a change to the look needs none here. Nothing where that sheet sets none.
 */
const JASONBY_GROUND = sheetsOf('jasonby/index.html')
    .filter((file) => !sheetsOf('index.html').includes(file))
    .map((file) => /--dk-bg:[^;}]+/.exec(readFileSync(new URL(file, DIST), 'utf8'))?.[0])
    .find((ground) => ground !== undefined);

const SHIPPED: readonly {
    readonly what: string;
    readonly files: readonly string[];
    readonly budget: number;
    /** Whether GraphQL may be in it, which only the worker needs. */
    readonly graphql?: true;
    /** Whether it is sent as it is, with nothing left to compress. */
    readonly asIs?: true;
}[] = [
    { what: 'the page', files: scriptsOf('index.html'), budget: BUDGET_BYTES },
    {
        what: 'the page for a visitor’s catalog',
        files: scriptsOf('try/index.html'),
        budget: TRY_BUDGET_BYTES,
    },
    {
        what: 'the part of that page that reads a file',
        files: [...new Set(readerHeldBy.flatMap(({ files }) => files))],
        budget: READER_BUDGET_BYTES,
    },
    {
        what: 'Jasonby’s page',
        files: scriptsOf('jasonby/index.html'),
        budget: JASONBY_BUDGET_BYTES,
    },
    {
        what: 'the font of Jasonby’s headings, as it is',
        files: fontsOf('jasonby/index.html'),
        budget: JASONBY_FONT_BUDGET_BYTES,
        asIs: true,
    },
    { what: 'the widget', files: ['widget.js'], budget: WIDGET_BUDGET_BYTES },
    { what: 'the service worker', files: ['sw.js'], budget: WORKER_BUDGET_BYTES, graphql: true },
    { what: 'the catalog', files: [PACKED_CATALOG_FILE], budget: CATALOG_BUDGET_BYTES },
];

const failures: string[] = [];
// Each part as it was measured, for the run's summary.
const parts: Parameters<typeof budgetSummary>[0][number][] = [];
for (const { what, files, budget, graphql, asIs } of SHIPPED) {
    const before = failures.length;
    if (files.length === 0) failures.push(`${what} loads no file the build wrote`);
    let compressed = 0;
    for (const file of files) {
        const code = readFileSync(new URL(file, DIST));
        compressed += asIs ? code.length : gzipSync(code).length;
        const text = code.toString('utf8');
        if (!graphql && (text.includes('GraphQLError') || text.includes('buildSchema'))) {
            failures.push(`${what} carries GraphQL in ${file}`);
        }
        if (text.includes(FIXTURE_PROBE))
            failures.push(`${what} carries the golden queries in ${file}`);
        if (text.includes(SCHEMA_PROBE))
            failures.push(`${what} carries the schema’s descriptions in ${file}`);
    }
    console.log(`${what}: ${kb(compressed)} of ${kb(budget)}, in ${files.join(', ')}`);
    if (compressed >= budget) failures.push(`${what} is ${kb(compressed)}, past ${kb(budget)}`);
    parts.push({
        what,
        size: compressed,
        budget,
        problems: failures.slice(before).map((failure) => failure.replace(`${what} `, '')),
    });
}
// A module the page took back would leave the part smaller, and might fit the page's own budget.
const tryScripts = scriptsOf('try/index.html');
for (const { module, files } of readerHeldBy) {
    if (files.length === 0) failures.push(`no built script holds ${module}, which reads a file`);
    for (const file of files.filter((held) => tryScripts.includes(held))) {
        failures.push(`the page for a visitor’s catalog carries ${module} in ${file}`);
    }
}
if (JASONBY_GROUND === undefined) {
    failures.push('Jasonby’s page loads no sheet of its own that sets its ground');
} else {
    for (const [what, page] of [
        ['the page', 'index.html'],
        ['the page for a visitor’s catalog', 'try/index.html'],
    ] as const) {
        const sheets = sheetsOf(page);
        if (sheets.length === 0) failures.push(`${what} loads no stylesheet the build wrote`);
        for (const file of sheets) {
            if (readFileSync(new URL(file, DIST), 'utf8').includes(JASONBY_GROUND)) {
                failures.push(`${what} carries Jasonby’s colors in ${file}`);
            }
        }
    }
}
writeSummary(budgetSummary(parts));

if (failures.length > 0) {
    sayError(`Past the budget: ${failures.join('. ')}.`);
    process.exit(1);
}
