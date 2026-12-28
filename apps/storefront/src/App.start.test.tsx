import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { App, type AppProps } from './App.jsx';
import { roomFor } from './app/PageTop.jsx';
import { STORE_ROOM } from './app/StoreRoom.jsx';
import { REVEAL_WITHIN_MS } from './app/useStore.js';
import {
    CategoriesDocument,
    ProductDocument,
    SearchDocument,
    StoreDocument,
} from './generated/operations.js';
import { jasonbyLayout } from './jasonby/Jasonby.jsx';
import { regionSaying } from './test/dom.js';
import { catalog, featured, open, shopAs } from './test/store.jsx';
import { GUIDED_TOUR } from './tour/guided.js';
import { StoreDidNotStart, WorkerUnsupported } from './worker/register.js';

/* How the store starts, what it says when something does not load or it cannot start, and whose work it is. */

/**
 * The page's one banner, the masthead. The roles read here take every header for a banner, where a
 * browser takes one inside a section, an article, an aside, a nav or main for a part of that, as
 * the results heading's row is, so those are left out as a browser leaves them out, and one banner
 * must remain.
 */
const banner = (): HTMLElement => {
    const banners = screen
        .getAllByRole('banner')
        .filter((header) => !header.parentElement?.closest('section, article, aside, nav, main'));
    expect(banners).toHaveLength(1);
    const [only] = banners;
    if (!only) throw new Error('expected one banner');
    return only;
};

/** Where the store under test answers. */
const urls = {
    apiUrl: 'http://store.test/graphql',
    eventsUrl: 'http://store.test/events',
    rulesUrl: 'http://store.test/rules',
} as const;

