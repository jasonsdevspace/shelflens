import { tokenize } from '@jasonsdevspace/shelflens';
import { type Catalog, generateCatalog } from '@shelflens/catalog';
import { describe, expect, it } from 'vitest';

import { createCompletions } from './completions.js';
import { createStoreEngine, searchStore } from './store.js';

const generated = generateCatalog({ seed: 42, products: 1 });

/** A catalog of products with these names and brands, in no category. */
const catalogOf = (products: readonly (readonly [name: string, brand: string])[]): Catalog => {
    const base = generated.products[0];
    if (!base) throw new Error('the catalog should have a product');
    return {
        ...generated,
        products: products.map(([name, brand], i) => ({
            ...base,
            sku: `p${i}`,
            name,
            brand,
            categoryPath: [],
        })),
    };
};

// Harbor Hat starts with its brand, as a generated name does, so it holds harbor twice.
const completions = createCompletions(
    catalogOf([
        ['Harbor Hat', 'Harbor'],
        ['Harvest Hat', 'Acme'],
        ['Harvest Cap', 'Acme'],
        ['Sneaker', 'Acme'],
        ['Sneakers Low', 'Acme'],
        ['Sneakers High', 'Acme'],
        ['Trail Boot', 'Acme'],
        ['Trailhead Boot', 'Acme'],
    ])
);

describe('completions', () => {
    it('leaves out the word exactly as typed', () => {
        expect(completions.complete('trail', 5)).toEqual(['trailhead']);
    });

    it('puts the word more products use first', () => {
        expect(completions.complete('sne', 5)).toEqual(['sneakers', 'sneaker']);
    });

    it('stops at the limit', () => {
        expect(completions.complete('sne', 1)).toEqual(['sneakers']);
    });

    it('counts a word once for each product that uses it', () => {
        expect(completions.complete('har', 5)).toEqual(['harvest', 'harbor']);
    });

    it('keeps the words typed before the last one', () => {
        expect(completions.complete('wool sne', 1)).toEqual(['wool sneakers']);
    });

    it('completes the last word of a phrase of any length', () => {
        const before = Array.from({ length: 20 }, () => "men's").join(' ');
        expect(completions.complete(`${before} sne`, 1)[0]).toMatch(/ sneakers$/);
    });

    /*
     * A completion is only worth offering when choosing it finds the product its words came from,
     * so each one is searched for, whole, in a catalog of that product alone.
     */
    it.each([
        ["Men's Jacket", "men's ja", "men's jacket"],
        ['Men\u2019s Jacket', "men's ja", "men's jacket"],
        ["Men's Jacket", 'men\u2019s ja', 'men\u2019s jacket'],
        ["Men's Jacket", 'mens ja', 'mens jacket'],
        ["Men's Jacket", 'men', "men's"],
        ['Men\u2019s Jacket', "men'", 'men\u2019s'],
        ["Men's T-Shirt", "men's t-s", "men's t-shirt"],
        ["Kid's-Fit Tee", 'kids-f', "kid's-fit"],
        ["The 'Weekend' Bag", 'week', 'weekend'],
        ["The Dogs' Bed", "dogs' b", 'dogs bed'],
    ])('finds %s by the completion of %s', (name, phrase, completion) => {
        const catalog = catalogOf([[name, 'Acme']]);
        const offered = createCompletions(catalog).complete(phrase, 5);
        expect(offered).toEqual([completion]);

        const { hits, mode } = searchStore(createStoreEngine(catalog), {
            group: 'guest',
            query: completion,
        });
        expect(hits.map((hit) => hit.id)).toEqual(['p0']);
        expect(mode).toBe('exact');
    });

    it('counts a word written with and without its apostrophe as one', () => {
        const written = createCompletions(
            catalogOf([
                ["Men's Tee", 'Acme'],
                ['Mens Hat', 'Acme'],
                ['Mend Kit', 'Acme'],
                ['Men\u2019s Cap', 'Acme'],
            ])
        );
        expect(written.complete('men', 5)).toEqual(["men's", 'mend']);
    });

    it('offers the spelling most products use, not the first one met', () => {
        const shells = createCompletions(
            catalogOf([
                ["She'll Top", 'Acme'],
                ['Shell Top', 'Acme'],
                ['Shell Coat', 'Acme'],
            ])
        );
        expect(shells.complete('she', 5)).toEqual(['shell']);
    });

    it('offers the spelling met first when two are used as often', () => {
        const tied = createCompletions(
            catalogOf([
                ["Men's Tee", 'Acme'],
                ['Mens Hat', 'Acme'],
            ])
        );
        expect(tied.complete('me', 5)).toEqual(["men's"]);
    });

    it('reads a name that holds one unbroken word of millions of letters', () => {
        const long = createCompletions(catalogOf([[`${'x'.repeat(5_000_000)} Jacket`, '']]));
        expect(long.complete('ja', 5)).toEqual(['jacket']);
    });

    /*
     * The engine says where a word ends, so each character is put inside a name and the words the
     * completions make of it are held to the terms the engine does.
     */
    it.each([
        ['letters', 'aa', 'bb'],
        ['digits', '11', '22'],
    ])('reads every character between two %s as the engine does', (_, left, right) => {
        const differing: string[] = [];
        for (let code = 0; code <= 0xffff; code += 1) {
            const name = `${left}${String.fromCharCode(code)}${right}`;
            const made = createCompletions(catalogOf([[name, '']]));
            const offered = [left, right].flatMap((word) => made.complete(word.slice(0, 1), 5));
            const terms = tokenize(name);
            const words = terms[0] === left ? 2 : 1;
            if (offered.length !== words || offered.flatMap(tokenize).join(' ') !== terms.join(' '))
                differing.push(`U+${code.toString(16).padStart(4, '0')}`);
        }
        expect(differing).toEqual([]);
    });
});
