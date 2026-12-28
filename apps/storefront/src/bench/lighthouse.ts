import { inspect } from 'node:util';

import { chromium } from '@playwright/test';
import { launch } from 'chrome-launcher';
import lighthouse, { snapshot } from 'lighthouse';
import puppeteer, { TargetType } from 'puppeteer-core';

import { lighthouseSummary, sayError, writeSummary } from '../../../../scripts/summary.mjs';
import { GATE, judge, type Measure } from './gate.js';
import { PAGES } from './pages.js';
import { startPreview } from './preview.js';

/**
 * Lighthouse over the built demo, in two passes.
 *
 *   npm run lighthouse
 *
 * Builds the page with `npm run storefront` first, as the browser tests do. To audit
 * a build already made, run `tsx apps/storefront/src/bench/lighthouse.ts`.
 *
 * Accessibility is audited on each page as it is once ready. One tab visits
 * every page in turn, at the size of the phone Lighthouse measures as, and
 * Lighthouse takes a snapshot of that tab, so it reads the page the script
 * waited for and never loads one of its own. The tab has a storage of its
 * own, kept from one page to the next, so the page for a visitor's own
 * catalog is audited empty, as a visitor first finds it, and then with the
 * sample file loaded through the page, searching in explain mode, and the
 * widget's page under `try/` is audited over that same catalog. Every page
 * must score a hundred.
 *
 * Performance is measured on a first visit, as a phone on a slow network
 * makes it. Lighthouse loads each page in a tab of its own, in the browser's
 * default storage, which the first pass never touches, and clears all of it
 * before each page, so the worker installs, the catalog downloads and the
 * store builds while it watches. A page that a first visitor finds the same
 * as another is measured once, at the other's address. `gate.ts` holds what
 * a page must reach and how one that misses is judged. A slow start of the
 * store's worker is not held here. `npm run bench:cold` measures it. The
 * bytes of script each page carries are held to their budgets by
 * `npm run budget`, over the same build.
 */

const PORT = 4176;
/** The phone Lighthouse measures as, which a snapshot does not set for itself. */
const PHONE = {
    viewport: { width: 412, height: 823 },
    deviceScaleFactor: 1.75,
    isMobile: true,
    hasTouch: true,
};

type Report = NonNullable<Awaited<ReturnType<typeof lighthouse>>>['lhr'];

const measureOf = (report: Report): Measure => ({
    performance: report.categories['performance']?.score ?? 0,
    paint: report.audits['largest-contentful-paint']?.numericValue ?? Number.POSITIVE_INFINITY,
    shift: report.audits['cumulative-layout-shift']?.numericValue ?? Number.POSITIVE_INFINITY,
});

const describe = ({ performance, paint, shift }: Measure): string =>
    `performance ${String(Math.round(performance * 100))}, largest paint ${String(Math.round(paint))} ms, layout shift ${shift.toFixed(3)}`;

/** The accessibility audits that did not pass, named, so a failure says what to fix. */
const findingsOf = (report: Report): readonly string[] =>
    (report.categories['accessibility']?.auditRefs ?? []).flatMap((ref) => {
        const audit = report.audits[ref.id];
        return audit?.score !== null && audit !== undefined && audit.score < 1 ? [audit.id] : [];
    });

/** Each page's accessibility score, from the first pass, by its path. */
const scores = new Map<string, number>();
/** Each page as the audit judged it for performance, by its path. */
const judgedPages = new Map<string, { judged: Measure; misses: readonly string[] }>();

