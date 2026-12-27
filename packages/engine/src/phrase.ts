import { readable, tokenize } from './normalize.js';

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

const LETTER_OR_DIGIT = /[a-z0-9]/;

/**
 * Splits a phrase after its sixteenth word, into what is read and what is not.
 *
 * A word here is a run of the letters a to z and digits, as `tokenize` reads them, so
 * any punctuation but an apostrophe ends one, and each part of a hyphenated
 * word is one. A character reads the same alone as in its place, so the
 * phrase is cut as it was typed.
 */
const splitAtLimit = (text: string): { readonly read: string; readonly rest: string } => {
    // A phrase within the limit is read as it was typed.
    if ((readable(text).match(/[a-z0-9]+/g)?.length ?? 0) <= MAX_WORDS) {
        return { read: text, rest: '' };
    }
    let words = 0;
    let inWord = false;
    let at = 0;
    let wordEnd = 0;
    for (const character of text) {
        const next = at + character.length;
        const letter = readable(character);
        if (LETTER_OR_DIGIT.test(letter)) {
            if (!inWord && words === MAX_WORDS) {
                return { read: text.slice(0, wordEnd), rest: text.slice(at) };
            }
            if (!inWord) words += 1;
            inWord = true;
        } else if (letter !== '') {
            inWord = false;
        }
        // An accent or an apostrophe reads as nothing and leaves a word as it was.
        if (inWord) wordEnd = next;
        at = next;
    }
    return { read: text, rest: '' };
};

/** The pieces between spaces that have a word in them, as typed. */
const piecesOf = (text: string): string[] =>
    text.split(/\s+/).filter((piece) => tokenize(piece).length > 0);

export interface Phrase {
    /** The terms of the words read. */
    readonly terms: readonly string[];
    /** Whether the phrase was longer than the engine reads. */
    readonly cut: boolean;
}

/** Reads a phrase as terms, up to its longest length. */
export const readPhrase = (text: string): Phrase => {
    const { read, rest } = splitAtLimit(text);
    return { terms: tokenize(read), cut: rest !== '' };
};

/** The words of a phrase as typed, split at spaces: the ones read, and the ones past the limit. */
export const typedWords = (
    text: string
): { readonly typed: readonly string[]; readonly unread: readonly string[] } => {
    const { read, rest } = splitAtLimit(text);
    return { typed: piecesOf(read), unread: piecesOf(rest) };
};