describe('a store that starts', () => {
    it("draws a page's own suggestions in the search box", async () => {
        render(
            <App
                {...urls}
                ready={Promise.resolve()}
                parts={{ suggestion: ({ kind }, content) => <b title={kind}>{content}</b> }}
            />,
            { wrapper: StatusProvider }
        );
        const user = userEvent.setup();
        await user.type(await screen.findByRole('combobox', { name: 'Search the store' }), 'jack');
        const list = await screen.findByRole('listbox', { name: 'Suggestions' });
        const drawn = await within(list).findAllByTitle('product');
        for (const content of drawn) expect(content.parentElement).toHaveRole('option');
        expect(drawn[0]?.querySelector('.searchbox-product-name')).not.toBeNull();
    });

    it('arrives in one step, the masthead, the content and the footer together', async () => {
        let start: () => void = () => undefined;
        render(
            <App
                apiUrl="http://store.test/graphql"
                eventsUrl="http://store.test/events"
                rulesUrl="http://store.test/rules"
                tour={GUIDED_TOUR}
                ready={new Promise<void>((resolve) => (start = resolve))}
            />,
            { wrapper: StatusProvider }
        );
        expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
        act(() => start());
        await screen.findByRole('heading', { level: 1 });
        expect(screen.getByRole('combobox', { name: 'Search the store' })).toBeInTheDocument();
        expect(screen.getByRole('navigation', { name: 'Categories' })).toBeInTheDocument();
        expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    });

    it('says the categories are a list of so many, with the role written out', async () => {
        render(
            <App
                apiUrl="http://store.test/graphql"
                eventsUrl="http://store.test/events"
                rulesUrl="http://store.test/rules"
                tour={GUIDED_TOUR}
                ready={Promise.resolve()}
            />,
            { wrapper: StatusProvider }
        );
        const nav = await screen.findByRole('navigation', { name: 'Categories' });
        const list = within(nav).getByRole('list');
        // Safari with VoiceOver drops a list's role where its markers are taken off, unless written.
        expect(list).toHaveAttribute('role', 'list');
        expect(within(list).getAllByRole('listitem')).toHaveLength(
            catalog.categories.filter((category) => category.parentId === undefined).length
        );
    });

    it('waits for the store to say what it holds, so the viewer switch arrives with the masthead', async () => {
        const STORE_OP = String(StoreDocument.__meta__?.['hash']);
        const answer = globalThis.fetch;
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            if (new Request(input, init).url.includes(`op=${STORE_OP}`)) await held;
            return answer(input, init);
        });
        render(
            <App
                apiUrl="http://store.test/graphql"
                eventsUrl="http://store.test/events"
                rulesUrl="http://store.test/rules"
                tour={GUIDED_TOUR}
                ready={Promise.resolve()}
            />,
            { wrapper: StatusProvider }
        );
        // The categories answer, and still the page waits for the store's own facts.
        await screen
            .findByText('Preparing the store.', undefined, { timeout: 2000 })
            .catch(() => undefined);
        expect(screen.queryByRole('combobox', { name: 'Search the store' })).toBeNull();
        release();
        expect(await screen.findByRole('combobox', { name: 'Shopping as' })).toBeInTheDocument();
        expect(screen.getByRole('combobox', { name: 'Search the store' })).toBeInTheDocument();
    });

    it('shows the store without its categories when they do not answer', async () => {
        const CATEGORIES_OP = String(CategoriesDocument.__meta__?.['hash']);
        const answer = globalThis.fetch;
        vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
            new Request(input, init).url.includes(`op=${CATEGORIES_OP}`)
                ? new Promise<Response>(() => undefined)
                : answer(input, init)
        );
        // The wait for the categories is the store's own clock, so the test moves it.
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        try {
            render(
                <App
                    apiUrl="http://store.test/graphql"
                    eventsUrl="http://store.test/events"
                    rulesUrl="http://store.test/rules"
                    tour={GUIDED_TOUR}
                    ready={Promise.resolve()}
                />,
                { wrapper: StatusProvider }
            );
            // Moved a step at a time, so the store's own answer, which is not on the
            // clock, lands between steps, and the moment the page shows is known.
            const search = () => screen.queryByRole('combobox', { name: 'Search the store' });
            let moved = 0;
            while (!search() && moved < REVEAL_WITHIN_MS * 2) {
                await act(() => vi.advanceTimersByTimeAsync(50));
                moved += 50;
            }
            expect(search()).toBeInTheDocument();
            // Shown once the second was up, and within a step of it, so it was that wait.
            expect(moved).toBeGreaterThanOrEqual(REVEAL_WITHIN_MS);
            expect(moved).toBeLessThanOrEqual(REVEAL_WITHIN_MS + 50);
        } finally {
            // The test document draws its frames by setTimeout. One it asked the stepped clock for
            // is run before that clock goes, or it never draws another.
            act(() => {
                vi.runOnlyPendingTimers();
            });
            vi.useRealTimers();
        }
        expect(screen.queryByRole('navigation', { name: 'Categories' })).not.toBeInTheDocument();
    });

    it('stays shown when its categories failed and the viewer changes', async () => {
        const CATEGORIES_OP = String(CategoriesDocument.__meta__?.['hash']);
        const answer = globalThis.fetch;
        vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
            new Request(input, init).url.includes(`op=${CATEGORIES_OP}`)
                ? Promise.resolve(new Response('unavailable', { status: 503 }))
                : answer(input, init)
        );
        const user = await open();
        const box = screen.getByRole('combobox', { name: 'Search the store' });
        await shopAs(user, 'member');
        // The same box, never taken down while the new viewer's categories were asked for.
        expect(screen.getByRole('combobox', { name: 'Search the store' })).toBe(box);
    });

    it('shows a store that already answers at once', () => {
        render(
            <App
                apiUrl="http://store.test/graphql"
                eventsUrl="http://store.test/events"
                rulesUrl="http://store.test/rules"
                tour={GUIDED_TOUR}
                ready="started"
            />,
            { wrapper: StatusProvider }
        );
        expect(screen.getByRole('combobox', { name: 'Search the store' })).toBeInTheDocument();
        expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    });

    it('says the products are on their way in the kit’s loading line, in a part marked busy', async () => {
        const op = `op=${String(SearchDocument.__meta__?.['hash'])}`;
        const served = globalThis.fetch;
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            if (new Request(input, init).url.includes(op)) await held;
            return served(input, init);
        });
        render(
            <App
                apiUrl="http://store.test/graphql"
                eventsUrl="http://store.test/events"
                rulesUrl="http://store.test/rules"
                tour={GUIDED_TOUR}
                ready="started"
            />,
            { wrapper: StatusProvider }
        );
        // The kit holds the line out of sight until the wait outlasts its own, inside the mark.
        const line = await screen.findByText('Loading products.');
        expect(line).toHaveClass('dk-loading');
        expect(line.closest('[aria-busy="true"]')).not.toBeNull();
        release();
        expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('All products');
        expect(screen.queryByText('Loading products.')).toBeNull();
        vi.restoreAllMocks();
    });
});

