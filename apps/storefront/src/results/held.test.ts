// @vitest-environment node
import { FACET_LIMIT } from '@shelflens/api';
import { describe, expect, it } from 'vitest';

import { hold, inPlace } from './held.js';

const color = (...buckets: [string, number][]) => ({
    name: 'color',
    attribute: 'COLOR' as const,
    buckets: buckets.map(([value, count]) => ({ value, count })),
});
const bands = (name: string, ...counts: number[]) => ({
    name,
    attribute: 'PRICE' as const,
    ranges: counts.map((count, index) => ({ from: index, to: index + 1, count })),
});
const NARROWED = { sets: false, rating: undefined };
const WHOLE = { sets: true, rating: undefined };
const SHOES = 'shoes';
const first = [color(['Black', 9], ['White', 5], ['Navy', 2])];

describe('the places filters hold', () => {
    it('keep their order as the counts change, with a value that has no results at 0', () => {
        const held = hold(undefined, SHOES, first, WHOLE);
        const next = [color(['White', 4], ['Black', 1])];
        expect(inPlace(hold(held, SHOES, next, NARROWED), next)).toEqual([
            {
                name: 'color',
                buckets: [
                    { value: 'Black', count: 1 },
                    { value: 'White', count: 4 },
                    { value: 'Navy', count: 0 },
                ],
            },
        ]);
    });

    it('give no count to a value left out of a list that may be cut short', () => {
        const held = hold(undefined, SHOES, first, WHOLE);
        const many = Array.from({ length: FACET_LIMIT - 1 }, (_, i): [string, number] => [
            `${i}`,
            1,
        ]);
        const next = [color(['White', 2], ...many)];
        const [drawn] = inPlace(hold(held, SHOES, next, NARROWED), next);
        expect(drawn).toHaveProperty('buckets.0', { value: 'Black' });
        expect(drawn).toHaveProperty('buckets.1', { value: 'White', count: 2 });
    });

    it('give 0 to a value a short answer swaps for another', () => {
        const held = hold(undefined, SHOES, first, NARROWED);
        const next = [color(['White', 4], ['Navy', 2], ['Red', 1])];
        const [drawn] = inPlace(hold(held, SHOES, next, NARROWED), next);
        expect(drawn).toHaveProperty('buckets.0', { value: 'Black', count: 0 });
    });

    it.each([
        ['another search', 'jacket', NARROWED],
        ['an answer with no filters on', SHOES, WHOLE],
    ])('start afresh, by count, for %s', (_name, search, how) => {
        const held = hold(undefined, SHOES, first, WHOLE);
        const next = [color(['White', 4], ['Black', 1])];
        expect(hold(held, search, next, how).facets).toHaveProperty('color', ['White', 'Black']);
    });

    it('are the same object while nothing moves, so holding them draws nothing', () => {
        const held = hold(undefined, SHOES, first, WHOLE);
        expect(hold(held, SHOES, [color(['White', 1])], NARROWED)).toBe(held);
    });

    it('keep a price band at 0, and put one that comes back in its own place', () => {
        const held = hold(undefined, SHOES, [bands('price', 0, 5, 3)], NARROWED);
        const next = [bands('price', 2, 0, 3)];
        const [drawn] = inPlace(hold(held, SHOES, next, NARROWED), next);
        expect(drawn).toHaveProperty('ranges', [
            { from: 0, to: 1, count: 2 },
            { from: 1, to: 2, count: 0 },
            { from: 2, to: 3, count: 3 },
        ]);
    });

    it('keep a rating band whose count draws level with a stricter one', () => {
        const held = hold(undefined, SHOES, [bands('rating', 1, 4, 4)], WHOLE);
        const next = [bands('rating', 1, 1, 1)];
        const [drawn] = inPlace(hold(held, SHOES, next, NARROWED), next);
        expect(drawn).toHaveProperty('ranges.length', 2);
    });
});
