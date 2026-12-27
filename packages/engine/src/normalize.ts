/**
 * Turning text into comparable terms.
 *
 * Every rule here runs on the catalog when it is indexed and on the query
 * when it is searched, through the same functions. That symmetry is the
 * whole point. A rule applied on one side only makes matches silently
 * disappear: "Café" indexed with its accent never matches "cafe" typed
 * without it.
 */

/** Accents that stand as characters of their own, after the letter they are on. */
const MARKS = /\p{M}/gu;

/**
 * Strips accents, so "café" and "cafe" are the same word. An accent may come
 * as a character of its own or as part of its letter, so the ones already
 * apart go first, and then the ones that normalizing takes off the letters.
 */
export const foldAccents = (text: string): string =>
    text.replace(MARKS, '').normalize('NFD').replace(MARKS, '');

/** Folds accents and case, so text compares the way a shopper reads it. */
export const normalize = (text: string): string => foldAccents(text).toLowerCase();

/**
 * A light English stemmer, for plurals only.
 *
 * "shoes" and "shoe" should be one term, and so should "dresses" and
 * "dress". Full stemming would also fold "running" into "run", which is
 * more than a product catalog wants: a Trail Runner is not a run. Short
 * words are left alone, since "bus" is not the plural of "bu".
 */
export const stem = (term: string): string => {
    if (term.length <= 3) return term;
    if (term.endsWith('ies')) return `${term.slice(0, -3)}y`;
    if (term.endsWith('ss') || term.endsWith('us') || term.endsWith('is')) return term;
    if (/(?:s|x|z|ch|sh)es$/.test(term)) return term.slice(0, -2);
    if (term.endsWith('s')) return term.slice(0, -1);
    return term;
};

/**
 * Apostrophes, dropped rather than split on: the typewriter one, the curly
 * ones a word processor puts in, and the letter apostrophe some keyboards
 * type. A catalog written in any of them reads the same as one typed with
 * the plain key.
 */
const APOSTROPHES = /['\u2018\u2019\u02bc]/g;

/**
 * The ways a phrase can be written as terms.
 *
 * A hyphenated word is indexed as both its joined form and its parts, so a
 * phrase containing one can be matched either way. "t-shirt" gives
 * [["tshirt"], ["t", "shirt"]], and a phrase of several such words gives
 * every combination. Synonym rules are matched against a query this way.
 */
export const phraseVariants = (text: string): string[][] => {
    let variants: string[][] = [[]];
    for (const chunk of normalize(text)
        .replace(APOSTROPHES, '')
        .split(/[^a-z0-9-]+/)) {
        const parts = chunk.split('-').filter((part) => part.length > 0);
        if (parts.length === 0) continue;
        const forms =
            parts.length > 1 ? [[stem(parts.join(''))], parts.map(stem)] : [parts.map(stem)];
        variants = variants.flatMap((variant) => forms.map((form) => [...variant, ...form]));
    }
    return variants.filter((variant) => variant.length > 0);
};

/**
 * Terms in normalized text, as `tokenize` describes, and how many words they
 * came from, for length normalization.
 *
 * Counted as words rather than as terms, because a hyphenated word emits
 * three terms for one word, and a product named "Everyday T-Shirt" is not
 * twice as long as one named "Coastal Tee". A word is what gives terms, so
 * "Men's" is one word, as it is one term.
 */
const termsIn = (normalized: string): { readonly terms: string[]; readonly words: number } => {
    const terms: string[] = [];
    let words = 0;
    for (const chunk of normalized.replace(APOSTROPHES, '').split(/[^a-z0-9-]+/)) {
        const parts = chunk.split('-').filter((part) => part.length > 0);
        if (parts.length === 0) continue;
        words += 1;
        if (parts.length > 1) terms.push(parts.join(''));
        terms.push(...parts);
    }
    return { terms: terms.map(stem), words };
};

/**
 * Splits text into terms.
 *
 * Hyphenated words produce both their parts and the joined form, so
 * "T-Shirt" is found by "t shirt", "t-shirt" and "tshirt" alike. Apostrophes,
 * straight or curly, are dropped rather than split on, so "men's" becomes
 * "mens" and then "men". Everything else that is not a letter or digit
 * separates words.
 */
export const tokenize = (text: string): string[] => termsIn(normalize(text)).terms;

/** How many words a phrase holds, with each part of a hyphenated word counted as one. */
export const countWords = (text: string): number =>
    normalize(text)
        .replace(APOSTROPHES, '')
        .match(/[a-z0-9]+/g)?.length ?? 0;

/** A field's terms and its word count, from one split of the text. */
export const analyze = (text: string): { readonly terms: string[]; readonly words: number } =>
    termsIn(normalize(text));
