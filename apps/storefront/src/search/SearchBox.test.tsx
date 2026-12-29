import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { isRecord } from '@shelflens/api';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Parts } from '../app/parts.js';
import { createClient, type GraphQLClient } from '../client/graphql.js';
import type { SuggestQuery } from '../generated/operations.js';
import { endSteppedClock } from '../test/clock.js';
import { heard, toHaveHeardOnly, toHear } from '../test/heard.js';
import { clearRecentSearches, rememberSearch } from './recent.js';
import { FAILURE_SETTLE_MS, SearchBox, SearchBoxRoom, SUGGESTIONS_FAILED } from './SearchBox.jsx';
import { DEBOUNCE_MS } from './useSuggestions.js';

/*
 * The popover against a network that behaves badly on purpose.
 *
 * The shim records every request and lets a test answer them in any order,
 * which is how the stale-response test proves the right answer wins.
 */

const stepClock = (ms: number) => {
    vi.advanceTimersByTime(ms);
};

/*
 * Every test steps a clock rather than waiting out the box's pauses. Testing Library knows a
 * stepped clock only by a global of this name, and without it its waits, and a simulated user's
 * keys, would never end. Only timeouts are stepped, since the box's pauses and the test document's
 * frames are all timeouts.
 */
beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.stubGlobal('jest', { advanceTimersByTime: stepClock });
});

afterEach(() => {
    endSteppedClock();
    vi.unstubAllGlobals();
});

/** Longer than a failure waits for typing to be still, and for the line to put it in. */
const FAILURE_HEARD_MS = 3000;

/** A simulated user whose keys and clicks step the clock. */
const setUpUser = () => userEvent.setup({ advanceTimers: stepClock });

/** What an accessibility audit of the page finds. It waits on timers that are due at once. */
const violations = async () => {
    const audit = axe.run(document.body, {
        // Landmarks are the page's job, and jsdom cannot compute contrast.
        rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    });
    await vi.advanceTimersByTimeAsync(1);
    return (await audit).violations;
};

type Suggestions = SuggestQuery['suggest'];

interface Pending {
    readonly phrase: string;
    readonly signal: AbortSignal | undefined;
    answer(suggestions: Suggestions): void;
    fail(message: string): void;
}

const product = (sku: string, name: string): Suggestions['products'][number] => ({
    product: {
        sku,
        name,
        colors: ['Navy'],
        brand: { name: 'Ostara' },
        price: {
            memberPrice: false,
            min: { amount: 4900, currency: 'USD' },
            max: { amount: 5900, currency: 'USD' },
        },
        rating: { average: 4.4, count: 587 },
    },
});

const suggestionsFor = (phrase: string): Suggestions => ({
    queries: [`${phrase} runner`, `${phrase} jacket`],
    products: [product(`${phrase}-1`, `${phrase} one`), product(`${phrase}-2`, `${phrase} two`)],
});

/**
 * A network that holds each request until the test answers it. A request
 * the page aborts is refused, as fetch refuses it, unless `late` is set:
 * then the answer arrives anyway, as it would by any path that does not
 * honor the abort, so what keeps it off the page is the page's own check
 * that an answer is for the newest phrase.
 */
const createNetwork = ({ late = false }: { readonly late?: boolean } = {}) => {
    const pending: Pending[] = [];
    const fetchImpl: typeof fetch = (url, init) =>
        new Promise((resolve, reject) => {
            // The client names the operation in a GET, with the variables in the URL.
            const encoded = new URL(
                typeof url === 'string' ? url : url instanceof URL ? url.href : url.url,
                'http://local'
            ).searchParams.get('variables');
            // A search with no phrase matches no pending one, so a renamed variable still fails.
            const variables: unknown = JSON.parse(encoded ?? '{}');
            const phrase =
                isRecord(variables) && typeof variables['phrase'] === 'string'
                    ? variables['phrase']
                    : '';
            const signal = init?.signal ?? undefined;
            if (!late) signal?.addEventListener('abort', () => reject(new Error('aborted')));
            pending.push({
                phrase,
                signal,
                fail: (message) => reject(new Error(message)),
                answer: (suggest) =>
                    resolve(
                        new Response(JSON.stringify({ data: { suggest } }), {
                            status: 200,
                            headers: { 'content-type': 'application/json' },
                        })
                    ),
            });
        });
    return { pending, client: createClient({ url: '/graphql', fetch: fetchImpl }) };
};

