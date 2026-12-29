import { useEffect, useState } from 'react';

import { useQuery } from '../app/useQuery.js';
import type { GraphQLClient } from '../client/graphql.js';
import { SuggestDocument, type SuggestQuery } from '../generated/operations.js';

/**
 * Suggestions for the phrase in the search box, through the query hook every
 * other question the page asks goes through.
 *
 * Two things keep this honest under real typing. The phrase asked about
 * waits for a short pause, so five quick keystrokes cost one request rather
 * than five. And the query hook lets only the newest request set the
 * result, so a slow early response can never overwrite a fast later one.
 * The previous suggestions stay on screen while the next request is in
 * flight, which is why the result carries the phrase it answers.
 */

/** How long the input must be quiet before a request is sent. */
export const DEBOUNCE_MS = 100;

/** Below this many characters nothing is asked, matching the documented minimum. */
const MIN_CHARACTERS = 2;

const SUGGESTION_LIMIT = 5;

export type Suggestions = SuggestQuery['suggest'];

/**
 * One option of the list: a phrase this browser searched before, a phrase to search, or a product.
 */
export type Suggestion =
    | { readonly kind: 'recent'; readonly phrase: string }
    | { readonly kind: 'query'; readonly phrase: string }
    | { readonly kind: 'product'; readonly product: Suggestions['products'][number]['product'] };

export interface SuggestionState {
    /** The suggestions last received, and the phrase they answer. */
    readonly answered: { readonly phrase: string; readonly suggestions: Suggestions } | undefined;
    /** Whether a request for the current phrase is pending or in flight. */
    readonly loading: boolean;
    /**
     * Whether suggestions could not be loaded. It lasts through the letters typed after, each of
     * which asks again, until the store answers one, the phrase is too short to ask about or the
     * box is left.
     */
    readonly failing: boolean;
    /** The visitor is at the box. A failure from before is let go, and the store is asked again. */
    readonly arrive: () => void;
    /** The visitor left the box, which ends a failure. */
    readonly leave: () => void;
}

export const isAskable = (phrase: string): boolean => phrase.trim().length >= MIN_CHARACTERS;

/**
 * The phrase once typing has paused on it, and nothing until it first has.
 * A phrase too short to ask about is let go at once, so typing back past it
 * waits for the pause again rather than asking the old phrase anew. Each
 * pause is told to the caller, the same phrase again included.
 */
const useSettled = (phrase: string): { readonly settled?: string; readonly pauses: number } => {
    const [paused, setPaused] = useState<{ readonly settled?: string; readonly pauses: number }>({
        pauses: 0,
    });
    const askable = isAskable(phrase);
    // Let go during the render that sees the short phrase, as React adjusts state to a prop.
    if (!askable && paused.settled !== undefined) setPaused({ pauses: paused.pauses });
    useEffect(() => {
        if (!askable) return;
        const timer = setTimeout(() => {
            setPaused((before) => ({ settled: phrase.trim(), pauses: before.pauses + 1 }));
        }, DEBOUNCE_MS);
        return () => clearTimeout(timer);
    }, [phrase, askable]);
    return paused;
};

/** Whether this has happened since it was last over, kept during the render that sees it. */
const useKept = (happens: boolean, isOver: boolean): boolean => {
    const [kept, setKept] = useState(false);
    const now = !isOver && (kept || happens);
    if (kept !== now) setKept(now);
    return now;
};

export const useSuggestions = (client: GraphQLClient, phrase: string): SuggestionState => {
    const wanted = phrase.trim();
    const askable = isAskable(wanted);
    const { settled, pauses } = useSettled(phrase);
    // A phrase too short to ask about stops at once, rather than after the pause.
    const asked = askable ? settled : undefined;
    // Every pause asks, as typing expects: an answer already held comes from the
    // client's memory, and a phrase whose request failed is asked again.
    const {
        data,
        answers: about,
        error,
        retry,
    } = useQuery(
        client,
        SuggestDocument,
        asked === undefined ? undefined : { phrase: asked, limit: SUGGESTION_LIMIT },
        { again: pauses }
    );
    const answered =
        askable && data && about ? { phrase: about.phrase, suggestions: data.suggest } : undefined;
    // Away until the box is first reached, so what failed before then is asked again and not told.
    const [away, setAway] = useState(true);
    const failed = asked === wanted && error !== undefined;
    const answers = answered?.phrase === wanted;
    const failing = useKept(failed, away || !askable || (answers && !failed));
    return {
        answered,
        // A failed request is over, not pending.
        loading: askable && !answers && !failed,
        failing,
        arrive: () => {
            if (!away) return;
            setAway(false);
            if (error !== undefined) retry();
        },
        leave: () => setAway(true),
    };
};
