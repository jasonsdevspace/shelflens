import { useSaid } from '@jasonsdevspace/design-kit/react';
import {
    type FocusEvent,
    type KeyboardEvent,
    type ReactNode,
    type RefObject,
    useEffect,
    useId,
    useMemo,
    useRef,
    useState,
} from 'react';

import type { Parts } from '../app/parts.js';
import { useStoreInfo } from '../app/StoreContext.jsx';
import type { GraphQLClient } from '../client/graphql.js';
import { count } from '../format/count.js';
import { formatPriceRange } from '../format/money.js';
import { opensAbove, type Room } from './placement.js';
import {
    clearRecentSearches,
    fold,
    matchingRecent,
    refreshRecentSearches,
    useRecentSearches,
} from './recent.js';
import { Swatch } from './Swatch.jsx';
import {
    isAskable,
    type Suggestion,
    type Suggestions,
    type SuggestionState,
    useSuggestions,
} from './useSuggestions.js';

/**
 * The search box and its popover, as one combobox.
 *
 * The input owns focus the whole time. The popover is a listbox the input
 * controls, the highlighted option is announced through
 * aria-activedescendant, and the arrow keys, Enter and Escape do what a
 * shopper with a keyboard or a screen reader expects. What this browser
 * searched before comes first, filtered by what is typed, under a heading
 * that says so and a button that clears it. Then the store's suggested
 * queries, then products with a thumbnail and the viewer's price.
 */

export interface SearchBoxProps {
    readonly client: GraphQLClient;
    /** The shopper submitted a phrase, typed or chosen from the suggestions. */
    readonly onSearch: (phrase: string) => void;
    /** The shopper chose a product. */
    readonly onPick: (sku: string) => void;
    readonly placeholder?: string;
    /** What the box starts with, when the page already has a phrase. */
    readonly initialPhrase?: string;
    /** Draws the content of each option, given the suggestion and what the box would draw there. */
    readonly suggestion?: Parts['suggestion'];
    /** Told whether the box differs from the page's phrase, and told no once the box is gone. */
    readonly onUnsent?: ((unsent: boolean) => void) | undefined;
}

/** How many recent phrases sit above the suggestions once there are suggestions to show. */
const RECENT_BESIDE_SUGGESTIONS = 3;

/** The options in order: recent phrases, suggested queries not already among them, products. */
const optionsOf = (
    recent: readonly string[],
    askable: boolean,
    suggestions: Suggestions | undefined
): readonly Suggestion[] => {
    // Capped from the moment the store is asked, so the list holds still through the wait.
    const shown = askable ? recent.slice(0, RECENT_BESIDE_SUGGESTIONS) : recent;
    const seen = new Set(shown.map(fold));
    return [
        ...shown.map((phrase): Suggestion => ({ kind: 'recent', phrase })),
        ...(suggestions?.queries ?? [])
            .filter((phrase) => !seen.has(fold(phrase)))
            .map((phrase): Suggestion => ({ kind: 'query', phrase })),
        ...(suggestions?.products ?? []).map(({ product }): Suggestion => ({
            kind: 'product',
            product,
        })),
    ];
};

const keyOf = (option: Suggestion): string =>
    option.kind === 'product' ? `p:${option.product.sku}` : `${option.kind[0]}:${option.phrase}`;

/**
 * What the popover lists for the phrase: the matching recent phrases, then the
 * store's suggestions. The store is in play only once it has answered this
 * phrase with something: one test, so the cap on recent phrases, the grouping
 * and the list's name never disagree.
 */
const usePopover = (
    recent: readonly string[],
    phrase: string,
    answered: { readonly phrase: string; readonly suggestions: Suggestions } | undefined
) => {
    const current = answered?.phrase === phrase.trim() ? answered.suggestions : undefined;
    const suggestions =
        current && current.queries.length + current.products.length > 0 ? current : undefined;
    const askable = isAskable(phrase);
    const matching = useMemo(() => matchingRecent(recent, phrase), [recent, phrase]);
    const options = useMemo(
        () => optionsOf(matching, askable, suggestions),
        [matching, askable, suggestions]
    );
    const recentCount = options.filter((option) => option.kind === 'recent').length;
    return { options, recentCount, storeHas: suggestions !== undefined };
};

