import type { Engine } from '@jasonsdevspace/shelflens';
import {
    type Catalog,
    categoryNames,
    CUSTOMER_GROUPS,
    type CustomerGroup,
    type Product,
} from '@shelflens/catalog';

import { searchStore, wordsFound } from './store.js';
import { keyOf, productWords, wordsOf } from './words.js';

/** Who is typing, the phrase so far, how many completions to offer, and when they ask. */
interface CompletionRequest {
    readonly group: CustomerGroup;
    readonly phrase: string;
    readonly limit: number;
    /** The time, for rules with a window. */
    readonly now?: Date | undefined;
}

/**
 * Completions for a phrase still being typed, each a search that finds something.
 *
 * Drawn from the words of the products the shopper's group may see, their names, brands and
 * categories, as they are written, so a suggestion reads "sneakers" and never the stemmed
 * "sneaker" the index holds, and "men's" keeps its apostrophe. The most used come first.
 *
 * The engine is handed in with each request, since a store built again with new rules has a new
 * engine and keeps its completions.
 */
export interface Completions {
    complete(engine: Engine, request: CompletionRequest): string[];
}

/** How many searches are tried for each completion that may be offered. */
const TRIES_PER_OFFER = 2;

interface Word {
    readonly key: string;
    /** The spelling most products use, and the one met first of those used as often. */
    readonly written: string;
}

/** The words these products use, the most used first. */
const mostUsed = (
    products: readonly Product[],
    categories: ReadonlyMap<string, string>
): Word[] => {
    /** For each word, how many products use it, and how many use each spelling of it. */
    const found = new Map<string, { count: number; readonly spellings: Map<string, number> }>();
    for (const product of products) {
        const seen = new Set<string>();
        for (const spelling of productWords(product, categories)) {
            const key = keyOf(spelling);
            const word = found.get(key) ?? { count: 0, spellings: new Map<string, number>() };
            found.set(key, word);
            word.spellings.set(spelling, (word.spellings.get(spelling) ?? 0) + 1);
            if (!seen.has(key)) word.count += 1;
            seen.add(key);
        }
    }
    return [...found]
        .sort(([a, one], [b, other]) => other.count - one.count || a.localeCompare(b))
        .map(([key, { spellings }]) => ({
            key,
            written: [...spellings].reduce((most, next) => (next[1] > most[1] ? next : most))[0],
        }));
};

export const createCompletions = (catalog: Catalog): Completions => {
    const categories = categoryNames(catalog);
    const wordsFor = new Map(
        CUSTOMER_GROUPS.map((group) => [
            group,
            mostUsed(
                catalog.products.filter((product) => product.visibleTo.includes(group)),
                categories
            ),
        ])
    );

    const complete = (engine: Engine, { group, phrase, limit, now }: CompletionRequest) => {
        const typed = wordsOf(phrase);
        const last = keyOf(typed.at(-1) ?? '');
        if (!last || limit <= 0) return [];
        const before = typed.slice(0, -1);
        // Only a word of a product the words before it find can finish the phrase. A single word
        // has none before it, so any word of the group's products can.
        const beside =
            before.length > 0
                ? wordsFound(engine, { group, query: before.join(' '), now })
                : undefined;
        const candidates = (wordsFor.get(group) ?? []).filter(
            ({ key }) => key.startsWith(last) && key !== last && (beside?.has(key) ?? true)
        );

        // Each is searched before it is offered, since a rule may hide what the whole phrase
        // finds. The tries are bounded, so a rule that hides most of the catalog cannot make one
        // keystroke cost a search for every word in it.
        const offered: string[] = [];
        for (const { written } of candidates.slice(0, limit * TRIES_PER_OFFER)) {
            const query = [...before, written].join(' ');
            const { total } = searchStore(engine, {
                group,
                query,
                pageSize: 1,
                facets: [],
                ...(now && { now }),
            });
            if (total > 0) offered.push(query);
            if (offered.length === limit) break;
        }
        return offered;
    };

    return { complete };
};
