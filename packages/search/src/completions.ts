import { normalize, tokenize } from '@jasonsdevspace/shelflens';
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

/** What the engine makes of a character inside a word: a break, nothing at all, or part of it. */
type Reading = 'splits' | 'dropped' | 'kept';

/**
 * How the engine reads a character, found by asking it to split two letters with the character
 * between them. Asked rather than written again here, so a completion's words are the engine's.
 */
const readingOf = (char: string): Reading => {
    const [first, ...rest] = tokenize(`a${char}a`);
    if (first === 'a') return 'splits';
    return first === 'aa' && rest.length === 0 ? 'dropped' : 'kept';
};

interface Word {
    /** The word without what the engine drops, so "men's" and "mens" are one word. */
    readonly key: string;
    /** The word as it was written, for a shopper to read. */
    readonly written: string;
}

/**
 * The words of a text. One starts at a letter or digit, and never ends in an apostrophe.
 *
 * The characters already read are remembered in `readings`, which the catalog's texts share. A
 * typed phrase has its own, so what shoppers type never adds up in memory.
 */
const wordsOf = (text: string, readings = new Map<string, Reading>()): Word[] => {
    const words: Word[] = [];
    let key = '';
    let written = '';
    let dropped = '';
    const end = () => {
        if (key) words.push({ key, written });
        key = written = dropped = '';
    };
    for (const char of normalize(text)) {
        const reading = readings.get(char) ?? readingOf(char);
        readings.set(char, reading);
        if (reading === 'splits') end();
        else if (key === '' && (reading === 'dropped' || char === '-')) continue;
        else if (reading === 'dropped') dropped += char;
        else {
            key += char;
            written += dropped + char;
            dropped = '';
        }
    }
    end();
    return words;
};

export const createCompletions = (catalog: Catalog): Completions => {
    const found = new Map<string, { readonly written: string; count: number }>();
    const readings = new Map<string, Reading>();
    const names = categoryNames(catalog);
    for (const product of catalog.products) {
        const texts = [
            product.name,
            product.brand,
            ...product.categoryPath.map((id) => names.get(id) ?? ''),
        ];
        const seen = new Set<string>();
        for (const text of texts) {
            for (const { key, written } of wordsOf(text, readings)) {
                if (key.length < 2 || seen.has(key)) continue;
                seen.add(key);
                const word = found.get(key);
                if (word) word.count += 1;
                else found.set(key, { written, count: 1 });
            }
        }
    }
    const words = [...found].map(([key, word]) => ({ key, ...word }));

    const complete = (phrase: string, limit: number): string[] => {
        const typed = wordsOf(phrase);
        const last = typed.at(-1);
        if (!last || limit <= 0) return [];
        const before = typed.slice(0, -1).map(({ written }) => written);
        return words
            .filter(({ key }) => key.startsWith(last.key) && key !== last.key)
            .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
            .slice(0, limit)
            .map(({ written }) => [...before, written].join(' '));
    };

    return { complete };
};
