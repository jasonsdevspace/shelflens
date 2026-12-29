// @vitest-environment node
import {
    createMemoryEventStore,
    createMemoryRuleStore,
    createStore,
    errorBody,
    GPC_HEADER,
    GROUP_HEADER,
    INTERNAL_MESSAGE,
    PERSISTED_OPERATIONS,
    VERSION_HEADER,
} from '@shelflens/api';
import { generateCatalog, packCatalog } from '@shelflens/catalog';
import { describe, expect, it, vi } from 'vitest';

import { at, listAt, textAt } from '../test/answer.js';
import { serving } from '../test/serving.js';
import { type AnswerStore, createWorkerApi } from './handle.js';

const catalog = generateCatalog({ seed: 42, products: 200 });
const version = createStore({ catalog }).version;

const servingCatalog = () => serving(catalog);

const STORE = Object.keys(PERSISTED_OPERATIONS).find((hash) =>
    PERSISTED_OPERATIONS[hash]?.startsWith('query Store')
);
if (!STORE) throw new Error('expected the Store operation to be persisted');

const BASE = '/shelflens/';

const persisted = (
    params: Record<string, string>,
    headers: Record<string, string> = {},
    path = `${BASE}graphql`
) =>
    new Request(`https://example.test${path}?${new URLSearchParams(params)}`, {
        method: 'GET',
        headers,
    });

const posted = (body: unknown) =>
    new Request('https://example.test/shelflens/graphql', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: typeof body === 'string' ? body : JSON.stringify(body),
    });

