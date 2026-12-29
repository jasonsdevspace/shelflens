import { describe, expect, it } from 'vitest';

import { generateCatalog } from './generate.js';
import { packCatalog, unpackCatalog } from './pack.js';
import type { Catalog, Product } from './types.js';

const sample = generateCatalog({ seed: 42, products: 40 });
const [first] = sample.products;
if (!first) throw new Error('expected a product');

/** The sample with its first product changed. */
const withFirst = (change: Partial<Product>): Catalog => ({
    ...sample,
    products: [{ ...first, ...change }, ...sample.products.slice(1)],
});

describe('the packed catalog', () => {
    it('opens to the catalog the site ships, field for field and in the same order', () => {
        const shipped = generateCatalog();
        const packed = packCatalog(shipped);
        // Compared as text, which holds the order of the fields as well as their values.
        expect(JSON.stringify(unpackCatalog(packed)) === JSON.stringify(shipped)).toBe(true);
        // And nothing in it changes by being written to a file.
        expect(JSON.parse(JSON.stringify(packed))).toEqual(packed);
    });

    it('keeps a price for each size where the sizes differ', () => {
        const ranged = sample.products.find(({ price }) => price.guest.min !== price.guest.max);
        const opened = unpackCatalog(packCatalog(sample));
        expect(ranged).toBeDefined();
        expect(opened.products.find(({ sku }) => sku === ranged?.sku)).toEqual(ranged);
    });

    it.each<[string, Partial<Product>]>([
        ['a color not made in every size', { variants: first.variants.slice(1) }],
        [
            'a code that is not its place',
            { variants: first.variants.map((v) => ({ ...v, sku: 'x' })) },
        ],
        ['a brand under another name', { brand: 'Another' }],
        [
            'a price range its variants do not have',
            { price: { ...first.price, guest: { min: 1, max: 2 } } },
        ],
    ])('refuses %s, by the product', (_what, change) => {
        expect(() => packCatalog(withFirst(change))).toThrow(
            `the product ${first.sku} does not fit the packed catalog's layout`
        );
    });

    it('refuses a file with a value missing rather than opening half a product', () => {
        const packed = packCatalog(sample);
        const short = { ...packed, products: { ...packed.products, name: [] } };
        expect(() => unpackCatalog(short)).toThrow('the packed catalog is missing a value');
    });
});