describe('what did not load', () => {
    /** Fails the first request for an operation, then answers as usual. */
    const failOnce = (operation: { readonly __meta__?: Record<string, unknown> | undefined }) => {
        const op = `op=${String(operation.__meta__?.['hash'])}`;
        const answer = globalThis.fetch;
        let failed = false;
        vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
            if (!failed && new Request(input, init).url.includes(op)) {
                failed = true;
                return Promise.resolve(new Response('unavailable', { status: 503 }));
            }
            return answer(input, init);
        });
    };

    it('keeps focus on the page while a product is asked for again', async () => {
        const op = `op=${String(ProductDocument.__meta__?.['hash'])}`;
        const served = globalThis.fetch;
        let asked = 0;
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
            if (new Request(input, init).url.includes(op)) {
                asked += 1;
                if (asked === 1) return new Response('unavailable', { status: 503 });
                await held;
            }
            return served(input, init);
        });
        await openProduct();
        await userEvent.setup().click(await screen.findByRole('button', { name: 'Try again' }));
        // Try again has gone, so focus is on the loading view rather than the body.
        const loading = screen.getByRole('article', { name: 'Loading the product.' });
        await waitFor(() => expect(loading).toHaveFocus());
        release();
        const heading = await screen.findByRole('heading', { level: 1 });
        await waitFor(() => expect(heading).toHaveFocus());
    });

    it('says the products could not be loaded, and loads them on Try again', async () => {
        failOnce(SearchDocument);
        render(
            <App
                apiUrl="http://store.test/graphql"
                eventsUrl="http://store.test/events"
                rulesUrl="http://store.test/rules"
                tour={GUIDED_TOUR}
                ready={Promise.resolve()}
            />,
            { wrapper: StatusProvider }
        );
        await regionSaying(
            'alert',
            'The products could not be loaded. Try again, and if it keeps happening, reload the page.'
        );
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
            /^The products could not be loaded\.$/
        );
        await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
        // The button went with the message, so the results heading takes focus.
        await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('All products');
    });

    const openProduct = () => {
        window.history.replaceState(null, '', `/?product=${featured.sku}`);
        render(
            <App
                apiUrl="http://store.test/graphql"
                eventsUrl="http://store.test/events"
                rulesUrl="http://store.test/rules"
                tour={GUIDED_TOUR}
                ready={Promise.resolve()}
            />,
            { wrapper: StatusProvider }
        );
        return screen.findByText(/This product could not be loaded\./);
    };

    it('says a product could not be loaded, and loads it on Try again', async () => {
        failOnce(ProductDocument);
        const message = await openProduct();
        // Focus moves to the message, which reads it, so it is not announced as well.
        expect(message).not.toHaveAttribute('role', 'alert');
        await waitFor(() => expect(message.closest('section')).toHaveFocus());
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
            /^This product could not be loaded\.$/
        );
        await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }));
        expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(featured.name);
        expect(screen.queryByText(/could not be loaded/)).not.toBeInTheDocument();
    });

    it('leaves Rules where it stands in the strip, with focus, when the products do not load', async () => {
        failOnce(SearchDocument);
        render(<App {...urls} ready={Promise.resolve()} parts={{ layout: jasonbyLayout }} />, {
            wrapper: StatusProvider,
        });
        const rules = await screen.findByRole('button', { name: 'Rules' });
        act(() => rules.focus());
        await regionSaying(
            'alert',
            'The products could not be loaded. Try again, and if it keeps happening, reload the page.'
        );
        expect(rules).toHaveFocus();
        expect(screen.getByRole('region', { name: 'Demo' })).toContainElement(rules);
    });

    it('keeps Explain ranking and Rules in the strip, unavailable and not on, until Try again brings results', async () => {
        failOnce(SearchDocument);
        // An address that asks for both, so neither may say it is on with nothing to show.
        window.history.replaceState(null, '', '/?q=jacket&explain=1&rules=1');
        render(<App {...urls} ready={Promise.resolve()} parts={{ layout: jasonbyLayout }} />, {
            wrapper: StatusProvider,
        });
        await regionSaying('alert', 'The products could not be loaded.');
        const user = userEvent.setup();
        const both = ['Explain ranking', 'Rules'].map((name) =>
            screen.getByRole('button', { name })
        );
        for (const button of both) {
            expect(button).toHaveAttribute('aria-pressed', 'false');
            expect(button).toHaveAttribute('aria-disabled', 'true');
            await user.click(button);
            expect(button).toHaveFocus();
        }
        expect(window.location.search).toBe('?q=jacket&explain=1&rules=1');
        expect(screen.queryByRole('complementary', { name: 'Rules' })).toBeNull();

        await user.click(screen.getByRole('button', { name: 'Try again' }));
        expect(await screen.findByRole('complementary', { name: 'Rules' })).toBeVisible();
        for (const button of both) {
            expect(button).toHaveAttribute('aria-pressed', 'true');
            expect(button).not.toHaveAttribute('aria-disabled', 'true');
        }
    });

    /** The store over a network whose searches a test can fail once the first results are in. */
    const openThenFail = async (search: string, parts?: AppProps['parts']) => {
        const op = `op=${String(SearchDocument.__meta__?.['hash'])}`;
        const answer = globalThis.fetch;
        const searches = { fail: false };
        vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
            searches.fail && new Request(input, init).url.includes(op)
                ? Promise.resolve(new Response('unavailable', { status: 503 }))
                : answer(input, init)
        );
        window.history.replaceState(null, '', search);
        render(<App {...urls} ready={Promise.resolve()} {...(parts && { parts })} />, {
            wrapper: StatusProvider,
        });
        await screen.findByRole('list', { name: 'Products' });
        searches.fail = true;
        return { searches, user: userEvent.setup() };
    };
    const searchFor = (user: ReturnType<typeof userEvent.setup>, phrase: string) => {
        const box = screen.getByRole('combobox', { name: 'Search the store' });
        return user.clear(box).then(() => user.type(box, `${phrase}{Enter}`));
    };
    const failure = () => regionSaying('alert', 'The products could not be loaded.');
    const stripButton = (name: string) => screen.getByRole('button', { name });

    it('has both unavailable where a later search fails, and as they were after Try again', async () => {
        const { searches, user } = await openThenFail('/?q=jacket&explain=1', {
            layout: jasonbyLayout,
        });
        expect(stripButton('Explain ranking')).toHaveAttribute('aria-pressed', 'true');
        await searchFor(user, 'boot');
        await failure();
        const asked = window.location.search;
        expect(asked).toBe('?q=boot&explain=1');
        for (const name of ['Explain ranking', 'Rules']) {
            expect(stripButton(name)).toHaveAttribute('aria-pressed', 'false');
            expect(stripButton(name)).toHaveAttribute('aria-disabled', 'true');
            await user.click(stripButton(name));
            expect(stripButton(name)).toHaveFocus();
        }
        // Neither brings the last search's products back under this one's address.
        expect(window.location.search).toBe(asked);
        expect(screen.queryByRole('list', { name: 'Products' })).toBeNull();

        searches.fail = false;
        await user.click(screen.getByRole('button', { name: 'Try again' }));
        expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('"boot"');
        expect(stripButton('Explain ranking')).toHaveAttribute('aria-pressed', 'true');
        expect(stripButton('Rules')).toHaveAttribute('aria-pressed', 'false');
        for (const name of ['Explain ranking', 'Rules']) {
            expect(stripButton(name)).not.toHaveAttribute('aria-disabled', 'true');
        }
    });

    it('lets Rules close the editor over a later failure, and keeps focus on it', async () => {
        const { user } = await openThenFail('/?q=jacket&rules=1', { layout: jasonbyLayout });
        await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'price-asc');
        await failure();
        expect(screen.getByRole('complementary', { name: 'Rules' })).toBeVisible();
        const rules = stripButton('Rules');
        expect(rules).toHaveAttribute('aria-pressed', 'true');
        expect(rules).not.toHaveAttribute('aria-disabled', 'true');
        await user.click(rules);
        await waitFor(() =>
            expect(screen.queryByRole('complementary', { name: 'Rules' })).toBeNull()
        );
        expect(await screen.findByRole('button', { name: 'Try again' })).toBeVisible();
        await waitFor(() => expect(rules).toHaveAttribute('aria-disabled', 'true'));
        expect(rules).toHaveAttribute('aria-pressed', 'false');
        expect(rules).toHaveFocus();
    });

    it('takes both away with the results where the page keeps them there', async () => {
        const { user } = await openThenFail('/?q=jacket&explain=1');
        expect(stripButton('Rules')).toBeVisible();
        await searchFor(user, 'boot');
        await failure();
        expect(screen.queryByRole('button', { name: 'Rules' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Explain ranking' })).toBeNull();
    });

    it('leaves a product that did not load for the store', async () => {
        failOnce(ProductDocument);
        await openProduct();
        // The visit began on the product, so the way out is named for the store.
        await userEvent.setup().click(screen.getByRole('button', { name: 'Browse all products' }));
        expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('All products');
    });
});

describe('a store that does not start', () => {
    const startWith = (ready: Promise<void>, retry = vi.fn()) => {
        render(
            <App
                apiUrl="http://store.test/graphql"
                eventsUrl="http://store.test/events"
                rulesUrl="http://store.test/rules"
                tour={GUIDED_TOUR}
                ready={ready}
                retry={retry}
                room={STORE_ROOM}
            />,
            { wrapper: StatusProvider }
        );
        return retry;
    };

    it('offers to try again when the store did not start this time', async () => {
        const retry = startWith(Promise.reject(new StoreDidNotStart('the store took too long')));
        const alert = await screen.findByRole('alert');
        expect(
            within(alert).getByRole('heading', { level: 1, name: 'The store could not start' })
        ).toBeInTheDocument();
        expect(alert).toHaveTextContent('Check your connection and try again.');
        await userEvent.setup().click(within(alert).getByRole('button', { name: 'Try again' }));
        expect(retry).toHaveBeenCalledOnce();
        expect(screen.queryByText('Preparing the store.')).not.toBeInTheDocument();
    });

    it('keeps to the start it was last given, whatever an earlier one says later', async () => {
        let fail: (error: Error) => void = (_error) => undefined;
        const props = {
            apiUrl: 'http://store.test/graphql',
            eventsUrl: 'http://store.test/events',
            rulesUrl: 'http://store.test/rules',
        };
        const { rerender } = render(
            <App {...props} ready={new Promise<void>((_resolve, reject) => (fail = reject))} />,
            { wrapper: StatusProvider }
        );
        rerender(<App {...props} ready="started" />);
        await screen.findByRole('combobox', { name: 'Search the store' });
        await act(async () => {
            fail(new StoreDidNotStart('the store took too long'));
            await Promise.resolve();
        });
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.getByRole('combobox', { name: 'Search the store' })).toBeInTheDocument();
    });

    it('keeps the masthead\u2019s room only while the store is on its way', async () => {
        let fail: (error: Error) => void = (_error) => undefined;
        startWith(
            new Promise<void>((_resolve, reject) => {
                fail = reject;
            })
        );
        const masthead = () => document.querySelector('.masthead .dk-room-copy');
        const room = () => document.querySelector('.dk-strip-tools .dk-strip-room');
        expect(masthead()).toBeInTheDocument();
        expect(room()).toBeInTheDocument();
        // The room is kept, but nothing is there yet, so no landmark is offered for it.
        expect(screen.queryByRole('region', { name: 'Demo' })).toBeNull();
        fail(new StoreDidNotStart('the store took too long'));
        await screen.findByRole('alert');
        // The search box and the switches will never come, so the room for them goes.
        expect(masthead()).toBeNull();
        expect(room()).toBeNull();
    });

    it('holds the demo’s switches unseen in the strip’s room while the store is on its way', () => {
        startWith(new Promise<void>(() => undefined));
        const room = document.querySelector('.dk-strip-tools .dk-strip-room-copy');
        expect(room).toBeInTheDocument();
        expect(room).toHaveAttribute('aria-hidden', 'true');
        expect(room).toHaveAttribute('inert');
        // Drawn as the switches are, so the browser wraps them as it will wrap the ones that come.
        expect(room?.querySelector('label.viewer select.dk-select')).toBeInTheDocument();
        expect(room?.querySelector('button.dk-button')).toHaveTextContent('Tour');
        // Neither is offered to a screen reader until the real ones come.
        expect(screen.queryByRole('combobox', { name: 'Shopping as' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Tour' })).toBeNull();
    });

    it('puts the demo’s switches in the strip, in a landmark of their own, and keeps the masthead for the shopper', async () => {
        await open();
        const demo = await screen.findByRole('region', { name: 'Demo' });
        expect(within(demo).getByRole('combobox', { name: 'Shopping as' })).toBeInTheDocument();
        expect(within(demo).getByRole('button', { name: 'Tour' })).toBeInTheDocument();
        const masthead = banner();
        expect(
            within(masthead).getByRole('combobox', { name: 'Search the store' })
        ).toBeInTheDocument();
        expect(within(masthead).queryByRole('button', { name: 'Tour' })).toBeNull();
        expect(within(masthead).queryByRole('combobox', { name: 'Shopping as' })).toBeNull();
        expect(document.querySelector('.dk-strip-room')).toBeNull();
    });

    it('keeps no room on a page that gives none', () => {
        render(<App {...urls} tour={GUIDED_TOUR} ready={new Promise<void>(() => undefined)} />, {
            wrapper: StatusProvider,
        });
        expect(document.querySelector('.masthead .dk-room-copy')).toBeNull();
        expect(document.querySelector('.dk-strip-room')).toBeNull();
    });

    it('keeps the room a page with no tour gives, with no tour in it, until the store is ready', async () => {
        let start: () => void = () => undefined;
        render(
            <App
                {...urls}
                ready={
                    new Promise<void>((resolve) => {
                        start = resolve;
                    })
                }
                room={roomFor()}
            />,
            { wrapper: StatusProvider }
        );
        expect(document.querySelector('.masthead .dk-room-copy')).toBeInTheDocument();
        const room = document.querySelector('.dk-strip-room-copy');
        expect(room?.querySelector('label.viewer select.dk-select')).toBeInTheDocument();
        expect(room?.querySelector('button')).toBeNull();
        start();
        await screen.findByRole('combobox', { name: 'Shopping as' });
        expect(document.querySelector('.masthead .dk-room-copy')).toBeNull();
        expect(document.querySelector('.dk-strip-room')).toBeNull();
    });

    it('says what to do instead in a browser that cannot run it, with nothing to retry', async () => {
        startWith(Promise.reject(new WorkerUnsupported('no service worker')));
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('Open this page in a regular, non-private window.');
        expect(alert).not.toHaveTextContent(/service worker/i);
        expect(within(alert).queryByRole('button')).not.toBeInTheDocument();
    });
});

describe('what a page gives the store', () => {
    it('calls the store by the name the page gives, from the first screen on', async () => {
        render(<App {...urls} ready={Promise.resolve()} brand="Another shop" />, {
            wrapper: StatusProvider,
        });
        const name = within(banner()).getByRole('link', { name: 'Another shop' });
        await screen.findByRole('heading', { level: 1 });
        // The same link, so nothing is drawn again as the store arrives.
        expect(name).toBeInTheDocument();
        expect(within(banner()).queryByText('ShelfLens')).toBeNull();
    });

    it('keeps Explain ranking in the strip where nothing is found, though the results drop theirs', async () => {
        window.history.replaceState(null, '', '/?q=zzzzzz');
        const explain = () => screen.queryByRole('button', { name: 'Explain ranking' });
        const { unmount } = render(<App {...urls} ready={Promise.resolve()} />, {
            wrapper: StatusProvider,
        });
        await screen.findByRole('heading', { level: 1, name: /^0 results/ });
        expect(explain()).toBeNull();
        unmount();
        render(<App {...urls} ready={Promise.resolve()} parts={{ layout: jasonbyLayout }} />, {
            wrapper: StatusProvider,
        });
        await screen.findByRole('heading', { level: 1, name: /^0 results/ });
        expect(screen.getByRole('region', { name: 'Demo' })).toContainElement(explain());
    });

    /** A bar as the page's HTML holds it, with the first design on screen. */
    const designs = '<a href="/" aria-current="page">Default</a> <a href="/another/">Another</a>';
    const drawIn = (element = <App {...urls} ready={Promise.resolve()} designs={designs} />) =>
        render(<StrictMode>{element}</StrictMode>, { wrapper: StatusProvider });
    const to = (name: string) => screen.getByRole<HTMLAnchorElement>('link', { name }).href;
    const at = (path: string) => new URL(path, window.location.origin).href;

    it('keeps the links to the other designs on the page as the visitor changes it, and as they go back', async () => {
        window.history.replaceState(null, '', '/?q=jacket&utm_source=card');
        drawIn();
        const link = screen.getByRole('link', { name: 'Another' });
        // From the first screen on, before the store is ready.
        expect(to('Another')).toBe(at('/another/?q=jacket'));
        const shoes = await within(banner()).findByRole('link', { name: 'Shoes' });
        await userEvent.setup().click(shoes);
        expect(window.location.search).toContain('category=shoes');
        expect(to('Another')).toBe(at(`/another/${window.location.search}`));
        expect(to('Default')).toBe(window.location.href);
        window.history.back();
        await waitFor(() => expect(to('Another')).toBe(at('/another/?q=jacket')));
        expect(link).toBeInTheDocument();
    });

    it('takes who the visitor shops as along to another design, and leaves it out of the address', async () => {
        window.history.replaceState(null, '', '/?q=jacket&utm_source=card#member');
        const { unmount } = drawIn();
        expect(window.location.hash).toBe('');
        expect(window.location.search).toBe('?q=jacket&utm_source=card');
        const viewer = await screen.findByRole('combobox', { name: 'Shopping as' });
        expect(viewer).toHaveValue('member');
        expect(to('Another')).toBe(at('/another/?q=jacket#member'));
        // Its own address, so it loads the page again as any link to it does.
        expect(to('Default')).toBe(at('/?q=jacket'));
        await userEvent.setup().selectOptions(viewer, 'guest');
        expect(to('Another')).toBe(at('/another/?q=jacket'));
        unmount();
        drawIn();
        expect(await screen.findByRole('combobox', { name: 'Shopping as' })).toHaveValue('guest');
    });

    it('leaves a part of the page named in the address where it is', async () => {
        window.history.replaceState(null, '', '/?q=jacket#elsewhere');
        drawIn();
        expect(await screen.findByRole('combobox', { name: 'Shopping as' })).toHaveValue('guest');
        expect(window.location.hash).toBe('#elsewhere');
    });

    it('draws no bar where the page gives no designs', async () => {
        drawIn(<App {...urls} ready={Promise.resolve()} />);
        await screen.findByRole('heading', { level: 1 });
        expect(screen.queryByRole('navigation', { name: 'Demo design' })).toBeNull();
    });
});

describe('whose work this is', () => {
    it('says so above the masthead, with the portfolio and the source, and has the footer\u2019s links and privacy notice at the end', async () => {
        await open();
        const strip = screen.getByRole('navigation', { name: 'Portfolio' });
        // The strip's first link leads to the portfolio, whatever words the kit gives it.
        expect(within(strip).getAllByRole('link')[0]).toHaveAttribute(
            'href',
            'https://jasonsdevspace.com/'
        );
        expect(within(strip).getByRole('link', { name: 'Source on GitHub' })).toHaveAttribute(
            'href',
            'https://github.com/jasonsdevspace/shelflens'
        );
        // The strip comes first in reading order, so it is the first thing a screen reader hears.
        expect(strip.compareDocumentPosition(banner())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
        // No new tab: the way back is the way the visitor came.
        for (const link of within(strip).getAllByRole('link')) {
            expect(link).not.toHaveAttribute('target');
        }

        const footer = screen.getByRole('contentinfo');
        // A line of links, then what the site counts and the way to the privacy page, with no
        // sentence of whose work this is, which the strip already says. Each dot between the links
        // is held to the link before it by a space that does not break, which the read keeps.
        const lines = [...footer.querySelectorAll('p')].map((line) =>
            line.textContent.replace(/[^\S\u00a0]+/g, ' ').trim()
        );
        expect(lines).toEqual([
            'How it works\u00a0· Source on GitHub\u00a0· MIT license\u00a0· Search your own products',
            'The site counts visits with Plausible, without a cookie, and never counts a browser ' +
                'that sends Global Privacy Control. Privacy',
        ]);
        expect(footer).not.toHaveTextContent(/portfolio project/i);
        expect(
            within(footer)
                .getAllByRole('link')
                .map((link) => link.getAttribute('href'))
        ).toEqual([
            '/about/',
            'https://github.com/jasonsdevspace/shelflens',
            'https://github.com/jasonsdevspace/shelflens/blob/main/LICENSE',
            '/try/',
            '/privacy/',
        ]);
        // The store is none of the pages the footer links, so it marks none as the current page.
        for (const link of within(footer).getAllByRole('link')) {
            expect(link).not.toHaveAttribute('aria-current');
        }
    });
});