const renderBox = (client: GraphQLClient, suggestion?: Parts['suggestion']) => {
    const onSearch = vi.fn();
    const onPick = vi.fn();
    render(
        <SearchBox
            client={client}
            onSearch={onSearch}
            onPick={onPick}
            {...(suggestion && { suggestion })}
        />,
        { wrapper: StatusProvider }
    );
    return { onSearch, onPick, input: screen.getByRole('combobox') };
};

/** Steps the clock past the pause in typing. */
const settle = () => act(() => vi.advanceTimersByTimeAsync(DEBOUNCE_MS));

/**
 * The one request typing a phrase makes: none before the pause, however many keys it took, and one
 * for the whole phrase after it.
 */
const requestFor = async (
    network: ReturnType<typeof createNetwork>,
    phrase: string
): Promise<Pending> => {
    expect(network.pending).toHaveLength(0);
    await settle();
    expect(network.pending.map((pending) => pending.phrase)).toEqual([phrase]);
    const [request] = network.pending;
    if (!request) throw new Error(`expected a request for ${phrase}`);
    return request;
};

/**
 * Answers the request for the phrase, and waits for an option that only this answer draws, matched
 * by the start of its name, since a product's name runs on to its brand and price. The box is
 * expanded and the list shown while the store is asked, so neither says the answer is drawn.
 */
const answerWith = async (
    network: ReturnType<typeof createNetwork>,
    phrase: string,
    suggestions: Suggestions,
    drawn: string,
    root: HTMLElement = document.body
) => {
    const request = await requestFor(network, phrase);
    request.answer(suggestions);
    await within(root).findByRole('option', { name: (name) => name.startsWith(drawn) });
    // Drawing the answer asks nothing more.
    expect(network.pending).toEqual([request]);
};

describe('the popover under real typing', () => {
    /* Keystrokes as change events, so the fake clock is the only clock. */
    const typeQuickly = (input: HTMLElement, phrase: string) => {
        for (let length = 1; length <= phrase.length; length += 1) {
            fireEvent.change(input, { target: { value: phrase.slice(0, length) } });
        }
    };

    it('sends one request for a burst of keystrokes, after the pause', async () => {
        const network = createNetwork();
        const { input } = renderBox(network.client);

        typeQuickly(input, 'trail');
        expect(network.pending).toHaveLength(0);

        await settle();
        expect(network.pending.map((p) => p.phrase)).toEqual(['trail']);
    });

    it('asks nothing for a single character', async () => {
        const network = createNetwork();
        const { input } = renderBox(network.client);
        typeQuickly(input, 't');
        await settle();
        await settle();
        expect(network.pending).toHaveLength(0);
    });

    it('shows the answer to the newest phrase even when an older answer arrives later', async () => {
        const network = createNetwork({ late: true });
        const { input } = renderBox(network.client);

        typeQuickly(input, 'tr');
        await settle();
        typeQuickly(input, 'trail');
        await settle();
        expect(network.pending.map((p) => p.phrase)).toEqual(['tr', 'trail']);
        expect(network.pending[0]?.signal?.aborted).toBe(true);

        await act(async () => {
            network.pending[1]?.answer(suggestionsFor('trail'));
            await vi.advanceTimersByTimeAsync(0);
        });
        expect(screen.getByRole('option', { name: 'trail runner' })).toBeVisible();

        // The slow answer to "tr" lands after. Nothing may change.
        await act(async () => {
            network.pending[0]?.answer(suggestionsFor('tr'));
            await vi.advanceTimersByTimeAsync(0);
        });
        expect(screen.queryByRole('option', { name: 'tr runner' })).not.toBeInTheDocument();
        expect(screen.getByRole('option', { name: 'trail runner' })).toBeVisible();
    });
});

