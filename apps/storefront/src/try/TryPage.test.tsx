import type { Rule } from '@jasonsdevspace/shelflens';
import {
    createMemoryEventStore,
    createMemoryRuleStore,
    PERSISTED_OPERATIONS,
} from '@shelflens/api';
import { act, cleanup, configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { reloadIfPutOff } from '../app/reload.js';
import { alertSaying } from '../test/dom.js';
import { heard, toHear } from '../test/heard.js';
import { createMemoryCatalogStore } from '../worker/catalog-db.js';
import { createWorkerApi } from '../worker/handle.js';
import { StoreDidNotStart, WorkerUnsupported } from '../worker/register.js';
import { parseCsv } from './csv.js';
import { CATALOG_FILE_BYTES_CAP } from './limits.js';
import { guessMapping } from './mapping.js';
import { type Reader, reader } from './reader.js';
import { SAMPLE_FILE, sampleCsv } from './sample.js';
import { toCatalog } from './to-catalog.js';
import { TryPage } from './TryPage.jsx';

// Watched, since jsdom has no page to load again.
vi.mock('../app/reload.js', async (original) => ({
    ...(await original<typeof import('../app/reload.js')>()),
    reloadIfPutOff: vi.fn(() => false),
}));

// Each wait here goes through the store's own handler and a stand-in for IndexedDB, which
// a loaded run can keep past the usual second, so every wait in this file allows five.
configure({ asyncUtilTimeout: 5000 });

/*
 * The page for a visitor's own catalog, over the real worker for try/ in
 * memory, with a way to make any one request fail, since a failure in a
 * real browser is the one thing the browser test cannot make happen.
 */

const BASE = '/try/';

/** The part that reads a file, there from the start. */
const READER = Promise.resolve<Reader | undefined>(reader);

type Failure = (request: Request) => Promise<Response> | undefined;
let failure: Failure | undefined;
let sample: () => Promise<Response>;

const page = (part = READER) => {
    const rules = createMemoryRuleStore();
    const worker = createWorkerApi({
        catalogs: createMemoryCatalogStore(),
        base: BASE,
        events: createMemoryEventStore(),
        rules,
    });
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(
            new URL(String(input instanceof Request ? input.url : input), window.location.href),
            init
        );
        const failed = failure?.(request);
        if (failed) return failed;
        if (new URL(request.url).pathname.endsWith(SAMPLE_FILE)) return sample();
        return (await worker.handle(request)) ?? new Response('not found', { status: 404 });
    });
    render(<TryPage ready={Promise.resolve()} reader={part} base={BASE} />);
    return { rules, worker };
};

/**
 * Presses a button again once the page has handled the answer to its first press, as a quick
 * second click can land in a browser. Inside act, React draws a scheduled update only once the
 * callback is done, so without the fix the old button is still on the page for the press. With
 * it, the next stage is drawn at once and the button pressed is no longer there. `handled` says
 * the page's own step after the answer has run, and one more turn lets whatever it began settle,
 * so the press never lands while the first one is still with the worker.
 */
const pressBetween = async (button: HTMLElement, answer: () => void, handled: () => boolean) => {
    await act(async () => {
        answer();
        for (let turn = 0; turn < 50 && !handled(); turn += 1) {
            await new Promise((resolve) => setTimeout(resolve, 0));
        }
        expect(handled()).toBe(true);
        await new Promise((resolve) => setTimeout(resolve, 0));
        button.click();
    });
};

/** One saved rule, as the panel would save it. Only whether it exists matters here. */
const SAVED: Rule[] = [{ id: 'pin', pin: ['SL-00001'] }];

const failWhen =
    (method: string, path: string, answer: () => Promise<Response>): Failure =>
    (request) =>
        request.method === method && new URL(request.url).pathname === path ? answer() : undefined;

const chooser = () => screen.findByRole('heading', { level: 1, name: 'Search your own products' });

/** A line shown on the page and said on the page's status line. */
const shownAndSaid = async (line: string) => {
    expect(screen.getByText(line, { selector: 'p.dk-muted' })).toBeInTheDocument();
    await waitFor(() => expect(heard()).toContain(line));
};