describe('the API inside the worker', () => {
    it('answers a persisted operation from the catalog it fetched, once', async () => {
        const fetchImpl = servingCatalog();
        const api = createWorkerApi({
            catalogUrl: 'https://example.test/shelflens/catalog.json',
            base: BASE,
            fetch: fetchImpl,
        });

        const first = await api.handle(persisted({ op: STORE }));
        const second = await api.handle(persisted({ op: STORE }, { [GROUP_HEADER]: 'member' }));

        expect(await first?.json()).toMatchObject({
            data: { store: { name: 'ShelfLens', version } },
        });
        expect(first?.headers.get(VERSION_HEADER)).toBe(version);
        expect(await second?.json()).toMatchObject({
            data: { store: { viewer: { group: 'MEMBER' } } },
        });
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(fetchImpl.mock.calls[0]?.[0]).toBe('https://example.test/shelflens/catalog.json');
    });

    it('says what the browser may cache: an answer for the version it asked for', async () => {
        const api = createWorkerApi({
            catalogUrl: 'catalog.json',
            base: BASE,
            fetch: servingCatalog(),
        });
        const current = await api.handle(persisted({ op: STORE, v: version }));
        expect(current?.headers.get('cache-control')).toBe('public, max-age=300');
        expect(current?.headers.get('vary')).toBe(GROUP_HEADER);
        const unversioned = await api.handle(persisted({ op: STORE }));
        expect(unversioned?.headers.get('cache-control')).toBe('no-store');
        const stale = await api.handle(persisted({ op: STORE, v: 'older' }));
        expect(stale?.headers.get('cache-control')).toBe('no-store');
        expect(stale?.headers.get(VERSION_HEADER)).toBe(version);
    });

    it('accepts only the operations it knows, by name', async () => {
        const api = createWorkerApi({
            catalogUrl: 'catalog.json',
            base: BASE,
            fetch: servingCatalog(),
        });
        const full = await api.handle(posted({ query: '{ store { name } }' }));
        expect(full?.status).toBe(400);
        expect(await full?.json()).toEqual({
            ...errorBody(400, 'this store accepts persisted operations only'),
        });
        expect((await api.handle(persisted({ op: 'unknown' })))?.status).toBe(404);
        expect((await api.handle(persisted({ op: 'constructor' })))?.status).toBe(404);
        expect((await api.handle(persisted({})))?.status).toBe(400);
    });

    it('can accept full queries where the host wants them', async () => {
        const api = createWorkerApi({
            catalogUrl: 'catalog.json',
            base: BASE,
            fetch: servingCatalog(),
            allowFullQueries: true,
        });
        const full = await api.handle(posted({ query: '{ store { name } }' }));
        expect(await full?.json()).toEqual({ data: { store: { name: 'ShelfLens' } } });
        expect((await api.handle(posted('{ not json')))?.status).toBe(400);
    });

    it('builds the store with the rules file beside the catalog, and reports a bad one', async () => {
        const jacket = catalog.products.find((p) => /jacket/i.test(p.name));
        if (!jacket) throw new Error('expected a jacket');
        const good = createWorkerApi({
            catalogUrl: 'catalog.json',
            rulesUrl: 'rules.json',
            base: BASE,
            fetch: serving(catalog, {
                rules: [{ id: 'top', when: { queries: ['jacket'] }, pin: [jacket.sku] }],
            }),
            allowFullQueries: true,
        });
        const answer = await good.handle(
            posted({
                query: '{ search(input: { phrase: "jacket" }) { items { product { sku } } merchandising { applied } } }',
            })
        );
        const body: unknown = await answer?.json();
        expect(textAt(body, 'data', 'search', 'items', 0, 'product', 'sku')).toBe(jacket.sku);
        expect(at(body, 'data', 'search', 'merchandising', 'applied')).toEqual(['top']);

        const bad = createWorkerApi({
            catalogUrl: 'catalog.json',
            rulesUrl: 'rules.json',
            base: BASE,
            fetch: serving(catalog, { rules: [{ id: 'top', pin: ['SL-NOPE'] }] }),
        });
        expect((await bad.handle(persisted({ op: STORE })))?.status).toBe(503);
    });

    it('leaves anything that is not an API request to the network', async () => {
        const api = createWorkerApi({
            catalogUrl: 'catalog.json',
            base: BASE,
            fetch: servingCatalog(),
        });
        expect(await api.handle(new Request('https://example.test/shelflens/'))).toBeUndefined();
        expect(await api.handle(persisted({ op: STORE }, {}, '/graphql'))).toBeUndefined();
        expect(
            await api.handle(new Request('https://example.test/shelflens/catalog.json'))
        ).toBeUndefined();
        expect(
            await api.handle(
                new Request('https://example.test/shelflens/graphql', { method: 'PUT' })
            )
        ).toBeUndefined();
    });

    it('reports a store that could not load, and tries again on the next request', async () => {
        const fetchImpl = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(new Response('gone', { status: 404 }))
            .mockResolvedValueOnce(
                new Response(JSON.stringify(packCatalog(catalog)), {
                    status: 200,
                    headers: { 'content-type': 'application/json' },
                })
            );
        const api = createWorkerApi({ catalogUrl: 'catalog.json', base: BASE, fetch: fetchImpl });
        const failed = await api.handle(persisted({ op: STORE }));
        expect(failed?.status).toBe(503);
        const recovered = await api.handle(persisted({ op: STORE }));
        expect(recovered?.status).toBe(200);
        expect(fetchImpl).toHaveBeenCalledTimes(2);
    });
});

/**
 * A store of answers that matches as the Cache API does: a GET, by the URL,
 * then by each request header the kept answer names in its `vary`. It
 * refuses to keep an answer that varies on everything, and deletes only the
 * answers the request it is given would match. Nothing about the viewer is
 * built into it, so an answer the worker keeps without varying on the
 * viewer is served to every viewer, as a browser would serve it.
 */