describe('the popover as a combobox', () => {
    const openWith = async (phrase: string) => {
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, phrase);
        await answerWith(network, phrase, suggestionsFor(phrase), `${phrase} one`);
        expect(box.input).toHaveAttribute('aria-expanded', 'true');
        return { ...box, user, network };
    };

    it('says only the count typing ends on, not one for each keystroke on the way', async () => {
        await openWith('trail');
        await toHear('4 suggestions');
        await toHaveHeardOnly(['4 suggestions']);
    });

    it('is a combobox controlling a listbox of options, and passes an accessibility audit', async () => {
        const { input } = await openWith('trail');
        const listbox = screen.getByRole('listbox', { name: 'Suggestions' });
        expect(input).toHaveAttribute('aria-controls', listbox.id);
        expect(input).toHaveAttribute('aria-autocomplete', 'list');
        expect(screen.getAllByRole('option')).toHaveLength(4);
        await toHear('4 suggestions');

        expect(await violations()).toEqual([]);
    });

    it('moves the highlight with the arrow keys and announces it through aria-activedescendant', async () => {
        const { input, user } = await openWith('trail');
        expect(input).not.toHaveAttribute('aria-activedescendant');

        await user.keyboard('{ArrowDown}');
        const first = screen.getByRole('option', { name: 'trail runner' });
        expect(input).toHaveAttribute('aria-activedescendant', first.id);
        expect(first).toHaveAttribute('aria-selected', 'true');

        await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
        const last = screen.getByRole('option', { name: /trail two/ });
        expect(input).toHaveAttribute('aria-activedescendant', last.id);

        await user.keyboard('{ArrowDown}');
        expect(input).not.toHaveAttribute('aria-activedescendant');

        await user.keyboard('{ArrowUp}');
        expect(input).toHaveAttribute('aria-activedescendant', last.id);
    });

    it('searches the highlighted query on Enter, and the typed phrase when nothing is highlighted', async () => {
        const { input, user, onSearch } = await openWith('trail');
        await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
        expect(onSearch).toHaveBeenCalledWith('trail jacket');
        expect(input).toHaveValue('trail jacket');
        expect(input).toHaveAttribute('aria-expanded', 'false');

        await user.clear(input);
        await user.type(input, 'boots{Enter}');
        expect(onSearch).toHaveBeenLastCalledWith('boots');
    });

    it('picks a product with Enter or a click', async () => {
        const { user, onPick } = await openWith('trail');
        await user.keyboard('{ArrowUp}{Enter}');
        expect(onPick).toHaveBeenCalledWith('trail-2');

        await user.keyboard('{ArrowDown}');
        await user.click(screen.getByRole('option', { name: /trail one/ }));
        expect(onPick).toHaveBeenLastCalledWith('trail-1');
    });

    it('closes on Escape and keeps the phrase', async () => {
        const { input, user } = await openWith('trail');
        await user.keyboard('{Escape}');
        expect(input).toHaveAttribute('aria-expanded', 'false');
        expect(input).toHaveValue('trail');
        expect(screen.queryByRole('option')).not.toBeInTheDocument();
    });

    it('shows the product with its thumbnail, brand and price', async () => {
        await openWith('trail');
        const option = screen.getByRole('option', { name: /trail one/ });
        expect(option).toHaveTextContent('Ostara');
        expect(option).toHaveTextContent('$49 to $59');
        expect(option.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    });
});

