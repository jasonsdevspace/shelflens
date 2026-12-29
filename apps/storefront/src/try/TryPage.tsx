import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { App } from '../App.jsx';
import { holdFile, reloadIfPutOff } from '../app/reload.js';
import { changeCatalog, type Loaded, readLoaded } from '../client/catalog.js';
import { readRules } from '../client/rules.js';
import { count } from '../format/count.js';
import { DEFAULT_LOCALE } from '../format/locale.js';
import { clearRecentSearches } from '../search/recent.js';
import { startFailure } from '../worker/register.js';
import { CatalogBar } from './CatalogBar.jsx';
import type { Table } from './csv.js';
import type { Mapping } from './mapping.js';
import type { FileLike } from './read-file.js';
import type { Reader } from './reader.js';
import { SAMPLE_FILE } from './sample.js';
import { BeforeStore, type Stage } from './stages.jsx';
import { useOtherTab } from './useOtherTab.js';
import { errorOf, GONE, SAMPLE_BUTTON, searchLabel } from './words.js';

/**
 * The page where a visitor searches their own catalog.
 *
 * It asks for a CSV or JSON file, reads it here, says what it found and
 * which column feeds which part of a product, and on the visitor's word
 * hands the catalog to the worker for this page, which keeps it in this
 * browser and builds a store from it. The store is then the same one the
 * demo runs, over the visitor's products. Nothing is uploaded anywhere, and
 * the page says so where the file is chosen.
 */

export interface TryPageProps {
    /** Resolves once this page's own worker controls it. */
    readonly ready: Promise<void>;
    /** The part that reads a file, or nothing where it could not be loaded. It never rejects. */
    readonly reader: Promise<Reader | undefined>;
    /** Where this page's API is, under its own path. */
    readonly base: string;
}

/**
 * Waits until the browser has painted, so a stage set just before slow work
 * shows before that work holds the page.
 */
const nextPaint = () =>
    new Promise<void>((resolve) => {
        // A hidden tab paints no frames, so a timer goes on without one.
        const fallback = setTimeout(resolve, 100);
        if (typeof requestAnimationFrame !== 'function') return;
        requestAnimationFrame(() =>
            setTimeout(() => {
                clearTimeout(fallback);
                resolve();
            }, 0)
        );
    });

/** Files up to this many rows are made again on every change, which takes a moment. */
const QUICK_ROWS = 1000;
/** How long a pause in the changes before a larger file is made again whole. */
const CATCH_UP_MS = 300;

/**
 * What loading a catalog of this version takes the place of: whether it is other products than
 * those loaded, if any, and whether it would discard rules the visitor saved, as the worker decides
 * it. The same file again keeps its rules and the searches made over it. Read before the store is
 * built, so the page can ask first. Where it cannot be read the page asks nothing, since the worker
 * refuses on its own, and takes the products for others.
 */
const whatItReplaces = async (
    base: string,
    catalogUrl: string,
    version: string
): Promise<{ readonly others: boolean; readonly rules: boolean }> => {
    try {
        const [saved, loaded] = await Promise.all([
            readRules(`${base}rules`),
            readLoaded(catalogUrl),
        ]);
        const others = loaded?.version !== version;
        return { others, rules: others && saved?.edited === true && saved.rules.length > 0 };
    } catch {
        return { others: true, rules: false };
    }
};

/** The first rows of a table, enough to show the preview while the whole is made again. */
const firstRows = (table: Table): Table => ({
    headers: table.headers,
    rows: table.rows.slice(0, 200),
    labels: table.labels.slice(0, 200),
});