/** The first pass: accessibility, on each page as it is once ready. What fails is added to `failures`. */
const auditAccessibility = async (
    port: number,
    origin: string,
    failures: string[]
): Promise<void> => {
    const browserURL = `http://localhost:${String(port)}`;
    const browser = await chromium.connectOverCDP(browserURL);
    const context = await browser.newContext(PHONE);
    const page = await context.newPage();
    // Lighthouse takes a snapshot only through Puppeteer, so the same tab is found from there.
    const viewer = await puppeteer.connect({ browserURL, defaultViewport: null });
    for (const { path, prepare, ready } of PAGES) {
        if (prepare) await prepare(page, origin);
        await page.goto(`${origin}${path}`);
        if (ready) await ready(page);
        const target = await viewer.waitForTarget(
            (one) => one.type() === TargetType.PAGE && one.url() === page.url()
        );
        const tab = await target.page();
        const result =
            tab &&
            (await snapshot(tab, {
                flags: {
                    onlyCategories: ['accessibility'],
                    logLevel: 'error',
                    // Taking one resizes the tab, and nothing here reads it.
                    disableFullPageScreenshot: true,
                },
            }));
        if (!result) throw new Error(`Lighthouse returned nothing for ${path}`);
        const report = result.lhr;
        const score = Math.round((report.categories['accessibility']?.score ?? 0) * 100);
        const findings = findingsOf(report);
        const detail = findings.length > 0 ? `, ${findings.join(', ')}` : '';
        console.log(`${path}: accessibility ${String(score)}${detail}`);
        if (score < 100) failures.push(`${path} (accessibility ${String(score)})`);
        scores.set(path, score);
    }
    await viewer.disconnect();
    // Closing the context deletes its storage, the loaded catalog included.
    await context.close();
    await browser.close();
};

/**
 * The second pass: performance, on a first visit to each page but one that is the same as
 * another's. What fails is added to `failures`.
 */
const measurePerformance = async (
    port: number,
    origin: string,
    failures: string[]
): Promise<void> => {
    for (const { path, firstVisitAs } of PAGES) {
        if (firstVisitAs !== undefined) {
            console.log(`${path} on a first visit: not measured, the same page as ${firstVisitAs}`);
            continue;
        }
        const { judged, misses, traces } = await judge(async () => {
            const result = await lighthouse(`${origin}${path}`, {
                port,
                onlyCategories: ['performance'],
                logLevel: 'error',
                // Lighthouse leaves IndexedDB and local storage alone unless told, and the
                // store's worker opens databases there.
                clearStorageTypes: ['all'],
            });
            if (!result) throw new Error(`Lighthouse returned nothing for ${path}`);
            return measureOf(result.lhr);
        });
        const of = traces > 1 ? `, the middle of ${String(traces)}` : '';
        console.log(`${path} on a first visit: ${describe(judged)}${of}`);
        if (misses.length > 0) failures.push(`${path} (${misses.join(', ')})`);
        judgedPages.set(path, { judged, misses });
    }
};

const main = async () => {
    const preview = await startPreview(PORT);
    const chrome = await launch({
        chromePath: chromium.executablePath(),
        chromeFlags: ['--headless=new', '--no-sandbox'],
    });
    const failures: string[] = [];
    try {
        await auditAccessibility(chrome.port, preview.origin, failures);
        await measurePerformance(chrome.port, preview.origin, failures);
    } finally {
        // Written whatever happened, so the pages measured before a failure are still reported,
        // a page measured for accessibility alone among them.
        const reported = PAGES.flatMap(({ path, firstVisitAs }) => {
            const score = scores.get(path);
            if (score === undefined) return [];
            const short = score < 100 ? [`accessibility ${String(score)}`] : [];
            const page = { path, accessibility: score };
            if (firstVisitAs !== undefined) return [{ ...page, firstVisitAs, missed: short }];
            const measured = judgedPages.get(path);
            return measured
                ? [{ ...page, ...measured.judged, missed: [...short, ...measured.misses] }]
                : [{ ...page, missed: [...short, 'stopped before performance'] }];
        });
        writeSummary(lighthouseSummary(reported, { accessibility: 100, ...GATE }));
        preview.stop();
        try {
            chrome.kill();
        } catch {
            // Chrome was already gone, and the preview is stopped either way.
        }
    }
    if (failures.length > 0) {
        throw new Error(`short of the gate: ${failures.join(', ')}`);
    }
};

main().catch((error: unknown) => {
    // The log holds the whole stack, each line after a bar, so none starts a workflow command.
    for (const line of inspect(error).split(/\r?\n|\r/)) console.log(`| ${line}`);
    sayError(error instanceof Error ? error.message : String(error));
    process.exit(1);
});
