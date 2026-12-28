import { useFocusAfterDraw } from '@jasonsdevspace/design-kit/react';
import { type ReactNode, type RefObject, useCallback, useEffect, useMemo, useState } from 'react';

import type { CategoryTree } from './app/categories.js';
import { CategoryNav } from './app/CategoryNav.jsx';
import { PageTop } from './app/PageTop.jsx';
import type { Arriving, Parts } from './app/parts.js';
import { Footer } from './app/Portfolio.jsx';
import { Preparing } from './app/Preparing.jsx';
import { holdWords, reloadAt } from './app/reload.js';
import { SetApart } from './app/SetApart.jsx';
import { StartFailure } from './app/StartFailure.jsx';
import { type StoreInfo, storeInfoOf, StoreProvider } from './app/StoreContext.jsx';
import { EMPTY_STATE, searchKey, type SearchState, serializeSearchState } from './app/url.js';
import { groupAtStart, useDesigns } from './app/useDesigns.js';
import { STRIP_NARROW, useMediaQuery } from './app/useMediaQuery.js';
import { type Readiness, startOf, useStore, useStoreClient } from './app/useStore.js';
import { type Navigate, useUrlState } from './app/useUrlState.js';
import { ViewerSwitch } from './app/ViewerSwitch.jsx';
import type { CustomerGroup, GraphQLClient } from './client/graphql.js';
import { createCollector } from './events/collector.js';
import { EventsProvider } from './events/EventsContext.jsx';
import { sessionId } from './events/session.js';
import { ProductPage } from './product/ProductPage.jsx';
import type { Held } from './results/held.js';
import { ResultsPage } from './results/ResultsPage.jsx';
import { DiscardRules } from './results/RulesPanel.jsx';
import { ExplainSwitch, RulesSwitch, type Switch } from './results/Toolbar.jsx';
import { useDiscard } from './results/useDiscard.js';
import { SearchBox } from './search/SearchBox.jsx';
import type { GuidedTour } from './tour/guided.js';
import { useTour } from './tour/useTour.js';

export interface AppProps {
    readonly apiUrl: string;
    /** Where the shopper's events go. */
    readonly eventsUrl: string;
    /** Where the merchandiser's rules are read and saved. */
    readonly rulesUrl: string;
    /**
     * Resolves once the API can answer, which on a first visit is after the
     * worker claims the page, or 'started' when it already answers.
     */
    readonly ready: Promise<void> | 'started';
    /**
     * The guided tour, from a page that offers it. Its stops name the demo's own
     * products, so a store over a visitor's catalog leaves it out.
     */
    readonly tour?: GuidedTour;
    /** What the masthead calls the store, such as a name beside a mark. ShelfLens unless given. */
    readonly brand?: ReactNode;
    /**
     * The pieces at the top of the page, as they will be drawn, held unseen while the store is on
     * its way. Only a page over the shipped catalog brings them, since the categories are drawn from
     * that catalog's.
     */
    readonly room?: Arriving;
    /** What the page draws in place of the store's own content, by the names in `Parts`. */
    readonly parts?: Parts;
    /** Shown above the results, such as what a visitor's catalog is and the way to change it. */
    readonly banner?: ReactNode;
    /**
     * Whether the store is drawn on the try page, whose link the footer then marks as the current
     * page.
     */
    readonly onTry?: boolean;
    /**
     * What the "Demo design" bar holds, read from the page's HTML before the store draws, on a page
     * that has one. Its links are then kept on the search, the filters, the sort, any open product
     * and who the visitor shops as.
     */
    readonly designs?: string | undefined;
    /** Starts the store again after it did not start. A fresh load of the page unless a test passes its own. */
    readonly retry?: (() => void) | undefined;
}

/** What the page says while the store is not answering yet, or cannot. */
const Standby = ({
    readiness,
    retry,
}: {
    readonly readiness: Readiness;
    readonly retry: (() => void) | undefined;
}) => {
    if (readiness === 'waiting') return <Preparing />;
    if (readiness === 'ready') return null;
    return <StartFailure kind={readiness} retry={retry} />;
};