/**
 * The highlight is an index into the list, so when the list changes for the same phrase it follows
 * the option it was on. A shopper who presses an arrow before the store answers keeps what they
 * reached. Another phrase, typed or brought back by the page, starts it over.
 */
const useHighlight = (options: readonly Suggestion[], phrase: string) => {
    const [active, setActive] = useState(-1);
    const [listed, setListed] = useState({ options, phrase });
    if (listed.options !== options || listed.phrase !== phrase) {
        const was = listed.phrase === phrase ? listed.options[active] : undefined;
        setListed({ options, phrase });
        setActive(was ? options.findIndex((option) => keyOf(option) === keyOf(was)) : -1);
    }
    return [active, setActive] as const;
};

interface Choosing {
    readonly options: readonly Suggestion[];
    readonly active: number;
    readonly phrase: string;
    readonly onSearch: (phrase: string) => void;
    readonly onPick: (sku: string) => void;
    readonly setPhrase: (phrase: string) => void;
    readonly setOpen: (open: boolean) => void;
    readonly setActive: (update: (current: number) => number) => void;
}

/** Choosing an option, submitting the box, and moving the highlight through the options. */
const useChoosing = ({
    options,
    active,
    phrase,
    onSearch,
    onPick,
    setPhrase,
    setOpen,
    setActive,
}: Choosing) => {
    const choose = (option: Suggestion) => {
        setOpen(false);
        setActive(() => -1);
        if (option.kind === 'product') {
            onPick(option.product.sku);
        } else {
            setPhrase(option.phrase);
            onSearch(option.phrase);
        }
    };
    const submit = () => {
        const chosen = options[active];
        if (chosen) {
            choose(chosen);
        } else if (phrase.trim()) {
            setOpen(false);
            onSearch(phrase.trim());
        }
    };
    const move = (step: number) => {
        if (options.length === 0) return;
        setOpen(true);
        // Cycles through the options and the "nothing highlighted" state before them.
        const states = options.length + 1;
        setActive((current) => ((current + 1 + step + states) % states) - 1);
    };
    return { choose, submit, move };
};

interface Keyed {
    readonly move: (step: number) => void;
    readonly submit: () => void;
    readonly close: () => void;
}

/**
 * What each key does in the box. Escape is always handled here: a search
 * field would otherwise clear itself on Escape, wiping the phrase the
 * visitor just searched for.
 */
const KEYS: Readonly<Record<string, (keyed: Keyed) => void>> = {
    ArrowDown: ({ move }) => move(1),
    ArrowUp: ({ move }) => move(-1),
    Enter: ({ submit }) => submit(),
    Escape: ({ close }) => close(),
};

/**
 * Keeps the highlighted option in view as the arrow keys move it through a
 * long list. The pointer is left alone: scrolling under it would change
 * which option it rests on.
 */
const useScrolledIntoView = (
    elementId: string | undefined,
    byKeys: RefObject<boolean>,
    input: RefObject<HTMLInputElement | null>
) => {
    useEffect(() => {
        if (!elementId || !byKeys.current) return;
        // The option is in the same tree as the box, which may be a shadow root rather
        // than the document, and both know their elements by id.
        const tree = input.current?.getRootNode();
        if (tree instanceof Document || tree instanceof ShadowRoot) {
            tree.getElementById(elementId)?.scrollIntoView({ block: 'nearest' });
        }
    }, [elementId, byKeys, input]);
};

/** Whether this browser has a top layer for popovers. A test document does not, and shows the list in place. */
const TOP_LAYER = typeof HTMLElement !== 'undefined' && 'togglePopover' in HTMLElement.prototype;

