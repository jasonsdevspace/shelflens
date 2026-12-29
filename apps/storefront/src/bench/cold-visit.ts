import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

import { chromium, type Page } from '@playwright/test';
import { PACKED_CATALOG_FILE } from '@shelflens/catalog';

import { formatCount } from '../format/count.js';
import { DEFAULT_LOCALE } from '../format/locale.js';
import { CATALOG_ROW_CAP } from '../try/limits.js';
import { sampleCsv } from '../try/sample.js';
import type { StartedMessage } from '../worker/handle.js';
import { startPreview } from './preview.js';
import { megabytes, type Recorded, recorded, recordedTable } from './record.js';
import { PHONE_SLOWDOWN } from './sizes.js';
import { SLOW_LINE, startSlowLine } from './slow-line.js';

/**
 * Measures a cold first visit to the built demo, as a shopper has it.
 *
 *   npm run bench:cold
 *
 * Each run is a fresh browser context: no worker, no cache, no catalog.
 * It records when the page was ready to search, how long the worker spent
 * downloading the catalog, opening it and building the store, and how long
 * the first suggestion took after typing. Writes the raw results as JSON and
 * a readable report beside them.
 *
 * Then the same visit over a slow phone connection, with the page's
 * processor slowed, where most of the wait is what comes down.
 *
 * Then the same for a visitor's own catalog at the cap: a file of that
 * many products loaded at try/ as a visitor loads it, timed from picking
 * it to the review, from pressing search to the store answering, from the
 * search box to the first results drawn, and from a key to its
 * suggestion. Once as the laptop runs it, and once with the processor
 * slowed four times, as Lighthouse slows it for a phone, since the cap was
 * chosen for a phone to start its store within two seconds.
 */

const PORT = 4175;
const SLOW_PORT = 4177;
const RUNS = Number(process.env['RUNS'] ?? 5);
const SLOW_RUNS = Number(process.env['SLOW_RUNS'] ?? 7);
const CAP_RUNS = Number(process.env['CAP_RUNS'] ?? 3);
const OUT = 'docs/benchmarks/cold-visit';

interface Run {
    readonly readyMs: number;
    readonly downloadMs: number;
    readonly openMs: number;
    readonly buildMs: number;
    readonly firstSuggestionMs: number;
}

interface Marks {
    started?: StartedMessage;
}

/** When the search box and what it answers were seen, by the page itself, as performance.now(). */
interface SearchMarks {
    ready?: number;
    rested?: number;
    typed?: number;
    suggested?: number;
}

/** The page's window, with the marks the benchmark leaves on it for the harness to read. */
type Marked = Window & { marks?: Marks; searchMarks?: SearchMarks; capMarks?: CapMarks };

/**
 * Marks the box showing, the first results drawn, the first key and the first suggestion from
 * inside the page, on the store's page and at try/ alike. The harness looks for what it waits for
 * at growing intervals of up to half a second, so a figure it timed would hold the wait to its
 * next look.
 */
const markSearch = () => {
    const marks: SearchMarks = {};
    const shared: Marked = window;
    shared.searchMarks = marks;
    document.addEventListener(
        'input',
        (event) => {
            if (event.target instanceof Element && event.target.role === 'combobox') {
                marks.typed ??= performance.now();
            }
        },
        true
    );
    let drawing = false;
    new MutationObserver(() => {
        const now = performance.now();
        if (document.querySelector('[role="combobox"]')) marks.ready ??= now;
        if (marks.ready !== undefined && !drawing && document.querySelector('main [data-sku]')) {
            drawing = true;
            // The first turn after the frame that draws the results, since working out their styles
            // and layout holds the page as long as writing them does.
            requestAnimationFrame(() => {
                setTimeout(() => {
                    marks.rested = performance.now();
                });
            });
        }
        if (marks.typed !== undefined && document.querySelector('[role="option"]')) {
            marks.suggested ??= now;
        }
    }).observe(document, { childList: true, subtree: true, attributes: true });
};

/**
 * Types once the first results are drawn, so a key never waits behind them, and gives each step as
 * the page marked it.
 */