/**
 * Said on every page while a saved set of rules is in effect, since the tour
 * and the README describe the store's own, with the way back below it.
 */
const EditedRulesNotice = ({
    rulesUrl,
    onReset,
    onAnswered,
}: {
    readonly rulesUrl: string;
    readonly onReset: () => void;
    /** Each answer takes its buttons away, and the page moves focus on from them. */
    readonly onAnswered: () => void;
}) => {
    // Drawn once above the page, so it holds its own discard.
    const discarding = useDiscard(rulesUrl, onReset, 0);
    const held = {
        ...discarding,
        ask: (asking: boolean) => {
            discarding.ask(asking);
            if (!asking) onAnswered();
        },
        discard: async () => {
            await discarding.discard();
            onAnswered();
        },
    };
    return (
        <SetApart actions={<DiscardRules held={held} />}>Your edited rules are in effect.</SetApart>
    );
};

/** What is said above the results: the store starting, a page's banner, and edited rules. */
const Notices = ({
    readiness,
    retry,
    banner,
    rulesEdited,
    rulesUrl,
    onReset,
}: {
    readonly readiness: Readiness;
    readonly retry: (() => void) | undefined;
    readonly banner: ReactNode;
    readonly rulesEdited: boolean;
    readonly rulesUrl: string;
    readonly onReset: () => void;
}) => {
    // Asked from here, which stays as the notice goes, and on to the page's heading, as the notice
    // sits above the page rather than in the results.
    const focusAfterDraw = useFocusAfterDraw();
    return (
        <>
            <Standby readiness={readiness} retry={retry} />
            {readiness === 'ready' && banner}
            {readiness === 'ready' && rulesEdited && (
                <EditedRulesNotice
                    rulesUrl={rulesUrl}
                    onReset={onReset}
                    onAnswered={() =>
                        focusAfterDraw(() => document.querySelector('main h1[tabindex]'))
                    }
                />
            )}
        </>
    );
};

/**
 * Whether the shopper may switch between guest and member: only where the
 * switch changes something the store says it has, a member price or a
 * product for members only, so a catalog without either offers no switch.
 */
const switchesViewer = (info: StoreInfo): boolean => info.memberPricing || info.membersOnlyProducts;

/**
 * The demo's own switches, which sit in the strip rather than in the
 * store's masthead: who the visitor shops as, when the store has groups to
 * choose between, and the tour, when the page offers it. A page with
 * neither has none, and gives the strip nothing, since the strip draws a
 * landmark for whatever it is given.
 */
const demoTools = ({
    viewerSwitch,
    group,
    onGroup,
    tour,
    touring,
    onTour,
    tourButton,
    switches,
}: {
    /** What Explain ranking and Rules work on, where they stand in the strip. */
    readonly switches: Switch | false;
    /** Whether the store has groups to choose between. */
    readonly viewerSwitch: boolean;
    readonly group: CustomerGroup;
    readonly onGroup: (group: CustomerGroup) => void;
    /** The tour, when the page offers it. */
    readonly tour: GuidedTour | undefined;
    readonly touring: boolean;
    readonly onTour: () => void;
    readonly tourButton: RefObject<HTMLButtonElement | null>;
}): Arriving => ({
    viewer: viewerSwitch && <ViewerSwitch group={group} onChange={onGroup} />,
    tour: tour && <tour.Toggle touring={touring} onToggle={onTour} buttonRef={tourButton} />,
    explain: switches && <ExplainSwitch {...switches} />,
    rules: switches && <RulesSwitch {...switches} />,
});