/** How far below the box the popover sits, and how close to the viewport's edge it may reach. */
const GAP_PX = 4;
const EDGE_PX = 12;

/** The narrowest a list of suggestions reads well, with a product's name, price and swatch. */
const LIST_MIN_PX = 320;

/**
 * Places the list under the box, from the box's rectangle, within the viewport, and says which
 * way it opened. Where the list would not fit under the box and more of it shows above, as for a
 * box low on a phone, it opens above, by the rule `opensAbove` keeps. It never reaches past the
 * viewport's edge, so every option can be seen, and the room under the box ends where the screen
 * a visitor sees does, above a phone's keyboard.
 */
const placeUnder = (box: HTMLElement, field: HTMLElement, open: Room['open']): Room['open'] => {
    const rect = field.getBoundingClientRect();
    // The viewport's width without a scrollbar, so the list never sits under one.
    const viewport = document.documentElement.clientWidth;
    // As wide as the field, or the screen's width when the field is too narrow for a product's
    // line, as beside the brand on a phone. Set before the list is measured, since its lines wrap
    // at its width.
    const width =
        rect.width >= LIST_MIN_PX
            ? Math.min(rect.width, viewport - 2 * EDGE_PX)
            : viewport - 2 * EDGE_PX;
    const left = Math.min(Math.max(EDGE_PX, rect.left), viewport - EDGE_PX - width);
    box.style.setProperty('left', `${left}px`);
    box.style.setProperty('width', `${width}px`);
    const seen = window.visualViewport;
    const bottom = seen ? seen.offsetTop + seen.height : window.innerHeight;
    const below = bottom - rect.bottom - GAP_PX - EDGE_PX;
    const above = rect.top - GAP_PX - EDGE_PX;
    // The height the list takes whole, with its border, whatever height it is held to, and with what
    // the options scroll out of sight where they give way to the words of a failure.
    const options = box.querySelector('[role="listbox"]');
    const hidden = options ? options.scrollHeight - options.clientHeight : 0;
    const needs = box.scrollHeight + hidden + box.offsetHeight - box.clientHeight;
    const flipped = opensAbove({ below, above, needs, open });
    box.style.setProperty('top', flipped ? 'auto' : `${rect.bottom + GAP_PX}px`);
    box.style.setProperty(
        'bottom',
        flipped ? `${window.innerHeight - rect.top + GAP_PX}px` : 'auto'
    );
    box.style.setProperty('max-height', `${Math.max(0, flipped ? above : below)}px`);
    return flipped ? 'above' : 'below';
};

/**
 * Puts the popover in the browser's top layer while it is open, over
 * anything a page stacks or clips, and places it under the box from the
 * box's own rectangle, following a scroll or a resize. A popover in the
 * top layer is the same element in the same tree, so every id the box
 * refers to still resolves, and focus moving onto its button is still
 * focus within it.
 */
const usePlacedPopover = (
    expanded: boolean,
    input: RefObject<HTMLInputElement | null>,
    popover: RefObject<HTMLDivElement | null>
) => {
    useEffect(() => {
        const box = popover.current;
        const field = input.current;
        if (!box || !field || !TOP_LAYER) return;
        if (!expanded) {
            box.togglePopover(false);
            return;
        }
        // Which way the list is open, kept while it stays open, so it moves to the other side
        // only by the rule's own terms.
        let open: Room['open'] = 'below';
        const place = () => {
            open = placeUnder(box, field, open);
        };
        // A change to what the list holds, placed once a frame however many come together.
        let queued = 0;
        const placeSoon = () => {
            if (queued === 0) {
                queued = requestAnimationFrame(() => {
                    queued = 0;
                    place();
                });
            }
        };
        // The list's own scrolling is the one scroll that cannot move the box.
        const scrolled = (event: Event) => {
            if (!(event.target instanceof Node && box.contains(event.target))) place();
        };
        place();
        box.togglePopover(true);
        // Again once it is shown, since a popover that is not open has no height to measure.
        place();
        // The box moves with a scroll, a resize, and any layout the page or the host
        // shifts under it, such as an image or a font landing late.
        window.addEventListener('scroll', scrolled, true);
        window.addEventListener('resize', place);
        window.visualViewport?.addEventListener('resize', place);
        const watched = new ResizeObserver(place);
        watched.observe(field);
        watched.observe(document.body);
        // And with what the list holds, which decides whether it fits under the box, as
        // suggestions arrive or the recent searches are cleared.
        const filled = new MutationObserver(placeSoon);
        filled.observe(box, { childList: true, subtree: true, characterData: true });
        return () => {
            window.removeEventListener('scroll', scrolled, true);
            window.removeEventListener('resize', place);
            window.visualViewport?.removeEventListener('resize', place);
            watched.disconnect();
            filled.disconnect();
            cancelAnimationFrame(queued);
        };
    }, [expanded, input, popover]);
};