/** The way back to the store's first page, so a new catalog never opens on the last one's search. */
const clearSearch = (base: string) => window.history.replaceState(null, '', base);

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const TryPage = ({ ready, reader, base }: TryPageProps) => {
    const [stage, setStage] = useState<Stage>({ kind: 'starting' });
    // Counts the files asked for, so one read slowly never replaces one picked after it.
    const choice = useRef(0);
    // Set while a load or a removal is with the worker, so a second press waits.
    const pending = useRef(false);
    // The search the way back opens: the one left for another file, or the one the browser's
    // history moved to since.
    const lastSearch = useRef('');
    // Set while products are loaded and the visitor looks at another file, so they can go back.
    const [back, setBack] = useState(false);
    // Set from the press that opens the browser's list of files, which a reload would close. From
    // then until products are searched, a new build's reload waits, through a refused file, the words
    // that say why, and the choice of another.
    const [choosing, setChoosing] = useState(false);
    // Set once the part that reads a file is known not to be coming.
    const [unable, setUnable] = useState(false);
    const holding = choosing && stage.kind !== 'searching';
    useEffect(() => holdFile(holding), [holding]);
    const catalogUrl = `${base}catalog`;
    // Ends a change with the worker. The next stage, with anything drawn beside it, is drawn before
    // the guard is let go. Otherwise a quick second press lands on the old button, whose handler
    // still sees the stage before, and repeats the change. The guard goes whatever happens.
    const release = (next: Stage | undefined, beside?: () => void) => {
        try {
            // Back can have moved to the search of a store that is not drawn after all.
            if (next?.kind !== 'searching') clearSearch(base);
            if (next) {
                flushSync(() => {
                    beside?.();
                    setStage(next);
                });
            }
        } finally {
            pending.current = false;
        }
    };

    useEffect(() => {
        let live = true;
        void reader.then((part) => {
            if (live) setUnable(!part);
        });
        ready
            .then(() => readLoaded(catalogUrl))
            // Only a visit with no products waits for the part that reads a file, so its chooser
            // can always read one.
            .then(async (loaded) => {
                if (!loaded && !(await reader)) throw new Error('the file reader did not load');
                return loaded;
            })
            .then(
                (loaded) => {
                    // Searches over products no longer here, as where a tab closed mid removal.
                    if (!loaded) clearRecentSearches();
                    if (live) setStage(loaded ? { kind: 'searching', loaded } : { kind: 'choose' });
                },
                (error: unknown) => {
                    if (live) {
                        setStage({
                            kind: 'failed',
                            failure: startFailure(error),
                            message: messageOf(error),
                        });
                    }
                }
            );
        return () => {
            live = false;
        };
    }, [ready, reader, catalogUrl]);

    const onFile = useCallback(
        async (file: FileLike) => {
            choice.current += 1;
            const mine = choice.current;
            setChoosing(true);
            setStage({ kind: 'reading', name: file.name });
            const part = await reader;
            // Without it the chooser says so. A later choice is read in this one's place.
            if (!part || mine !== choice.current) return;
            try {
                const table = await part.readFile(file);
                const mapping = part.guessMapping(table);
                const result = part.toCatalog(table, mapping);
                if (mine === choice.current) {
                    setStage({
                        kind: 'review',
                        reader: part,
                        name: file.name,
                        table,
                        mapping,
                        result,
                    });
                }
            } catch (error) {
                if (mine === choice.current)
                    setStage({ kind: 'choose', problem: messageOf(error) });
            }
        },
        [reader]
    );

    const searching = stage.kind === 'searching' ? stage.loaded.version : undefined;
    const otherTab = (loaded: Loaded | undefined) => {
        clearSearch(base);
        // A search made here after the products were removed there was kept again.
        if (!loaded) clearRecentSearches();
        setStage(
            loaded
                ? {
                      kind: 'searching',
                      loaded,
                      notice: `Another tab loaded ${count(loaded.products, 'product', 'products', DEFAULT_LOCALE)}, so these are what you are searching now.`,
                  }
                : {
                      kind: 'choose',
                      notice: 'Your products were removed from this browser in another tab.',
                  }
        );
    };
    useOtherTab({ searching, catalogUrl, pending, onChange: otherTab });

    // A file dropped anywhere on the page is read wherever a file can be taken, and is never
    // opened by the browser in the page's place, which would lose whatever the visitor had. The
    // listeners start in the same commit as the chooser, so a file dropped the moment it appears
    // is read rather than opened.
    const takesFile =
        !unable && (stage.kind === 'choose' || stage.kind === 'reading' || stage.kind === 'review');
    useLayoutEffect(() => {
        const hold = (event: DragEvent) => event.preventDefault();
        const dropped = (event: DragEvent) => {
            event.preventDefault();
            const file = event.dataTransfer?.files[0];
            if (file && takesFile) void onFile(file);
        };
        window.addEventListener('dragover', hold);
        window.addEventListener('drop', dropped);
        return () => {
            window.removeEventListener('dragover', hold);
            window.removeEventListener('drop', dropped);
        };
    }, [takesFile, onFile]);

    const onSample = async () => {
        // Counted as a choice from the press, so one that comes late never replaces what the
        // visitor turned to meanwhile.
        choice.current += 1;
        const mine = choice.current;
        try {
            const response = await fetch(`${base}${SAMPLE_FILE}`);
            if (!response.ok) throw new Error(`error ${response.status}`);
            const text = await response.text();
            if (mine !== choice.current) return;
            await onFile({
                name: SAMPLE_FILE,
                size: text.length,
                text: () => Promise.resolve(text),
            });
        } catch (error) {
            if (mine !== choice.current) return;
            setStage({
                kind: 'choose',
                ofSample: true,
                problem: `The sample could not be loaded (${messageOf(error)}). Press \u201c${SAMPLE_BUTTON}\u201d again, or download the sample and choose it as a file.`,
            });
        }
    };

    // Loading a file replaces the products being searched, and the worker
    // refuses to when that would discard the visitor's saved rules, so the
    // page asks then and loads again once the visitor agrees.
    const load = async (discardRules: boolean) => {
        if (stage.kind !== 'review' || pending.current) return;
        // A file the store did not take after a new build took over can be refused for as long as
        // this page is open, so a second try starts again on the new one.
        if (stage.refused && reloadIfPutOff()) return;
        const { replacing: _replacing, ...current } = stage;
        const whole = current.partial
            ? current.reader.toCatalog(current.table, current.mapping)
            : current.result;
        const review = { ...current, result: whole, partial: false };
        if (!whole.ok) {
            setStage(review);
            return;
        }
        const { catalog } = whole;
        const retry = searchLabel(catalog.products.length);
        pending.current = true;
        choice.current += 1;
        const mine = choice.current;
        const { problem: _last, refused: _before, ...asking } = review;
        let next: Stage | undefined;
        try {
            // Asked before the store is built, so the page never says it is building and then
            // asks. The worker still refuses on its own, in case the rules changed meanwhile.
            const replaces = await whatItReplaces(base, catalogUrl, catalog.version);
            // A file chosen or dropped while the rules were read is the visitor's latest choice.
            if (mine !== choice.current) return;
            if (replaces.rules && !discardRules) {
                next = { ...asking, replacing: true };
                return;
            }
            setStage({ kind: 'loading', products: catalog.products.length });
            // Preparing a large file for the worker holds the page, so the stage shows first.
            await nextPaint();
            const response = await changeCatalog(
                catalogUrl,
                { method: 'PUT', body: JSON.stringify(catalog) },
                discardRules
            );
            if (response === 'refused') {
                next = { ...asking, replacing: true };
                return;
            }
            if (!response.ok) {
                next = { ...review, refused: true, problem: await errorOf(response, retry) };
                return;
            }
            // The products the visitor could have gone back to are replaced now, and the searches
            // made over them go with them. The store's are kept apart.
            setBack(false);
            if (replaces.others) clearRecentSearches();
            const loaded = await readLoaded(catalogUrl);
            clearSearch(base);
            next = loaded
                ? { kind: 'searching', loaded }
                : {
                      ...review,
                      refused: true,
                      problem: `The store did not keep your products. Press \u201c${retry}\u201d to try again.`,
                  };
        } catch (error) {
            next = {
                ...review,
                refused: true,
                problem: `The store could not be reached (${messageOf(error)}). Press \u201c${retry}\u201d to try again.`,
            };
        } finally {
            release(next);
        }
    };

    // Back to the products the visitor was searching, with their search, from the chooser or
    // from a file they looked at instead. Pressing it is the visitor's latest choice, so a file
    // still being read is let go, and a file chosen while the products are read wins over it.
    const keepProducts = async () => {
        if (stage.kind !== 'choose' && stage.kind !== 'reading' && stage.kind !== 'review') return;
        if (pending.current) return;
        const from = stage;
        choice.current += 1;
        const mine = choice.current;
        pending.current = true;
        let next: Stage | undefined;
        // The way back goes once the products are read, whether or not they are still there.
        let read = false;
        try {
            const loaded = await readLoaded(catalogUrl);
            if (mine !== choice.current) return;
            read = true;
            if (loaded) {
                window.history.replaceState(null, '', `${base}${lastSearch.current}`);
                next = { kind: 'searching', loaded };
            } else if (from.kind !== 'review') next = { kind: 'choose', problem: GONE };
            else if (from.replacing === true) {
                // Only the saved rules are left, and searching this file still discards them,
                // so the question stays.
                next = {
                    ...from,
                    problem:
                        'Your products are no longer in this browser, so there is nothing to keep. Press \u201cYes, search this file\u201d to search it.',
                };
            } else next = { ...from, problem: GONE };
        } catch (error) {
            if (mine !== choice.current) return;
            const problem = `Your products could not be read (${messageOf(error)}). Reload the page to get back to them.`;
            if (from.kind === 'review') {
                const { replacing: _replacing, ...rest } = from;
                next = { ...rest, problem };
            } else next = { kind: 'choose', problem };
        } finally {
            release(next, read ? () => setBack(false) : undefined);
        }
    };

    // The browser's Back does what the button does, at the search it went back to. So does any other
    // move through the history, since no step is marked as the chooser's. The search is kept even
    // where the way back is already under way, so the last press decides it.
    const onHistory = useEffectEvent(() => {
        lastSearch.current = window.location.search;
        void keepProducts();
    });
    useEffect(() => {
        if (!back) return undefined;
        const moved = () => onHistory();
        window.addEventListener('popstate', moved);
        return () => window.removeEventListener('popstate', moved);
    }, [back]);

    // Removing the products discards the visitor's saved rules, so the worker
    // refuses to unless the visitor agreed, and the page asks then.
    const onRemove = async (discardRules: boolean) => {
        if (stage.kind !== 'searching' || pending.current) return;
        const { loaded } = stage;
        pending.current = true;
        let next: Stage | undefined;
        try {
            const response = await changeCatalog(catalogUrl, { method: 'DELETE' }, discardRules);
            if (response === 'refused') {
                next = { kind: 'searching', loaded, confirm: true };
            } else {
                if (!response.ok) throw new Error(`error ${response.status}`);
                clearSearch(base);
                // The searches made over the products go with them. The store's are kept apart.
                clearRecentSearches();
                next = {
                    kind: 'choose',
                    notice: discardRules
                        ? 'Your products and the rules you saved for them were removed from this browser.'
                        : 'Your products were removed from this browser.',
                };
            }
        } catch (error) {
            next = {
                kind: 'searching',
                loaded,
                focusRemove: true,
                problemAt: performance.now(),
                problem: `Your products could not be removed (${messageOf(error)}), so they are still here. Press \u201cRemove your products\u201d to try again.`,
            };
        } finally {
            release(next);
        }
    };

    // A changed mapping is a new catalog, made again from the rows already read. A small
    // file is made again at once. A large one shows its first rows at once and is made
    // again whole once the visitor pauses, so each change stays quick on a phone.
    const onMapping = (mapping: Mapping, note?: string) => {
        if (stage.kind !== 'review') return;
        const { problem: _last, note: _said, refused: _before, ...review } = stage;
        const quick = stage.table.rows.length <= QUICK_ROWS;
        const result = stage.reader.toCatalog(
            quick ? stage.table : firstRows(stage.table),
            mapping
        );
        setStage({ ...review, mapping, result, partial: !quick, ...(note && { note }) });
    };

    useEffect(() => {
        if (stage.kind !== 'review' || !stage.partial) return undefined;
        const timer = window.setTimeout(() => {
            setStage((current) =>
                current.kind === 'review' && current.mapping === stage.mapping
                    ? {
                          ...current,
                          result: current.reader.toCatalog(current.table, current.mapping),
                          partial: false,
                      }
                    : current
            );
        }, CATCH_UP_MS);
        return () => window.clearTimeout(timer);
    }, [stage]);

    const onAnother = () => {
        // Nothing moves while a change is with the worker, so its answer lands where it was asked.
        if (pending.current) return;
        // Kept, so a visitor who keeps their products is taken back to their search.
        if (stage.kind === 'searching') {
            lastSearch.current = window.location.search;
            setBack(true);
            // A step of its own, so the browser's Back leaves the chooser and not the page.
            window.history.pushState(null, '', base);
        } else clearSearch(base);
        setStage({ kind: 'choose' });
    };

    const focused = useCallback(() => {
        setStage((current) => {
            if (current.kind !== 'searching' || current.focusRemove !== true) return current;
            const { focusRemove: _done, ...rest } = current;
            return rest;
        });
    }, []);

    const keepRules = useCallback(() => {
        if (pending.current) return;
        setStage((current) =>
            current.kind === 'searching'
                ? { kind: 'searching', loaded: current.loaded, focusRemove: true }
                : current
        );
    }, []);

    // One status line for the page, whichever stage is drawn, so words said as the store gives way
    // to the chooser, or the chooser to the store, are said on the line already in the page.
    return (
        <StatusProvider>
            {stage.kind === 'searching' ? (
                <App
                    key={stage.loaded.version}
                    apiUrl={`${base}graphql`}
                    eventsUrl={`${base}events`}
                    rulesUrl={`${base}rules`}
                    ready="started"
                    onTry
                    banner={
                        <CatalogBar
                            loaded={stage.loaded}
                            problem={stage.problem}
                            problemAt={stage.problemAt}
                            notice={stage.notice}
                            confirm={stage.confirm}
                            focusRemove={stage.focusRemove}
                            onAnother={onAnother}
                            onRemove={() => void onRemove(false)}
                            onConfirm={() => void onRemove(true)}
                            onKeep={keepRules}
                            onFocused={focused}
                            widgetUrl={`${base}widget/`}
                        />
                    }
                />
            ) : (
                <BeforeStore
                    stage={stage}
                    unable={unable}
                    onPicking={() => setChoosing(true)}
                    onFile={(file) => void onFile(file)}
                    onSample={() => void onSample()}
                    onSearch={() => void load(false)}
                    onAnother={onAnother}
                    onMapping={onMapping}
                    onReplace={() => void load(true)}
                    onKeepProducts={() => void keepProducts()}
                    back={back}
                />
            )}
        </StatusProvider>
    );
};
