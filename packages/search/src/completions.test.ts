import { type Engine, type Rule, tokenize } from '@jasonsdevspace/shelflens';
import { type Catalog, generateCatalog } from '@shelflens/catalog';
import { describe, expect, it } from 'vitest';

import { createCompletions } from './completions.js';
import { createStoreEngine, searchStore } from './store.js';
import { keyOf, wordsOf } from './words.js';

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

/** What a guest is offered from a catalog, answered by an engine over it. */
const guestCompletions = (catalog: Catalog) => {
    const engine = createStoreEngine(catalog);
    const completions = createCompletions(catalog);
    return {
        complete: (phrase: string, limit: number) =>
            completions.complete(engine, { group: 'guest', phrase, limit }),
    };
};

// Harbor Hat starts with its brand, as a generated name does, so it holds harbor twice.
const completions = guestCompletions(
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
        const wool = guestCompletions(catalogOf([['Wool Sneakers', 'Acme']]));
        expect(wool.complete('wool sne', 1)).toEqual(['wool sneakers']);
    });

    it('finishes a word that only a category holds, alone and after a word of the name', () => {
        const named = catalogOf([['Trail Runner', 'Acme']]);
        const shoes = guestCompletions({
            ...named,
            categories: [{ id: 'shoes', name: 'Shoes', path: ['shoes'] }],
            products: named.products.map((product) => ({
                ...product,
                categoryId: 'shoes',
                categoryPath: ['shoes'],
            })),
        });
        expect(shoes.complete('sho', 5)).toEqual(['shoes']);
        expect(shoes.complete('trail sho', 5)).toEqual(['trail shoes']);
    });

    it('finishes a word that only a brand holds, alone and after a word of the name', () => {
        const runner = guestCompletions(catalogOf([['Trail Runner', 'Acme']]));
        expect(runner.complete('ac', 5)).toEqual(['acme']);
        expect(runner.complete('trail ac', 5)).toEqual(['trail acme']);
    });

    it('completes the last word of a phrase of any length', () => {
        const mens = guestCompletions(catalogOf([["Men's Sneakers", 'Acme']]));
        const before = Array.from({ length: 20 }, () => "men's").join(' ');
        expect(mens.complete(`${before} sne`, 1)[0]).toMatch(/ sneakers$/);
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
        const offered = guestCompletions(catalog).complete(phrase, 5);
        expect(offered).toEqual([completion]);

        const { hits, mode } = searchStore(createStoreEngine(catalog), {
            group: 'guest',
            query: completion,
        });
        expect(hits.map((hit) => hit.id)).toEqual(['p0']);
        expect(mode).toBe('exact');
    });

    it('finishes a hyphenated word typed as its parts', () => {
        const shirts = guestCompletions(
            catalogOf([
                ['Studio T-Shirt', 'Acme'],
                ['Oxford Shirt', 'Acme'],
                ['Court Shoe', 'Acme'],
            ])
        );
        expect(shirts.complete('t sh', 5)).toEqual(['t shirt']);
        expect(shirts.complete('studio t sh', 5)).toEqual(['studio t shirt']);
    });

    it('offers no part of a hyphenated word that no product has as a word', () => {
        const zip = guestCompletions(catalogOf([['Harbor Quarter-Zip', 'Acme']]));
        expect(zip.complete('harbor zi', 5)).toEqual([]);
        expect(zip.complete('zi', 5)).toEqual([]);
    });

    it('counts a word written with and without its apostrophe as one', () => {
        const written = guestCompletions(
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
        const shells = guestCompletions(
            catalogOf([
                ["She'll Top", 'Acme'],
                ['Shell Top', 'Acme'],
                ['Shell Coat', 'Acme'],
            ])
        );
        expect(shells.complete('she', 5)).toEqual(['shell']);
    });

    it('offers the spelling met first when two are used as often', () => {
        const tied = guestCompletions(
            catalogOf([
                ["Men's Tee", 'Acme'],
                ['Mens Hat', 'Acme'],
            ])
        );
        expect(tied.complete('me', 5)).toEqual(["men's"]);
    });

    it('reads a name that holds one unbroken word of millions of letters', () => {
        const long = guestCompletions(catalogOf([[`${'x'.repeat(5_000_000)} Jacket`, '']]));
        expect(long.complete('ja', 5)).toEqual(['jacket']);
    });

    /*
     * The engine says where a word ends, so each character is put inside a name and the words read
     * from it are held to the terms the engine makes of it.
     */
    it.each([
        ['letters', 'aa', 'bb'],
        ['digits', '11', '22'],
    ])('reads every character between two %s as the engine does', (_, left, right) => {
        const differing: string[] = [];
        for (let code = 0; code <= 0xffff; code += 1) {
            const name = `${left}${String.fromCharCode(code)}${right}`;
            const read = wordsOf(name);
            const terms = tokenize(name);
            const words = terms[0] === left ? 2 : 1;
            if (
                new Set(read.map(keyOf)).size !== words ||
                read.flatMap(tokenize).join(' ') !== terms.join(' ')
            )
                differing.push(`U+${code.toString(16).padStart(4, '0')}`);
        }
        expect(differing).toEqual([]);
    });
});