interface Said {
    readonly notice: string;
    readonly open: boolean;
    readonly askable: boolean;
    readonly loading: boolean;
    /** Whether suggestions could not be loaded, which has words of its own. */
    readonly failing: boolean;
    /** How many of the shopper's own phrases are listed. */
    readonly recent: number;
    /** How many of the store's suggestions are listed. */
    readonly suggested: number;
    /** The store's locale, which the counts group their digits in. */
    readonly locale: string;
}

/** How long a count waits to stop changing, the wait the kit's notes give a count typed into. */
const COUNT_SETTLE_MS = 700;

/**
 * How long typing is still before a failure is said. It is said once, and the next key cuts speech
 * off, so it waits out someone who types a letter a second, as many do by touch with a screen reader.
 */
export const FAILURE_SETTLE_MS = 2000;

/** How long the status line takes to put words in, which is when a failure counts as said. */
const PUT_IN_MS = 100;

/** Shown and said when the suggestions fail, with the way on that still works. */
export const SUGGESTIONS_FAILED = 'Suggestions could not be loaded. You can still search.';

/**
 * What the status line says. Only while the popover is open, so a landed search
 * is not talked over by a count the visitor did not ask for. While it is open, a
 * count of none is news too, though not while suggestions fail, when the store has
 * not answered. A clear is said once, whatever else is true.
 */
const statusOf = ({
    notice,
    open,
    askable,
    loading,
    failing,
    recent,
    suggested,
    locale,
}: Said): string => {
    if (notice) return notice;
    if (!open) return '';
    if (!askable || failing)
        return recent > 0 ? count(recent, 'recent search', 'recent searches', locale) : '';
    if (loading && suggested === 0) return 'Searching';
    const recents = count(recent, 'recent search', 'recent searches', locale);
    if (suggested > 0 && recent > 0) {
        return `${recents} and ${count(suggested, 'suggestion', 'suggestions', locale)}`;
    }
    if (suggested > 0) return count(suggested, 'suggestion', 'suggestions', locale);
    return recent > 0 ? recents : '0 suggestions';
};

/** Where the words of a failure are: not said, handed to the status line, on it, or said and gone. */
type Told = 'not yet' | 'now' | 'on the line' | 'before';

/** What typing, a pause or an answer makes of it. */
const toldAfter = (told: Told, failing: boolean, quiet: boolean): Told => {
    if (!failing) return 'not yet';
    if (quiet) return told === 'not yet' ? 'now' : told;
    // Closed, or typed over. Words that were on the line are not repeated when the box opens again
    // over the same failure, and words taken back before that were never heard.
    return told === 'now' || told === 'not yet' ? 'not yet' : 'before';
};

/**
 * Says once that suggestions could not be loaded, when typing has been still for long enough. The
 * wait starts again at each letter, which the words alone would not do, since they stay the same.
 * Words a key takes back before the line has them were never heard, so they are said at the next
 * pause. Answers whether they have been said, or are not to be, which a count waits for.
 */
