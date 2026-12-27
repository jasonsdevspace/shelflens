import { readFileSync } from 'node:fs';

import type { Rule } from '@jasonsdevspace/shelflens';
import {
    type Catalog,
    CUSTOMER_GROUPS,
    type CustomerGroup,
    generateCatalog,
} from '@shelflens/catalog';
import { describe, expect, it } from 'vitest';

import { createStoreApi } from './execute.js';
import { isList, isRecord } from './guards.js';
import { parseRulesFile } from './rules-file.js';
import { createStore } from './store.js';

/*
 * The searches the box offers, as a client receives them. Each one offered is searched for again as
 * a shopper choosing it would, for the same group and at the same time.
 */

/** When every request in this file arrives. */
const NOW = new Date('2026-11-01T12:00:00Z');
/** The most suggestions the API gives, and how many the box asks for. */
const MOST = 20;
const BOX = 5;

const SUGGEST = `query ($phrase: String!, $limit: Int!) {
    suggest(phrase: $phrase, limit: $limit) { queries products { product { sku } } }
}`;
const TOTAL = `query ($phrase: String!) { search(input: { phrase: $phrase, pageSize: 1 }) { total } }`;

/** A store over a catalog and its rules, asked as a client asks it. */
const storeOf = (catalog: Catalog, rules: readonly Rule[] = []) => {
    const api = createStoreApi(createStore({ catalog, rules }));
    /** One field of the answer, which has to be an object. */
    const ask = async (
        field: string,
        {
            query,
            group,
            ...variables
        }: { query: string; group: CustomerGroup; phrase: string; limit?: number }
    ): Promise<Record<string, unknown>> => {
        const { data, errors } = await api.run({ query, variables }, { group }, NOW);
        const answer = data?.[field];
        if (errors || !isRecord(answer)) throw new Error(JSON.stringify(errors ?? data));
        return answer;
    };
    const suggest = async (phrase: string, group: CustomerGroup = 'guest', limit = BOX) => {
        const { queries, products } = await ask('suggest', {
            query: SUGGEST,
            group,
            phrase,
            limit,
        });
        if (!isList(queries) || !isList(products)) throw new Error('expected two lists');
        return { queries: queries.map(String), products };
    };
    /** How many products a search finds. */
    const total = async (phrase: string, group: CustomerGroup = 'guest') =>
        (await ask('search', { query: TOTAL, group, phrase }))['total'];
    return { suggest, total };
};

const demo = generateCatalog();
const demoRules = parseRulesFile(
    JSON.parse(
        readFileSync(new URL('../../../apps/storefront/public/rules.json', import.meta.url), 'utf8')
    )
);
const [first] = demo.products;
if (!first) throw new Error('the catalog should have a product');

/** A catalog of products with these names, each seen by everyone unless it says who sees it. */
const catalogOf = (
    names: readonly (readonly [name: string, visibleTo?: readonly CustomerGroup[]])[]
): Catalog => ({
    ...demo,
    products: names.map(([name, visibleTo = CUSTOMER_GROUPS], i) => ({
        ...first,
        sku: `p${i}`,
        name,
        brand: 'Acme',
        description: '',
        tags: [],
        categoryPath: [],
        visibleTo,
    })),
});

describe('the searches offered', () => {
    const store = storeOf(demo, demoRules);
    const phrases = demo.products
        .slice(0, 60)
        .flatMap(({ name }) =>
            Array.from({ length: name.length - 1 }, (_, i) => name.slice(0, i + 2))
        );

    it.each(
        CUSTOMER_GROUPS.flatMap((group) => [BOX, MOST].map((limit) => [group, limit] as const))
    )(
        'each find a product for a %s, up to %i of them, over phrases cut from names',
        async (group, limit) => {
            const nothing = new Set<string>();
            const searched = new Set<string>();
            for (const phrase of phrases) {
                const { queries } = await store.suggest(phrase, group, limit);
                for (const query of queries.filter((offered) => !searched.has(offered))) {
                    searched.add(query);
                    if ((await store.total(query, group)) === 0) nothing.add(query);
                }
            }
            expect(searched.size).toBeGreaterThan(0);
            expect([...nothing]).toEqual([]);
        }
    );

    it('are none when no completion finds anything, and the products still show', async () => {
        const { queries, products } = await storeOf(
            catalogOf([['Trail Bag'], ['Road Bagpipe']])
        ).suggest('trail bag');
        expect(queries).toEqual([]);
        expect(products).toHaveLength(1);
    });

    it('use only words from products the shopper may see', async () => {
        const { suggest } = storeOf(
            catalogOf([
                ['Trail Boot'],
                ['Road Backpack'],
                ['Zephyr Tee'],
                ['Trail Backpack', ['member']],
                // One letter from a word everyone sees, so a search for it finds that one.
                ['Zephyro Tee', ['member']],
            ])
        );
        expect((await suggest('trail ba', 'guest')).queries).toEqual([]);
        expect((await suggest('trail ba', 'member')).queries).toEqual(['trail backpack']);
        expect((await suggest('zep', 'guest')).queries).toEqual(['zephyr']);
        expect((await suggest('zep', 'member')).queries).toEqual(['zephyr', 'zephyro']);
    });

    it('are spelled as most products the shopper may see spell them', async () => {
        const { suggest } = storeOf(
            catalogOf([['Mens Hat'], ["Men's Tee", ['member']], ["Men's Cap", ['member']]])
        );
        expect((await suggest('me', 'guest')).queries).toEqual(['mens']);
        expect((await suggest('me', 'member')).queries).toEqual(["men's"]);
    });

    it.each([
        ['always', undefined],
        [
            'at the time of the request',
            { from: '2026-10-01T00:00:00Z', to: '2026-12-01T00:00:00Z' },
        ],
    ])('leave out one whose only product a rule hides %s', async (_, active) => {
        const { suggest } = storeOf(catalogOf([['Trail Backpack'], ['Trail Boot']]), [
            {
                id: 'hide',
                when: { queries: ['trail backpack'] },
                hide: ['p0'],
                ...(active && { active }),
            },
        ]);
        expect((await suggest('trail b')).queries).toEqual(['trail boot']);
    });

    it.each([
        ['a synonym', 'trainers bl', 'trainers black'],
        ['a typo', 'snekers bl', 'snekers black'],
    ])('read %s in the words before as a search does', async (_, phrase, offered) => {
        const { suggest } = storeOf(catalogOf([['Sneakers Black'], ['Boot Blue']]));
        expect((await suggest(phrase)).queries).toEqual([offered]);
    });

    it.each([
        ['a hyphenated word', 'harbor quarter-z', 'harbor quarter-zip'],
        ['a plural', 'harbor accessorie', 'harbor accessories'],
    ])('finish %s the phrase as typed finds nothing for', async (_, phrase, offered) => {
        const { suggest } = storeOf(catalogOf([['Harbor Quarter-Zip'], ['Harbor Accessories']]));
        expect((await suggest(phrase)).queries).toEqual([offered]);
    });

    it.each([15, 16, 17])('find a product after %i words before the last', async (words) => {
        const { suggest, total } = storeOf(catalogOf([['Trail Backpack'], ['Road Boot']]));
        const { queries } = await suggest(`${'trail '.repeat(words)}b`);
        expect(queries).toHaveLength(1);
        expect(await total(queries[0] ?? '')).toBe(1);
    });
});
