import {
    Button,
    useArrivalFocus,
    useFocusAfterDraw,
    useKeptFocus,
    useSaid,
} from '@jasonsdevspace/design-kit/react';
import { type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';

import { ancestry, type CategoryTree } from '../app/categories.js';
import { LoadFailure } from '../app/LoadFailure.jsx';
import type { Layout } from '../app/parts.js';
import { SetApart } from '../app/SetApart.jsx';
import { SkipLink } from '../app/SkipLink.jsx';
import { StateLink } from '../app/StateLink.jsx';
import { useStoreInfo } from '../app/StoreContext.jsx';
import {
    activeFilterCount,
    hasFilters,
    searchKey,
    type SearchState,
    type SortKey,
    sortKeyOf,
} from '../app/url.js';
import { useHeld } from '../app/useHeld.js';
import { NARROW, useMediaQuery } from '../app/useMediaQuery.js';
import { useTitle } from '../app/useTitle.js';
import type { Navigate } from '../app/useUrlState.js';
import type { CustomerGroup, GraphQLClient } from '../client/graphql.js';
import { useRecord } from '../events/EventsContext.jsx';
import { count } from '../format/count.js';
import { CardList } from './CardList.jsx';
import { Drawer, type DrawerProps, FiltersLabel } from './Drawer.jsx';
import { ClearFilters, Facets, type FacetsProps, kindsOf } from './Facets.jsx';
import { FilterChips } from './FilterChips.jsx';
import { type Held, hold, inPlace } from './held.js';
import { NoResults } from './NoResults.jsx';
import { Pagination } from './Pagination.jsx';
import { RulesPanel } from './RulesPanel.jsx';
import { setAsideBySort, type SetAsideRule } from './setAside.js';
import { takeFreeFocus } from './takeFreeFocus.js';
import {
    ExplainSwitch,
    headingFor,
    PRODUCTS_ID,
    ResultsHeading,
    RulesSwitch,
    SortField,
    sortIdOf,
    storeResults,
    titleFor,
} from './Toolbar.jsx';
import { useFitsOnScreen } from './useFitsOnScreen.js';
import { type Result, useAppliedRules, useRememberedSearch, useResults } from './useResults.js';
import { useReturnFocus } from './useReturnFocus.js';
import { useRulesEditor } from './useRulesEditor.js';
import { ViewerNotice } from './ViewerNotice.jsx';

/**
 * The results page: everything the URL says, answered by one request.
 *
 * The facets, the sort, the page and the cards are all read from that one
 * answer, so they can never disagree with each other. Changing any of them
 * changes the URL, and the URL changing is what asks again.
 *
 * With the rules panel open and a draft in it, the one request is a
 * preview instead: the same search with the draft in place of the store's
 * rules, so the page beside the panel is what the store will show once
 * the draft is saved.
 */

export interface ResultsPageProps {
    /**
     * Whether Explain ranking and Rules stand beside the sort, as they do in every layout up to
     * 56rem.
     */
    readonly switches: boolean;
    /**
     * Told whether a failure is all the page shows, so Explain ranking and Rules have no results.
     */
    readonly onBare: (bare: boolean) => void;
    /** The places the filters hold, kept above this page so they outlast a product opened. */
    readonly held: Held | undefined;
    readonly onHeld: (held: Held) => void;
    /** Where the page puts the pieces of the results, and the side its drawers open from. */
    readonly layout: Layout | undefined;
    readonly client: GraphQLClient;
    readonly state: SearchState;
    readonly navigate: Navigate;
    readonly categories: CategoryTree;
    /** The product that just closed, so focus returns to its card, and what to call once it has. */
    readonly focusSku: string | undefined;
    readonly onFocused: () => void;
    readonly group: CustomerGroup;
    /** The search the viewer was last switched on, so this page can say what changed. */
    readonly switchedOn: string | undefined;
    /** Whether that switch has been said to a screen reader, and what to call once it has. */
    readonly switchHeard: boolean;
    readonly onSwitchHeard: () => void;
    /** Where the merchandiser's rules are read and saved. */
    readonly rulesUrl: string;
    /** The store was built again under a new version, so everything remembered is stale. */
    readonly onStoreChanged: () => number;
    /** Counts the times the store was built again, so the panel can read its rules anew. */
    readonly storeRevision: number;
    /** Counts the searches submitted, so a search run again is remembered again. */
    readonly searched: number;
}

/**
 * A column beside the results on a wide screen, with the way past it first. It scrolls with the
 * page, and stays in view beside the results only while it fits on the screen.
 */
const SideColumn = ({
    label,
    heading,
    children,
}: {
    readonly label: string;
    /** The results heading's id, for the link past the column. */
    readonly heading: string;
    readonly children: ReactNode;
}) => {
    const [element, setElement] = useState<HTMLElement | null>(null);
    const fits = useFitsOnScreen(element);
    return (
        <aside
            ref={setElement}
            className={fits ? 'results-side is-pinned' : 'results-side'}
            aria-label={label}
        >
            <SkipLink to={heading}>Skip to results</SkipLink>
            {children}
        </aside>
    );
};

/**
 * How long the results stay the same before the status line says them. A
 * shopper stepping through a facet's options with the arrow keys lands an
 * answer at every press, a few tenths of a second apart, and hearing each one
 * buries the one they stop on. Longer than the gap between deliberate presses,
 * and short enough that the answer follows the pause, while the page itself
 * draws every step at once. A single change, such as a click, a sort or Enter
 * in the search box, waits the same, which still reads as the answer to it.
 */
const ANNOUNCE_SETTLE_MS = 750;

/**
 * What the status line says: the heading once an answer has landed, nothing
 * while one is coming or when it failed, since the answer still drawn is then
 * the one before it, and an alert says what went wrong.
 */
const announcement = (
    {
        state,
        categories,
        locale,
    }: { readonly state: SearchState; readonly categories: CategoryTree; readonly locale: string },
    result:
        | {
              readonly total: number;
              readonly matching: string;
              readonly page: number;
              readonly totalPages: number;
          }
        | undefined,
    loading: boolean,
    failed: boolean
): string => {
    if (!result || loading || failed) return '';
    const { text, note } = headingFor(state, categories, result, locale);
    const heading = `${text}${note ?? ''}`;
    // The page is said too, so a step through the pages, or back, is heard as one.
    return result.totalPages > 1
        ? `${heading}, page ${result.page} of ${result.totalPages}`
        : heading;
};

/**
 * Says the results on the status line of an open drawer, and tells the page it is doing so, so the
 * page's own line, which nobody can hear behind the drawer, stays quiet. A drawer opens on its
 * title, which is what is read then, so this says nothing until the words change from those it
 * opened on. An answer on its way empties them, which is a change, so a choice that leaves the
 * results in the same words is still said. It takes the words from the page only from that change
 * on, so a drawer closed with nothing chosen repeats nothing. It is mounted only while a drawer is
 * in sight, so a drawer that has slid out or been taken away after a choice hands the words back to
 * the page.
 */
const DrawerSpeaker = ({
    results,
    failed,
    onSpeaking,
}: {
    /** What the page's own line would say of the results. */
    readonly results: string;
    readonly failed: boolean;
    readonly onSpeaking: (speaking: boolean) => void;
}) => {
    // The alert and its Try again are on the page, out of reach until the drawer closes.
    const words = failed
        ? 'The products could not be loaded. Close this panel to try again.'
        : results;
    const [openedOn, setOpenedOn] = useState<string | undefined>(words);
    if (openedOn !== undefined && openedOn !== words) setOpenedOn(undefined);
    const changed = openedOn === undefined;
    useSaid(changed ? words : '', { settle: ANNOUNCE_SETTLE_MS });
    useEffect(() => {
        if (!changed) return undefined;
        onSpeaking(true);
        return () => onSpeaking(false);
    }, [changed, onSpeaking]);
    return null;
};

const Crumbs = ({
    state,
    navigate,
    categories,
}: Pick<ResultsPageProps, 'state' | 'navigate' | 'categories'>) => {
    const crumbs = ancestry(categories, state.category);
    if (crumbs.length === 0) return null;
    const { category: _category, ...allProducts } = { ...state, page: 1 };
    return (
        <nav className="dk-breadcrumb" aria-label="Category">
            {/* Written out, since Safari drops a list's role where its markers are taken off. */}
            <ol role="list">
                <li>
                    <StateLink to={allProducts} navigate={navigate}>
                        All products
                    </StateLink>
                </li>
                {crumbs.map((crumb) => (
                    <li key={crumb.id}>
                        <StateLink
                            to={{ ...state, category: crumb.id, page: 1 }}
                            navigate={navigate}
                            current={crumb.id === state.category}
                        >
                            {crumb.name}
                        </StateLink>
                    </li>
                ))}
            </ol>
        </nav>
    );
};

/** A panel beside the results, or in a drawer where there is no column for it. */
const Panel = ({ inDrawer, ...panel }: DrawerProps & { readonly inDrawer: boolean }) =>
    inDrawer ? (
        <Drawer {...panel} />
    ) : (
        <SideColumn label={panel.title} heading={panel.away}>
            {panel.children}
        </SideColumn>
    );

const Cards = ({
    result,
    state,
    colors,
    navigate,
}: Pick<ResultsPageProps, 'state' | 'navigate'> & {
    readonly result: Result;
    readonly colors: SearchState['color'];
}) => {
    const record = useRecord();
    const rankOf = (index: number) => (result.page - 1) * result.pageSize + index + 1;
    const explainOf = (index: number) => {
        const hit = result.items[index];
        return hit ? { rank: rankOf(index), hit, phrase: state.phrase !== undefined } : undefined;
    };
    return (
        <CardList
            label="Products"
            products={result.items.map((hit) => hit.product)}
            state={state}
            colors={colors}
            navigate={navigate}
            onOpened={(sku, index) => {
                record({ kind: 'click', phrase: state.phrase, sku, position: rankOf(index) });
            }}
            explainOf={state.explain ? explainOf : undefined}
        />
    );
};

const brandsOf = (result: Result): readonly string[] => {
    const facet = result.facets.find((candidate) => candidate.name === 'brand');
    return facet && 'buckets' in facet ? facet.buckets.map((bucket) => bucket.value) : [];
};

/**
 * The rules a sort set aside, and the way back. The status is always in the
 * page, empty while nothing is set aside, so a screen reader hears the line
 * when a sort brings it. The button stays out of the status, so only the line
 * is heard, and it puts focus on Sort by, since the button goes with the line.
 */
const SetAside = ({
    said,
    heading,
    onSortByRelevance,
}: {
    readonly said: string | undefined;
    readonly heading: string;
    readonly onSortByRelevance: () => void;
}) => {
    const focusAfterDraw = useFocusAfterDraw();
    return (
        <SetApart
            className={said === undefined ? undefined : 'set-aside'}
            live="status"
            actions={
                said !== undefined && (
                    <Button
                        text
                        onClick={() => {
                            onSortByRelevance();
                            focusAfterDraw(sortIdOf(heading), { fallbacks: [heading] });
                        }}
                    >
                        Sort by relevance
                    </Button>
                )
            }
        >
            {said}
        </SetApart>
    );
};

/** What the page says over the cards: a preview in progress, and rules a sort set aside. */
const Notices = ({
    previewing,
    sortKey,
    setAside,
    heading,
    onSortByRelevance,
}: {
    readonly previewing: boolean;
    readonly sortKey: SortKey;
    readonly setAside: readonly SetAsideRule[];
    readonly heading: string;
    readonly onSortByRelevance: () => void;
}) => (
    <>
        {previewing && (
            <SetApart live="status">
                Previewing a draft rule. Shoppers see the saved rules until you press &ldquo;Save
                rule&rdquo;.
            </SetApart>
        )}
        <SetAside
            said={setAsideBySort(sortKey, setAside)}
            heading={heading}
            onSortByRelevance={onSortByRelevance}
        />
    </>
);

/**
 * What an answer puts under the toolbar: the notices, the cards or the nothing
 * page, and the pages.
 */
const Answer = ({
    result,
    state,
    colors,
    navigate,
    previewing,
    sortKey,
    heading,
    onPage,
    onSortByRelevance,
}: Pick<ResultsPageProps, 'state' | 'navigate'> & {
    readonly result: Result;
    readonly colors: SearchState['color'];
    readonly previewing: boolean;
    readonly sortKey: SortKey;
    readonly heading: string;
    readonly onPage: (page: number) => void;
    readonly onSortByRelevance: () => void;
}) => (
    <>
        <Notices
            previewing={previewing}
            sortKey={sortKey}
            setAside={result.merchandising.setAside}
            heading={heading}
            onSortByRelevance={onSortByRelevance}
        />
        {result.total === 0 && (
            <NoResults
                state={state}
                colors={colors}
                navigate={navigate}
                offered={result.noResults}
            />
        )}
        {result.total > 0 && result.items.length === 0 && (
            <p className="dk-muted past-last">
                Page {result.page} is past the last page of results.{' '}
                <StateLink to={{ ...state, page: result.totalPages }} navigate={navigate}>
                    Go to page {result.totalPages}
                </StateLink>
                .
            </p>
        )}
        {result.items.length > 0 && (
            <Cards result={result} state={state} colors={colors} navigate={navigate} />
        )}
        <Pagination page={result.page} totalPages={result.totalPages} onPage={onPage} />
    </>
);

/** How long the next results may take before the ones on the page dim. */
const DIM_AFTER_MS = 100;

/**
 * Where the filters and the editor go. The editor takes the column beside the results from the
 * filters, which are then in their drawer at every width, as they always are on a page that
 * arranges its results. On a phone both are in drawers, and the filters' stays the same one as the
 * editor comes and goes.
 */
const placed = (
    { narrow, editing, inDrawer }: Readonly<Record<'narrow' | 'editing' | 'inDrawer', boolean>>,
    filters: ReactNode,
    rules: ReactNode
) => ({
    column: !narrow && (editing ? rules : !inDrawer && filters),
    filtersDrawer: inDrawer && filters,
    rulesDrawer: narrow && rules,
});

/** Nothing found and nothing ticked means nothing to narrow. */
const nothingToNarrow = (result: Result, state: SearchState) =>
    result.total === 0 && !hasFilters(state);

/** Whether the filters have the column, which a page that arranges the results does not give. */
const hasColumn = (narrow: boolean, editing: boolean, arrange: Layout['results']) =>
    !(narrow || editing || arrange);

/** The order the results are in: the one asked for, or the one the store answered with. */
const orderOf = (state: SearchState, result: Result) => state.sort ?? sortKeyOf(result.sort);

/**
 * The controls of an answer. With nothing found there is nothing to explain or sort, so both step
 * aside, unless explain mode is on, which keeps its switch so it can be turned off.
 */
const controlsOf = (
    found: boolean,
    switches: boolean,
    heading: string,
    sort: Omit<Parameters<typeof SortField>[0], 'id'>
) => {
    const { state, navigate } = sort;
    return {
        explain: switches && (found || state.explain === true) && (
            <ExplainSwitch state={state} navigate={navigate} />
        ),
        rules: switches && <RulesSwitch state={state} navigate={navigate} />,
        sort: found && <SortField id={sortIdOf(heading)} {...sort} />,
        chips: <FilterChips state={state} navigate={navigate} heading={heading} />,
    };
};

/** The layout's classes: dimmed while loading, and one column when there are no facets. */
const layoutClass = (dimmed: boolean, empty: boolean) =>
    ['results-layout', dimmed && 'is-loading', empty && 'is-empty'].filter(Boolean).join(' ');

/**
 * The kit's arrival for the results heading. A new page comes under the button pressed, and Try
 * again takes its own button away, so each is a turn, and the heading takes focus once the answer
 * for the turn lands. Results drawn as the visitor comes back from a product keep the heading off
 * the arrival until the answer for the first turn lands, so the press that closed the product
 * leaves focus on its card, and the first turn takes focus no sooner than any other.
 */
const useTurnArrival = (answered: boolean, cameBack: boolean) => {
    const [turns, setTurns] = useState(0);
    const [landed, setLanded] = useState(turns);
    if (answered && landed !== turns) setLanded(turns);
    return {
        arrival: cameBack && landed === 0 ? undefined : landed,
        turn: () => setTurns((count) => count + 1),
    };
};

/**
 * The search the results on the page answer: this one once its answer is in, and the one before
 * while it is on its way, so the parts drawn from the answer keep the controls the answer drew.
 */
const useAnsweredState = (state: SearchState, answered: boolean): SearchState => {
    const [shown, setShown] = useState(state);
    if (answered && shown !== state) setShown(state);
    return answered ? state : shown;
};

/** Names the browser tab for a search once it has come to something, a failure included. */
const useResultsTitle = (name: string | undefined, loading: boolean) => {
    const [settled, setSettled] = useState<string>();
    if (!loading && settled !== name) setSettled(name);
    useTitle(settled);
};

/**
 * The filters in the places held for one phrase and category, as one group of shoppers sees them,
 * and what a choice in them calls.
 *
 * An answer with no filters on sets the places, by count, except where a choice in the lists took
 * the last filter off, since a finger may still be on them. A preview is drawn in the places held.
 * Its own are held only for a search that has none, and the store's next answers build on them.
 */
const useFacetsInPlace = ({
    result,
    answered,
    own,
    group,
    state,
    navigate,
    held,
    onHeld,
}: Pick<ResultsPageProps, 'group' | 'state' | 'navigate' | 'held' | 'onHeld'> &
    Pick<ReturnType<typeof useResults>, 'result' | 'answered' | 'own'>) => {
    const facets = result?.facets;
    // The search the facets answer, which is the one before while the next is on its way.
    const asked = JSON.stringify([group, state.phrase, state.category]);
    const [shown, setShown] = useState(asked);
    if (answered && shown !== asked) setShown(asked);
    const search = answered ? asked : shown;
    // The search the last choice in the lists asked for.
    const [chosen, setChosen] = useState<string>();
    const sets = own && !hasFilters(state) && chosen !== searchKey(state);
    const places = useMemo(
        () => facets && hold(held, search, facets, { sets, rating: state.rating }),
        [held, search, facets, sets, state.rating]
    );
    const keeps = own || (answered && held?.search !== search);
    useEffect(() => {
        if (keeps && places) onHeld(places);
    }, [keeps, places, onHeld]);
    return {
        facets: places && facets ? inPlace(places, facets) : [],
        choose: (next: SearchState) => {
            setChosen(searchKey(next));
            navigate(next);
        },
    };
};

/** With the editor closed, a failure takes the results' place, and the control that had focus. */
const retryRefFor = (came: boolean, editing: boolean) =>
    came && !editing ? takeFreeFocus : undefined;

export const ResultsPage = ({
    client,
    state,
    navigate,
    categories,
    focusSku,
    onFocused,
    group,
    switchedOn,
    switchHeard,
    onSwitchHeard,
    rulesUrl,
    onStoreChanged,
    storeRevision,
    searched,
    switches,
    onBare,
    held,
    onHeld,
    layout: { results: arrange, drawers, filtersLabel } = {},
}: ResultsPageProps) => {
    const { locale } = useStoreInfo();
    const headingId = `${useId()}-heading`;
    const main = useRef<HTMLElement>(null);
    const editor = useRulesEditor({
        rulesUrl,
        onStoreChanged,
        storeRevision,
        enabled: state.rules === true,
        phrase: state.phrase,
    });
    const draft = editor.draft;
    const { result, loading, error, retry, previewing, answered, own } = useResults(
        client,
        state,
        draft
    );
    const failed = error !== undefined;
    useResultsTitle(titleFor(state, categories), loading);
    // An error is the page, except with the panel open: the answer before it stays shown, the error
    // takes the place of the cards, and the panel stays with whatever is typed in it. A new phrase
    // closes the panel, but a filter, a category or a sort leaves it open, so what stays can be the
    // answer to the search before.
    const alone = !result || !state.rules;
    const bare = failed && alone;
    useEffect(() => {
        onBare(bare);
        return () => onBare(false);
    }, [bare, onBare]);
    // Dimmed only once the next results have taken a moment, so a quick answer never flickers.
    const dimmed = useHeld(loading, DIM_AFTER_MS);
    const narrow = useMediaQuery(NARROW);
    const applied = useAppliedRules(result, answered, previewing, searchKey(state));
    useRememberedSearch(state.phrase, result, own, searched);
    useReturnFocus({
        container: main,
        headingId,
        sku: focusSku,
        settled: !loading,
        onDone: onFocused,
    });
    // A later answer can take away the control that had focus, such as a category's link replaced
    // by its children, and design-kit then moves focus to the results heading. The drawer watches
    // its own controls.
    const kept = useKeptFocus<HTMLDivElement>(headingId);
    const shownState = useAnsweredState(state, answered);
    const { facets, choose } = useFacetsInPlace({
        result,
        answered,
        own,
        group,
        state,
        navigate,
        held,
        onHeld,
    });
    const [cameBack] = useState(focusSku !== undefined);
    const { arrival, turn } = useTurnArrival(answered, cameBack);
    // Try again goes as it is pressed, so the wait in its place is an arrival too. A new search or
    // a category ends a failure as well, and its control is still there and keeps focus.
    const [tries, setTries] = useState(0);
    const waiting = useArrivalFocus<HTMLElement>(tries);
    const toPage = (page: number) => {
        if (page === state.page) return;
        turn();
        navigate({ ...state, page });
    };
    const words = announcement({ state, categories, locale }, result, loading, failed);
    const [drawerSpeaks, setDrawerSpeaks] = useState(false);
    useSaid(drawerSpeaks ? '' : words, { settle: ANNOUNCE_SETTLE_MS });

    const alert = failed ? (
        <LoadFailure
            what="The products"
            reason={error}
            // With the Rules editor open, the results keep their heading over the failure.
            heading={alone}
            retryRef={retryRefFor(result !== undefined, state.rules === true)}
            onRetry={() => {
                setTries(tries + 1);
                turn();
                retry();
            }}
        />
    ) : undefined;
    // One frame for every state of a page that arranges the results, so what it adds itself, and
    // focus on it, holds still as the results come and go.
    const frame = (column: ReactNode, results: ReactNode, name?: string) => (
        <div
            className={layoutClass(dimmed && result !== undefined, !column)}
            // Left off where the products say it themselves, so they are the one part that does.
            aria-busy={arrange ? undefined : result !== undefined && loading}
            ref={kept}
        >
            {column}
            <section className="results-main" aria-labelledby={name} ref={main}>
                {results}
            </section>
        </div>
    );
    // What stands where the results would, with nothing else of theirs beside it.
    const standing = (it: ReactNode) => (arrange ? frame(false, arrange({ products: it })) : it);
    if (bare) return standing(alert);
    if (!result) {
        return standing(
            // On the kit's arrival, so a press that brings the results puts focus here while
            // they load, and the heading drawn in its place takes it from here. An element of
            // its own, so React draws the results as new rather than over the one with focus.
            <section ref={waiting} aria-busy="true">
                <p className="dk-loading">Loading products.</p>
            </section>
        );
    }

    const sortKey = orderOf(state, result);
    const empty = result.total === 0;
    // Nothing found and nothing ticked means nothing to narrow. With a filter on, the
    // facets stay, since unticking it is the way out, and the drawer stays open mid-use.
    const facetless = nothingToNarrow(result, shownState);
    const shared = {
        away: headingId,
        end: drawers === 'end',
        speaker: <DrawerSpeaker results={words} failed={failed} onSpeaking={setDrawerSpeaks} />,
    };
    const editing = state.rules === true;
    const filtersInDrawer = !hasColumn(narrow, editing, arrange);
    const rules = editing && (
        <Panel
            {...shared}
            inDrawer={narrow}
            // Named apart from the Rules button beside it, which turns the panel off.
            opener="Edit rules"
            title="Rules"
            done="Show the results"
            keep
        >
            <RulesPanel
                editor={editor}
                phrase={state.phrase}
                applied={applied}
                products={result.items.map((hit) => ({
                    sku: hit.product.sku,
                    name: hit.product.name,
                }))}
                brands={brandsOf(result)}
                setAside={result.merchandising.setAside.map((rule) => rule.ruleId)}
            />
        </Panel>
    );
    const narrowing: FacetsProps = {
        facets,
        state,
        answered: shownState,
        categories,
        onChange: choose,
    };
    const filters = !facetless && (
        <Panel
            {...shared}
            inDrawer={filtersInDrawer}
            opener={<FiltersLabel active={activeFilterCount(state)} words={filtersLabel} />}
            title="Filters"
            done={`Show ${count(result.total, 'result', 'results', locale)}`}
            beside={<ClearFilters state={state} onChange={navigate} />}
        >
            <Facets {...narrowing} />
        </Panel>
    );
    const { column, filtersDrawer, rulesDrawer } = placed(
        { narrow, editing, inDrawer: filtersInDrawer },
        filters,
        rules
    );

    const products = (
        <>
            <ViewerNotice
                group={group}
                items={result.items}
                shown={switchedOn === searchKey(state)}
                answered={answered}
                heard={switchHeard}
                onHeard={onSwitchHeard}
            />
            {alert ?? (
                <Answer
                    result={result}
                    state={state}
                    colors={shownState.color}
                    navigate={navigate}
                    previewing={previewing}
                    sortKey={sortKey}
                    heading={headingId}
                    onPage={toPage}
                    onSortByRelevance={() => {
                        const { sort: _sort, ...rest } = state;
                        navigate({ ...rest, page: 1 });
                    }}
                />
            )}
        </>
    );
    return frame(
        column,
        (arrange ?? storeResults)({
            trail: <Crumbs state={state} navigate={navigate} categories={categories} />,
            heading: (
                <ResultsHeading
                    id={headingId}
                    arrival={arrival}
                    heading={headingFor(state, categories, result, locale)}
                />
            ),
            filters: filtersDrawer,
            filterKinds: arrange && !facetless ? kindsOf(narrowing) : undefined,
            ...controlsOf(!empty, switches, headingId, { state, navigate, sortKey }),
            edit: rulesDrawer,
            products: arrange ? (
                <div
                    className="results-products"
                    id={PRODUCTS_ID}
                    role="group"
                    aria-label="Results"
                    aria-busy={loading}
                >
                    {products}
                </div>
            ) : (
                products
            ),
        }),
        headingId
    );
};
