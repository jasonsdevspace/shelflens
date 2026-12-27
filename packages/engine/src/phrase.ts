import { countWords, tokenize } from './normalize.js';

/**
 * The part of a phrase the engine reads.
 *
 * A phrase has a longest length, as a page of results has a largest size, and
 * a longer one is read up to it rather than refused, so a paragraph pasted
 * into a search box still gets an answer. A search, a rule's phrase and a
 * recovery each read a phrase here, so they agree on where it ends.
 */

/** The most words of a phrase the engine reads, well past what a shopper types. */
const MAX_WORDS = 16;

export interface Phrase {
    /** The words read, as typed, split at spaces. */
    readonly words: readonly string[];
    /** The words past the longest length, as typed. */
    readonly unread: readonly string[];
    /** The terms of the words read. */
    readonly terms: readonly string[];
    /** Whether the phrase was longer than the engine reads. */
    readonly cut: boolean;
}

/**
 * Reads a phrase up to its longest length.
 *
 * Each word is counted as the index would split it, so the parts of a
 * hyphenated word count one each. A piece with no letter or digit in it, such
 * as a lone dash, counts as one. A word that would pass the length is left
 * out whole, except a first word, which is read as far as the length allows
 * so that a phrase never reads as no phrase at all.
 */
export const readPhrase = (text: string): Phrase => {
    const typed = text.split(/\s+/).filter((word) => word.length > 0);
    const terms: string[] = [];
    let count = 0;
    let read = 0;
    for (const word of typed) {
        const size = Math.max(1, countWords(word));
        if (read > 0 && count + size > MAX_WORDS) break;
        const own = tokenize(word);
        terms.push(...(size > MAX_WORDS ? own.slice(0, MAX_WORDS) : own));
        count += size;
        read += 1;
    }
    const unread = typed.slice(read);
    return {
        words: typed.slice(0, read),
        unread,
        terms,
        cut: unread.length > 0 || count > MAX_WORDS,
    };
};