const loadSample = async () => {
    await chooser();
    await userEvent.click(
        screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Search 200 products' }));
    await screen.findByText(/the 200 products you loaded/);
};

beforeEach(() => {
    failure = undefined;
    sample = () => Promise.resolve(new Response(sampleCsv()));
    window.history.replaceState(null, '', BASE);
    localStorage.setItem('shelflens.tour', 'seen');
    expect(Object.keys(PERSISTED_OPERATIONS).length).toBeGreaterThan(0);
});

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('the page for a visitor’s own catalog', () => {
    it('loads the sample and searches it, saying whose catalog it is', async () => {
        page();
        await loadSample();
        expect(
            await screen.findByRole('combobox', { name: 'Search the store' })
        ).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Tour' })).not.toBeInTheDocument();
        // Whose products these are is said in the kit's callout, with its ways on as its actions.
        const bar = screen
            .getByText(/the 200 products you loaded/)
            .closest<HTMLElement>('.dk-callout');
        if (!bar) throw new Error('expected the bar to be a callout');
        expect(
            within(bar).getByRole('button', { name: 'Remove your products' }).parentElement
        ).toHaveClass('dk-callout-actions');
    });

    it('offers no switches, and no landmark for them, for a catalog with one price for everyone', async () => {
        // The sample with its member prices in a column the mapping leaves out.
        sample = () =>
            Promise.resolve(new Response(sampleCsv().replace('Member price', 'Supplier code')));
        page();
        await loadSample();
        await screen.findByRole('combobox', { name: 'Search the store' });
        expect(screen.queryByRole('combobox', { name: 'Shopping as' })).toBeNull();
        expect(screen.queryByRole('region', { name: 'Demo' })).toBeNull();
        expect(document.querySelector('.dk-strip-tools')).toBeNull();
    });

    it('says the sample could not be loaded rather than reading an error page as products', async () => {
        sample = () => Promise.resolve(new Response('<html>not here</html>', { status: 404 }));
        page();
        await chooser();
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        await alertSaying('The sample could not be loaded (error 404)');
    });

    it('goes back to the review with a way to try again when the store cannot be reached', async () => {
        failure = failWhen('PUT', `${BASE}catalog`, () =>
            Promise.reject(new Error('the worker stopped'))
        );
        page();
        await chooser();
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        await userEvent.click(await screen.findByRole('button', { name: 'Search 200 products' }));
        await alertSaying(
            'The store could not be reached (the worker stopped). Press “Search 200 products” to try again.'
        );
        failure = undefined;
        await userEvent.click(screen.getByRole('button', { name: 'Search 200 products' }));
        await screen.findByText(/the 200 products you loaded/);
    });

    it('says when the store refuses the products, in its own words', async () => {
        failure = failWhen('PUT', `${BASE}catalog`, () =>
            Promise.resolve(
                Response.json(
                    { errors: [{ message: 'the catalog has no products' }] },
                    { status: 400 }
                )
            )
        );
        page();
        await chooser();
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        await userEvent.click(await screen.findByRole('button', { name: 'Search 200 products' }));
        await alertSaying(
            'The store could not use these products, since the catalog has no products.'
        );
    });

    it('loads the page again on a second try at products the store refused, where a new build waits', async () => {
        let puts = 0;
        failure = failWhen('PUT', `${BASE}catalog`, () => {
            puts += 1;
            return Promise.resolve(
                Response.json(
                    { errors: [{ message: 'the catalog has no products' }] },
                    { status: 400 }
                )
            );
        });
        page();
        await chooser();
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        const search = { name: 'Search 200 products' };
        vi.mocked(reloadIfPutOff).mockClear();
        await userEvent.click(await screen.findByRole('button', search));
        await alertSaying(
            'The store could not use these products, since the catalog has no products.'
        );
        expect(reloadIfPutOff).not.toHaveBeenCalled();
        vi.mocked(reloadIfPutOff).mockReturnValueOnce(true);
        await userEvent.click(screen.getByRole('button', search));
        expect(reloadIfPutOff).toHaveBeenCalledOnce();
        expect(puts).toBe(1);
    });

    it('reads a browser’s own reason after “since” as the end of the sentence', async () => {
        failure = failWhen('PUT', `${BASE}catalog`, () =>
            Promise.resolve(
                Response.json(
                    { errors: [{ message: 'The quota has been exceeded.' }] },
                    // As the worker answers a catalog it could not build, with the browser's words.
                    { status: 400 }
                )
            )
        );
        page();
        await chooser();
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        await userEvent.click(await screen.findByRole('button', { name: 'Search 200 products' }));
        await alertSaying(
            'The store could not use these products, since the quota has been exceeded. Press “Search 200 products” to try again.'
        );
    });

    it('keeps the products, and says so, when removing them fails', async () => {
        page();
        await loadSample();
        let deletes = 0;
        failure = failWhen('DELETE', `${BASE}catalog`, () => {
            deletes += 1;
            return Promise.resolve(new Response(null, { status: 500 }));
        });
        await userEvent.click(screen.getByRole('button', { name: 'Remove your products' }));
        await alertSaying(
            'Your products could not be removed (error 500), so they are still here.'
        );
        expect(screen.getByText(/the 200 products you loaded/)).toBeInTheDocument();
        // A second failure in the same words empties the alert first, so it is heard again.
        const seen: string[] = [];
        const watch = new MutationObserver(() =>
            seen.push(document.querySelector('[role="alert"]')?.textContent ?? '')
        );
        watch.observe(document.body, { childList: true, subtree: true, characterData: true });
        await userEvent.click(screen.getByRole('button', { name: 'Remove your products' }));
        await waitFor(() => expect(deletes).toBe(2));
        await waitFor(() => expect(seen.at(-1)).toMatch(/could not be removed/));
        watch.disconnect();
        expect(seen).toContain('');
    });

    it('says when it is back that another tab removed the products, rather than failing to search', async () => {
        page();
        await loadSample();
        // As another tab removing them from the same worker.
        await fetch(`${BASE}catalog`, { method: 'DELETE' });
        act(() => {
            window.dispatchEvent(new Event('focus'));
        });
        await chooser();
        await shownAndSaid('Your products were removed from this browser in another tab.');
        expect(screen.queryByRole('button', { name: 'Back to your products' })).toBeNull();
    });

    it('stays as it is when it is back and nothing changed', async () => {
        page();
        await loadSample();
        // What is loaded, read first, then given back to the tab's own read once it is held.
        const loaded: unknown = await (await fetch(`${BASE}catalog`)).json();
        let answer: () => void = () => undefined;
        let asked = false;
        failure = failWhen('GET', `${BASE}catalog`, () => {
            asked = true;
            return new Promise<Response>((resolve) => {
                answer = () => resolve(Response.json(loaded));
            });
        });
        act(() => {
            window.dispatchEvent(new Event('focus'));
        });
        await waitFor(() => expect(asked).toBe(true));
        await act(async () => {
            answer();
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
        expect(screen.getByText(/the 200 products you loaded/)).toBeInTheDocument();
        expect(screen.queryByText(/Another tab loaded/)).toBeNull();
    });

    it('searches what another tab loaded when it is back, and says so', async () => {
        page();
        await loadSample();
        const table = parseCsv('name,price\nBench,120\nStool,40\n');
        const other = toCatalog(table, guessMapping(table));
        if (!other.ok) throw new Error(other.error);
        await fetch(`${BASE}catalog`, { method: 'PUT', body: JSON.stringify(other.catalog) });
        // A switch back to the tab, as most browsers say it.
        act(() => {
            document.dispatchEvent(new Event('visibilitychange'));
        });
        // The store is built again over the other tab's products, which takes more than a moment
        // when the machine is busy.
        await screen.findByText(/the 2 products you loaded/);
        await shownAndSaid(
            'Another tab loaded 2 products, so these are what you are searching now.'
        );
    });

    it('reads again on a return that came while an older read was out, so a change made meanwhile shows', async () => {
        page();
        await loadSample();
        const before: unknown = await (await fetch(`${BASE}catalog`)).json();
        // The first check's read is held, and answered with what was loaded before the change.
        let answer: () => void = () => undefined;
        let held = false;
        failure = (request) => {
            if (
                held ||
                request.method !== 'GET' ||
                new URL(request.url).pathname !== `${BASE}catalog`
            ) {
                return undefined;
            }
            held = true;
            return new Promise<Response>((resolve) => {
                answer = () => resolve(Response.json(before));
            });
        };
        act(() => {
            window.dispatchEvent(new Event('focus'));
        });
        await waitFor(() => expect(held).toBe(true));
        // Another tab loads other products, and the visitor comes back while the first read is out.
        const table = parseCsv('name,price\nBench,120\nStool,40\n');
        const other = toCatalog(table, guessMapping(table));
        if (!other.ok) throw new Error(other.error);
        await fetch(`${BASE}catalog`, { method: 'PUT', body: JSON.stringify(other.catalog) });
        act(() => {
            document.dispatchEvent(new Event('visibilitychange'));
        });
        await act(async () => {
            answer();
            await Promise.resolve();
        });
        await screen.findByText(/the 2 products you loaded/);
    });

    it('reads once when a return fires both a visibility change and a focus', async () => {
        page();
        await loadSample();
        let reads = 0;
        failure = (request) => {
            if (request.method === 'GET' && new URL(request.url).pathname === `${BASE}catalog`) {
                reads += 1;
            }
            return undefined;
        };
        act(() => {
            document.dispatchEvent(new Event('visibilitychange'));
            window.dispatchEvent(new Event('focus'));
        });
        await waitFor(() => expect(reads).toBe(1));
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(reads).toBe(1);
    });

    it('removes the products and is back where a file is chosen, saying they were removed', async () => {
        page();
        await loadSample();
        await userEvent.click(screen.getByRole('button', { name: 'Remove your products' }));
        expect(await chooser()).toBeInTheDocument();
        await shownAndSaid('Your products were removed from this browser.');
        // Nothing is loaded, so there is nothing to go back to.
        expect(screen.queryByRole('button', { name: /^Back to your/ })).toBeNull();
    });

    it('keeps one status line through the swap from the store to the chooser, which says the removal', async () => {
        page();
        await loadSample();
        const lines = () => document.querySelectorAll('[role="log"]');
        expect(lines()).toHaveLength(1);
        const line = lines()[0];
        await userEvent.click(screen.getByRole('button', { name: 'Remove your products' }));
        await chooser();
        await waitFor(() =>
            expect(line?.textContent).toContain('Your products were removed from this browser.')
        );
        expect(lines()).toHaveLength(1);
        expect(lines()[0]).toBe(line);
    });

    it('says the rules went too when the visitor agreed to remove them with the products', async () => {
        const { rules } = page();
        await loadSample();
        await rules.replace(SAVED);
        await userEvent.click(screen.getByRole('button', { name: 'Remove your products' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Yes, remove them' }));
        await chooser();
        await shownAndSaid(
            'Your products and the rules you saved for them were removed from this browser.'
        );
    });

    it('goes back to the loaded products, and their search, from the chooser', async () => {
        page();
        await loadSample();
        act(() => window.history.replaceState(null, '', `${BASE}?q=bag`));
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        await userEvent.click(screen.getByRole('button', { name: 'Back to your products' }));
        await screen.findByText(/the 200 products you loaded/);
        expect(window.location.search).toBe('?q=bag');
    });

    it('goes back to the loaded products from a file looked at instead', async () => {
        page();
        await loadSample();
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File(['name,price\nBench,120\n'], 'bench.csv')
        );
        await screen.findByRole('heading', { level: 1, name: 'What is in bench.csv' });
        await userEvent.click(screen.getByRole('button', { name: 'Back to your products' }));
        await screen.findByText(/the 200 products you loaded/);
    });

    it.each([
        ['the chooser', false],
        ['a file looked at instead', true],
    ])(
        "goes back to the products and their search with the browser's Back from %s",
        async (_from, file) => {
            page();
            await loadSample();
            act(() => window.history.replaceState(null, '', `${BASE}?q=bag`));
            await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
            await chooser();
            expect(window.location.search).toBe('');
            if (file) {
                await userEvent.upload(
                    screen.getByLabelText('Choose a file'),
                    new File(['name,price\nBench,120\n'], 'bench.csv')
                );
                await screen.findByRole('heading', { level: 1, name: 'What is in bench.csv' });
            }
            act(() => window.history.back());
            await screen.findByText(/the 200 products you loaded/);
            expect(window.location.search).toBe('?q=bag');
        }
    );

    it('shows the search of a second Back pressed while the products are read', async () => {
        const { worker } = page();
        await loadSample();
        act(() => {
            window.history.replaceState(null, '', `${BASE}?q=boot`);
            window.history.pushState(null, '', `${BASE}?q=bag`);
        });
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        let answer: (() => void) | undefined;
        failure = failWhen(
            'GET',
            `${BASE}catalog`,
            () =>
                new Promise((resolve) => {
                    answer = () =>
                        resolve(
                            worker
                                .handle(
                                    new Request(new URL(`${BASE}catalog`, window.location.href))
                                )
                                .then((response) => response ?? Response.error())
                        );
                })
        );
        act(() => window.history.back());
        await waitFor(() => expect(answer).toBeDefined());
        act(() => window.history.back());
        await waitFor(() => expect(window.location.search).toBe('?q=boot'));
        act(() => answer?.());
        await screen.findByText(/the 200 products you loaded/);
        expect(window.location.search).toBe('?q=boot');
    });

    it("keeps no search in the address where the browser's Back finds the products gone", async () => {
        page();
        await loadSample();
        act(() => window.history.replaceState(null, '', `${BASE}?q=bag`));
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        // Removed in another tab, as far as this one can tell.
        await fetch(`${BASE}catalog`, { method: 'DELETE' });
        act(() => window.history.back());
        await alertSaying('Your products are no longer in this browser');
        expect(window.location.search).toBe('');
    });

    it.each([
        ['arrives', () => Promise.resolve(new Response(sampleCsv(150)))],
        ['fails', () => Promise.reject(new Error('offline'))],
    ])(
        'stays on the products gone back to where a sample asked for before %s',
        async (_how, ends) => {
            page();
            await loadSample();
            await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
            await chooser();
            let end: (() => void) | undefined;
            sample = () =>
                new Promise((resolve) => {
                    end = () => resolve(ends());
                });
            await userEvent.click(
                screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
            );
            await waitFor(() => expect(end).toBeDefined());
            act(() => window.history.back());
            await screen.findByText(/the 200 products you loaded/);
            await act(async () => {
                end?.();
                await new Promise((resolve) => setTimeout(resolve, 50));
            });
            expect(screen.getByText(/the 200 products you loaded/)).toBeInTheDocument();
        }
    );

    it('keeps the review and its way back where Back was pressed as a file that is refused loads', async () => {
        page();
        await loadSample();
        act(() => window.history.replaceState(null, '', `${BASE}?q=bag`));
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File(['name,price\nBench,120\n'], 'bench.csv')
        );
        let refuse: (() => void) | undefined;
        failure = failWhen(
            'PUT',
            `${BASE}catalog`,
            () =>
                new Promise((_resolve, reject) => {
                    refuse = () => reject(new Error('the worker stopped'));
                })
        );
        await userEvent.click(await screen.findByRole('button', { name: 'Search 1 product' }));
        await waitFor(() => expect(refuse).toBeDefined());
        act(() => window.history.back());
        await waitFor(() => expect(window.location.search).toBe('?q=bag'));
        act(() => refuse?.());
        await alertSaying('The store could not be reached');
        expect(window.location.search).toBe('');
        await userEvent.click(screen.getByRole('button', { name: 'Back to your products' }));
        await screen.findByText(/the 200 products you loaded/);
        expect(window.location.search).toBe('?q=bag');
    });

    it('opens a new file without the last search where Back was pressed as it loads', async () => {
        const { worker } = page();
        await loadSample();
        act(() => window.history.replaceState(null, '', `${BASE}?q=bag`));
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File(['name,price\nBench,120\n'], 'bench.csv')
        );
        let answer: (() => void) | undefined;
        failure = (request) =>
            request.method === 'PUT'
                ? new Promise((resolve) => {
                      answer = () =>
                          resolve(
                              worker
                                  .handle(request)
                                  .then((response) => response ?? Response.error())
                          );
                  })
                : undefined;
        await userEvent.click(await screen.findByRole('button', { name: 'Search 1 product' }));
        await waitFor(() => expect(answer).toBeDefined());
        act(() => window.history.back());
        await waitFor(() => expect(window.location.search).toBe('?q=bag'));
        act(() => answer?.());
        await screen.findByText(/the 1 product you loaded/);
        expect(window.location.search).toBe('');
    });

    it('lets go of a file still being read when the way back finds the products gone', async () => {
        page();
        await loadSample();
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        let finish: (text: string) => void = (_text) => undefined;
        const slow = {
            name: 'slow.csv',
            size: 10,
            text: () =>
                new Promise<string>((resolve) => {
                    finish = resolve;
                }),
        };
        const input = screen.getByLabelText('Choose a file');
        Object.defineProperty(input, 'files', { value: [slow], configurable: true });
        act(() => {
            input.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await screen.findByText('Reading slow.csv.');
        // Removed in another tab, as far as this one can tell.
        await fetch(`${BASE}catalog`, { method: 'DELETE' });
        await userEvent.click(screen.getByRole('button', { name: 'Back to your products' }));
        const gone =
            'Your products are no longer in this browser, so there is nothing to go back to.';
        await alertSaying(gone);
        await act(async () => {
            finish('name,price\nBench,120\n');
            await Promise.resolve();
        });
        // The read the visitor turned away from does not replace why the way back did nothing.
        expect(screen.queryByRole('heading', { name: 'What is in slow.csv' })).toBeNull();
        await alertSaying(gone);
    });

    it('keeps a file chosen while the way back is still reading the products', async () => {
        page();
        await loadSample();
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        let release: () => void = () => undefined;
        failure = failWhen(
            'GET',
            `${BASE}catalog`,
            () =>
                new Promise<Response>((_resolve, reject) => {
                    release = () => reject(new Error('late'));
                })
        );
        await userEvent.click(screen.getByRole('button', { name: 'Back to your products' }));
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File(['name,price\nBench,120\n'], 'bench.csv')
        );
        await screen.findByRole('heading', { level: 1, name: 'What is in bench.csv' });
        await act(async () => {
            release();
            await Promise.resolve();
        });
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('What is in bench.csv');
        expect(screen.getByRole('alert')).toBeEmptyDOMElement();
    });

    it('offers no way back once the products are replaced, even when reading them again fails', async () => {
        page();
        await loadSample();
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File(['name,price\nBench,120\n'], 'bench.csv')
        );
        await screen.findByRole('heading', { level: 1, name: 'What is in bench.csv' });
        failure = failWhen('GET', `${BASE}catalog`, () =>
            Promise.reject(new Error('the worker stopped'))
        );
        await userEvent.click(screen.getByRole('button', { name: 'Search 1 product' }));
        await alertSaying('The store could not be reached');
        expect(screen.queryByRole('button', { name: 'Back to your products' })).toBeNull();
    });

    it('reads a file dropped on the review, rather than losing the review to the browser', async () => {
        page();
        await chooser();
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File(['name,price\nBench,120\n'], 'first.csv')
        );
        await screen.findByRole('heading', { level: 1, name: 'What is in first.csv' });
        const drop = new Event('drop', { bubbles: true, cancelable: true });
        Object.defineProperty(drop, 'dataTransfer', {
            value: {
                files: [new File(['name,price\nStool,40\n'], 'second.csv')],
                types: ['Files'],
            },
        });
        act(() => {
            document.body.dispatchEvent(drop);
        });
        expect(drop.defaultPrevented).toBe(true);
        await screen.findByRole('heading', { level: 1, name: 'What is in second.csv' });
    });

    it('reads a file dropped anywhere on the chooser, not only on the drop area', async () => {
        page();
        await chooser();
        const file = new File(['name,price\nBench,120\n'], 'dropped.csv');
        const drop = new Event('drop', { bubbles: true, cancelable: true });
        Object.defineProperty(drop, 'dataTransfer', { value: { files: [file], types: ['Files'] } });
        act(() => {
            document.body.dispatchEvent(drop);
        });
        // The browser is kept from opening the file in the page's place.
        expect(drop.defaultPrevented).toBe(true);
        await screen.findByRole('heading', { level: 1, name: 'What is in dropped.csv' });
    });

    it('refuses a file past the row cap as it is read, before any mapping is shown', async () => {
        page();
        await chooser();
        const rows = Array.from({ length: 10_001 }, (_, index) => `Item ${index},1`).join('\n');
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File([`name,price\n${rows}\n`], 'too-many.csv')
        );
        await alertSaying(
            'This file has 10,001 rows, and the page takes up to 10,000 products. Delete rows until it has 10,000 or fewer, then choose it again.'
        );
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
            'Search your own products'
        );
        expect(screen.queryByRole('combobox')).toBeNull();
    });

    it('shows the preview and the way on before the mapping, and marks the parts a store needs', async () => {
        page();
        await chooser();
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        const search = await screen.findByRole('button', { name: 'Search 200 products' });
        const preview = screen.getByRole('list', { name: 'Preview' });
        const mapping = screen.getByRole('heading', {
            name: 'Where each part of a product comes from',
        });
        const before = (a: Element, b: Element) =>
            Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        expect(before(preview, search)).toBe(true);
        expect(before(search, mapping)).toBe(true);
        for (const name of ['Name', 'Price']) {
            const field = screen.getByRole('combobox', { name });
            expect(field).toBeRequired();
            expect(field).toHaveAccessibleDescription('Needed');
        }
        expect(screen.getByRole('combobox', { name: 'Brand' })).not.toBeRequired();
    });

    it.each([
        ['names no stock for a file with no stock column', 'name,price\nBench,120\n', []],
        [
            'names the stock a file has a column for',
            'name,price,in stock\nBench,120,no\n',
            ['In stock: no'],
        ],
    ])('%s', async (_, csv, stock) => {
        page();
        await chooser();
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File([csv], 'bench.csv')
        );
        const preview = within(await screen.findByRole('list', { name: 'Preview' }));
        expect(preview.getByText('Price: $120')).toBeInTheDocument();
        expect(preview.queryAllByText(/^In stock/).map((fact) => fact.textContent)).toEqual(stock);
    });

    it('leaves the last search behind when another file is chosen', async () => {
        page();
        await loadSample();
        act(() => window.history.replaceState(null, '', `${BASE}?q=bag&page=2`));
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        expect(window.location.search).toBe('');
    });

    it('asks before a new file replaces the products and their rules, and goes back to them when kept', async () => {
        const { rules } = page();
        await loadSample();
        await rules.replace(SAVED);
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        // A different file, since the same one again keeps its rules.
        sample = () => Promise.resolve(new Response(sampleCsv(150)));
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        await userEvent.click(await screen.findByRole('button', { name: 'Search 150 products' }));
        expect(await screen.findByRole('button', { name: 'Keep my products' })).toHaveFocus();
        expect(screen.getByText(/Searching this file replaces your products/)).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Keep my products' }));
        await screen.findByText(/the 200 products you loaded/);
        expect(await rules.current()).toEqual(SAVED);
    });

    it('asks before saying the store is being built, and reads each answer with the question', async () => {
        const { rules } = page();
        await loadSample();
        await rules.replace(SAVED);
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        sample = () => Promise.resolve(new Response(sampleCsv(150)));
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        const headings: string[] = [];
        const watch = new MutationObserver(() => {
            for (const heading of document.querySelectorAll('h1')) {
                headings.push(heading.textContent);
            }
        });
        watch.observe(document.body, { childList: true, subtree: true, characterData: true });
        await userEvent.click(await screen.findByRole('button', { name: 'Search 150 products' }));
        const keep = await screen.findByRole('button', { name: 'Keep my products' });
        watch.disconnect();
        // The page never said it was building before it asked.
        expect(headings.some((heading) => heading.startsWith('Building the store'))).toBe(false);
        const question =
            'Searching this file replaces your products and discards the rules you saved for them. Search it anyway?';
        // Named by the question once, so it is read with the answer that takes focus, and not twice.
        const group = screen.getByRole('group', { name: question });
        expect(group).toContainElement(keep);
        expect(group).toContainElement(
            screen.getByRole('button', { name: 'Yes, search this file' })
        );
        expect(keep).not.toHaveAccessibleDescription();
    });

    it('keeps a file dropped while the rules are read, rather than searching the one before it', async () => {
        page();
        await chooser();
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File(['name,price\nBench,120\n'], 'first.csv')
        );
        await screen.findByRole('heading', { level: 1, name: 'What is in first.csv' });
        let release: () => void = () => undefined;
        failure = failWhen(
            'GET',
            `${BASE}rules`,
            () =>
                new Promise<Response>((resolve) => {
                    release = () => resolve(Response.json({ rules: [], edited: false }));
                })
        );
        await userEvent.click(screen.getByRole('button', { name: 'Search 1 product' }));
        const drop = new Event('drop', { bubbles: true, cancelable: true });
        Object.defineProperty(drop, 'dataTransfer', {
            value: {
                files: [new File(['name,price\nStool,40\nLamp,30\n'], 'second.csv')],
                types: ['Files'],
            },
        });
        act(() => {
            document.body.dispatchEvent(drop);
        });
        await screen.findByRole('heading', { level: 1, name: 'What is in second.csv' });
        await act(async () => {
            release();
            await new Promise((resolve) => setTimeout(resolve, 20));
        });
        // The first file is neither searched nor put back over the second.
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
            'What is in second.csv'
        );
        // The press the drop overtook ended without a stage of its own, and still lets the next go.
        failure = undefined;
        await userEvent.click(screen.getByRole('button', { name: 'Search 2 products' }));
        await screen.findByText(/the 2 products you loaded/);
    });

    it('keeps its alert in the page before a problem, so the problem is heard as it arrives', async () => {
        failure = failWhen('PUT', `${BASE}catalog`, () =>
            Promise.reject(new Error('the worker stopped'))
        );
        page();
        await chooser();
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        await screen.findByRole('button', { name: 'Search 200 products' });
        await waitFor(() => expect(screen.getByRole('alert')).toBeEmptyDOMElement());
        // Out of the flow while it waits, as the kit draws a live callout with no words and no
        // actions, so it opens no gap where it sits, but still in the page. The browser test on the
        // page holds it to the room it takes.
        const callout = () => screen.getByRole('alert').closest('.dk-callout');
        expect(callout()?.querySelector('.dk-callout-body')).toBeEmptyDOMElement();
        expect(callout()?.querySelector('.dk-callout-actions')).toBeNull();
        await userEvent.click(screen.getByRole('button', { name: 'Search 200 products' }));
        await alertSaying(/The store could not be reached/);
        // In sight once it has words, as the kit draws something that went wrong.
        expect(callout()).toHaveClass('dk-callout-danger');
        expect(callout()?.querySelector('.dk-callout-body')).not.toBeEmptyDOMElement();
    });

    it('keeps the chooser’s status in the page while a file is read, so “Reading” is heard', async () => {
        page();
        await chooser();
        expect(heard()).toEqual([]);
        const slowFile = new File(['x'], 'slow.csv', { type: 'text/csv' });
        Object.defineProperty(slowFile, 'arrayBuffer', {
            value: () => new Promise(() => undefined),
        });
        await userEvent.upload(screen.getByLabelText('Choose a file'), slowFile);
        await toHear('Reading slow.csv.');
        expect(screen.getByText('Reading slow.csv.', { selector: 'p.dk-muted' })).toBeVisible();
    });

    it('draws choosing a file and searching it as the same large button', async () => {
        page();
        await chooser();
        expect(screen.getByText('Choose a file').closest('label')).toHaveClass(
            'dk-button',
            'dk-button-accent',
            'dk-button-large'
        );
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        expect(await screen.findByRole('button', { name: 'Search 200 products' })).toHaveClass(
            'dk-button',
            'dk-button-accent',
            'dk-button-large'
        );
    });

    it('says the products are gone, and how to search the new file, when there is nothing to keep', async () => {
        const { rules } = page();
        await loadSample();
        await rules.replace(SAVED);
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        sample = () => Promise.resolve(new Response(sampleCsv(150)));
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        await userEvent.click(await screen.findByRole('button', { name: 'Search 150 products' }));
        // Gone from this browser since the question was asked, as when another tab removed them.
        failure = failWhen('GET', `${BASE}catalog`, () =>
            Promise.resolve(new Response('not found', { status: 404 }))
        );
        await userEvent.click(await screen.findByRole('button', { name: 'Keep my products' }));
        await alertSaying(
            'Your products are no longer in this browser, so there is nothing to keep. Press “Yes, search this file” to search it.'
        );
        // The alert means the failed read is answered, so the failure can go. It goes before the
        // press, since the page reads the catalog back as soon as it is built, and on a loaded run
        // that read can come before the press returns and find the new products gone.
        failure = undefined;
        vi.mocked(reloadIfPutOff).mockClear();
        await userEvent.click(screen.getByRole('button', { name: 'Yes, search this file' }));
        await screen.findByText(/the 150 products you loaded/);
        // The store never refused this file, so a new build that waits does not take it away.
        expect(reloadIfPutOff).not.toHaveBeenCalled();
    });

    it('replaces the products and forgets their rules once the visitor says yes', async () => {
        const { rules } = page();
        await loadSample();
        await rules.replace(SAVED);
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        // A different file, since the same one again keeps its rules.
        sample = () => Promise.resolve(new Response(sampleCsv(150)));
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        await userEvent.click(await screen.findByRole('button', { name: 'Search 150 products' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Yes, search this file' }));
        await screen.findByText(/the 150 products you loaded/);
        expect(await rules.current()).toBeUndefined();
    });

    it('asks nothing when the saved set is empty, since there is nothing to lose', async () => {
        const { rules } = page();
        await loadSample();
        await rules.replace([]);
        await userEvent.click(screen.getByRole('button', { name: 'Remove your products' }));
        expect(await chooser()).toBeInTheDocument();
    });

    it('asks before removing the products discards saved rules, and sends one removal for two presses', async () => {
        const { rules } = page();
        await loadSample();
        await rules.replace(SAVED);
        let removals = 0;
        failure = (request) => {
            if (request.method === 'DELETE' && request.url.includes('discard-rules=yes'))
                removals += 1;
            return undefined;
        };
        await userEvent.click(screen.getByRole('button', { name: 'Remove your products' }));
        expect(await screen.findByRole('button', { name: 'Keep my products' })).toHaveFocus();
        await userEvent.dblClick(screen.getByRole('button', { name: 'Yes, remove them' }));
        expect(await chooser()).toBeInTheDocument();
        expect(removals).toBe(1);
        expect(await rules.current()).toBeUndefined();
    });

    it('sends one removal when a second press lands just after the first is answered', async () => {
        const { rules } = page();
        await loadSample();
        await rules.replace(SAVED);
        let removals = 0;
        let answer: () => void = () => undefined;
        failure = (request) => {
            if (request.method !== 'DELETE' || !request.url.includes('discard-rules=yes')) {
                return undefined;
            }
            removals += 1;
            return new Promise((resolve) => {
                answer = () => resolve(new Response(null, { status: 204 }));
            });
        };
        await userEvent.click(screen.getByRole('button', { name: 'Remove your products' }));
        const yes = await screen.findByRole('button', { name: 'Yes, remove them' });
        await userEvent.click(yes);
        // The page clears the search once the removal is answered, the last step before it draws.
        const cleared = vi.spyOn(window.history, 'replaceState');
        await pressBetween(yes, answer, () => cleared.mock.calls.length > 0);
        cleared.mockRestore();
        expect(await chooser()).toBeInTheDocument();
        expect(removals).toBe(1);
    });

    it('reads the products once for a way back pressed again before they are drawn', async () => {
        const { worker } = page();
        await loadSample();
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        let reads = 0;
        let answer: () => void = () => undefined;
        failure = (request) => {
            if (request.method !== 'GET' || new URL(request.url).pathname !== `${BASE}catalog`) {
                return undefined;
            }
            reads += 1;
            return new Promise((resolve) => {
                answer = () =>
                    resolve(
                        worker.handle(request).then((response) => response ?? Response.error())
                    );
            });
        };
        const back = screen.getByRole('button', { name: 'Back to your products' });
        await userEvent.click(back);
        // The page puts the search back once the products are read, the last step before it draws.
        const restored = vi.spyOn(window.history, 'replaceState');
        await pressBetween(back, answer, () => restored.mock.calls.length > 0);
        restored.mockRestore();
        await screen.findByText(/the 200 products you loaded/);
        expect(reads).toBe(1);
    });

    it('asks once for a search pressed again before the question is drawn', async () => {
        const { rules, worker } = page();
        await loadSample();
        await rules.replace(SAVED);
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        sample = () => Promise.resolve(new Response(sampleCsv(150)));
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        const search = await screen.findByRole('button', { name: 'Search 150 products' });
        // The rules and the products are read before the question, and held until both are in.
        let asks = 0;
        let bodies = 0;
        const held: (() => void)[] = [];
        failure = (request) => {
            const path = new URL(request.url).pathname;
            if (
                request.method !== 'GET' ||
                (path !== `${BASE}rules` && path !== `${BASE}catalog`)
            ) {
                return undefined;
            }
            if (path === `${BASE}rules`) asks += 1;
            return new Promise((resolve) => {
                held.push(() =>
                    resolve(
                        worker.handle(request).then((answered) => {
                            const response = answered ?? Response.error();
                            const read = response.json.bind(response);
                            response.json = async () => {
                                const body: unknown = await read();
                                bodies += 1;
                                return body;
                            };
                            return response;
                        })
                    )
                );
            });
        };
        await userEvent.click(search);
        await waitFor(() => expect(held).toHaveLength(2));
        // Once both bodies are read, the rest of the check needs nothing more from the worker.
        await pressBetween(
            search,
            () => held.splice(0).forEach((release) => release()),
            () => bodies === 2
        );
        expect(await screen.findByRole('button', { name: 'Keep my products' })).toBeInTheDocument();
        expect(asks).toBe(1);
    });

    it('puts focus back on the remove button when the visitor keeps their rules, or the removal fails', async () => {
        const { rules } = page();
        await loadSample();
        await rules.replace(SAVED);
        await userEvent.click(screen.getByRole('button', { name: 'Remove your products' }));
        await userEvent.click(await screen.findByRole('button', { name: 'Keep my products' }));
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Remove your products' })).toHaveFocus()
        );
        await userEvent.click(screen.getByRole('button', { name: 'Remove your products' }));
        const yes = await screen.findByRole('button', { name: 'Yes, remove them' });
        failure = failWhen('DELETE', `${BASE}catalog`, () =>
            Promise.resolve(new Response(null, { status: 500 }))
        );
        await userEvent.click(yes);
        await screen.findByRole('alert');
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Remove your products' })).toHaveFocus()
        );
    });

    it('shows the file it read last, whichever finishes first', async () => {
        page();
        await chooser();
        let finishSlow: (text: string) => void = (_text) => undefined;
        const slow = new Promise<string>((resolve) => {
            finishSlow = resolve;
        });
        const input = screen.getByLabelText('Choose a file');
        const slowFile = new File(['x'], 'slow.csv', { type: 'text/csv' });
        // The page reads a chosen file's bytes, so they are what arrives late.
        Object.defineProperty(slowFile, 'arrayBuffer', {
            value: () => slow.then((text) => new TextEncoder().encode(text).buffer),
        });
        await userEvent.upload(input, slowFile);
        await toHear('Reading slow.csv.');
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File(['name,price\nBoot,$10.00\n'], 'quick.csv', { type: 'text/csv' })
        );
        await screen.findByRole('heading', { level: 1, name: 'What is in quick.csv' });
        await act(async () => {
            finishSlow('name,price\nHat,$5.00\n');
            await slow;
        });
        expect(
            screen.getByRole('heading', { level: 1, name: 'What is in quick.csv' })
        ).toBeInTheDocument();
    });

    it('names a file just past the size limit as larger than the limit', async () => {
        page();
        await chooser();
        const big = new File(['x'], 'big.csv');
        Object.defineProperty(big, 'size', { value: CATALOG_FILE_BYTES_CAP + 4096 });
        await userEvent.upload(screen.getByLabelText('Choose a file'), big);
        await alertSaying(
            'This file is 40.1 MB, and the largest this page reads is 40 MB. Choose a smaller file, or delete rows from this one.'
        );
        await waitFor(() => expect(screen.getByLabelText('Choose a file')).toBeInTheDocument());
    });

    it('keeps focus on the choice being changed after a search that failed', async () => {
        failure = failWhen('PUT', `${BASE}catalog`, () =>
            Promise.reject(new Error('the worker stopped'))
        );
        page();
        await chooser();
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        await userEvent.click(await screen.findByRole('button', { name: 'Search 200 products' }));
        await screen.findByRole('alert');
        const price = screen.getByLabelText('Price');
        await userEvent.selectOptions(price, 'Member price');
        expect(price).toHaveFocus();
        // The corrected products were never sent, so a new build that waits does not take them away.
        vi.mocked(reloadIfPutOff).mockClear();
        await userEvent.click(screen.getByRole('button', { name: /^Search .+ products$/ }));
        await screen.findByRole('alert');
        expect(reloadIfPutOff).not.toHaveBeenCalled();
    });

    /** A file of 1,500 rows whose second price column does not read on row 1,300, past the first rows. */
    const large = () => {
        const rows = Array.from(
            { length: 1500 },
            (_, index) => `Item ${index},$1.00,${index === 1298 ? 'free' : '$2.00'},R${index}`
        ).join('\n');
        return new File([`name,price,other,ref\n${rows}\n`], 'large.csv');
    };

    it('shows a large file’s first rows at once after a change, and the whole of it after a pause', async () => {
        page();
        await chooser();
        await userEvent.upload(screen.getByLabelText('Choose a file'), large());
        await screen.findByRole('button', { name: 'Search 1,500 products' });
        await userEvent.selectOptions(screen.getByLabelText('Price'), 'other');
        expect(screen.getByRole('button', { name: 'Search these products' })).toBeInTheDocument();
        expect(screen.getByText('Checking all 1,500 rows.')).toBeInTheDocument();
        // Made again whole with the new mapping, so the row whose new price does not read is left out.
        expect(
            await screen.findByRole('button', { name: 'Search 1,499 products' })
        ).toBeInTheDocument();
        expect(screen.getByText('1 row is left out')).toBeInTheDocument();
    });

    it('searches every row when Search is pressed before the whole file is checked', async () => {
        page();
        await chooser();
        await userEvent.upload(screen.getByLabelText('Choose a file'), large());
        await screen.findByRole('button', { name: 'Search 1,500 products' });
        await userEvent.selectOptions(screen.getByLabelText('Price'), 'other');
        await userEvent.click(screen.getByRole('button', { name: 'Search these products' }));
        // All of it, with the new mapping, not the first rows the preview was made from.
        await screen.findByText(/the 1,499 products you loaded/);
    });

    it('says once that a refused file was put right, with its first product, and nothing of a file never refused', async () => {
        page();
        await chooser();
        const choose = (rows: string) =>
            userEvent.upload(
                screen.getByLabelText('Choose a file'),
                new File([`SKU,Name,Price\n${rows}\n`], 'boots.csv')
            );
        await choose('A1,Trail Boot,$100\nA2,Wool Hat,$20');
        await screen.findByRole('button', { name: 'Search 2 products' });
        expect(heard().filter((line) => line.startsWith('Preview updated'))).toEqual([]);
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await choose('A1,Trail Boot,$100\nA1,Trail Boot,$110');
        await alertSaying('The ID “A1” is on row 2 and row 3');
        await userEvent.selectOptions(screen.getByLabelText('Product ID'), 'Not used');
        await screen.findByRole('button', { name: 'Search 2 products' });
        const line = 'Preview updated. The first product is Trail Boot, $100.';
        await toHear(line);
        // A change the products do not show says nothing more.
        await userEvent.click(screen.getByRole('checkbox', { name: 'SKU' }));
        expect(heard().filter((said) => said === line)).toHaveLength(1);
    });

    it('says a long file was put right only once every row is checked', async () => {
        page();
        await chooser();
        const rows = Array.from(
            { length: 1500 },
            (_, index) => `${index === 1398 ? 'R5' : `R${index}`},Item ${index},$1.00,${index}`
        ).join('\n');
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File([`SKU,Name,Price,Other\n${rows}\n`], 'repeats.csv')
        );
        await alertSaying('The ID “R5” is on row 7 and row 1400');
        const updates = () => heard().filter((line) => line.startsWith('Preview updated'));
        // The first rows show again after any change, but the repeated ID is still further down.
        await userEvent.selectOptions(screen.getByLabelText('Brand'), 'Other');
        await screen.findByText('Checking all 1,500 rows.');
        await alertSaying('The ID “R5” is on row 7 and row 1400');
        expect(updates()).toEqual([]);
        await userEvent.selectOptions(screen.getByLabelText('Product ID'), 'Not used');
        await screen.findByRole('button', { name: 'Search 1,500 products' });
        await waitFor(() => expect(updates()).toHaveLength(1));
        // A change the products do not show says nothing more, checked in part and then whole.
        await userEvent.click(screen.getByRole('checkbox', { name: 'SKU' }));
        await screen.findByText('Checking all 1,500 rows.');
        await screen.findByRole('button', { name: 'Search 1,500 products' });
        expect(updates()).toHaveLength(1);
    });

    it('refuses an ID repeated past the first rows, chosen after the guess, before anything is sent', async () => {
        page();
        await chooser();
        const rows = Array.from(
            { length: 1500 },
            (_, index) => `Item ${index},$1.00,${index === 1398 ? 'R5' : `R${index}`}`
        ).join('\n');
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File([`name,price,ref\n${rows}\n`], 'repeats.csv')
        );
        await screen.findByRole('button', { name: 'Search 1,500 products' });
        let sent = 0;
        failure = (request) => {
            if (request.method === 'PUT') sent += 1;
            return undefined;
        };
        await userEvent.selectOptions(screen.getByLabelText('Product ID'), 'ref');
        await userEvent.click(screen.getByRole('button', { name: 'Search these products' }));
        await alertSaying(
            'The ID “R5” is on row 7 and row 1400, and each product needs its own. Choose “Not used” for “Product ID”'
        );
        expect(sent).toBe(0);
    });
});