const createAnswerStore = () => {
    const kept: { request: Request; response: Response }[] = [];
    const varies = (keptRequest: Request, response: Response, request: Request): boolean => {
        const names = (response.headers.get('vary') ?? '')
            .split(',')
            .map((name) => name.trim().toLowerCase())
            .filter((name) => name !== '');
        if (names.includes('*')) return true;
        return names.some((name) => keptRequest.headers.get(name) !== request.headers.get(name));
    };
    const matching = (entry: (typeof kept)[number], request: Request) =>
        request.method === 'GET' &&
        entry.request.url === request.url &&
        !varies(entry.request, entry.response, request);
    const find = (request: Request) => kept.findIndex((entry) => matching(entry, request));
    let matched = 0;
    const store: AnswerStore = {
        match: (request) => {
            const found = kept[find(request)];
            if (found) matched += 1;
            return Promise.resolve(found?.response.clone());
        },
        put: (request, response) => {
            const vary = (response.headers.get('vary') ?? '').split(',');
            if (vary.some((name) => name.trim() === '*')) {
                return Promise.reject(new TypeError('an answer that varies on everything'));
            }
            const at = find(request);
            if (at === -1) kept.push({ request, response });
            else kept[at] = { request, response };
            return Promise.resolve();
        },
        keys: () => Promise.resolve(kept.map((entry) => entry.request)),
        delete: (request) => {
            const before = kept.length;
            kept.splice(0, kept.length, ...kept.filter((entry) => !matching(entry, request)));
            return Promise.resolve(kept.length < before);
        },
    };
    return {
        store,
        size: () => kept.length,
        has: (url: string) => kept.some((entry) => entry.request.url === url),
        seed: (url: string, response: Response) =>
            kept.push({ request: new Request(url), response }),
        matches: () => matched,
    };
};

