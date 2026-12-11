// @vitest-environment node
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { KEY as SESSION_KEY } from '../events/session.js';
import { recentKeyFor } from '../search/recent.js';
import { KEY as TOUR_KEY, STOP_KEY as TOUR_STOP_KEY } from '../tour/seen.js';
import { storageFor } from '../worker/storage.js';

/*
 * The privacy page names each place the demo keeps something in the browser, under the name the
 * code gives it, so a store added or renamed fails here until the page says so.
 */

const app = new URL('../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, app), 'utf8');

const PATH = 'privacy/index.html';
const page = read(PATH);

/** Every name the page sets in code, which is how it names a store. */
const named = new Set([...page.matchAll(/<code>([^<]+)<\/code>/g)].map((match) => match[1]));

/** Every store the code keeps, by its name in the browser. */
const STORES = [
    recentKeyFor('/', '/'),
    recentKeyFor('/try/', '/'),
    TOUR_KEY,
    TOUR_STOP_KEY,
    SESSION_KEY,
    ...(['demo', 'try'] as const).flatMap((kind) => {
        const { answers, events, rules, catalog } = storageFor(kind);
        return catalog === undefined ? [answers, events, rules] : [answers, events, rules, catalog];
    }),
];

const MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
];

describe('the privacy page', () => {
    it('names every store the demo keeps, and none it does not', () => {
        expect(named).toEqual(new Set(STORES));
    });

    it('says when it took effect as a month and year, beside the history of its own file', () => {
        const [, date, words] =
            /In effect since <time datetime="(\d{4}-\d{2})">([^<]+)<\/time>/.exec(page) ?? [];
        const [year, month] = (date ?? '').split('-').map(Number);
        expect(words).toBe(`${MONTHS[(month ?? 0) - 1] ?? ''} ${String(year)}`);
        expect(page).toContain(
            `href="https://github.com/jasonsdevspace/shelflens/commits/main/apps/storefront/${PATH}"`
        );
    });

    it('is linked from the about page', () => {
        expect(read('about/index.html')).toContain('href="../privacy/"');
    });

    it('has the landmarks and the headings an audit looks for', () => {
        expect(page).toContain('<html lang="en">');
        expect(page.match(/<h1[ >]/g)).toHaveLength(1);
        expect(page).toContain('href="#main-content"');
        expect(page).toContain('<main class="dk-explainer" id="main-content" tabindex="-1">');
        const sections = page.match(/<section[\s>][\s\S]*?<\/section>/g) ?? [];
        expect(sections.length).toBeGreaterThan(1);
        for (const section of sections) expect(section).toMatch(/^<section>\s*<h2 id="/);
    });
});