const useFailureSaid = (failing: boolean, open: boolean, phrase: string): boolean => {
    const [still, setStill] = useState<string>();
    useEffect(() => {
        const timer = setTimeout(() => setStill(phrase), FAILURE_SETTLE_MS);
        return () => {
            clearTimeout(timer);
            setStill(undefined);
        };
    }, [phrase]);
    const [told, setTold] = useState<Told>('not yet');
    const next = toldAfter(told, failing, open && still === phrase);
    if (next !== told) setTold(next);
    useSaid(told === 'now' || told === 'on the line' ? SUGGESTIONS_FAILED : '');
    // After the line's own effect, so its timer has put the words in when this one is due.
    useEffect(() => {
        if (told !== 'now') return undefined;
        const timer = setTimeout(() => setTold('on the line'), PUT_IN_MS);
        return () => clearTimeout(timer);
    }, [told]);
    return !failing || told === 'before';
};

/**
 * Whether the popover shows, and whether the box says it is expanded. That is said only over a
 * list, so a failure with nothing to choose is shown by a box that says it is closed, through each
 * request made again as well.
 */
const opened = (
    open: boolean,
    listed: number,
    { loading, failing }: Pick<SuggestionState, 'loading' | 'failing'>
) => {
    const expanded = open && (listed > 0 || (loading && !failing));
    return { expanded, showing: expanded || (open && failing) };
};

/**
 * Says the box's line. A clear is said at once. A count changes with each keystroke, so it
 * settles, and only the count typing ends on is heard. It is not polite, which would hold it
 * behind the two seconds a failure stays on the line, and a search that lands closes the list and
 * empties it before it is said.
 */
const useSpoken = (status: string, notice: string) => {
    useSaid(notice);
    useSaid(notice ? '' : status, { settle: COUNT_SETTLE_MS });
};

const OptionRow = ({
    option,
    id,
    active,
    locale,
    draw,
    onChoose,
    onHover,
}: {
    readonly option: Suggestion;
    readonly id: string;
    readonly active: boolean;
    readonly locale: string;
    readonly draw: Parts['suggestion'];
    readonly onChoose: (option: Suggestion) => void;
    readonly onHover: () => void;
}) => {
    const content =
        option.kind === 'product' ? (
            <>
                <Swatch color={option.product.colors[0]} brand={option.product.brand.name} />
                <span className="searchbox-product">
                    <span className="searchbox-product-name">{option.product.name}</span>
                    <span className="searchbox-product-meta">
                        {option.product.brand.name}
                        {' · '}
                        {formatPriceRange(
                            option.product.price.min,
                            option.product.price.max,
                            locale
                        )}
                    </span>
                </span>
            </>
        ) : (
            <span className="searchbox-query">{option.phrase}</span>
        );
    return (
        <li
            id={id}
            role="option"
            aria-selected={active}
            className={`searchbox-option searchbox-option-${option.kind}${active ? ' is-active' : ''}`}
            onMouseDown={(event) => {
                // Before the input's blur, so the choice is not lost to the close.
                event.preventDefault();
                onChoose(option);
            }}
            // A move and not an enter, which a list drawn under a resting pointer sets off too.
            onMouseMove={onHover}
        >
            {/* A part's false is nothing to draw, as its null is. */}
            {(draw?.(option, content) ?? '') || content}
        </li>
    );
};

/** A group within the list, named by an element of its own or by one already on the page. */
const Group = ({
    labelledBy,
    title,
    children,
}: {
    readonly labelledBy: string;
    readonly title?: string;
    readonly children: ReactNode;
}) => (
    <li role="group" aria-labelledby={labelledBy}>
        {title !== undefined && (
            <div id={labelledBy} role="presentation" className="searchbox-group-title">
                <span className="dk-eyebrow">{title}</span>
            </div>
        )}
        <ul role="presentation" className="searchbox-group">
            {children}
        </ul>
    </li>
);

