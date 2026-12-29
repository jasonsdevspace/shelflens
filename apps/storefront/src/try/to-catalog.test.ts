// @vitest-environment node
import {
    contentVersion,
    createStore,
    createStoreApi,
    parseCatalogFile,
    SKU_LIMIT,
    viewerFromHeader,
} from '@shelflens/api';
import { describe, expect, it } from 'vitest';

import { at, listAt, numberAt } from '../test/answer.js';
import { parseCsv } from './csv.js';
import { guessMapping, type Mapping } from './mapping.js';
import { SAMPLE_PRODUCTS, sampleCsv } from './sample.js';
import { DEFAULT_BRAND, DEFAULT_CATEGORY, type LoadResult, toCatalog } from './to-catalog.js';

const NOW = new Date('2026-10-31T12:00:00Z');
const MINIMAL: Mapping = { name: 'name', price: 'price' };

const loaded = (result: LoadResult) => {
    if (!result.ok) throw new Error(result.error);
    return result;
};

const one = (csv: string, mapping: Mapping = MINIMAL) =>
    loaded(toCatalog(parseCsv(csv), mapping, NOW));

describe('rows to a catalog', () => {
    it('turns the sample file into a catalog with every product', () => {
        const table = parseCsv(sampleCsv());
        const { catalog, skipped, notes } = loaded(toCatalog(table, guessMapping(table), NOW));
        expect(catalog.products).toHaveLength(SAMPLE_PRODUCTS);
        expect(skipped).toEqual([]);
        expect(notes).toEqual([]);
        expect(catalog.currency).toBe('USD');
        expect(catalog.products[0]).toMatchObject({
            sku: 'SL-00001',
            visibleTo: ['guest', 'member'],
        });
    });

    it('builds a store that answers a search, a filter count and a member price from the sample', async () => {
        const table = parseCsv(sampleCsv());
        const { catalog } = loaded(toCatalog(table, guessMapping(table), NOW));
        const api = createStoreApi(createStore({ catalog }));
        const response = await api.run(
            {
                query: `{ search(input: { phrase: "bag" }) { total items { product { name } }
                    facets { attribute ... on ValueFacet { buckets { value count } } } } }`,
            },
            viewerFromHeader(undefined),
            NOW
        );
        expect(response.errors).toBeUndefined();
        expect(numberAt(response.data, 'search', 'total')).toBeGreaterThan(0);
        const brand = listAt(response.data, 'search', 'facets').find(
            (facet) => at(facet, 'attribute') === 'BRAND'
        );
        expect(listAt(brand, 'buckets').length).toBeGreaterThan(0);
        // The sample has member prices, so the store over it offers the viewer switch.
        const store = await api.run(
            { query: '{ store { memberPricing membersOnlyProducts } }' },
            viewerFromHeader(undefined),
            NOW
        );
        expect(store.data).toEqual({
            store: { memberPricing: true, membersOnlyProducts: false },
        });
    });

    it('gives a product with only a name and a price the stated defaults', () => {
        const [product] = one('name,price\nBoot,$12.50\n').catalog.products;
        expect(product).toMatchObject({
            sku: 'ROW-000001',
            brand: DEFAULT_BRAND,
            categoryPath: ['all-products'],
            colors: [],
            sizes: [],
            material: '',
            price: { guest: { min: 1250, max: 1250 }, member: { min: 1250, max: 1250 } },
            rating: { average: 0, count: 0 },
            visibleTo: ['guest', 'member'],
            position: 1,
            createdAt: NOW.toISOString(),
        });
        expect(product?.variants).toEqual([
            {
                sku: 'ROW-000001-1',
                color: '',
                size: '',
                price: 1250,
                memberPrice: 1250,
                inStock: true,
            },
        ]);
        expect(one('name,price\nBoot,1\n').catalog.categories).toEqual([
            { id: 'all-products', name: DEFAULT_CATEGORY, path: ['all-products'] },
        ]);
    });

    it('makes a catalog the API reads as it stands, versioned by its content', () => {
        const { catalog } = one('name,price,cat\nBoot,1,Shoes\nHat,2,Shoes\n');
        expect(parseCatalogFile(catalog)).toBe(catalog);
        expect(catalog.version).toBe(contentVersion(catalog));
    });

    it('builds every level of a category path, with each level knowing its parent', () => {
        const { catalog } = one(
            'name,price,cat\nBoot,1,Shoes > Running\nHat,1,Shoes > Running\nCap,1,Shoes\n',
            {
                ...MINIMAL,
                category: 'cat',
            }
        );
        expect(catalog.categories).toEqual([
            { id: 'shoes', name: 'Shoes', path: ['shoes'] },
            {
                id: 'shoes--running',
                name: 'Running',
                path: ['shoes', 'shoes--running'],
                parentId: 'shoes',
            },
        ]);
        expect(catalog.products.map((product) => [product.categoryId, product.position])).toEqual([
            ['shoes--running', 1],
            ['shoes--running', 2],
            ['shoes', 1],
        ]);
    });

    it('splits lists, keeps search only columns as words, and reads stock and ratings', () => {
        const [product] = one(
            'name,price,colors,notes,stock,stars,reviews\nBoot,1,"Black, Navy",trail|waterproof,0,4.5,12\n',
            {
                ...MINIMAL,
                colors: 'colors',
                searchOnly: ['notes'],
                inStock: 'stock',
                rating: 'stars',
                ratingCount: 'reviews',
            }
        ).catalog.products;
        expect(product).toMatchObject({
            colors: ['Black', 'Navy'],
            tags: ['trail', 'waterproof'],
            rating: { average: 4.5, count: 12 },
        });
        expect(product?.variants[0]?.inStock).toBe(false);
    });

    it('leaves out a row with no name or no readable price, and names it as a spreadsheet would', () => {
        const result = one('name,price\nBoot,1\n,2\nHat,free\nCap,\n');
        expect(result.catalog.products.map((product) => product.name)).toEqual(['Boot']);
        expect(result.skipped).toEqual([
            { label: 'row 3', reason: 'it has no name' },
            { label: 'row 4', reason: 'its price, “free”, is not a price' },
            { label: 'row 5', reason: 'it has no price' },
        ]);
    });

    it('leaves out a row whose id is past the limit, and names it by its row', () => {
        const long = 'x'.repeat(SKU_LIMIT + 1);
        const result = one(`id,name,price\n${'y'.repeat(SKU_LIMIT)},Boot,1\n${long},Hat,1\n`, {
            ...MINIMAL,
            id: 'id',
        });
        expect(parseCatalogFile(result.catalog).products.map(({ name }) => name)).toEqual(['Boot']);
        expect(result.skipped).toEqual([
            {
                label: 'row 3',
                reason: 'its ID is 129 characters long, and an ID can have up to 128',
            },
        ]);
    });

    it('points at the ID column when every id in the file is past the limit', () => {
        const table = parseCsv(`id,name,price\n${'x'.repeat(SKU_LIMIT + 1)},Boot,1\n`);
        expect(toCatalog(table, { ...MINIMAL, id: 'id' }, NOW)).toEqual({
            ok: false,
            error: 'No row in this file could be read as a product. Each one needs a name and a price, and an ID can have up to 128 characters. Check the columns chosen for \u201cName\u201d, \u201cPrice\u201d and \u201cProduct ID\u201d, or choose \u201cNot used\u201d for \u201cProduct ID\u201d.',
        });
    });

    it('takes the currency most prices are written in', () => {
        expect(one('name,price\nBoot,€10\nHat,€5\nCap,$1\n').catalog.currency).toBe('EUR');
    });

    it('refuses a file whose ids repeat, naming both rows and the choice that loads it', () => {
        const result = toCatalog(
            parseCsv('id,name,price\nA,Boot,1\nB,Hat,1\nA,Cap,1\n'),
            { ...MINIMAL, id: 'id' },
            NOW
        );
        expect(result).toEqual({
            ok: false,
            error: 'The ID “A” is on row 2 and row 4, and each product needs its own. Choose “Not used” for “Product ID” to load the file as it is, or give each row its own ID in the file, then choose it again.',
        });
    });

    it('needs a name and a price column, and at least one readable row', () => {
        const table = parseCsv('name,price\nBoot,1\n');
        expect(toCatalog(table, { price: 'price' }, NOW)).toMatchObject({ ok: false });
        expect(toCatalog(table, { name: 'name' }, NOW)).toMatchObject({ ok: false });
        expect(toCatalog(parseCsv('name,price\n,1\n'), MINIMAL, NOW)).toMatchObject({
            ok: false,
            error: 'No row in this file could be read as a product. Each one needs a name and a price, so check the columns chosen for “Name” and “Price”.',
        });
    });

    it('versions the catalog by its content, the same for the same file and different for another', () => {
        const first = one('name,price\nBoot,1\n').catalog.version;
        const again = loaded(
            toCatalog(parseCsv('name,price\nBoot,1\n'), MINIMAL, new Date('2027-01-01'))
        ).catalog.version;
        expect(again).toBe(first);
        expect(one('name,price\nBoot,2\n').catalog.version).not.toBe(first);
        expect(first).toMatch(/^try-[0-9a-f]{8}$/);
    });

    it('keeps a top level category apart from a path whose words slug the same', () => {
        const { catalog } = one('name,price,cat\nBoot,1,Home Garden\nHat,1,Home > Garden\n', {
            ...MINIMAL,
            category: 'cat',
        });
        expect(catalog.products.map((product) => product.categoryId)).toEqual([
            'home-garden',
            'home--garden',
        ]);
        expect(new Set(catalog.categories.map((category) => category.id)).size).toBe(
            catalog.categories.length
        );
    });

    it('gives brands with no letters a slug keeps their own ids, and one name per id', () => {
        const { catalog } = one(
            'name,price,brand\nA,1,ソニー\nB,1,パナソニック\nC,1,Acme\nD,1,ACME\n',
            {
                ...MINIMAL,
                brand: 'brand',
            }
        );
        expect(catalog.brands).toHaveLength(3);
        expect(catalog.products.map((product) => product.brand)).toEqual([
            'ソニー',
            'パナソニック',
            'Acme',
            'Acme',
        ]);
        expect(new Set(catalog.products.slice(0, 2).map((product) => product.brandId)).size).toBe(
            2
        );
    });

    it('never makes up an id the file already uses', () => {
        const { catalog } = one('id,name,price\n,Boot,1\nROW-000001,Hat,1\n', {
            ...MINIMAL,
            id: 'id',
        });
        expect(catalog.products.map((product) => product.sku)).toEqual([
            'ROW-000002',
            'ROW-000001',
        ]);
    });

    it('names rows by their place in the file when a blank line comes before them', () => {
        const result = one('name,price\nBoot,1\n\nHat,free\n');
        expect(result.skipped).toEqual([
            { label: 'row 4', reason: 'its price, “free”, is not a price' },
        ]);
    });

    it('keeps a row whose member price does not read, saying members pay the guest price', () => {
        const result = one('name,price,member\nBoot,$10.00,see site\n', {
            ...MINIMAL,
            memberPrice: 'member',
        });
        expect(result.catalog.products[0]?.price.member.min).toBe(1000);
        expect(result.notes).toEqual([
            {
                label: 'row 2',
                reason: 'its member price, “see site”, is not a price, so members pay the guest price',
            },
        ]);
    });

    it('reads a column of prices by the decimal mark the column uses', () => {
        const comma = one('name,price\nBoot,"1.299,00"\nHat,"12,50"\n').catalog.products;
        expect(comma.map((product) => product.price.guest.min)).toEqual([129_900, 1250]);
        const result = one('name,price\nBoot,9.995\nHat,12.50\n');
        expect(result.skipped).toEqual([
            { label: 'row 2', reason: 'its price, “9.995”, is not a price' },
        ]);
    });
});