describe('how many searches a completion costs', () => {
    /** An engine that counts the searches asked of it. */
    const counting = (engine: Engine) => {
        const asked = { searches: 0 };
        return {
            asked,
            engine: {
                ...engine,
                search: (request: Parameters<Engine['search']>[0]) => {
                    asked.searches += 1;
                    return engine.search(request);
                },
            },
        };
    };
    const LIMIT = 5;
    /** The words ba00, ba01 and so on, each the name of a product of its own. */
    const names = Array.from({ length: 60 }, (_, i) => `ba${String(i).padStart(2, '0')}`);

    it('tries at most twice as many as it may offer when a rule hides nearly everything', () => {
        const catalog = catalogOf(names.map((name) => [name, 'Acme']));
        const hide: Rule = { id: 'few', hide: catalog.products.slice(0, -3).map(({ sku }) => sku) };
        const { asked, engine } = counting(
            createStoreEngine(catalog).reconfigure({ rules: [hide] })
        );
        createCompletions(catalog).complete(engine, { group: 'guest', phrase: 'ba', limit: LIMIT });
        expect(asked.searches).toBeGreaterThan(0);
        expect(asked.searches).toBeLessThanOrEqual(2 * LIMIT);
    });

    it('offers the words tried that still find something where a rule hides a few', () => {
        const catalog = catalogOf(names.map((name) => [name, 'Acme']));
        const hide: Rule = { id: 'some', hide: catalog.products.slice(0, 3).map(({ sku }) => sku) };
        const { asked, engine } = counting(
            createStoreEngine(catalog).reconfigure({ rules: [hide] })
        );
        const offered = createCompletions(catalog).complete(engine, {
            group: 'guest',
            phrase: 'ba',
            limit: LIMIT,
        });
        expect(offered).toEqual(names.slice(3, 3 + LIMIT));
        expect(asked.searches).toBe(3 + LIMIT);
    });

    it('takes no word from a product a rule pins to the words before', () => {
        const catalog = catalogOf([
            ['Gift Box', 'Acme'],
            ...names.map((name) => [name, 'Box Bay'] as const),
        ]);
        const pin: Rule = {
            id: 'gifts',
            when: { queries: ['gift'] },
            pin: catalog.products.slice(1).map(({ sku }) => sku),
        };
        const { asked, engine } = counting(
            createStoreEngine(catalog).reconfigure({ rules: [pin] })
        );
        const offered = createCompletions(catalog).complete(engine, {
            group: 'guest',
            phrase: 'gift b',
            limit: LIMIT,
        });
        expect(offered).toEqual(['gift box']);
        // One search for the words beside "gift", and the tries.
        expect(asked.searches).toBeLessThanOrEqual(2 * LIMIT + 1);
    });
});