/** The heading the eye and the screen reader share for the shopper's own phrases, and the way to clear them. */
const RecentHead = ({
    headingId,
    onClear,
    onEscape,
}: {
    readonly headingId: string;
    readonly onClear: () => void;
    readonly onEscape: () => void;
}) => (
    <div className="searchbox-head">
        <span id={headingId} className="dk-eyebrow">
            Recent searches
        </span>
        <button
            type="button"
            className="dk-button dk-button-text dk-button-small"
            aria-label="Clear recent searches"
            onMouseDown={(event) => event.preventDefault()}
            onClick={onClear}
            onKeyDown={(event) => {
                if (event.key !== 'Escape') return;
                event.preventDefault();
                onEscape();
            }}
        >
            <span className="dk-button-label">Clear</span>
        </button>
    </div>
);

/**
 * The room the search box takes, for a page to keep while the box is on its way: the box and a
 * field of the same kind in their own classes, so every browser sizes them as it sizes the box. The
 * field is off, so it is never sent or reached, and its page keeps it out of sight.
 */
export const SearchBoxRoom = () => (
    <div className="dk-field searchbox">
        <input className="dk-input searchbox-input" disabled type="search" />
    </div>
);

export const SearchBox = ({
    client,
    onSearch,
    onPick,
    placeholder,
    initialPhrase = '',
    suggestion,
    onUnsent,
}: SearchBoxProps) => {
    const { locale } = useStoreInfo();
    const id = useId();
    const input = useRef<HTMLInputElement>(null);
    const popover = useRef<HTMLDivElement>(null);
    const [phrase, setPhrase] = useState(initialPhrase);
    // The page's phrase changes under the box when a search lands or history moves. The
    // box follows it without being remounted, so focus stays where the visitor put it.
    const [followed, setFollowed] = useState(initialPhrase);
    if (followed !== initialPhrase) {
        setFollowed(initialPhrase);
        setPhrase(initialPhrase);
    }
    const unsent = phrase !== initialPhrase;
    useEffect(() => {
        onUnsent?.(unsent);
        return () => onUnsent?.(false);
    }, [onUnsent, unsent]);
    const [open, setOpen] = useState(false);
    // Said once after the recent searches are cleared, ahead of the usual count.
    const [notice, setNotice] = useState('');
    const { answered, loading, failing, arrive, leave } = useSuggestions(client, phrase);
    const recent = useRecentSearches();
    const askable = isAskable(phrase);
    const { options, recentCount, storeHas } = usePopover(recent, phrase, answered);
    const [active, setActive] = useHighlight(options, phrase);
    const { expanded, showing } = opened(open, options.length, { loading, failing });
    const listId = `${id}-listbox`;
    const headingId = `${id}-recent`;
    const optionId = (index: number) => `${id}-option-${index}`;
    const activeId = active >= 0 ? optionId(active) : undefined;
    const byKeys = useRef(false);
    useScrolledIntoView(activeId, byKeys, input);
    usePlacedPopover(showing, input, popover);
    // The list is named by the visible heading while it is the shopper's own history.
    const naming =
        recentCount > 0 && !storeHas
            ? { 'aria-labelledby': headingId }
            : { 'aria-label': 'Suggestions' };

    const close = () => {
        setNotice('');
        setOpen(false);
        setActive(-1);
    };
    /** Opening by the keys says the count again, so a clear said once is not said over a list. */
    const openBy = (next: boolean) => {
        if (next) setNotice('');
        setOpen(next);
    };
    const { choose, submit, move } = useChoosing({
        options,
        active,
        phrase,
        onSearch,
        onPick,
        setPhrase,
        setOpen: openBy,
        setActive: (update) => {
            byKeys.current = true;
            setActive(update);
        },
    });

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        const action = KEYS[event.key];
        if (!action) return;
        event.preventDefault();
        action({ move, submit, close });
    };

    /** Focus moving between the box and anything in the popover is not leaving. */
    const leaving = ({ relatedTarget }: FocusEvent) =>
        relatedTarget !== input.current &&
        !(relatedTarget instanceof Node && popover.current?.contains(relatedTarget));
    const closeIfLeft = (event: FocusEvent) => {
        if (!leaving(event)) return;
        close();
        leave();
    };

    const clear = () => {
        const cleared = clearRecentSearches();
        // Focus goes back to the box before the button it is on unmounts.
        input.current?.focus();
        setNotice(
            cleared ? 'Recent searches cleared' : 'The recent searches could not be cleared.'
        );
        setOpen(false);
        setActive(-1);
    };

    const failureSaid = useFailureSaid(failing, open, phrase);
    const status = statusOf({
        locale,
        notice,
        open: open && failureSaid,
        askable,
        loading,
        failing,
        recent: recentCount,
        suggested: options.length - recentCount,
    });
    useSpoken(status, notice);

    const renderOption = (option: Suggestion, index: number) => (
        <OptionRow
            key={keyOf(option)}
            option={option}
            id={optionId(index)}
            active={index === active}
            locale={locale}
            draw={suggestion}
            onChoose={choose}
            onHover={() => {
                byKeys.current = false;
                setActive(index);
            }}
        />
    );
    // Beside the store's suggestions the shopper's own phrases are a group of their own,
    // named by the heading above them, so a screen reader hears where they end.
    const grouped = storeHas && recentCount > 0;

    return (
        <div className="dk-field searchbox">
            <label className="dk-visually-hidden" htmlFor={`${id}-input`}>
                Search the store
            </label>
            <input
                ref={input}
                id={`${id}-input`}
                className="dk-input searchbox-input"
                type="search"
                enterKeyHint="search"
                role="combobox"
                autoComplete="off"
                spellCheck={false}
                placeholder={placeholder ?? 'Search the store'}
                value={phrase}
                aria-autocomplete="list"
                aria-expanded={expanded}
                aria-controls={listId}
                aria-activedescendant={expanded ? activeId : undefined}
                onChange={(event) => {
                    arrive();
                    setPhrase(event.target.value);
                    setNotice('');
                    setOpen(true);
                    setActive(-1);
                }}
                onFocus={() => {
                    arrive();
                    setNotice('');
                    refreshRecentSearches();
                    setOpen(true);
                }}
                onBlur={closeIfLeft}
                onKeyDown={onKeyDown}
            />
            <div
                ref={popover}
                className={`searchbox-popover${failing ? ' has-note' : ''}`}
                // A press between the options is not a way out of the box, so it keeps focus.
                onMouseDown={(event) => event.preventDefault()}
                // From anything in it: the clear button, or the list, which a screen reader can focus.
                onBlur={closeIfLeft}
                popover={TOP_LAYER ? 'manual' : undefined}
                hidden={!showing}
            >
                {recentCount > 0 && (
                    <RecentHead
                        headingId={headingId}
                        onClear={clear}
                        onEscape={() => {
                            // Focus first: focusing the box opens the popover, and the close must win.
                            input.current?.focus();
                            close();
                        }}
                    />
                )}
                <ul
                    id={listId}
                    className="searchbox-list"
                    role="listbox"
                    hidden={!expanded}
                    // Never a stop for Tab, which some browsers make of a list that scrolls.
                    tabIndex={-1}
                    {...naming}
                >
                    {grouped ? (
                        <>
                            <Group labelledBy={headingId}>
                                {options.slice(0, recentCount).map(renderOption)}
                            </Group>
                            <Group labelledBy={`${id}-group-suggested`} title="Suggestions">
                                {options
                                    .slice(recentCount)
                                    .map((option, i) => renderOption(option, recentCount + i))}
                            </Group>
                        </>
                    ) : (
                        options.map(renderOption)
                    )}
                </ul>
                {failing && (
                    <div className="searchbox-note">
                        <span className="dk-note">{SUGGESTIONS_FAILED}</span>
                    </div>
                )}
            </div>
        </div>
    );
};
