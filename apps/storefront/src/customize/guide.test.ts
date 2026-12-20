import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type {
    Layout,
    MastheadPieces,
    Parts,
    ProductPieces,
    ResultsPieces,
    ToolPieces,
} from '../app/parts.js';

/*
 * The guide shows code from the repository's own files, each named in the sample's title, and says
 * what every part of the store is for. These hold it to both.
 */

const STOREFRONT = join(__dirname, '..', '..');
const read = (path: string) => readFileSync(join(STOREFRONT, path), 'utf8');

const page = new DOMParser().parseFromString(read('customize/index.html'), 'text/html');

/** Code with no indentation and no empty lines, so a sample can start at the edge of its block. */
const flat = (code: string) =>
    code
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '')
        .join('\n');

/** Code as the guide may show it, with its block comments left out. */
const bare = (code: string) => code.replace(/\/\*[\s\S]*?\*\//g, '');

/**
 * The section that covers each part, each region of the layout and each piece a region is handed.
 * The types name them all, so one added to the store does not compile until it has a section here.
 */
const PARTS: Readonly<Record<keyof Parts, string>> = {
    suggestion: 'suggestion',
    card: 'card',
    layout: 'layout',
};
const REGIONS: Readonly<Record<keyof Layout, string>> = {
    masthead: 'masthead',
    tools: 'tools',
    results: 'results',
    product: 'product',
    drawers: 'filters',
    filtersLabel: 'filters',
};
const PIECES: {
    readonly masthead: Readonly<Record<keyof MastheadPieces, string>>;
    readonly tools: Readonly<Record<keyof ToolPieces, string>>;
    readonly results: Readonly<Record<keyof ResultsPieces, string>>;
    readonly product: Readonly<Record<keyof ProductPieces, string>>;
} = {
    masthead: { brand: 'masthead', search: 'masthead', categories: 'masthead' },
    tools: { viewer: 'tools', explain: 'tools', rules: 'tools', tour: 'tools' },
    results: {
        trail: 'results',
        heading: 'results',
        filters: 'results',
        filterKinds: 'filters',
        sort: 'results',
        chips: 'results',
        explain: 'results',
        rules: 'results',
        edit: 'results',
        products: 'results',
    },
    product: {
        product: 'product',
        lead: 'product',
        back: 'product',
        summary: 'product',
        description: 'product',
        sizes: 'product',
        rail: 'product',
    },
};

/** What a section names in its words and its tables, its samples aside, up to the next heading. */
const namedIn = (id: string): string[] => {
    const heading = page.getElementById(id);
    if (!heading) return [];
    const named: string[] = [];
    let at = heading.nextElementSibling;
    while (at && !at.matches('h2, h3')) {
        if (!at.matches('pre')) {
            named.push(...[...at.querySelectorAll('code')].map((code) => code.textContent));
        }
        at = at.nextElementSibling;
    }
    return named;
};

describe('the guide to making the store your own', () => {
    it('shows code that is in the file it names', () => {
        const samples = [...page.querySelectorAll('pre')];
        expect(samples.length).toBeGreaterThan(0);
        const untrue = samples.flatMap((block) => {
            const title = page.getElementById(block.getAttribute('aria-labelledby') ?? '');
            const path = title?.querySelector('code')?.textContent;
            const shown = flat(block.textContent);
            if (path === undefined || shown === '') return [block.outerHTML];
            const file = read(path);
            // A file written for the guide is shown whole, and one of the store's in part.
            const whole = path.startsWith('src/customize/');
            const same = [file, bare(file)].some((code) =>
                whole ? flat(code) === shown : flat(code).includes(shown)
            );
            return same ? [] : [title?.textContent];
        });
        expect(untrue).toEqual([]);
    });

    it.each([
        ...Object.entries(PARTS),
        ...Object.entries(REGIONS),
        ...Object.values(PIECES).flatMap((pieces) => Object.entries(pieces)),
    ])('names %s in the section on %s', (name, section) => {
        expect(namedIn(section)).toContain(name);
    });

    it('lists every part, each with what it changes and a link to its section', () => {
        const rows = [...page.querySelectorAll('table[aria-labelledby="parts-all"] tbody tr')];
        const listed = rows.map((row) => [
            row.querySelector('th code')?.textContent,
            row.querySelector('a')?.getAttribute('href'),
        ]);
        expect(listed).toEqual(Object.entries(PARTS).map(([name, id]) => [name, `#${id}`]));
        expect(rows.filter((row) => !row.querySelector('td')?.textContent.trim())).toEqual([]);
    });

    it('names in each step of the drawing what is in its file, or in a file of a step before it', () => {
        const steps = [...page.querySelectorAll('.drawing-words')];
        expect(steps.length).toBeGreaterThan(0);
        let files = '';
        const lost = steps.flatMap((step) => {
            const [path = '', ...names] = [...step.querySelectorAll('code')].map(
                ({ textContent }) => textContent
            );
            files += read(path);
            return names.filter((name) => !files.includes(name)).map((name) => `${path}: ${name}`);
        });
        expect(lost).toEqual([]);
    });

    it('links each of its contents, and every other link within it, to a heading or the contents', () => {
        const links = [...page.querySelectorAll('main a[href^="#"]')];
        const listed = [...page.querySelectorAll('.dk-contents a')];
        expect(listed.length).toBeGreaterThan(0);
        const lost = links.filter(
            (link) =>
                !page
                    .getElementById((link.getAttribute('href') ?? '').slice(1))
                    ?.matches('h2, h3, #contents')
        );
        expect(lost.map((link) => link.outerHTML)).toEqual([]);
        // Every section is in the contents, and every heading has an address.
        expect(listed.map((link) => link.getAttribute('href'))).toEqual(
            expect.arrayContaining([...page.querySelectorAll('main h2')].map(({ id }) => `#${id}`))
        );
        expect([...page.querySelectorAll('main :is(h2, h3)')].filter(({ id }) => !id)).toEqual([]);
    });
});
