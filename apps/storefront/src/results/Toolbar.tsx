import { Button, useArrivalFocus } from '@jasonsdevspace/design-kit/react';
import type { ReactNode } from 'react';

import { ancestry, type CategoryTree } from '../app/categories.js';
import { useStoreInfo } from '../app/StoreContext.jsx';
import { isSortKey, type SearchState, SORT_KEYS, type SortKey, SORTS } from '../app/url.js';
import type { Navigate } from '../app/useUrlState.js';
import { count } from '../format/count.js';
import type { Result } from './useResults.js';

/**
 * What the heading answers with, and what it notes after: the count, or that
 * the matches are close ones.
 */
interface Heading {
    readonly text: string;
    readonly note: string | undefined;
}

export const headingFor = (
    state: SearchState,
    categories: CategoryTree,
    result: { readonly total: number; readonly matching: string },
    locale: string
): Heading => {
    if (state.phrase) {
        return {
            text: `${count(result.total, 'result', 'results', locale)} for "${state.phrase}"`,
            note: result.matching === 'CORRECTED' ? ', showing close matches' : undefined,
        };
    }
    // A category or the whole store is named, and how many products it holds is said after.
    const [leaf] = ancestry(categories, state.category).slice(-1);
    return {
        text: leaf ? leaf.name : 'All products',
        note: `, ${count(result.total, 'product', 'products', locale)}`,
    };
};

const ResultsHeading = ({
    id,
    heading,
    arrival,
}: {
    readonly id: string;
    readonly heading: Heading;
    readonly arrival: number | undefined;
}) => {
    // Held here, where the heading is drawn, so the results a press brings draw it for the first
    // time with the kit's arrival on it, rather than after a loading line drawn in its place.
    const arrived = useArrivalFocus<HTMLHeadingElement>(arrival ?? -1);
    return (
        <h1
            ref={arrival === undefined ? undefined : arrived}
            id={id}
            className="results-heading"
            tabIndex={-1}
        >
            {heading.text}
            {heading.note !== undefined && <span className="results-note">{heading.note}</span>}
        </h1>
    );
};

/** The Sort by control's id, beside the results heading it belongs to. */
export const sortIdOf = (heading: string) => `${heading}-sort`;

const SortField = ({
    id,
    sortKey,
    state,
    navigate,
}: {
    readonly id: string;
    readonly sortKey: SortKey;
    readonly state: SearchState;
    readonly navigate: Navigate;
}) => (
    <label className="sort">
        <span className="sort-label">Sort by</span>
        <select
            id={id}
            className="dk-select"
            value={sortKey}
            onChange={(event) => {
                // The options are the sort keys, so any value they give is one.
                const { value } = event.target;
                if (!isSortKey(value)) return;
                navigate({ ...state, sort: value, page: 1 });
            }}
        >
            {SORT_KEYS.map((key) => (
                <option key={key} value={key}>
                    {SORTS[key].label}
                </option>
            ))}
        </select>
    </label>
);

export interface Switch {
    readonly state: SearchState;
    readonly navigate: Navigate;
    /** With no results to work on, the button reads as unavailable and not on, and keeps focus. */
    readonly off?: boolean;
}

/** Turns the line under each card that says why it ranks where it does on and off. */
export const ExplainSwitch = ({ state, navigate, off = false }: Switch) => (
    <Button
        off={off}
        pressed={!off && state.explain === true}
        onClick={() => navigate({ ...state, explain: !state.explain })}
    >
        Explain ranking
    </Button>
);

/** Turns the Rules editor on, with the explanations, and off. */
export const RulesSwitch = ({ state, navigate, off = false }: Switch) => (
    <Button
        off={off}
        pressed={!off && state.rules === true}
        onClick={() => {
            // The editor previews nothing once it is closed, so closing is leaving the URL.
            const { rules, ...rest } = state;
            navigate(rules ? rest : { ...state, rules: true, explain: true });
        }}
    >
        Rules
    </Button>
);

/**
 * The results heading with its buttons and the sort beside it, a title row that opens with the
 * heading, so the category trail above it sits the kit's step from it, as above a heading alone.
 */
export const Toolbar = ({
    id,
    arrival,
    state,
    navigate,
    categories,
    result,
    sortKey,
    switches,
    filtersDrawer,
    rulesDrawer,
}: {
    readonly id: string;
    /** The key of the kit's arrival on the results heading, or none to leave the heading off it. */
    readonly arrival: number | undefined;
    readonly state: SearchState;
    readonly navigate: Navigate;
    readonly categories: CategoryTree;
    readonly result: Result;
    readonly sortKey: SortKey;
    /** Whether Explain ranking and Rules stand here, rather than where the page put them. */
    readonly switches: boolean;
    /** The filters' button, wherever they are in a drawer. */
    readonly filtersDrawer: ReactNode;
    /** On a phone, the button that opens the editor, after the one that turns it on. */
    readonly rulesDrawer: ReactNode;
}) => {
    const { locale } = useStoreInfo();
    return (
        <header className="results-toolbar">
            <ResultsHeading
                id={id}
                arrival={arrival}
                heading={headingFor(state, categories, result, locale)}
            />
            {filtersDrawer}
            {/* With nothing found there is nothing to explain or sort, so both step aside,
            unless explain mode is on, which keeps its switch so it can be turned off. */}
            {switches && (result.total > 0 || state.explain === true) && (
                <ExplainSwitch state={state} navigate={navigate} />
            )}
            {switches && <RulesSwitch state={state} navigate={navigate} />}
            {rulesDrawer}
            {result.total > 0 && (
                <SortField id={sortIdOf(id)} sortKey={sortKey} state={state} navigate={navigate} />
            )}
        </header>
    );
};