const firstSuggestion = async (page: Page, phrase: string): Promise<Required<SearchMarks>> => {
    await page.waitForFunction(
        () => {
            const shared: Marked = window;
            return shared.searchMarks?.rested !== undefined;
        },
        undefined,
        { timeout: 120_000 }
    );
    await page.getByRole('combobox', { name: 'Search the store' }).fill(phrase);
    // The listbox can appear before it has anything in it, so the wait is for an option inside
    // the one named Suggestions. The page's own selects hold options too, and those are never
    // shown, and a list of recent searches is named by its heading instead.
    await page
        .getByRole('listbox', { name: 'Suggestions' })
        .getByRole('option')
        .first()
        .waitFor({ timeout: 60_000 });
    const marks = await page.evaluate(() => {
        const shared: Marked = window;
        return shared.searchMarks ?? {};
    });
    const { ready, rested, typed, suggested } = marks;
    if (
        ready === undefined ||
        rested === undefined ||
        typed === undefined ||
        suggested === undefined
    ) {
        throw new Error(`the page did not mark every step: ${JSON.stringify(marks)}`);
    }
    return { ready, rested, typed, suggested };
};

/** Slows the page's processor, as Lighthouse slows it for a phone. Its worker is not slowed. */
const slowProcessor = async (page: Page, slowdown: number) => {
    if (slowdown === 1) return;
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: slowdown });
};

const visit = async (origin: string, slowdown = 1): Promise<Run> => {
    const browser = await chromium.launch();
    const context = await browser.newContext();
    const page = await context.newPage();
    await slowProcessor(page, slowdown);
    // Listen for the worker before the page registers it, so the message is not missed.
    await page.addInitScript(() => {
        const marks: Marks = {};
        const shared: Marked = window;
        shared.marks = marks;
        // Checked inline because the script runs in the page, where it can import nothing, and
        // tsx wraps any function named here in a helper of its own that the page lacks. A
        // message with no data, or data of another shape, is not the one waited for.
        navigator.serviceWorker.addEventListener('message', (event: MessageEvent<unknown>) => {
            const { data } = event;
            if (
                typeof data === 'object' &&
                data !== null &&
                'type' in data &&
                data.type === 'shelflens:started' &&
                'downloadMs' in data &&
                typeof data.downloadMs === 'number' &&
                'openMs' in data &&
                typeof data.openMs === 'number' &&
                'buildMs' in data &&
                typeof data.buildMs === 'number'
            ) {
                marks.started = {
                    type: data.type,
                    downloadMs: data.downloadMs,
                    openMs: data.openMs,
                    buildMs: data.buildMs,
                };
            }
        });
    });
    await page.addInitScript(markSearch);
    await page.goto(`${origin}/`);
    const { ready, typed, suggested } = await firstSuggestion(page, 'trail');
    const { started } = await page.evaluate(() => {
        const shared: Marked = window;
        if (!shared.marks) throw new Error('the page script never ran, so nothing was marked');
        return shared.marks;
    });
    await browser.close();
    if (!started) throw new Error('the worker never said how the store started');
    return {
        readyMs: ready,
        downloadMs: started.downloadMs,
        openMs: started.openMs,
        buildMs: started.buildMs,
        firstSuggestionMs: suggested - typed,
    };
};

interface CapRun {
    /** Reading the file, guessing the mapping and making the catalog, in the page. */
    readonly readMs: number;
    /** From pressing search to the store answering: the catalog sent, checked and built. */
    readonly buildMs: number;
    /** The worker's share of that: reading the catalog, checking it and building the store. */
    readonly workerMs: number;
    /** From the search box showing to the first results drawn, when the page can take a key. */
    readonly restMs: number;
    /** From a key in the box, once the page is at rest, to its first suggestion. */
    readonly answerMs: number;
}

/** The worker's own timing of a catalog load, from the Server-Timing header it answers with. */
const workerShare = (header: string | undefined): number =>
    Number(/catalog;dur=([\d.]+)/.exec(header ?? '')?.[1] ?? Number.NaN);

/** When each step of loading a file was seen, by the page itself, as performance.now(). */
interface CapMarks {
    picked?: number;
    reviewed?: number;
    pressed?: number;
}

/**
 * Marks each step from inside the page as it happens, so no interval holds the
 * test harness's own round trips, which a slowed processor would slow as well.
 */
const markCapSteps = () => {
    const marks: CapMarks = {};
    const shared: Marked = window;
    shared.capMarks = marks;
    document.addEventListener('change', () => (marks.picked ??= performance.now()), true);
    document.addEventListener(
        'click',
        (event) => {
            const button = event.target instanceof Element ? event.target.closest('button') : null;
            if (button && /^Search [\d,]+ products$/.test(button.textContent)) {
                marks.pressed ??= performance.now();
            }
        },
        true
    );
    new MutationObserver(() => {
        const now = performance.now();
        if (marks.picked !== undefined && marks.reviewed === undefined) {
            const buttons = [...document.querySelectorAll('button')];
            if (buttons.some((b) => /^Search [\d,]+ products$/.test(b.textContent)))
                marks.reviewed = now;
        }
    }).observe(document, { childList: true, subtree: true, attributes: true });
};