describe("the popover with a page's own content in its options", () => {
    beforeEach(() => {
        localStorage.clear();
        clearRecentSearches();
    });

    /** A product drawn anew, and a phrase with a word added after what the box draws. */
    const part: Parts['suggestion'] = (suggestion, content) =>
        suggestion.kind === 'product' ? (
            <b>
                {suggestion.product.name}, rated {suggestion.product.rating?.average}
            </b>
        ) : (
            <>
                {content} <i>{suggestion.kind}</i>
            </>
        );

    const openWith = async (phrase: string, drawn = part) => {
        const network = createNetwork();
        const box = renderBox(network.client, drawn);
        const user = setUpUser();
        await user.type(box.input, phrase);
        await answerWith(network, phrase, suggestionsFor(phrase), `${phrase} one`);
        return { ...box, user };
    };

    it('draws each inside its option, given what it is and what the box would draw', async () => {
        rememberSearch('trail mix');
        await openWith('trail');
        expect(screen.getAllByRole('option').map((option) => option.innerHTML)).toEqual([
            '<span class="searchbox-query">trail mix</span> <i>recent</i>',
            '<span class="searchbox-query">trail runner</span> <i>query</i>',
            '<span class="searchbox-query">trail jacket</span> <i>query</i>',
            '<b>trail one, rated 4.4</b>',
            '<b>trail two, rated 4.4</b>',
        ]);
    });

    it("keeps the store's words where a part returns nothing", async () => {
        await openWith(
            'trail',
            (suggestion) => suggestion.kind === 'product' && <b>{suggestion.product.name}</b>
        );
        expect(screen.getByRole('option', { name: 'trail runner' })).toHaveTextContent(
            /^trail runner$/
        );
        expect(screen.getByRole('option', { name: 'trail one' }).innerHTML).toBe(
            '<b>trail one</b>'
        );
    });

    it('keeps the list, its count, the highlight and what Enter does its own', async () => {
        const { input, user, onPick } = await openWith('trail');
        const listbox = screen.getByRole('listbox', { name: 'Suggestions' });
        expect(input).toHaveAttribute('aria-controls', listbox.id);
        expect(within(listbox).getAllByRole('option')).toHaveLength(4);
        await toHear('4 suggestions');

        await user.keyboard('{ArrowUp}');
        const last = screen.getByRole('option', { name: 'trail two, rated 4.4' });
        expect(input).toHaveAttribute('aria-activedescendant', last.id);
        expect(last).toHaveAttribute('aria-selected', 'true');
        expect(screen.getAllByRole('option', { selected: true })).toEqual([last]);

        expect(await violations()).toEqual([]);

        await user.keyboard('{Enter}');
        expect(onPick).toHaveBeenCalledWith('trail-2');
    });
});

