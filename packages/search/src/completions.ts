import { normalize } from '@jasonsdevspace/shelflens';
import { type Catalog, categoryNames } from '@shelflens/catalog';

/**
 * Completions for a phrase still being typed.
 *
 * Drawn from the catalog's own words, names, brands and categories, as they
 * are written, so a suggestion reads "sneakers" and never the stemmed
 * "sneaker" the index holds, and "men's" keeps its apostrophe. Each word
 * carries how many products use it, and the most used come first.
 */
export interface Completions {
    complete(phrase: string, limit: number): string[];
}

/** What the engine drops from a word: the straight, curly and letter apostrophes. */
const APOSTROPHES = /['\u2018\u2019\u02bc]/g;

/**
 * A word as the engine splits it. One starts at a letter or digit, holds the apostrophes and
 * hyphens inside it, and never ends in an apostrophe. A test holds it to the engine's tokenizer.
 * Letters are taken in runs, since a group repeated for each one fails on a word of millions.
 */
const WORD = /[a-z0-9][a-z0-9-]*(?:['\u2018\u2019\u02bc]+[a-z0-9-]+)*/g;

const wordsOf = (text: string): string[] => normalize(text).match(WORD) ?? [];

/** A word without its apostrophes, so "men's" and "mens" are one word. */
const keyOf = (word: string): string => word.replace(APOSTROPHES, '');

export const createCompletions = (catalog: Catalog): Completions => {
    /** For each word, how many products use it, and how many use each spelling of it. */
    const found = new Map<string, { count: number; readonly spellings: Map<string, number> }>();
    const names = categoryNames(catalog);
    for (const product of catalog.products) {
        const texts = [
            product.name,
            product.brand,
            ...product.categoryPath.map((id) => names.get(id) ?? ''),
        ];
        const seen = new Set<string>();
        for (const spelling of new Set(texts.flatMap(wordsOf))) {
            const key = keyOf(spelling);
            if (key.length < 2) continue;
            const word = found.get(key) ?? { count: 0, spellings: new Map<string, number>() };
            found.set(key, word);
            word.spellings.set(spelling, (word.spellings.get(spelling) ?? 0) + 1);
            if (!seen.has(key)) word.count += 1;
            seen.add(key);
        }
    }
    const words = [...found].map(([key, { count, spellings }]) => ({
        key,
        count,
        // The spelling most products use, and the one met first of those used as often.
        written: [...spellings].reduce((most, next) => (next[1] > most[1] ? next : most))[0],
    }));

    const complete = (phrase: string, limit: number): string[] => {
        const typed = wordsOf(phrase);
        const last = keyOf(typed.at(-1) ?? '');
        if (!last || limit <= 0) return [];
        const before = typed.slice(0, -1);
        return words
            .filter(({ key }) => key.startsWith(last) && key !== last)
            .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
            .slice(0, limit)
            .map(({ written }) => [...before, written].join(' '));
    };

    return { complete };
};
