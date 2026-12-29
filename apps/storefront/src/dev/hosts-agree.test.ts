// @vitest-environment node

import {
    createMemoryEventStore,
    createMemoryRuleStore,
    createStoreHost,
    parseRulesFile,
    PERSISTED_OPERATIONS,
} from '@shelflens/api';
import { generateCatalog } from '@shelflens/catalog';
import { createServer } from '@shelflens/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { at, listAt, textAt } from '../test/answer.js';
import { serving } from '../test/serving.js';
import { createWorkerApi } from '../worker/handle.js';

/*
 * The demo's store answers from the service worker, and `npm run api` from
 * the Node server. Both run the API's store host, and this shows they rank
 * alike: one batch of clicks sent to each, and the next visit to each sees
 * the same nudge on the same products. A store that cannot start is
 * answered alike too, whichever host was asked.
 */

const catalog = generateCatalog({ seed: 42, products: 200 });

const SEARCH = `{ search(input: { phrase: "jacket", pageSize: 5 }) {
    items { product { sku } explanation { popularity { clicks weight } } } } }`;

interface Ranked {
    readonly sku: string;
    readonly popularity: unknown;
}

const rankedOf = async (response: Response | undefined): Promise<Ranked[]> => {
    return listAt(await response?.json(), 'data', 'search', 'items').map((item) => ({
        sku: textAt(item, 'product', 'sku'),
        popularity: at(item, 'explanation', 'popularity'),
    }));
};

const worker = createWorkerApi({
    catalogUrl: 'catalog.json',
    base: '/',
    fetch: serving(catalog),
    allowFullQueries: true,
    events: createMemoryEventStore(),
});

const nodeEvents = createMemoryEventStore();
const node = createServer({
    host: createStoreHost({
        source: () => Promise.resolve({ catalog, rules: [] }),
        events: nodeEvents,
    }),
    allowFullQueries: true,
});
let nodeBase = '';

/** A rules file neither host can read, so neither store can start. */
const UNREADABLE = { rules: 'none' };

const brokenWorker = createWorkerApi({
    catalogUrl: 'catalog.json',
    rulesUrl: 'rules.json',
    base: '/',
    fetch: serving(catalog, UNREADABLE),
    rules: createMemoryRuleStore(),
});
const brokenNode = createServer({
    host: createStoreHost({
        source: () =>
            Promise.resolve(UNREADABLE)
                .then(parseRulesFile)
                .then((rules) => ({ catalog, rules })),
        rules: createMemoryRuleStore(),
    }),
});
let brokenBase = '';

/** Starts a server on a free port, and the address to reach it at. */
const listening = async (server: typeof node): Promise<string> => {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('expected a port');
    return `http://127.0.0.1:${String(address.port)}`;
};

beforeAll(async () => {
    nodeBase = await listening(node);
    brokenBase = await listening(brokenNode);
});
afterAll(async () => {
    for (const server of [node, brokenNode]) {
        await new Promise<void>((resolve) => server.close(() => resolve()));
    }
});

const ask = (origin: string, path: string, body: string) =>
    new Request(`${origin}${path}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
    });

describe('the worker and the Node server', () => {
    it('nudge the same products by the same amount after one batch of clicks', async () => {
        const query = JSON.stringify({ query: SEARCH });
        const before = await rankedOf(
            await worker.handle(ask('https://example.test', '/graphql', query))
        );
        expect(await rankedOf(await fetch(ask(nodeBase, '/graphql', query)))).toEqual(before);

        // Clicks on the lowest of the five, from two shoppers, sent to each host as a page sends them.
        // Five results to nudge the last of, so a change to the catalog fails here and says so.
        expect(before).toHaveLength(5);
        const lowest = before[4]?.sku ?? '';
        const batch = JSON.stringify(
            ['a', 'b', 'b'].map((session, index) => ({
                id: `c${String(index)}`,
                kind: 'click',
                at: index + 1,
                sku: lowest,
                session,
                phrase: 'jacket',
                position: 5,
            }))
        );
        expect((await worker.handle(ask('https://example.test', '/events', batch)))?.status).toBe(
            204
        );
        expect((await fetch(ask(nodeBase, '/events', batch))).status).toBe(204);

        // The next visit: the worker refreshes as a page loads, the server on a request with no version.
        await worker.refresh();
        const fromWorker = await rankedOf(
            await worker.handle(ask('https://example.test', '/graphql', query))
        );
        const fromNode = await rankedOf(await fetch(ask(nodeBase, '/graphql', query)));
        expect(fromWorker).not.toEqual(before);
        expect(fromNode).toEqual(fromWorker);
    });

    it.each([
        { asked: 'a query', path: `/graphql?op=${String(Object.keys(PERSISTED_OPERATIONS)[0])}` },
        { asked: 'the rules', path: '/rules' },
    ])('give $asked one answer when the store cannot start', async ({ path }) => {
        const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        try {
            const answers = {
                worker: await brokenWorker.handle(new Request(`https://example.test${path}`)),
                node: await fetch(`${brokenBase}${path}`),
            };
            for (const [host, answer] of Object.entries(answers)) {
                const requestId = answer?.headers.get('x-request-id');
                const body: unknown = await answer?.json();
                expect(requestId, host).toBeTruthy();
                expect(
                    {
                        status: answer?.status,
                        type: answer?.headers.get('content-type'),
                        kept: answer?.headers.get('cache-control'),
                        wait: answer?.headers.get('retry-after'),
                        body,
                    },
                    host
                ).toEqual({
                    status: 503,
                    type: 'application/json; charset=utf-8',
                    kept: 'no-store',
                    wait: '5',
                    body: {
                        errors: [
                            {
                                message: 'the store is not ready',
                                extensions: { code: 'NOT_READY', requestId },
                            },
                        ],
                    },
                });
                // The reason stays in the host's log, under the id the answer gives.
                expect(logged, host).toHaveBeenCalledWith(
                    `request ${String(requestId)} found no store`,
                    expect.any(Error)
                );
            }
        } finally {
            logged.mockRestore();
        }
    });
});