/** The masthead's pieces once the store is ready: the search box and the categories. */
const mastheadPieces = ({
    client,
    state,
    navigate,
    categories,
    onSearched,
    parts,
}: {
    readonly client: GraphQLClient;
    readonly state: SearchState;
    readonly navigate: Navigate;
    readonly categories: CategoryTree;
    /** The shopper submitted a search, whether or not it changed the page. */
    readonly onSearched: () => void;
    readonly parts: Parts | undefined;
}): Arriving => ({
    search: (
        <SearchBox
            client={client}
            initialPhrase={state.phrase ?? ''}
            onSearch={(phrase) => {
                const next = { ...freshFrom(state), phrase };
                if (reloadAt(serializeSearchState(next))) return;
                navigate(next);
                onSearched();
            }}
            onPick={(sku) => {
                const next = { ...state, product: sku };
                if (!reloadAt(serializeSearchState(next))) navigate(next);
            }}
            suggestion={parts?.suggestion}
            onUnsent={holdWords}
        />
    ),
    categories: <CategoryNav categories={categories} state={state} navigate={navigate} />,
});

/**
 * The product opened from the results, once every product since has
 * closed, so the results can put focus back on its card. After a walk
 * along the rail that is still the card the shopper left from. A route
 * away that is a link, as the store's name is, keeps focus on the link,
 * and the results leave it there.
 */
const useClosedProduct = (product: string | undefined) => {
    // Worked out in the render that closes the product, so the results know from their first draw
    // that focus goes back to a card.
    const [track, setTrack] = useState<{
        readonly last: string | undefined;
        readonly opened: string | undefined;
        readonly closed: string | undefined;
    }>({ last: product, opened: product, closed: undefined });
    if (track.last !== product) {
        // Opened from the results when there was none before, closed when there is none now.
        setTrack({
            last: product,
            opened: track.last === undefined ? product : track.opened,
            closed: product === undefined ? track.opened : track.closed,
        });
    }
    const focused = useCallback(() => setTrack((now) => ({ ...now, closed: undefined })), []);
    return { closedSku: track.closed, focused };
};

/** Whether the visit began on a product, until it first closes, so its way out is named for the store. */
const useDirectVisit = (product: string | undefined): boolean => {
    const [direct, setDirect] = useState(() => product !== undefined);
    if (direct && product === undefined) setDirect(false);
    return direct;
};

/**
 * Where the page puts the pieces at the top, and what Explain ranking and Rules work on where they
 * stand in the strip, as they do on the results of a wide screen where the page arranges the strip.
 * Where a failure is all the page shows the two are off, since the strip stays and they have nothing
 * to work on.
 */
const useArrangement = (parts: Parts | undefined, state: SearchState, navigate: Navigate) => {
    const layout = parts?.layout;
    const narrow = useMediaQuery(STRIP_NARROW);
    const [bare, setBare] = useState(false);
    const inStrip = layout?.tools !== undefined && !narrow && state.product === undefined;
    return { layout, switches: inStrip && { state, navigate, off: bare }, setBare };
};

/** A new search starts over, except that explain mode is a way of looking, not a filter. */
const freshFrom = (state: SearchState): SearchState => ({
    ...EMPTY_STATE,
    ...(state.explain && { explain: true }),
});

