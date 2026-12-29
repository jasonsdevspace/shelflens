import { Button, useArrivalFocus } from '@jasonsdevspace/design-kit/react';

import { ancestry, type CategoryTree } from '../app/categories.js';
import type { Region, ResultsPieces } from '../app/parts.js';
import { isSortKey, type SearchState, SORT_KEYS, type SortKey, SORTS } from '../app/url.js';
import type { Navigate } from '../app/useUrlState.js';
import { count } from '../format/count.js';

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

/**
 * What the browser tab calls the results, or nothing for the whole store. A search says it is one,
 * since a search for "boots" and the Boots category are otherwise a capital letter apart, which
 * nobody hears. The count stays out, so a filter leaves the title alone.
 */
export const titleFor = (state: SearchState, categories: CategoryTree): string | undefined => {
    const [leaf] = ancestry(categories, state.category).slice(-1);
    const search = leaf ? `search in ${leaf.name}` : 'search';
    const name = state.phrase ? `${state.phrase}, ${search}` : leaf?.name;
    return name !== undefined && state.page > 1 ? `${name}, page ${String(state.page)}` : name;
};

export const ResultsHeading = ({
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

/** The id of the products on a page that arranges its results, where "Skip to results" leads. */
export const PRODUCTS_ID = 'products';

/** The Sort by control's id, beside the results heading it belongs to. */
export const sortIdOf = (heading: string) => `${heading}-sort`;

export const SortField = ({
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
 * The results as the store draws them: the trail, a title row that opens with the heading, so the
 * trail above it sits the kit's step from it, as above a heading alone, then the chips.
 */
export const storeResults: Region<ResultsPieces> = ({
    trail,
    heading,
    filters,
    explain,
    rules,
    edit,
    sort,
    chips,
    products,
}) => (
    <>
        {trail}
        <header className="results-toolbar">
            {heading}
            {filters}
            {explain}
            {rules}
            {edit}
            {sort}
        </header>
        {chips}
        {products}
    </>
);
