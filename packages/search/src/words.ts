import { normalize } from '@jasonsdevspace/shelflens';
import type { Product } from '@shelflens/catalog';

/** What the engine drops from a word: the straight, curly and letter apostrophes. */
const APOSTROPHES = /['\u2018\u2019\u02bc]/g;

/**
 * A word as the engine splits it. One starts at a letter or digit, holds the apostrophes and
 * hyphens inside it, and never ends in an apostrophe. A test holds it to the engine's tokenizer.
 * Letters are taken in runs, since a group repeated for each one fails on a word of millions.
 */
const WORD = /[a-z0-9][a-z0-9-]*(?:['\u2018\u2019\u02bc]+[a-z0-9-]+)*/g;

export const wordsOf = (text: string): string[] => normalize(text).match(WORD) ?? [];

/** A word without its apostrophes, so "men's" and "mens" are one word. */
export const keyOf = (word: string): string => word.replace(APOSTROPHES, '');

/** The words of a product a completion may offer, from its name, brand and categories. */
export const productWords = (
    product: Product,
    categories: ReadonlyMap<string, string>
): Set<string> =>
    new Set(
        [product.name, product.brand, ...product.categoryPath.map((id) => categories.get(id) ?? '')]
            .flatMap(wordsOf)
            .filter((word) => keyOf(word).length >= 2)
    );

/**
 * The words that can finish a phrase beside this product: its own, and the parts of a hyphenated
 * one, since the engine finds a T-Shirt by "t shirt" too. A part is offered only where a product
 * has it as a word.
 */
export const finishingWords = (
    product: Product,
    categories: ReadonlyMap<string, string>
): string[] => {
    const words = [...productWords(product, categories)].map(keyOf);
    return [...new Set(words.flatMap((word) => [word, ...word.split('-')]))];
};