describe('the answers the worker keeps', () => {
    const withStore = (answers: AnswerStore) =>
        createWorkerApi({
            catalogUrl: 'catalog.json',
            base: BASE,
            fetch: servingCatalog(),
            answers: () => Promise.resolve(answers),
        });

    it('keeps an answer the headers allow, per viewer, and serves it next time', async () => {
        const { store, size, matches } = createAnswerStore();
        const api = withStore(store);
        const groupOf = async (response: Response | undefined) =>
            textAt(await response?.json(), 'data', 'store', 'viewer', 'group');
        const first = await api.handle(persisted({ op: STORE, v: version }));
        expect(first?.headers.get('cache-control')).toBe('public, max-age=300');
        expect(size()).toBe(1);
        const firstBody: unknown = await first?.clone().json();
        const again = await api.handle(persisted({ op: STORE, v: version }));
        expect(matches()).toBe(1);
        expect(await again?.clone().json()).toEqual(firstBody);
        expect(await groupOf(again)).toBe('GUEST');
        // The kept answer varies on the viewer, so a member is never served the guest's,
        // and a guest after the member is still served the guest's.
        const member = await api.handle(
            persisted({ op: STORE, v: version }, { [GROUP_HEADER]: 'member' })
        );
        expect(await groupOf(member)).toBe('MEMBER');
        expect(size()).toBe(2);
        expect(await groupOf(await api.handle(persisted({ op: STORE, v: version })))).toBe('GUEST');
        await api.handle(persisted({ op: STORE }));
        expect(size()).toBe(2);
    });

    it('still answers when the answer cannot be kept, as when the browser’s storage is full', async () => {
        const { store } = createAnswerStore();
        const full: AnswerStore = {
            ...store,
            put: () =>
                Promise.reject(new DOMException('the storage is full', 'QuotaExceededError')),
        };
        const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        try {
            const answer = await withStore(full).handle(persisted({ op: STORE, v: version }));
            expect(answer?.status).toBe(200);
            expect(logged).toHaveBeenCalledWith(
                'an answer could not be kept',
                expect.any(DOMException)
            );
        } finally {
            logged.mockRestore();
        }
    });

    it('serves a kept answer still within its age without building the store', async () => {
        const { store, seed } = createAnswerStore();
        const url = persisted({ op: STORE, v: version }).url;
        // A body the store would never make, so only the kept answer can be the one served.
        seed(
            url,
            new Response('{"data":{"kept":true}}', {
                headers: {
                    'cache-control': 'public, max-age=300',
                    date: new Date(Date.now() - 1000).toUTCString(),
                },
            })
        );
        const fetchImpl = servingCatalog();
        const api = createWorkerApi({
            catalogUrl: 'catalog.json',
            base: BASE,
            fetch: fetchImpl,
            answers: () => Promise.resolve(store),
        });
        const answer = await api.handle(persisted({ op: STORE, v: version }));
        expect(await answer?.json()).toEqual({ data: { kept: true } });
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('drops an answer past its age, and every answer for another version', async () => {
        const { store, has, seed } = createAnswerStore();
        const url = `https://example.test${BASE}graphql?${new URLSearchParams({ op: STORE, v: version })}`;
        const old = `https://example.test${BASE}graphql?${new URLSearchParams({ op: STORE, v: 'older' })}`;
        const stale = new Response('{"data":{"stale":true}}', {
            headers: {
                'cache-control': 'public, max-age=300',
                date: new Date(Date.now() - 301_000).toUTCString(),
            },
        });
        seed(url, stale);
        seed(old, stale.clone());

        const api = withStore(store);
        const startup = await api.warm();
        expect(startup.downloadMs).toBeGreaterThanOrEqual(0);
        expect(startup.openMs).toBeGreaterThan(0);
        expect(startup.buildMs).toBeGreaterThan(0);
        expect(has(old)).toBe(false);
        expect(has(url)).toBe(true);
        const fresh = await api.handle(persisted({ op: STORE, v: version }));
        expect(await fresh?.json()).not.toEqual({ data: { stale: true } });
    });
});

describe('events inside the worker', () => {
    const batch = (headers: Record<string, string> = {}) =>
        new Request('https://example.test/shelflens/events', {
            method: 'POST',
            headers,
            body: JSON.stringify([{ id: 'e1', kind: 'search', at: 1, phrase: 'jacket' }]),
        });

    it('answers a failure of its own with a 500 in the API’s shape, as the server does, never its reason', async () => {
        const broken = {
            ...createMemoryEventStore(),
            append: () => Promise.reject(new Error('the database is gone')),
        };
        const api = createWorkerApi({
            catalogUrl: 'catalog.json',
            base: BASE,
            fetch: servingCatalog(),
            events: broken,
        });
        const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        try {
            const answer = await api.handle(batch());
            expect(answer?.status).toBe(500);
            const body: unknown = await answer?.json();
            expect(textAt(body, 'errors', 0, 'message')).toBe(INTERNAL_MESSAGE);
            // The id in the answer is the one the console names, beside the path and the reason.
            expect(logged).toHaveBeenCalledWith(
                `request ${textAt(body, 'errors', 0, 'extensions', 'requestId')} to /shelflens/events failed`,
                expect.objectContaining({ message: 'the database is gone' })
            );
        } finally {
            logged.mockRestore();
        }
    });

    it('keeps a posted batch in the store it was given, and nothing under Global Privacy Control', async () => {
        const events = createMemoryEventStore();
        const api = createWorkerApi({
            catalogUrl: 'catalog.json',
            base: BASE,
            fetch: servingCatalog(),
            events,
        });
        const kept = await api.handle(batch());
        expect(kept?.status).toBe(204);
        const dropped = await api.handle(batch({ [GPC_HEADER]: '1' }));
        expect(dropped?.status).toBe(204);
        expect((await events.all()).map((event) => event.id)).toEqual(['e1']);
    });

    it('reads what it kept when asked what to show beside a product, and marks the answer volatile', async () => {
        const events = createMemoryEventStore();
        const api = createWorkerApi({
            catalogUrl: 'catalog.json',
            base: BASE,
            fetch: servingCatalog(),
            allowFullQueries: true,
            events,
        });
        const [a, b] = catalog.products.filter((p) => p.visibleTo.length === 2);
        if (!a || !b) throw new Error('expected two products');
        await events.append([{ id: 'v', kind: 'view', at: 1, sku: a.sku, session: 't' }]);
        const response = await api.handle(
            posted({
                query: `{ recommendations(sku: "${b.sku}", session: "t") { source items { sku } } }`,
            })
        );
        expect(response?.headers.get('cache-control')).toBe('no-store');
        const answer: unknown = await response?.json();
        expect(at(answer, 'extensions')).toEqual({ volatile: true });
        expect(textAt(answer, 'data', 'recommendations', 'source')).toBe('VIEWED_TOGETHER');
        expect(textAt(answer, 'data', 'recommendations', 'items', 0, 'sku')).toBe(a.sku);
    });

    it('refuses events when it has nowhere to keep them, and leaves other paths to the network', async () => {
        const api = createWorkerApi({
            catalogUrl: 'catalog.json',
            base: BASE,
            fetch: servingCatalog(),
        });
        expect((await api.handle(batch()))?.status).toBe(404);
        expect(
            await api.handle(new Request('https://example.test/shelflens/other'))
        ).toBeUndefined();
    });
});

describe('clicks in the worker', () => {
    const search = (phrase: string) =>
        posted({
            query: `{ search(input: { phrase: "${phrase}", pageSize: 3 }) {
                items { product { sku } explanation { popularity { clicks } } } } }`,
        });
    const skus = async (response: Response | undefined) =>
        listAt(await response?.json(), 'data', 'search', 'items').map((item) =>
            textAt(item, 'product', 'sku')
        );

    it('folds the clicks collected so far into ranking when the store is built, and again on a visit after new ones', async () => {
        const events = createMemoryEventStore();
        const api = createWorkerApi({
            catalogUrl: 'catalog.json',
            base: BASE,
            fetch: servingCatalog(),
            allowFullQueries: true,
            events,
        });
        const before = await skus(await api.handle(search('jacket')));
        const last = before[before.length - 1] ?? '';
        const first = await api.handle(search('jacket'));
        const plainVersion = first?.headers.get(VERSION_HEADER);

        await events.append([
            { id: 'c1', kind: 'click', at: 1, sku: last },
            { id: 'c2', kind: 'click', at: 2, sku: last },
        ]);
        // Nothing moves until a visit begins, so paging within this one stays stable.
        expect(await skus(await api.handle(search('jacket')))).toEqual(before);
        expect(await api.refresh()).toBe(true);
        const after = await api.handle(search('jacket'));
        expect(after?.headers.get(VERSION_HEADER)).not.toBe(plainVersion);
        const risen = await skus(after);
        expect(risen.indexOf(last)).toBeLessThan(before.indexOf(last));
        // The same clicks again are no reason to build again.
        expect(await api.refresh()).toBe(false);
    });
});

describe('rules in the worker', () => {
    const jacket = catalog.products.filter(
        (p) => /jacket/i.test(p.name) && p.visibleTo.length === 2
    );
    const SELECTION = `total merchandising { applied } items { product { sku } explanation { rules { ruleId action } } }`;
    const search = () =>
        posted({ query: `{ search(input: { phrase: "jacket", pageSize: 5 }) { ${SELECTION} } }` });
    const preview = (rules: unknown) =>
        posted({
            query: `query ($rules: [RuleInput!]!) { preview(input: { phrase: "jacket", pageSize: 5 }, rules: $rules) { ${SELECTION} } }`,
            variables: { rules },
        });
    const rulesRequest = (method: string, body?: unknown) =>
        new Request('https://example.test/shelflens/rules', {
            method,
            ...(body !== undefined && { body: JSON.stringify(body) }),
        });
    // A body reads once, so each answer is read and kept, then walked by the readers.
    const body = async (response: Response | undefined): Promise<unknown> => await response?.json();
    const applied = async (response: Response | undefined) =>
        at(await body(response), 'data', 'search', 'merchandising', 'applied');

    const worker = (rules = createMemoryRuleStore()) =>
        createWorkerApi({
            catalogUrl: 'catalog.json',
            rulesUrl: 'rules.json',
            base: BASE,
            fetch: serving(catalog, {
                rules: [{ id: 'shipped', when: { queries: ['jacket'] }, pin: [jacket[0]?.sku] }],
            }),
            allowFullQueries: true,
            rules,
        });

    it('builds one store at a time, so a refresh racing a save cannot undo it', async () => {
        const events = createMemoryEventStore();
        const api = createWorkerApi({
            catalogUrl: 'catalog.json',
            rulesUrl: 'rules.json',
            base: BASE,
            fetch: serving(catalog, { rules: [] }),
            allowFullQueries: true,
            rules: createMemoryRuleStore(),
            events,
        });
        await api.warm();
        await events.append([
            { id: 'c', kind: 'click', at: 1, sku: jacket[1]?.sku ?? '', session: 's', position: 1 },
        ]);
        const third = jacket[2];
        if (!third) throw new Error('expected three jackets');
        const draft = [{ id: 'mine', when: { queries: ['jacket'] }, pin: [third.sku] }];
        // The refresh starts first and reads the rules as they are, then the save lands.
        const [refreshed, saved] = await Promise.all([
            api.refresh(),
            api.handle(rulesRequest('POST', { rules: draft })),
        ]);
        expect(refreshed).toBe(true);
        expect(saved?.status).toBe(204);
        const after = await api.handle(search());
        expect(after?.headers.get(VERSION_HEADER)).toBe(saved?.headers.get(VERSION_HEADER));
        expect(await applied(after)).toEqual(['mine']);
    });

    it('serves the shipped rules until a set is saved, and then that set as a new version', async () => {
        const api = worker();
        const before = await api.handle(search());
        const shippedVersion = before?.headers.get(VERSION_HEADER);
        const beforeBody = await body(before);
        expect(at(beforeBody, 'data', 'search', 'merchandising', 'applied')).toEqual(['shipped']);
        expect(at(await body(await api.handle(rulesRequest('GET'))), 'edited')).toBe(false);

        const third = jacket[2];
        if (!third) throw new Error('expected three jackets');
        const draft = [{ id: 'mine', when: { queries: ['jacket'] }, pin: [third.sku] }];
        const previewed = await api.handle(preview(draft));
        expect(previewed?.headers.get('cache-control')).toBe('no-store');
        const previewBody = await body(previewed);

        const saved = await api.handle(rulesRequest('POST', { rules: draft }));
        expect(saved?.status).toBe(204);
        expect(saved?.headers.get(VERSION_HEADER)).not.toBe(shippedVersion);

        const after = await api.handle(search());
        expect(after?.headers.get(VERSION_HEADER)).toBe(saved?.headers.get(VERSION_HEADER));
        // The done line: what the preview showed is what the search returns once saved.
        const afterBody = await body(after);
        expect(at(afterBody, 'data', 'search')).toEqual(at(previewBody, 'data', 'preview'));
        expect(textAt(afterBody, 'data', 'search', 'items', 0, 'product', 'sku')).toBe(
            jacket[2]?.sku
        );
        expect(at(await body(await api.handle(rulesRequest('GET'))), 'edited')).toBe(true);
        expect(
            at(
                await body(await api.handle(posted({ query: '{ store { rulesEdited } }' }))),
                'data',
                'store',
                'rulesEdited'
            )
        ).toBe(true);
    });

    it('refuses a set the engine refuses, keeps the set it had, and resets to the shipped file', async () => {
        const api = worker();
        const refused = await api.handle(
            rulesRequest('POST', {
                rules: [{ id: 'ghost', when: { queries: ['jacket'] }, pin: ['SL-99999'] }],
            })
        );
        expect(refused?.status).toBe(400);
        expect(textAt(await body(refused), 'errors', 0, 'message')).toContain('SL-99999');
        expect(await applied(await api.handle(search()))).toEqual(['shipped']);

        await api.handle(
            rulesRequest('POST', {
                rules: [{ id: 'mine', when: { queries: ['jacket'] }, hide: [jacket[0]?.sku] }],
            })
        );
        expect(await applied(await api.handle(search()))).toEqual(['mine']);
        const reset = await api.handle(rulesRequest('DELETE'));
        expect(reset?.status).toBe(204);
        expect(await applied(await api.handle(search()))).toEqual(['shipped']);
        expect(at(await body(await api.handle(rulesRequest('GET'))), 'edited')).toBe(false);
    });

    it('drops every answer kept under the old version when a set is saved', async () => {
        const { store: answers, size } = createAnswerStore();
        const api = createWorkerApi({
            catalogUrl: 'catalog.json',
            base: BASE,
            fetch: servingCatalog(),
            answers: () => Promise.resolve(answers),
            rules: createMemoryRuleStore(),
        });
        const first = await api.handle(persisted({ op: STORE }));
        const current = first?.headers.get(VERSION_HEADER) ?? '';
        await api.handle(persisted({ op: STORE, v: current }));
        await api.handle(persisted({ op: STORE, v: current }, { [GROUP_HEADER]: 'member' }));
        expect(size()).toBe(2);
        await api.handle(
            rulesRequest('POST', { rules: [{ id: 'mine', pin: [catalog.products[0]?.sku] }] })
        );
        // Every viewer's answer goes, not only the one a plain request would match.
        expect(size()).toBe(0);
    });
});