describe('what this browser searched before', () => {
    beforeEach(() => {
        localStorage.clear();
        clearRecentSearches();
    });

    const openEmpty = async () => {
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.click(box.input);
        return { ...box, user, network };
    };

    it('offers the recent phrases on focus, under a heading the eye and the screen reader share', async () => {
        rememberSearch('boots');
        rememberSearch('trail runner');
        const { input } = await openEmpty();
        const listbox = screen.getByRole('listbox', { name: 'Recent searches' });
        expect(screen.getByText('Recent searches')).toBeVisible();
        expect(input).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
            'trail runner',
            'boots',
        ]);
        await toHear('2 recent searches');
        expect(input).toHaveAttribute('aria-controls', listbox.id);
        expect(await violations()).toEqual([]);
    });

    it('opens nothing when nothing was searched before', async () => {
        const { input } = await openEmpty();
        expect(input).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByText('Recent searches')).toBeNull();
        await toHaveHeardOnly([]);
    });

    it('filters the recent phrases by what is typed, from the first character', async () => {
        rememberSearch('boots');
        rememberSearch('trail runner');
        const { input, user, network } = await openEmpty();
        await user.type(input, 'r');
        expect(network.pending).toHaveLength(0);
        expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
            'trail runner',
        ]);
        await toHear('1 recent search');
        await user.clear(input);
        await user.type(input, 'x');
        expect(input).toHaveAttribute('aria-expanded', 'false');
    });

    it('keeps matching recent phrases above the suggestions, in groups, and never twice', async () => {
        rememberSearch('trail jacket');
        rememberSearch('trail runner');
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, 'trail');
        // Both queries are recent phrases too, so only a product says the answer is drawn.
        await answerWith(network, 'trail', suggestionsFor('trail'), 'trail one');
        expect(screen.getByRole('listbox', { name: 'Suggestions' })).toBeVisible();
        expect(screen.getByRole('group', { name: 'Recent searches' })).toBeInTheDocument();
        expect(screen.getByRole('group', { name: 'Suggestions' })).toBeInTheDocument();
        const names = screen
            .getAllByRole('option')
            .map((option) => option.querySelector('.searchbox-query, .searchbox-product-name'));
        expect(names.map((name) => name?.textContent)).toEqual([
            'trail runner',
            'trail jacket',
            'trail one',
            'trail two',
        ]);
        // The heading and its clear button stay with the shopper's phrases wherever they sit.
        expect(screen.getByRole('button', { name: 'Clear recent searches' })).toBeInTheDocument();
        await toHear('2 recent searches and 2 suggestions');
        await user.keyboard('{ArrowDown}{Enter}');
        expect(box.onSearch).toHaveBeenCalledWith('trail runner');
    });

    it('keeps the recent phrases, and no empty group, when the store has nothing to add', async () => {
        rememberSearch('gift card');
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, 'gi');
        const request = await requestFor(network, 'gi');
        request.answer({ queries: [], products: [] });
        await toHear('1 recent search');
        expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
            'gift card',
        ]);
        expect(screen.queryByRole('group', { name: 'Suggestions' })).toBeNull();
        expect(screen.getByRole('listbox', { name: 'Recent searches' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Clear recent searches' })).toBeInTheDocument();
    });

    it('keeps the highlight on the same recent search when the store answers', async () => {
        rememberSearch('trail map');
        rememberSearch('trail shoes');
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, 'tr');
        await user.keyboard('{ArrowDown}{ArrowDown}');
        expect(screen.getByRole('option', { name: 'trail map' })).toHaveAttribute(
            'aria-selected',
            'true'
        );
        const request = await requestFor(network, 'tr');
        request.answer({ queries: ['trek poles'], products: [] });
        await toHear('2 recent searches and 1 suggestion');
        const kept = screen.getByRole('option', { name: 'trail map' });
        expect(kept).toHaveAttribute('aria-selected', 'true');
        expect(box.input).toHaveAttribute('aria-activedescendant', kept.id);
        await user.keyboard('{Enter}');
        expect(box.onSearch).toHaveBeenCalledWith('trail map');
    });

    it('moves the highlight with its suggestion, and drops it when the suggestion leaves the list', async () => {
        for (const phrase of ['trail map', 'trail shoes', 'trail mix']) rememberSearch(phrase);
        const box = renderBox(createNetwork().client);
        const user = setUpUser();
        await user.type(box.input, 'tr');
        await user.keyboard('{ArrowDown}{ArrowDown}');
        const marked = () =>
            screen
                .getAllByRole('option')
                .filter((option) => option.getAttribute('aria-selected') === 'true')
                .map((option) => option.textContent);
        expect(marked()).toEqual(['trail shoes']);
        // Searches made in another tab, the last of them pushing the marked one off the list.
        act(() => rememberSearch('trail runner'));
        expect(marked()).toEqual(['trail shoes']);
        act(() => rememberSearch('trail jacket'));
        expect(marked()).toEqual([]);
        expect(box.input).not.toHaveAttribute('aria-activedescendant');
        await user.keyboard('{Enter}');
        expect(box.onSearch).toHaveBeenCalledWith('tr');
    });

    it('drops the highlight when the page changes the words in the box, though the option still matches', async () => {
        rememberSearch('trail map');
        const props = { client: createNetwork().client, onSearch: vi.fn(), onPick: vi.fn() };
        const { rerender } = render(<SearchBox {...props} />, { wrapper: StatusProvider });
        const input = screen.getByRole('combobox');
        const user = setUpUser();
        await user.type(input, 'tr');
        await user.keyboard('{ArrowDown}');
        expect(input).toHaveAttribute('aria-activedescendant');
        rerender(<SearchBox {...props} initialPhrase="trail" />);
        expect(screen.getByRole('option', { name: 'trail map' })).toBeInTheDocument();
        expect(input).not.toHaveAttribute('aria-activedescendant');
        await user.keyboard('{Enter}');
        expect(props.onSearch).toHaveBeenCalledWith('trail');
    });

    it('drops the highlight with Escape on the clear button, so Enter submits what is typed', async () => {
        rememberSearch('boots');
        const { input, user, onSearch } = await openEmpty();
        await user.keyboard('{ArrowDown}');
        await user.tab();
        await user.keyboard('{Escape}');
        expect(input).toHaveFocus();
        await user.keyboard('{Enter}');
        expect(onSearch).not.toHaveBeenCalled();
    });

    it('says a failed request even while recent phrases match', async () => {
        rememberSearch('boots');
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, 'bo');
        const request = await requestFor(network, 'bo');
        request.fail('the network is down');
        await toHear(SUGGESTIONS_FAILED, FAILURE_HEARD_MS);
        expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
            'boots',
        ]);
        // Heard once, so the next letter is back to what is listed, and not to a wait or a count of
        // none, since the store has answered nothing.
        await user.type(box.input, 'o');
        await toHear('1 recent search');
        expect(screen.getByText(SUGGESTIONS_FAILED, { selector: '.dk-note' })).toBeVisible();
    });

    /** The words the box shows, apart from the line a screen reader hears. */
    const shown = () => screen.queryByText(SUGGESTIONS_FAILED, { selector: '.dk-note' });
    const askedLast = async (network: ReturnType<typeof createNetwork>, phrase: string) => {
        await settle();
        const last = network.pending.at(-1);
        if (last?.phrase !== phrase) throw new Error(`expected a request for ${phrase}`);
        return last;
    };
    /** Past the pause a count and a failure wait for, and past the line putting them in. */
    const pause = async () => {
        // In steps, so what one timer changes is drawn before the next is due.
        for (let step = 0; step < 23; step += 1) {
            await act(() => vi.advanceTimersByTimeAsync(100));
        }
    };

    it('shows a failure in a box that says it is closed, and says it once through later letters', async () => {
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, 'bo');
        const first = await requestFor(network, 'bo');
        await act(async () => {
            first.fail('the network is down');
            await vi.advanceTimersByTimeAsync(1);
        });
        expect(shown()).toBeVisible();
        expect(box.input).toHaveAttribute('aria-expanded', 'false');
        expect(screen.queryByRole('listbox')).toBeNull();
        // Not yet said, since typing goes on, and the next key would cut it off.
        await user.type(box.input, 'o');
        expect(heard()).toEqual([]);
        const second = await askedLast(network, 'boo');
        // Asked again quietly: the words stay and the box still says it is closed.
        expect(shown()).toBeVisible();
        expect(box.input).toHaveAttribute('aria-expanded', 'false');
        second.fail('the network is down');
        await pause();
        expect(heard()).toEqual([SUGGESTIONS_FAILED]);
        await user.type(box.input, 't');
        (await askedLast(network, 'boot')).fail('the network is down');
        await pause();
        await user.keyboard('{Escape}');
        expect(shown()).not.toBeVisible();
        await user.type(box.input, 's');
        expect(shown()).toBeVisible();
        const last = await askedLast(network, 'boots');
        await pause();
        expect(heard()).toEqual([SUGGESTIONS_FAILED]);
        // The first answer takes the words away.
        last.answer(suggestionsFor('boots'));
        await toHear('4 suggestions');
        expect(shown()).toBeNull();
        expect(box.input).toHaveAttribute('aria-expanded', 'true');
        expect(await violations()).toEqual([]);
    });

    it('keeps focus in the box when the words are pressed, and asks again after the box is left', async () => {
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, 'bo');
        (await requestFor(network, 'bo')).fail('the network is down');
        await toHear(SUGGESTIONS_FAILED, FAILURE_HEARD_MS);
        const words = shown();
        if (!words) throw new Error('expected the words in the box');
        await user.click(words);
        expect(box.input).toHaveFocus();
        expect(shown()).toBeVisible();
        expect(await violations()).toEqual([]);

        await user.tab();
        expect(shown()).toBeNull();
        await user.click(box.input);
        // Nothing of the last failure, while the store is asked again.
        expect(shown()).toBeNull();
        const again = await askedLast(network, 'bo');
        expect(network.pending).toHaveLength(2);
        again.fail('the network is down');
        await pause();
        expect(shown()).toBeVisible();
        expect(heard().filter((line) => line === SUGGESTIONS_FAILED)).toHaveLength(2);
    });

    it('says a failure once and whole to someone who types a letter a second', async () => {
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        for (const letter of 'boot') {
            await user.type(box.input, letter);
            for (let step = 0; step < 10; step += 1) {
                await act(() => vi.advanceTimersByTimeAsync(100));
                network.pending.at(-1)?.fail('the network is down');
            }
        }
        expect(shown()).toBeVisible();
        expect(heard()).not.toContain(SUGGESTIONS_FAILED);
        await pause();
        expect(heard().filter((line) => line === SUGGESTIONS_FAILED)).toHaveLength(1);
    });

    it('says a failure at the next pause when a key takes it back before the line has it', async () => {
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, 'bo');
        const request = await requestFor(network, 'bo');
        await act(async () => {
            request.fail('the network is down');
            await vi.advanceTimersByTimeAsync(1);
        });
        // Typing has been still for long enough, and the line puts words in a tenth of a second on.
        await act(() => vi.advanceTimersByTimeAsync(FAILURE_SETTLE_MS - DEBOUNCE_MS));
        await act(() => vi.advanceTimersByTimeAsync(50));
        expect(heard()).toEqual([]);
        await user.type(box.input, 'o');
        (await askedLast(network, 'boo')).fail('the network is down');
        await pause();
        expect(heard()).toEqual([SUGGESTIONS_FAILED]);
    });

    it.each([
        ['Shift and Tab', '{Shift>}{Tab}{/Shift}'],
        ['Escape', '{Escape}'],
        ['Enter', '{Enter}'],
    ])('holds the failure when %s goes from the clear button to the box', async (_how, keys) => {
        rememberSearch('boots');
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, 'bo');
        (await requestFor(network, 'bo')).fail('the network is down');
        await toHear(SUGGESTIONS_FAILED, FAILURE_HEARD_MS);
        await user.tab();
        expect(screen.getByRole('button', { name: 'Clear recent searches' })).toHaveFocus();
        await user.keyboard(keys);
        expect(box.input).toHaveFocus();
        await pause();
        // Not asked again, since the box was not left.
        expect(network.pending).toHaveLength(1);
        await user.type(box.input, 'o');
        expect(shown()).toBeVisible();
        (await askedLast(network, 'boo')).fail('the network is down');
        await pause();
        expect(heard().filter((line) => line === SUGGESTIONS_FAILED)).toHaveLength(1);
    });

    it('closes when focus leaves by way of the list, where a screen reader can put it', async () => {
        rememberSearch('boots');
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.click(box.input);
        const list = screen.getByRole('listbox', { name: 'Recent searches' });
        act(() => list.focus());
        expect(list).toHaveFocus();
        expect(list).toBeVisible();
        act(() => list.blur());
        expect(box.input).toHaveAttribute('aria-expanded', 'false');
        expect(list).not.toBeVisible();
    });

    it('tells nothing of a failure that lands once the box is left', async () => {
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, 'bo');
        const request = await requestFor(network, 'bo');
        await user.tab();
        request.fail('the network is down');
        await pause();
        expect(shown()).toBeNull();
        expect(heard()).toEqual([]);
    });

    it('asks a failed phrase again when typing comes back to it, and drops the failure once answered', async () => {
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, 'bo');
        const request = await requestFor(network, 'bo');
        request.fail('the network is down');
        await toHear(SUGGESTIONS_FAILED, FAILURE_HEARD_MS);
        // Typed away and back, the same phrase is asked again rather than left failed.
        await user.type(box.input, 'o');
        await user.keyboard('{Backspace}');
        await waitFor(() =>
            expect(network.pending.filter((pending) => pending.phrase === 'bo')).toHaveLength(2)
        );
        network.pending
            .filter((pending) => pending.phrase === 'bo')[1]
            ?.answer(suggestionsFor('bo'));
        await waitFor(() =>
            expect(screen.getByRole('option', { name: 'bo runner' })).toBeVisible()
        );
        await toHear('4 suggestions');
    });

    it('names the list for the store while the store is asked and no recent phrase matches', async () => {
        rememberSearch('boots');
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, 'zz');
        expect(box.input).toHaveAttribute('aria-expanded', 'true');
        expect(screen.getByRole('listbox', { name: 'Suggestions' })).toBeInTheDocument();
    });

    it('says when storage refused to let the list go', async () => {
        rememberSearch('boots');
        vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
            throw new Error('refused');
        });
        const { input, user } = await openEmpty();
        await user.tab();
        await user.keyboard('{Enter}');
        expect(input).toHaveFocus();
        await toHear('The recent searches could not be cleared.');
        vi.restoreAllMocks();
    });

    it('shows a phrase once however the store spaces its suggestion of it', async () => {
        rememberSearch('trail runner');
        const network = createNetwork();
        const box = renderBox(network.client);
        const user = setUpUser();
        await user.type(box.input, 'trail');
        await answerWith(
            network,
            'trail',
            { queries: ['trail  runner', 'trail jacket'], products: [] },
            'trail jacket'
        );
        await toHear('1 recent search and 1 suggestion');
        expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
            'trail runner',
            'trail jacket',
        ]);
    });

    it('clears from a button reached by Tab, says so, and puts focus back in the box', async () => {
        rememberSearch('boots');
        const { input, user } = await openEmpty();
        await user.tab();
        const clear = screen.getByRole('button', { name: 'Clear recent searches' });
        expect(clear).toHaveFocus();
        expect(input).toHaveAttribute('aria-expanded', 'true');
        await user.keyboard('{Enter}');
        expect(input).toHaveFocus();
        expect(input).toHaveAttribute('aria-expanded', 'false');
        await toHear('Recent searches cleared');
        const said = heard();
        expect(localStorage.getItem('shelflens.recent')).toBeNull();
        await user.type(input, 'b');
        await toHaveHeardOnly(said);
        expect(input).toHaveAttribute('aria-expanded', 'false');
    });

    it('never clears from the arrow keys: the last option is a phrase', async () => {
        rememberSearch('boots');
        const { user, onSearch } = await openEmpty();
        await user.keyboard('{ArrowUp}{Enter}');
        expect(onSearch).toHaveBeenCalledWith('boots');
        expect(localStorage.getItem('shelflens.recent')).not.toBeNull();
    });

    it('closes on Escape from the clear button, with focus back in the box', async () => {
        rememberSearch('boots');
        const { input, user } = await openEmpty();
        await user.tab();
        await user.keyboard('{Escape}');
        expect(input).toHaveFocus();
        expect(input).toHaveAttribute('aria-expanded', 'false');
    });
});