describe('while the store is built', () => {
    it('keeps focus on a heading that says so, then hands it to the results', async () => {
        let release: () => void = () => undefined;
        const held = new Promise<void>((resolve) => {
            release = resolve;
        });
        // The worker's answer waits, so the page can be read while the store is built.
        failure = (request) => {
            if (request.method !== 'PUT' || !new URL(request.url).pathname.endsWith('catalog')) {
                return undefined;
            }
            failure = undefined;
            return held.then(async () =>
                fetch(request.url, {
                    method: request.method,
                    headers: request.headers,
                    body: await request.text(),
                })
            );
        };
        page();
        await chooser();
        await userEvent.click(
            screen.getByRole('button', { name: 'Try it with a sample of 200 products' })
        );
        await userEvent.click(await screen.findByRole('button', { name: 'Search 200 products' }));
        const building = await screen.findByRole('heading', {
            level: 1,
            name: 'Building the store from your 200 products',
        });
        await waitFor(() => expect(building).toHaveFocus());
        release();
        await screen.findByText(/the 200 products you loaded/);
        await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
    });
});

describe('a page whose part that reads a file does not load', () => {
    const MISSING = Promise.resolve(undefined);
    const RELOAD = 'Check your connection, then press “Reload the page”';

    /** Opens the page over the sample as an earlier visit kept it, with the part as given. */
    const returning = async (part: Promise<Reader | undefined>) => {
        const { worker } = page();
        await loadSample();
        cleanup();
        vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
            const address = new URL(
                String(input instanceof Request ? input.url : input),
                window.location.href
            );
            return (
                (await worker.handle(new Request(address, init))) ??
                new Response('not found', { status: 404 })
            );
        });
        render(<TryPage ready={Promise.resolve()} reader={part} base={BASE} />);
        await screen.findByText(/the 200 products you loaded/);
    };

    it('says the store could not start on a first visit', async () => {
        page(MISSING);
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('The store could not start');
        expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    });

    it('says so before a file is picked, with the way back to the products', async () => {
        await returning(MISSING);
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        const title = await chooser();
        await waitFor(() => expect(title).toHaveFocus());
        await alertSaying(
            `${RELOAD}. It opens on your products, where you can press “Choose another file” again.`
        );
        expect(screen.queryByLabelText('Choose a file')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /sample/ })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Reload the page' })).toBeInTheDocument();
        await userEvent.click(screen.getByRole('button', { name: 'Back to your products' }));
        await screen.findByText(/the 200 products you loaded/);
    });

    it('offers no way back once the products are removed', async () => {
        await returning(MISSING);
        await userEvent.click(screen.getByRole('button', { name: 'Remove your products' }));
        await chooser();
        // In one alert, so the words that something went wrong do not cut off the removal.
        await alertSaying(
            'Your products were removed from this browser. Part of this page did not load'
        );
        await alertSaying(`${RELOAD} and choose your file.`);
        expect(heard()).not.toContain('Your products were removed');
        expect(screen.queryByRole('button', { name: 'Back to your products' })).toBeNull();
    });

    it('names no way to choose a file it does not offer, where the sample failed as well', async () => {
        let settle: (part: undefined) => void = () => undefined;
        await returning(
            new Promise((resolve) => {
                settle = resolve;
            })
        );
        vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await userEvent.click(await screen.findByRole('button', { name: /^Try it with a sample/ }));
        await alertSaying('The sample could not be loaded');
        await act(async () => {
            settle(undefined);
            await Promise.resolve();
        });
        await alertSaying(RELOAD);
        expect(screen.getByRole('alert')).not.toHaveTextContent(/sample/);
    });

    it('says so on the heading when it fails with a file already chosen', async () => {
        let settle: (part: undefined) => void = () => undefined;
        await returning(
            new Promise((resolve) => {
                settle = resolve;
            })
        );
        await userEvent.click(screen.getByRole('button', { name: 'Choose another file' }));
        await chooser();
        await userEvent.upload(
            screen.getByLabelText('Choose a file'),
            new File([sampleCsv()], 'mine.csv', { type: 'text/csv' })
        );
        await shownAndSaid('Reading mine.csv.');
        await act(async () => {
            settle(undefined);
            await Promise.resolve();
        });
        await alertSaying(RELOAD);
        const title = await chooser();
        await waitFor(() => expect(title).toHaveFocus());
        expect(screen.queryByText('Reading mine.csv.', { selector: 'p.dk-muted' })).toBeNull();
    });
});

describe('a store that does not start', () => {
    it('offers to try again when it did not start this time', async () => {
        render(
            <TryPage
                ready={Promise.reject(new StoreDidNotStart('the store took too long'))}
                reader={READER}
                base={BASE}
            />
        );
        const alert = await screen.findByRole('alert');
        expect(
            within(alert).getByRole('heading', { level: 1, name: 'The store could not start' })
        ).toBeInTheDocument();
        expect(within(alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
        expect(alert).not.toHaveTextContent(/non-private/);
    });

    it('says to open a regular window in a browser that cannot run it', async () => {
        render(
            <TryPage
                ready={Promise.reject(new WorkerUnsupported('refused'))}
                reader={READER}
                base={BASE}
            />
        );
        const alert = await screen.findByRole('alert');
        expect(alert).toHaveTextContent('Open this page in a regular, non-private window.');
        expect(within(alert).queryByRole('button')).not.toBeInTheDocument();
    });
});