/** A visitor's catalog at the cap, loaded and searched in a fresh browser. */
const capVisit = async (origin: string, file: string, slowdown: number): Promise<CapRun> => {
    const browser = await chromium.launch();
    try {
        const context = await browser.newContext();
        const page = await context.newPage();
        await slowProcessor(page, slowdown);
        await page.addInitScript(markCapSteps);
        await page.addInitScript(markSearch);
        await page.goto(`${origin}/try/`);
        await page.getByRole('heading', { level: 1, name: 'Search your own products' }).waitFor();
        await page.getByLabel('Choose a file').setInputFiles(file);
        const search = page.getByRole('button', { name: /^Search [\d,]+ products$/ });
        await search.waitFor({ timeout: 120_000 });
        const loaded = page.waitForResponse(
            (response) =>
                response.url().endsWith('/try/catalog') && response.request().method() === 'PUT',
            { timeout: 120_000 }
        );
        await search.click();
        const workerMs = workerShare((await loaded).headers()['server-timing']);
        const { ready, rested, typed, suggested } = await firstSuggestion(page, 'bag');
        const marks = await page.evaluate(() => {
            const shared: Marked = window;
            if (!shared.capMarks)
                throw new Error('the page script never ran, so nothing was marked');
            return shared.capMarks;
        });
        const { picked, reviewed, pressed } = marks;
        if (picked === undefined || reviewed === undefined || pressed === undefined) {
            throw new Error(`the page did not mark every step: ${JSON.stringify(marks)}`);
        }
        return {
            readMs: reviewed - picked,
            buildMs: ready - pressed,
            workerMs,
            restMs: rested - ready,
            answerMs: suggested - typed,
        };
    } finally {
        await browser.close();
    }
};

