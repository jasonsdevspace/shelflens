import { withinEdits } from './edits.js';
import { readyFilter } from './filters.js';
import type { Index } from './index-builder.js';
import { tokenize } from './normalize.js';
import { typedWords } from './phrase.js';
import type { Filter, Recovery, SearchRequest, SearchResult } from './types.js';

/**
 * Recovery: what to offer a shopper whose search found nothing, built from
 * more searches of the same engine.
 */

/** How far a suggested word may be from the typed one. One typo is corrected without asking. */
const SUGGESTION_EDITS = 2;

/** What every attempt carries over from the request, whatever else it leaves out. */
type Always = Pick<SearchRequest, 'now' | 'fixedFilters'>;

/**
 * The words as the shopper typed them, and what each finds on its own
 * under the kept filters. The shopper's words are what is shown and
 * searched, so a suggestion never reads as a stem.
 */
interface Words {
    readonly typed: readonly string[];
    /** The words past the longest phrase, which no search reads. */
    readonly unread: readonly string[];
    readonly alone: ReadonlyMap<string, number>;
    readonly kept: readonly Filter[];
    readonly all: readonly Filter[];
    readonly always: Always;
}

/** A word as the index reads it, the same for two spellings of one word. */
const readingOf = (word: string): string => tokenize(word).join(' ');

/** Each word once, by how the index reads it, as it was first typed. */
const byReading = (words: readonly string[]): Map<string, string> => {
    const found = new Map<string, string>();
    for (const word of words) {
        const reading = readingOf(word);
        if (!found.has(reading)) found.set(reading, word);
    }
    return found;
};

/** The engine's `recover`, over its own search and index. */
export const createRecovery = (
    search: (request: SearchRequest) => SearchResult,
    index: Index
): ((request: SearchRequest, keptFilters?: readonly Filter[]) => Recovery) => {
    /** How many documents a query finds, as a plain count. */
    const finds = (query: string, filters: readonly Filter[], always: Always): number =>
        search({ query, filters, pageSize: 1, facets: [], ...always }).total;

    /** How many documents use a term, counted over what the fixed filters let through. */
    const usesUnder = (fixedFilters: readonly Filter[]): ((term: string) => number) => {
        const fixed = fixedFilters.map((filter) => {
            const ready = readyFilter(filter);
            const column = index.columns.get(filter.attribute);
            return (doc: number) => ready.matches(column?.[doc]);
        });
        return (term) => {
            const docs = index.postings.get(term)?.docs ?? [];
            if (fixed.length === 0) return docs.length;
            let uses = 0;
            for (const doc of docs) if (fixed.every((passes) => passes(doc))) uses += 1;
            return uses;
        };
    };

    /** The terms in use within reach of a typed word, most used first. */
    const nearestTerms = (term: string, { fixedFilters = [] }: Always): string[] => {
        const usesOf = usesUnder(fixedFilters);
        const lengths = [-SUGGESTION_EDITS, -1, 0, 1, SUGGESTION_EDITS].map((d) => term.length + d);
        const found: { term: string; frequency: number }[] = [];
        for (const candidate of lengths.flatMap(
            (length) => index.termsByLength.get(length) ?? []
        )) {
            if (candidate === term || !withinEdits(term, candidate, SUGGESTION_EDITS)) continue;
            const frequency = usesOf(candidate);
            if (frequency > 0) found.push({ term: candidate, frequency });
        }
        return found.sort((a, b) => b.frequency - a.frequency).map((entry) => entry.term);
    };

    /** A word in use for one the shopper typed, the most used that finds something. */
    const replacement = (word: string, { kept, always }: Words): string | undefined => {
        const [term, ...more] = tokenize(word);
        if (term === undefined || more.length > 0) return undefined;
        return nearestTerms(term, always).find((candidate) => finds(candidate, kept, always) > 0);
    };

    /** The phrase with each word nothing matched replaced, if that finds something. */
    const correctionFor = (words: Words): string | undefined => {
        const { typed, alone, all, always } = words;
        if (![...alone.values()].includes(0)) return undefined;
        const corrected: string[] = [];
        for (const word of typed) {
            const used = alone.get(word) === 0 ? replacement(word, words) : word;
            // One word with nothing near it leaves no phrase to offer.
            if (used === undefined) return undefined;
            corrected.push(used);
        }
        const phrase = corrected.join(' ');
        return finds(phrase, all, always) > 0 ? phrase : undefined;
    };

    /**
     * The phrase without the words nothing matched, then without the rarest
     * of the rest, one more each time, until what is left finds something.
     * A word typed twice, or in two spellings the index reads alike, is
     * dropped or kept as one.
     */
    const relaxedFor = ({ typed, unread, alone, all, always }: Words): Recovery['relaxed'] => {
        const read = byReading(typed);
        const rarestFirst = [...read].sort(
            ([, a], [, b]) => (alone.get(a) ?? 0) - (alone.get(b) ?? 0)
        );
        const unmatched = rarestFirst.filter(([, word]) => alone.get(word) === 0).length;
        for (let count = Math.max(1, unmatched); count < read.size; count += 1) {
            const left = new Map(rarestFirst.slice(0, count));
            const query = typed.filter((word) => !left.has(readingOf(word))).join(' ');
            const total = finds(query, all, always);
            if (total === 0) continue;
            const offered = new Set(tokenize(query));
            const unoffered = unread.filter(
                (word) => !tokenize(word).every((term) => offered.has(term))
            );
            const dropped = [...byReading([...left.values(), ...unoffered]).values()];
            return { query, dropped, total };
        }
        return undefined;
    };

    const recover = (request: SearchRequest, keptFilters: readonly Filter[] = []): Recovery => {
        // The shopper's filters may be dropped. The kept ones never are, and
        // the request's fixed ones go with every search.
        const own = request.filters ?? [];
        const { now, fixedFilters } = request;
        const always = { ...(now && { now }), ...(fixedFilters && { fixedFilters }) };
        const { typed, unread } = typedWords(request.query ?? '');
        const words: Words = {
            typed,
            unread,
            alone: new Map(typed.map((word) => [word, finds(word, keptFilters, always)])),
            kept: keptFilters,
            all: [...keptFilters, ...own],
            always,
        };
        const correction = correctionFor(words);
        const relaxed = relaxedFor(words);
        const foundWithoutFilters =
            own.length > 0 ? finds(request.query ?? '', keptFilters, always) : 0;
        return {
            ...(correction !== undefined && { correction }),
            ...(relaxed && { relaxed }),
            foundWithoutFilters,
        };
    };

    return recover;
};