export const App = ({
    apiUrl,
    eventsUrl,
    rulesUrl,
    ready,
    tour,
    brand,
    room,
    parts,
    banner,
    onTry,
    designs,
    retry,
}: AppProps) => {
    const [state, navigate] = useUrlState();
    const { closedSku, focused } = useClosedProduct(state.product);
    const direct = useDirectVisit(state.product);
    const [group, setGroup] = useState<CustomerGroup>(groupAtStart);
    useDesigns(state, group);
    // The search the viewer was last switched on, so its results can say what changed.
    const [switchedOn, setSwitchedOn] = useState<string>();
    // Whether the switch has been said, so a screen reader hears it once, not on each return.
    const [switchHeard, setSwitchHeard] = useState(true);
    const switchGroup = (next: CustomerGroup) => {
        setGroup(next);
        setSwitchedOn(searchKey(state));
        setSwitchHeard(false);
    };
    const {
        touring,
        offering,
        sheetOpen,
        tourStop,
        setTourStop,
        tourAsked,
        tourButton,
        openTour,
        closeTour,
    } = useTour(tour);
    const { client, storeChanged, revision } = useStoreClient(apiUrl, group);
    // Counts the searches submitted, so one run again is remembered again though the page is the same.
    const [searched, setSearched] = useState(0);
    const { readiness, tree, store } = useStore(client, ready);
    const isReady = readiness === 'ready';
    const tourShown = isReady && touring;
    const fresh = freshFrom(state);
    const [held, setHeld] = useState<Held>();
    const { layout, switches, setBare } = useArrangement(parts, state, navigate);

    const info = useMemo(() => ({ ...storeInfoOf(store.data), parts }), [store.data, parts]);

    // What the shopper does, sent in batches once the store answers, and never awaited.
    // Making the collector touches nothing, so the effect is what attaches it to the page.
    const collector = useMemo(
        () => createCollector({ url: eventsUrl, ready: startOf(ready), session: sessionId }),
        [eventsUrl, ready]
    );
    useEffect(() => collector.attach(window), [collector]);
    // A search is the phrase changing, once, however the shopper then narrows, pages or
    // opens a product under it.
    const phrase = state.phrase;
    useEffect(() => {
        if (phrase) collector.record({ kind: 'search', phrase });
    }, [collector, phrase]);

    return (
        <EventsProvider value={collector.record}>
            <StoreProvider value={info}>
                <PageTop
                    home="./"
                    brand={brand}
                    waiting={readiness === 'waiting'}
                    room={room}
                    onHome={(event) => {
                        event.preventDefault();
                        navigate(fresh);
                    }}
                    layout={layout}
                    designs={designs}
                    pieces={
                        isReady
                            ? {
                                  ...mastheadPieces({
                                      client,
                                      state,
                                      navigate,
                                      categories: tree,
                                      onSearched: () => setSearched((n) => n + 1),
                                      parts,
                                  }),
                                  ...demoTools({
                                      viewerSwitch: switchesViewer(info),
                                      group,
                                      onGroup: switchGroup,
                                      tour,
                                      touring: sheetOpen,
                                      onTour: sheetOpen ? closeTour : openTour,
                                      tourButton,
                                      switches,
                                  }),
                              }
                            : undefined
                    }
                />
                {tour && tourShown && (
                    <tour.Place
                        offering={offering}
                        index={tourStop}
                        onIndex={setTourStop}
                        navigate={navigate}
                        onStart={openTour}
                        onClose={closeTour}
                        takeFocus={tourAsked}
                    />
                )}
                <main className="content dk-padded" id="main-content">
                    <Notices
                        readiness={readiness}
                        retry={retry}
                        banner={banner}
                        rulesEdited={store.data?.store.rulesEdited ?? false}
                        rulesUrl={rulesUrl}
                        onReset={storeChanged}
                    />
                    {isReady && state.product !== undefined && (
                        <ProductPage
                            client={client}
                            sku={state.product}
                            state={state}
                            navigate={navigate}
                            direct={direct}
                            group={group}
                        />
                    )}
                    {isReady && state.product === undefined && (
                        <ResultsPage
                            client={client}
                            state={state}
                            navigate={navigate}
                            categories={tree}
                            focusSku={closedSku}
                            onFocused={focused}
                            group={group}
                            switchedOn={switchedOn}
                            switchHeard={switchHeard}
                            onSwitchHeard={() => setSwitchHeard(true)}
                            rulesUrl={rulesUrl}
                            onStoreChanged={storeChanged}
                            storeRevision={revision}
                            searched={searched}
                            switches={!switches}
                            onBare={setBare}
                            held={held}
                            onHeld={setHeld}
                            layout={layout}
                        />
                    )}
                </main>
                {readiness !== 'waiting' && <Footer onTry={onTry} />}
            </StoreProvider>
        </EventsProvider>
    );
};
