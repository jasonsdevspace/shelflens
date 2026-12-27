import { describe, expect, it } from 'vitest';

import { buildIndex } from './index-builder.js';
import { createEngine } from './search.js';
import { type Document, type EngineConfig, EngineError, type Facet } from './types.js';

const shoe = (
    id: string,
    brand: string,
    colors: string[],
    price: number,
    rating?: number
): Document => ({
    id,
    text: { name: `${brand} ${id} shoe` },
    attributes: { brand, color: colors, price, ...(rating !== undefined && { rating }) },
});

const documents: Document[] = [
    shoe('s1', 'Northwind', ['Red', 'Black'], 5000, 4.5),
    shoe('s2', 'Northwind', ['Blue'], 7000, 3.5),
    shoe('s3', 'Ostara', ['Red'], 9000),
    shoe('s4', 'Ostara', ['Blue', 'White'], 12000, 4.0),
    shoe('s5', 'Ridgeback', ['Black'], 15000, 5.0),
];

const config: EngineConfig = {
    fields: { name: { weight: 1 } },
    attributes: { brand: 'keyword', color: 'keyword', price: 'number', rating: 'number' },
    facets: {
        brand: { kind: 'keyword', attribute: 'brand' },
        color: { kind: 'keyword', attribute: 'color', maxBuckets: 2 },
        price: {
            kind: 'range',
            attribute: 'price',
            ranges: [{ to: 7000 }, { from: 7000, to: 12000 }, { from: 12000 }],
        },
        rating: { kind: 'stats', attribute: 'rating' },
    },
};

const engine = createEngine(documents, config);
const facet = (facets: readonly Facet[], name: string) => facets.find((f) => f.name === name);

describe('facet counts', () => {
    it('counts every value of a keyword facet, most common first', () => {
        const { facets } = engine.search({ facets: ['brand'] });
        expect(facet(facets, 'brand')).toEqual({
            name: 'brand',
            attribute: 'brand',
            kind: 'keyword',
            buckets: [
                { kind: 'value', value: 'Northwind', count: 2 },
                { kind: 'value', value: 'Ostara', count: 2 },
                { kind: 'value', value: 'Ridgeback', count: 1 },
            ],
        });
    });

    it('counts a document once for each of its values and caps the list', () => {
        const { facets } = engine.search({ facets: ['color'] });
        expect(facet(facets, 'color')).toMatchObject({
            buckets: [
                { value: 'Black', count: 2 },
                { value: 'Blue', count: 2 },
            ],
        });
    });

    it('counts documents into ranges whose upper bound is exclusive', () => {
        const { facets } = engine.search({ facets: ['price'] });
        expect(facet(facets, 'price')).toMatchObject({
            kind: 'range',
            buckets: [
                { to: 7000, count: 1 },
                { from: 7000, to: 12000, count: 2 },
                { from: 12000, count: 2 },
            ],
        });
    });

    it('counts a document in every band it falls in when bands overlap', () => {
        const overlapping = createEngine(documents, {
            ...config,
            facets: {
                price: {
                    kind: 'range',
                    attribute: 'price',
                    ranges: [{ to: 10000 }, { from: 5000 }],
                },
            },
        });
        expect(facet(overlapping.search({}).facets, 'price')).toMatchObject({
            buckets: [
                { to: 10000, count: 3 },
                { from: 5000, count: 5 },
            ],
        });
    });

    it('reports the smallest and largest value, skipping documents without one', () => {
        const { facets } = engine.search({ facets: ['rating'] });
        expect(facet(facets, 'rating')).toEqual({
            name: 'rating',
            attribute: 'rating',
            kind: 'stats',
            count: 4,
            min: 3.5,
            max: 5,
        });
    });

    it('reports a stats facet with no values as empty', () => {
        const { facets } = engine.search({
            query: 's3',
            filters: [{ attribute: 'brand', eq: 'Ostara' }],
            facets: ['rating'],
        });
        expect(facet(facets, 'rating')).toEqual({
            name: 'rating',
            attribute: 'rating',
            kind: 'stats',
            count: 0,
        });
    });

    it('counts all configured facets by default and none when asked for none', () => {
        expect(engine.search({}).facets.map((f) => f.name)).toEqual([
            'brand',
            'color',
            'price',
            'rating',
        ]);
        expect(engine.search({ facets: [] }).facets).toEqual([]);
    });

    it('returns a facet named more than once only in the place it was first named', () => {
        const once = engine.search({ facets: ['price', 'brand'] }).facets;
        const twice = engine.search({ facets: ['price', 'brand', 'price', 'brand', 'brand'] });
        expect(twice.facets).toEqual(once);
    });

    it('refuses a facet nobody configured', () => {
        expect(() => engine.search({ facets: ['size'] })).toThrow(EngineError);
        expect(() => engine.search({ facets: ['brand', 'brand', 'size'] })).toThrow(EngineError);
    });
});

/*
 * The property that makes facets usable. Picking "Red" must not drop
 * "Blue" to zero in the same facet, or the shopper could never widen a
 * selection. A filter on another attribute does narrow every facet.
 */