const median = (values: readonly number[]): number => {
    const sorted = [...values].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

const ms = (value: number): string => `${value.toFixed(0)} ms`;
const kb = (bytes: number): string => `${(bytes / 1024).toFixed(0)} KB`;

/** A table of visits, with the middle of each column under them. */
const visitTable = (runs: readonly Run[]): string => {
    const row = (name: string, of: (step: (run: Run) => number) => number) =>
        `| ${name} | ${ms(of((r) => r.readyMs))} | ${ms(of((r) => r.downloadMs))} | ${ms(of((r) => r.openMs))} | ${ms(of((r) => r.buildMs))} | ${ms(of((r) => r.firstSuggestionMs))} |`;
    return [
        '| Run | Ready to search | Catalog and rules downloaded | Catalog opened | Store built | First suggestion |',
        '| --- | --------------- | ---------------------------- | -------------- | ----------- | ---------------- |',
        ...runs.map((run, i) => row(String(i + 1), (step) => step(run))),
        row('Median', (step) => median(runs.map(step))),
    ].join('\n');
};

const report = (
    runs: readonly Run[],
    sizes: { catalog: number; page: number; worker: number },
    recorded: Recorded
): string => `# Cold first visit

Run \`npm run bench:cold\` to reproduce it. The raw results are in [cold-visit.json](cold-visit.json).

A first visit with nothing cached: the page downloads, registers the worker, the worker
downloads the catalog and the rules, opens the catalog and builds the store, claims the page, and
the shopper can search. Each run is a fresh browser context against the production build. In this
first table it is served locally, so the numbers leave out the network and show what the browser
itself has to do.

${recordedTable(recorded)}

What a first visit downloads, each as a server sends it:

| Catalog (gzip) | Page (gzip) | Worker (gzip) |
| -------------- | ----------- | ------------- |
| ${kb(sizes.catalog)} | ${kb(sizes.page)} | ${kb(sizes.worker)} |

${visitTable(runs)}

"Ready to search" is measured from the start of navigation to the search box appearing, which
happens once the worker has claimed the page. The worker reports its own three timings. The first
suggestion is measured from typing to the first suggestion appearing, and includes the popover's
pause for the typing to stop. The page marks each of these moments itself, and the typing starts
once the first results are drawn. Records before 2026-12-20 timed both from outside the page, which
added the wait until the harness next looked.
`;

const slowReport = (runs: readonly Run[]): string => `
## Over a slow phone connection

The same visit over a line of ${SLOW_LINE.kilobitsPerSecond / 1000} Mbps, shared by everything that comes down. Each answer waits a
round trip of ${SLOW_LINE.roundTripMs} ms first, and the first on a connection waits two more. The page's processor is
slowed ${PHONE_SLOWDOWN} times. A browser's own slowing does not reach what a worker downloads, so the slow line
sits in front of the server, and the worker's processor is not slowed.

${visitTable(runs)}

### What packing the catalog changed

Until 2026-12-28 the worker downloaded the catalog whole, 332 KB compressed. A build that did so, at
\`38bf89e\`, and the same build with the catalog packed were then visited in turn on the same laptop,
over this line, seven times each. These are the medians, with the range of the runs:

| Catalog | Ready to search | Catalog and rules downloaded | Catalog opened | Store built |
| ------- | --------------- | ---------------------------- | -------------- | ----------- |
| Whole | 4512 ms (4504 to 4535) | 1921 ms (1911 to 1931) | none | 62 ms (61 to 63) |
| Packed | 3195 ms (3186 to 3206) | 596 ms (593 to 603) | 3 ms (3 to 4) | 63 ms (61 to 65) |

The runs behind "Ready to search", in milliseconds, were 4517, 4504, 4510, 4530, 4535, 4512 and 4512
with the catalog whole, and 3194, 3193, 3195, 3206, 3206, 3196 and 3186 with it packed.

The live site's host compresses less than this server does, and sent the whole catalog as 355 KB.
None of this was measured on a real phone.
`;

/**
 * The wait on a phone. The browser slows the page but cannot slow the worker,
 * so the worker's share is measured as it ran and scaled here.
 */
const phoneWait = (run: CapRun): number => run.buildMs + run.workerMs * (PHONE_SLOWDOWN - 1);

const capRows = (label: string, runs: readonly CapRun[], phone: boolean): string => {
    const row = (name: string, run: CapRun, wait: number | undefined) =>
        `| ${name} | ${ms(run.readMs)} | ${ms(run.buildMs)} | ${ms(run.workerMs)} | ${wait === undefined ? 'as measured' : ms(wait)} | ${ms(run.restMs)} | ${ms(run.answerMs)} |`;
    const middle: CapRun = {
        readMs: median(runs.map((r) => r.readMs)),
        buildMs: median(runs.map((r) => r.buildMs)),
        workerMs: median(runs.map((r) => r.workerMs)),
        restMs: median(runs.map((r) => r.restMs)),
        answerMs: median(runs.map((r) => r.answerMs)),
    };
    return [
        ...runs.map((run, i) => row(`${label} ${i + 1}`, run, phone ? phoneWait(run) : undefined)),
        row(`${label}, median`, middle, phone ? median(runs.map(phoneWait)) : undefined),
    ].join('\n');
};

const capReport = (
    laptop: readonly CapRun[],
    phone: readonly CapRun[],
    fileBytes: number
): string => `
## A visitor's catalog at the cap

The page at \`try/\` with a file of ${formatCount(CATALOG_ROW_CAP, DEFAULT_LOCALE)} products, the cap,
written as the sample is and ${megabytes(fileBytes)} as a CSV. Each run is a fresh
browser: the file is picked, read and mapped in the page, then search is pressed and the catalog
goes to the page's own worker, which checks it and builds the store. "Laptop" is the machine as
it is. "Phone" slows the processor ${PHONE_SLOWDOWN} times, as Lighthouse slows it for mobile, but a browser
can slow only the page and not its worker, so the worker times its own share and the wait on a
phone scales that share too. The cap was chosen for a phone to start its store within two
seconds, and that column is the wait.

| Run | Reading the file | Pressing search to searching | The worker's share | Wait on a phone | Box to results drawn | Key to suggestion |
| --- | ---------------- | ---------------------------- | ------------------ | --------------- | -------------------- | ----------------- |
${capRows('Laptop', laptop, false)}
${capRows('Phone', phone, true)}

"Reading the file" is from picking it to the review being ready, and includes guessing the
mapping and making the whole catalog. "Pressing search to searching" includes sending the
catalog to the worker, its check, the build and the store's first page, as measured, with the
worker at full speed. The worker's share is its own work: reading the catalog it was sent, checking
it, versioning it and building the store, without the transfer of the file or any wait behind
another build. "Box to results drawn" is from the search box showing to the first results being
drawn, and a key pressed in that time can wait for the drawing. "Key to suggestion" is from typing,
once those results are drawn, to the first suggestion. It includes the popover's pause for the
typing to stop, and on a phone its answer from the worker is not slowed either. Every interval is
marked by the page itself as it happens.

### What the last column held before

Until 2026-12-20 this table ended in one figure, from the search box showing to the first
suggestion. On the phone it read 135 ms on 2026-11-04, at \`2d919c0\`, and 257 ms on 2026-12-19, at
\`0bfdb12\`. Both builds were then measured again on the same laptop, by a script that visited them in
turn and marked the two steps that took its place. These are the medians for the phone, with the
range of the runs:

| Build | Box to results drawn | Key to suggestion |
| ----- | -------------------- | ----------------- |
| \`2d919c0\` | 88 ms (86 to 93) | 109 ms (107 to 110) |
| \`0bfdb12\` | 126 ms (123 to 139) | 109 ms (108 to 110) |

The runs behind the drawing, in milliseconds, were 93, 89, 88, 86, 87, 89, 87 and 88 at \`2d919c0\`,
and 139, 127, 132, 123, 123, 133, 123 and 125 at \`0bfdb12\`. Compare these two builds with each other
and not with the table above, since one build can read 10 ms apart or more from one set of runs to
the next.

A key's answer is the same in both builds. The results are drawn about 40 ms later, in good part
because the pages took up the style sheets of design-kit, the author's design system, between the
two. The browser tries many of their rules on each element it draws, and most are for pieces this
page does not use. The clearest single step came with the move to design-kit 0.9.11, which took that
time from 115 ms to 134 ms in one set of runs and from 122 ms to 131 ms in another.

The rest of the rise was the harness. It looked for the box at growing intervals and typed once it
saw it. Once the results took longer to draw, its look usually fell during or after the drawing
instead of before it, so it typed about 130 ms later. Even one build could read 100 ms apart from
run to run.

The phone is simulated: Chromium on a laptop, with the page's processor slowed 4 times. None of
this was measured on a real phone.
`;

const gzipped = (path: string): number => gzipSync(readFileSync(path)).length;

const main = async () => {
    const preview = await startPreview(PORT);
    try {
        const runs: Run[] = [];
        for (let i = 0; i < RUNS; i += 1) runs.push(await visit(preview.origin));
        const slow: Run[] = [];
        const line = await startSlowLine(preview.origin, SLOW_PORT);
        try {
            for (let i = 0; i < SLOW_RUNS; i += 1) {
                slow.push(await visit(line.origin, PHONE_SLOWDOWN));
            }
        } finally {
            line.stop();
        }
        const dist = 'apps/storefront/dist';
        // The store's page is every script its HTML loads, entry and preloads, since the
        // build splits what the pages share into chunks of their own.
        const html = readFileSync(`${dist}/index.html`, 'utf8');
        const scripts = [...html.matchAll(/(?:src|href)="[^"]*?(assets\/[^"]+\.js)"/g)].map(
            (match) => match[1] ?? ''
        );
        const sizes = {
            catalog: gzipped(`${dist}/${PACKED_CATALOG_FILE}`),
            page: [...new Set(scripts)].reduce(
                (sum, script) => sum + gzipped(`${dist}/${script}`),
                0
            ),
            worker: gzipped(`${dist}/sw.js`),
        };
        const folder = mkdtempSync(join(tmpdir(), 'shelflens-cap-'));
        const file = join(folder, 'at-the-cap.csv');
        writeFileSync(file, sampleCsv(CATALOG_ROW_CAP));
        const fileBytes = readFileSync(file).length;
        const atCap: { laptop: CapRun[]; phone: CapRun[] } = { laptop: [], phone: [] };
        try {
            for (let i = 0; i < CAP_RUNS; i += 1) {
                atCap.laptop.push(await capVisit(preview.origin, file, 1));
                atCap.phone.push(await capVisit(preview.origin, file, PHONE_SLOWDOWN));
            }
        } finally {
            rmSync(folder, { recursive: true, force: true });
        }
        const run = recorded();
        const text =
            report(runs, sizes, run) +
            slowReport(slow) +
            capReport(atCap.laptop, atCap.phone, fileBytes);
        writeFileSync(
            `${OUT}.json`,
            `${JSON.stringify({ recorded: run, sizes, runs, slow: { line: SLOW_LINE, runs: slow }, atCap }, null, 2)}\n`
        );
        writeFileSync(`${OUT}.md`, text);
        console.log(text);
    } finally {
        preview.stop();
    }
};

main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
});