describe('the box inside a shadow root', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('scrolls the highlighted option into view through its own tree', async () => {
        const host = document.createElement('div');
        document.body.append(host);
        const shadow = host.attachShadow({ mode: 'open' });
        const container = document.createElement('div');
        shadow.append(container);
        const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
        const network = createNetwork();
        const onSearch = vi.fn();
        render(<SearchBox client={network.client} onSearch={onSearch} onPick={vi.fn()} />, {
            container,
            wrapper: StatusProvider,
        });
        // A simulated user types at the document, which does not see into the shadow
        // tree, so the keystrokes go to the box as events.
        const input = within(container).getByRole('combobox');
        fireEvent.focus(input);
        fireEvent.change(input, { target: { value: 'trail' } });
        await answerWith(network, 'trail', suggestionsFor('trail'), 'trail one', container);
        expect(input).toHaveAttribute('aria-expanded', 'true');
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        fireEvent.keyDown(input, { key: 'ArrowDown' });
        const second = within(container).getAllByRole('option')[1];
        expect(scrolled).toHaveBeenCalled();
        expect(scrolled.mock.instances[scrolled.mock.instances.length - 1]).toBe(second);
        fireEvent.keyDown(input, { key: 'Enter' });
        expect(onSearch).toHaveBeenCalledWith('trail jacket');
        host.remove();
    });
});

describe('the room the box keeps', () => {
    it('holds a field of the same kind as the box, so every browser lays it out alike', () => {
        const fieldOf = (container: HTMLElement) => {
            const field = container.querySelector('.searchbox-input');
            if (!(field instanceof HTMLElement)) throw new Error('no field is drawn');
            return { tag: field.tagName, type: field.getAttribute('type') };
        };
        const box = render(
            <SearchBox client={createNetwork().client} onSearch={vi.fn()} onPick={vi.fn()} />,
            { wrapper: StatusProvider }
        );
        const room = render(<SearchBoxRoom />);
        expect(fieldOf(room.container)).toEqual(fieldOf(box.container));
    });
});