describe('counts after a selection', () => {
    it('ignores a facet own filter when counting that facet', () => {
        const { facets, hits } = engine.search({
            filters: [{ attribute: 'color', eq: 'Red' }],
            facets: ['color'],
        });
        expect(hits.map((h) => h.id)).toEqual(['s1', 's3']);
        expect(facet(facets, 'color')).toMatchObject({
            buckets: [
                { value: 'Black', count: 2 },
                { value: 'Blue', count: 2 },
            ],
        });
    });

    it('ignores the filter for each of two facets on one attribute', () => {
        const both = createEngine(documents, {
            ...config,
            facets: { ...config.facets, prices: { kind: 'stats', attribute: 'price' } },
        });
        const filters = [
            { attribute: 'price', range: { to: 8000 } },
            { attribute: 'brand', in: ['Northwind', 'Ostara'] },
        ];
        const { facets, total } = both.search({ filters, facets: ['price', 'prices', 'brand'] });
        expect(total).toBe(2);
        expect(facet(facets, 'price')).toMatchObject({
            buckets: [{ count: 1 }, { count: 2 }, { count: 1 }],
        });
        expect(facet(facets, 'prices')).toMatchObject({ count: 4, min: 5000, max: 12000 });
        expect(facet(facets, 'brand')).toMatchObject({
            buckets: [{ value: 'Northwind', count: 2 }],
        });
    });

    it('still narrows a facet by filters on other attributes', () => {
        const { facets } = engine.search({
            filters: [
                { attribute: 'color', eq: 'Red' },
                { attribute: 'brand', eq: 'Northwind' },
            ],
            facets: ['color', 'brand'],
        });
        // The color facet is capped at two buckets, so Red falls off the end.
        expect(facet(facets, 'color')).toMatchObject({
            buckets: [
                { value: 'Black', count: 1 },
                { value: 'Blue', count: 1 },
            ],
        });
        expect(facet(facets, 'brand')).toMatchObject({
            buckets: [
                { value: 'Northwind', count: 1 },
                { value: 'Ostara', count: 1 },
            ],
        });
    });

    it('counts within the query, not the whole catalog', () => {
        const { facets } = engine.search({ query: 'northwind', facets: ['color'] });
        expect(facet(facets, 'color')).toMatchObject({
            buckets: [
                { value: 'Black', count: 1 },
                { value: 'Blue', count: 1 },
            ],
        });
    });
});

describe('counts under rules', () => {
    it('counts a product a rule pins without a match, and leaves out one a rule hides', () => {
        // "northwind" matches s1 and s2. The pin brings in s5, and the hide takes out s2.
        const ruled = engine.reconfigure({
            rules: [
                { id: 'pin', when: { queries: ['northwind'] }, pin: ['s5'] },
                { id: 'hide', when: { queries: ['northwind'] }, hide: ['s2'] },
            ],
        });
        const { facets, hits } = ruled.search({ query: 'northwind', facets: ['brand'] });
        expect(hits.map((h) => h.id)).toEqual(['s5', 's1']);
        expect(facet(facets, 'brand')).toMatchObject({
            buckets: [
                { value: 'Northwind', count: 1 },
                { value: 'Ridgeback', count: 1 },
            ],
        });
    });
});

describe('keyword counts', () => {
    const mixed = createEngine(
        [
            shoe('m1', 'Northwind', ['Red', 'Red', 'Black'], 5000),
            { id: 'm2', text: { name: 'm2' }, attributes: { brand: 'Ostara', color: 'Red' } },
            { id: 'm3', text: { name: 'm3' }, attributes: { brand: 'Ostara' } },
        ],
        {
            ...config,
            facets: {
                color: { kind: 'keyword', attribute: 'color' },
                price: { kind: 'keyword', attribute: 'price' },
            },
        }
    );

    it('count a value a document carries twice once, beside one carried alone', () => {
        const { facets } = mixed.search({ facets: ['color'] });
        expect(facet(facets, 'color')).toMatchObject({
            buckets: [
                { kind: 'value', value: 'Red', count: 2 },
                { kind: 'value', value: 'Black', count: 1 },
            ],
        });
    });

    it('count nothing on an attribute that holds no words', () => {
        const { facets } = mixed.search({ facets: ['price'] });
        expect(facet(facets, 'price')).toMatchObject({ kind: 'keyword', buckets: [] });
    });
});

describe('keyword counts, one search after another', () => {
    it('start from nothing each time, whatever the search before counted', () => {
        const narrow = () => engine.search({ query: 'ostara', facets: ['brand'] }).facets;
        const first = narrow();
        engine.search({ facets: ['brand'] });
        expect(narrow()).toEqual(first);
        expect(facet(first, 'brand')).toMatchObject({ buckets: [{ value: 'Ostara', count: 2 }] });
    });

    it('code only the attributes a keyword facet counts', () => {
        // A keyword attribute kept for filtering, with no facet counting it.
        const index = buildIndex(documents, {
            ...config,
            attributes: { ...config.attributes, material: 'keyword' },
        });
        expect([...index.keywords.keys()].sort()).toEqual(['brand', 'color']);
    });
});
