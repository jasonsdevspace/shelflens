import type { Server } from 'node:http';

import {
    createMemoryEventStore,
    createMemoryRuleStore,
    createStoreHost,
    errorBody,
    type EventStore,
    GROUP_HEADER,
    INTERNAL_MESSAGE,
    isRecord,
    PERSISTED_OPERATIONS,
    VERSION_HEADER,
} from '@shelflens/api';
import { generateCatalog } from '@shelflens/catalog';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createRateLimit, createServer } from './server.js';

/** Starts a server on a free port, and the address to reach it at. */
const listening = async (started: Server): Promise<string> => {
    await new Promise<void>((resolve) => started.listen(0, '127.0.0.1', resolve));
    const address = started.address();
    if (address === null || typeof address === 'string') throw new Error('expected a port');
    return `http://127.0.0.1:${address.port}`;
};

/** Stops a server, once every connection it holds has closed, and fails if it was not running. */
const closed = (started: Server): Promise<void> =>
    new Promise((resolve, reject) => {
        started.close((error) => (error ? reject(error) : resolve()));
    });

const shared = generateCatalog({ seed: 42, products: 200 });
/** A store host over a small catalog with no rules, keeping events if given. */
const hostOf = (events?: EventStore) =>
    createStoreHost({
        source: () => Promise.resolve({ catalog: shared, rules: [] }),
        ...(events && { events }),
    });
const server = createServer({ host: hostOf(), rateLimitPerMinute: 5, allowFullQueries: true });
const events = createMemoryEventStore();
const demoHost = hostOf(events);
const demo = createServer({ host: demoHost });
/** A host given nowhere to keep events or rules. */
const bare = createServer({ host: hostOf(), allowFullQueries: true });
let base = '';
let demoBase = '';
let bareBase = '';

const STORE = Object.keys(PERSISTED_OPERATIONS).find((hash) =>
    PERSISTED_OPERATIONS[hash]?.startsWith('query Store')
);
if (!STORE) throw new Error('expected the Store operation to be persisted');

beforeAll(async () => {
    base = await listening(server);
    demoBase = await listening(demo);
    bareBase = await listening(bare);
});

afterAll(async () => {
    await closed(server);
    await closed(demo);
    await closed(bare);
});

const post = (body: unknown, headers: Record<string, string> = {}) =>
    fetch(`${base}/graphql`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: typeof body === 'string' ? body : JSON.stringify(body),
    });

describe('a failure inside an answer', () => {
    /** Asks a server whose catalog names no brand, and resolves with the answers and the log. */
    const askBroken = async (bodies: readonly unknown[]) => {
        const host = createStoreHost({
            // Slow to start, so requests that arrive together all wait for the one store.
            source: () =>
                new Promise((resolve) => {
                    setTimeout(resolve, 50, { catalog: { ...shared, brands: [] }, rules: [] });
                }),
        });
        const broken = createServer({ host, allowFullQueries: true });
        const at = await listening(broken);
        const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        try {
            const answers = await Promise.all(
                bodies.map(async (body) => {
                    // Named as a request mid-visit, so none of them builds the store again.
                    const response = await fetch(`${at}/graphql?v=any`, {
                        method: 'POST',
                        body: JSON.stringify(body),
                    });
                    const id = response.headers.get('x-request-id') ?? '';
                    return { status: response.status, id, text: await response.text() };
                })
            );
            const { api } = await host.current();
            const hits = 'cache' in api && isRecord(api.cache) ? api.cache['hits'] : undefined;
            return {
                answers,
                hits,
                logged: log.mock.calls.map((entry) => entry.map(String).join('\n')),
            };
        } finally {
            log.mockRestore();
            await closed(broken);
        }
    };
    const search = (rest: string) => ({
        query: `{ search(input: { phrase: "jacket" }) { ${rest} } }`,
    });

    it('is logged once for each request, under its id, with the field and without the query', async () => {
        const query = search('items { product { name brand { name } } }');
        const { answers, hits, logged } = await askBroken([query, query]);
        // The two shared one answer, which is why the reasons are kept beside it.
        expect(hits).toBe(1);
        expect(answers.map(({ status }) => status)).toEqual([200, 200]);
        expect(logged).toHaveLength(2);
        for (const { id, text } of answers) {
            expect(text).toContain(INTERNAL_MESSAGE);
            const entry = logged.find((line) => line.includes(id)) ?? '';
            expect(entry).toContain('search.items.0.product.brand');
            expect(entry).toContain('Error: ');
            expect(entry).not.toContain('jacket');
        }
    });

    it('is not logged where the mistake is the request’s own', async () => {
        const { answers, logged } = await askBroken([
            search('nothingOfTheKind'),
            { query: '{ search(input: { phrase: "jacket", pageSize: "many" }) { total } }' },
            { query: '{ search(input: { phrase: "jacket", facets: ["jacket"] }) { total } }' },
            // Allowed by the checks before any field runs, since the variable has a value to fall
            // back on, and refused as the field is asked for.
            {
                query: 'query($p: String = "x") { suggest(phrase: $p) { queries } }',
                variables: { p: null },
            },
        ]);
        for (const { text } of answers) {
            expect(text).toContain('errors');
            expect(text).not.toContain(INTERNAL_MESSAGE);
        }
        expect(logged).toEqual([]);
    });
});

describe('the API over HTTP', () => {
    it('answers a query, with a request id to quote', async () => {
        const response = await post({ query: '{ store { name viewer { group } } }' });
        expect(response.status).toBe(200);
        expect(response.headers.get('x-request-id')).toMatch(/[0-9a-f-]{36}/);
        expect(await response.json()).toEqual({
            data: { store: { name: 'ShelfLens', viewer: { group: 'GUEST' } } },
        });
    });

    it('tells a developer what a field is for, from the schema’s descriptions', async () => {
        const response = await fetch(`${bareBase}/graphql`, {
            method: 'POST',
            body: JSON.stringify({
                query: '{ __type(name: "Query") { fields { name description } } }',
            }),
        });
        const search = {
            name: 'search',
            description:
                'Search the catalog. An empty phrase browses, which is how a category page works.',
        };
        expect(await response.text()).toContain(JSON.stringify(search));
    });

    it('reads the customer group from its header', async () => {
        const response = await post(
            { query: '{ store { viewer { group } } }' },
            { [GROUP_HEADER]: 'member' }
        );
        expect(await response.json()).toEqual({ data: { store: { viewer: { group: 'MEMBER' } } } });
    });

    it('answers a persisted operation by GET, and says what may be cached', async () => {
        const { api } = await demoHost.current();
        const params = new URLSearchParams({ op: STORE, v: api.version });
        const versioned = await fetch(`${demoBase}/graphql?${params.toString()}`);
        expect(versioned.status).toBe(200);
        expect(await versioned.json()).toMatchObject({
            data: { store: { name: 'ShelfLens', version: api.version } },
        });
        expect(versioned.headers.get('cache-control')).toBe('public, max-age=300');
        expect(versioned.headers.get('vary')).toBe(GROUP_HEADER);
        expect(versioned.headers.get(VERSION_HEADER)).toBe(api.version);

        const unversioned = await fetch(`${demoBase}/graphql?op=${STORE}`);
        expect(unversioned.headers.get('cache-control')).toBe('no-store');
        expect((await fetch(`${demoBase}/graphql?op=unknown`)).status).toBe(404);
    });

    it('refuses full queries unless told to take them', async () => {
        const response = await fetch(`${demoBase}/graphql`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ query: '{ store { name } }' }),
        });
        expect(response.status).toBe(400);
        expect(await response.json()).toEqual(
            errorBody(400, 'this store accepts persisted operations only')
        );
    });

    it('answers only under its own path', async () => {
        expect((await fetch(`${demoBase}/elsewhere/graphql?op=${STORE}`)).status).toBe(404);
    });

    it('answers health past a client\u2019s allowance without spending any of it', async () => {
        const counted = createServer({ host: hostOf(), rateLimitPerMinute: 1 });
        const at = await listening(counted);
        try {
            for (let sent = 0; sent < 3; sent += 1) {
                const health = await fetch(`${at}/health`);
                expect(health.status).toBe(200);
                expect(await health.json()).toEqual({ status: 'ok' });
            }
            expect((await fetch(`${at}/graphql?op=${STORE}`)).status).toBe(200);
        } finally {
            await closed(counted);
        }
    });

    it('answers by its base, its clock and its age for a cacheable answer', async () => {
        const host = hostOf();
        const told = createServer({
            host,
            base: '/api/',
            now: () => new Date('2026-01-02T03:04:05Z'),
            maxAgeSeconds: 60,
        });
        const at = await listening(told);
        try {
            const { api } = await host.current();
            const params = new URLSearchParams({ op: STORE, v: api.version });
            const answer = await fetch(`${at}/api/graphql?${params.toString()}`);
            expect(answer.status).toBe(200);
            expect(answer.headers.get('date')).toBe('Fri, 02 Jan 2026 03:04:05 GMT');
            expect(answer.headers.get('cache-control')).toBe('public, max-age=60');
            expect((await fetch(`${at}/graphql?${params.toString()}`)).status).toBe(404);
        } finally {
            await closed(told);
        }
    });

    it('answers a store that throws with a 500 carrying the fixed message and the request id, never the reason', async () => {
        const host = hostOf();
        const throwing = createServer({
            host: {
                ...host,
                current: async () => {
                    const hosted = await host.current();
                    const run = () => Promise.reject(new Error('the secret reason'));
                    return { ...hosted, api: { ...hosted.api, run } };
                },
            },
        });
        const at = await listening(throwing);
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        try {
            const response = await fetch(`${at}/graphql?op=${STORE}`);
            expect(response.status).toBe(500);
            const requestId = response.headers.get('x-request-id') ?? '';
            expect(requestId).toMatch(/[0-9a-f-]{36}/);
            expect(await response.json()).toEqual(errorBody(500, INTERNAL_MESSAGE, { requestId }));
        } finally {
            quiet.mockRestore();
            await closed(throwing);
        }
    });

    it('rate limits a client past its allowance, in the usual error shape', async () => {
        // The guest has spent some of its five above, so a few more are allowed, then none.
        let refused: Response | undefined;
        for (let sent = 0; sent < 5 && !refused; sent += 1) {
            const response = await post({ query: '{ store { name } }' });
            if (response.status === 429) refused = response;
        }
        if (!refused) throw new Error('expected a request past the allowance to be refused');
        expect(refused.headers.get('retry-after')).toBe('60');
        expect(await refused.json()).toEqual(errorBody(429, 'too many requests'));
        // A member is another client, and still has its allowance.
        expect(
            (await post({ query: '{ store { name } }' }, { [GROUP_HEADER]: 'member' })).status
        ).toBe(200);
    });
});

describe('events over HTTP', () => {
    it('keeps a posted batch where the demo refuses every other post, and refuses the rest', async () => {
        const post = (body: string) =>
            fetch(`${demoBase}/events`, { method: 'POST', body, headers: {} });
        const kept = await post(JSON.stringify([{ id: 'e1', kind: 'view', at: 1, sku: 'SL-1' }]));
        expect(kept.status).toBe(204);
        expect(kept.headers.get('x-request-id')).toMatch(/[0-9a-f-]{36}/);
        expect((await events.all()).map((event) => event.id)).toEqual(['e1']);

        const refused = await post('not json');
        expect(refused.status).toBe(400);
        expect(await refused.json()).toEqual(errorBody(400, 'the batch is not JSON'));
        const got = await fetch(`${demoBase}/events`);
        expect(got.status).toBe(405);
        const nowhere = await fetch(`${bareBase}/events`, { method: 'POST', body: '[]' });
        expect(nowhere.status).toBe(404);
    });
});

describe('event beacons', () => {
    it('have an allowance of their own, apart from the searches', async () => {
        const counted = createServer({
            host: hostOf(createMemoryEventStore()),
            rateLimitPerMinute: 1,
        });
        const at = await listening(counted);
        const beacon = () =>
            fetch(`${at}/events`, {
                method: 'POST',
                body: JSON.stringify([{ id: 'b1', kind: 'view', at: 1, sku: 'SL-1' }]),
            });
        try {
            // Each side spends its one request, and neither spends the other's.
            const search = () => fetch(`${at}/graphql?op=${STORE}`);
            expect((await search()).status).toBe(200);
            expect((await beacon()).status).toBe(204);
            expect((await search()).status).toBe(429);
            expect((await beacon()).status).toBe(429);
        } finally {
            await closed(counted);
        }
    });

    it('are answered with a 500 carrying the fixed message and the request id when their store throws', async () => {
        const failing = createServer({
            host: hostOf({
                append: () => Promise.reject(new Error('the secret reason')),
                all: () => Promise.resolve([]),
            }),
        });
        const at = await listening(failing);
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        try {
            const response = await fetch(`${at}/events`, {
                method: 'POST',
                body: JSON.stringify([{ id: 'f1', kind: 'view', at: 1, sku: 'SL-1' }]),
            });
            expect(response.status).toBe(500);
            const requestId = response.headers.get('x-request-id') ?? '';
            expect(await response.json()).toEqual(errorBody(500, INTERNAL_MESSAGE, { requestId }));
        } finally {
            quiet.mockRestore();
            await closed(failing);
        }
    });
});

describe('a request the server cannot read', () => {
    it('answers a path that is no path with a 404 and keeps serving', async () => {
        expect((await fetch(`${base}//`)).status).toBe(404);
        expect((await fetch(`${base}/health`)).status).toBe(200);
    });

    it('answers a failure outside every store call with a 500 and keeps serving', async () => {
        const host = hostOf();
        const throwing = createServer({
            host: {
                ...host,
                get keepsRules(): boolean {
                    throw new Error('the secret reason');
                },
            },
        });
        const at = await listening(throwing);
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        try {
            const response = await fetch(`${at}/rules`, { method: 'POST', body: '{}' });
            expect(response.status).toBe(500);
            const requestId = response.headers.get('x-request-id') ?? '';
            expect(await response.json()).toEqual(errorBody(500, INTERNAL_MESSAGE, { requestId }));
            expect((await fetch(`${at}/health`)).status).toBe(200);
        } finally {
            quiet.mockRestore();
            await closed(throwing);
        }
    });
});

describe('a store that cannot start', () => {
    it('answers 503, since nothing in the request was wrong and asking again can succeed', async () => {
        const broken = createServer({
            host: createStoreHost({
                source: () => Promise.reject(new Error('no catalog')),
                rules: createMemoryRuleStore(),
            }),
        });
        const at = await listening(broken);
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        try {
            for (const path of [`graphql?op=${STORE}`, 'rules']) {
                const response = await fetch(`${at}/${path}`);
                expect(response.status, path).toBe(503);
                expect(response.headers.get('retry-after'), path).toBe('5');
                // The id the log holds, to quote, as a failure of ours carries it.
                const requestId = response.headers.get('x-request-id') ?? '';
                expect(await response.json(), path).toEqual({
                    errors: [
                        {
                            message: 'the store is not ready',
                            extensions: { code: 'NOT_READY', requestId },
                        },
                    ],
                });
            }
        } finally {
            quiet.mockRestore();
            await closed(broken);
        }
    });
});

describe('rules over HTTP', () => {
    const catalog = generateCatalog({ seed: 42, products: 200 });
    const jacket = catalog.products.find((p) => /jacket/i.test(p.name));
    if (!jacket) throw new Error('expected a jacket');
    const shipped = [{ id: 'shipped', when: { queries: ['jacket'] }, pin: [jacket.sku] }];
    const host = createServer({
        host: createStoreHost({
            source: () => Promise.resolve({ catalog, rules: shipped }),
            rules: createMemoryRuleStore(),
        }),
        rateLimitPerMinute: 6,
        allowFullQueries: true,
    });
    let hostBase = '';
    beforeAll(async () => {
        hostBase = await listening(host);
    });
    afterAll(async () => {
        await closed(host);
    });
    const rules = (method: string, body?: unknown) =>
        fetch(`${hostBase}/rules`, {
            method,
            ...(body !== undefined && { body: JSON.stringify(body) }),
        });
    const applied = async () => {
        const response = await fetch(`${hostBase}/graphql`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
                query: '{ search(input: { phrase: "jacket" }) { merchandising { applied } } }',
            }),
        });
        // The rules applied, or the whole answer when it is not a search's, so a failure shows it.
        const answer: unknown = await response.json();
        const data = isRecord(answer) ? answer['data'] : undefined;
        const search = isRecord(data) ? data['search'] : undefined;
        const merchandising = isRecord(search) ? search['merchandising'] : undefined;
        return isRecord(merchandising) ? merchandising['applied'] : answer;
    };

    it('serves the shipped set, replaces it under a new version, and rates the path', async () => {
        expect(await (await rules('GET')).json()).toEqual({ rules: shipped, edited: false });
        expect(await applied()).toEqual(['shipped']);
        const refused = await rules('POST', { rules: [{ id: 'ghost', pin: ['SL-99999'] }] });
        expect(refused.status).toBe(400);
        expect(await applied()).toEqual(['shipped']);
        const saved = await rules('POST', {
            rules: [{ id: 'mine', when: { queries: ['jacket'] }, pin: [jacket.sku] }],
        });
        expect(saved.status).toBe(204);
        expect(saved.headers.get(VERSION_HEADER)).toMatch(/\+rules\./);
        expect(await applied()).toEqual(['mine']);
        // The path has its own allowance of six: the searches above did not spend it, and
        // the three requests to it so far leave three more before the seventh is refused.
        for (let sent = 0; sent < 3; sent += 1) expect((await rules('GET')).status).toBe(200);
        const limited = await rules('GET');
        expect(limited.status).toBe(429);
        expect(await limited.json()).toEqual(errorBody(429, 'too many requests'));
    });

    it('folds the clicks posted since in when a visit begins, and not mid-visit', async () => {
        const folding = createMemoryEventStore();
        const visited = createServer({
            host: createStoreHost({
                source: () => Promise.resolve({ catalog, rules: shipped }),
                events: folding,
            }),
        });
        const at = await listening(visited);
        const versionOf = async (query: string) =>
            (await fetch(`${at}/graphql?op=${STORE}${query}`)).headers.get(VERSION_HEADER) ?? '';
        try {
            const first = await versionOf('');
            const click = (id: string, session: string) => ({
                id,
                kind: 'click',
                at: 1,
                sku: jacket.sku,
                session,
                phrase: 'jacket',
                position: 3,
            });
            const posted = await fetch(`${at}/events`, {
                method: 'POST',
                body: JSON.stringify([click('c1', 'a'), click('c2', 'b')]),
            });
            expect(posted.status).toBe(204);
            // A page mid-visit names the version it has, and keeps it.
            expect(await versionOf(`&v=${encodeURIComponent(first)}`)).toBe(first);
            // The next visit starts without one, and gets the clicks.
            const next = await versionOf('');
            expect(next).not.toBe(first);
            expect(next).toMatch(/\+clicks\./);
        } finally {
            await closed(visited);
        }
    });

    it('is refused where the host keeps no rules, before any allowance is spent', async () => {
        const ruleless = createServer({ host: hostOf(), rateLimitPerMinute: 2 });
        const at = await listening(ruleless);
        try {
            // Past the allowance of two, which a rules path that counted would have spent.
            for (let sent = 0; sent < 4; sent += 1) {
                expect((await fetch(`${at}/rules`)).status).toBe(404);
            }
        } finally {
            await closed(ruleless);
        }
    });
});

describe('a page on another origin', () => {
    const open = createServer({
        host: hostOf(createMemoryEventStore()),
        origins: { allowed: ['https://host.example'] },
    });
    const wide = createServer({
        host: hostOf(createMemoryEventStore()),
        origins: { allowed: ['https://host.example'], paths: ['graphql', 'events'] },
    });
    let openBase = '';
    let wideBase = '';
    beforeAll(async () => {
        openBase = await listening(open);
        wideBase = await listening(wide);
    });
    afterAll(async () => {
        await closed(open);
        await closed(wide);
    });
    const from = (origin: string) => ({ origin });

    it('answers the preflight and the request for an origin the host named, allowing the group header and varying on it', async () => {
        const preflight = await fetch(`${openBase}/graphql?op=${STORE}`, {
            method: 'OPTIONS',
            headers: {
                ...from('https://host.example'),
                'access-control-request-method': 'GET',
                'access-control-request-headers': GROUP_HEADER,
            },
        });
        expect(preflight.status).toBe(204);
        expect(preflight.headers.get('access-control-allow-origin')).toBe('https://host.example');
        expect(preflight.headers.get('access-control-allow-headers')).toContain(GROUP_HEADER);
        expect(preflight.headers.get('vary')).toBe('origin');
        const answer = await fetch(`${openBase}/graphql?op=${STORE}`, {
            headers: { ...from('https://host.example'), [GROUP_HEADER]: 'member' },
        });
        expect(answer.status).toBe(200);
        expect(answer.headers.get('access-control-allow-origin')).toBe('https://host.example');
        expect(answer.headers.get('vary')?.split(', ')).toEqual(
            expect.arrayContaining(['origin', GROUP_HEADER])
        );
    });

    it('refuses an origin the host did not name, and says so rather than answering unreadably', async () => {
        const refused = await fetch(`${openBase}/graphql?op=${STORE}`, {
            headers: from('https://elsewhere.example'),
        });
        expect(refused.status).toBe(403);
        expect(refused.headers.get('access-control-allow-origin')).toBeNull();
        expect(await refused.json()).toEqual(errorBody(403, 'this origin may not use the store'));
        // A host that names no origins at all refuses every other origin.
        expect(
            (await fetch(`${base}/graphql?op=${STORE}`, { headers: from('https://host.example') }))
                .status
        ).toBe(403);
    });

    it('keeps the events and rules paths to the origins named for them', async () => {
        const batch = JSON.stringify({ events: [] });
        const refused = await fetch(`${openBase}/events`, {
            method: 'POST',
            headers: { ...from('https://host.example'), 'content-type': 'application/json' },
            body: batch,
        });
        expect(refused.status).toBe(403);
        const taken = await fetch(`${wideBase}/events`, {
            method: 'POST',
            headers: { ...from('https://host.example'), 'content-type': 'application/json' },
            body: batch,
        });
        expect(taken.status).not.toBe(403);
        expect(taken.headers.get('access-control-allow-origin')).toBe('https://host.example');
        expect(
            (await fetch(`${wideBase}/rules`, { headers: from('https://host.example') })).status
        ).toBe(403);
    });

    it('treats a request that names the server\u2019s own origin as the store\u2019s own page', async () => {
        const own = await fetch(`${openBase}/graphql?op=${STORE}`, { headers: from(openBase) });
        expect(own.status).toBe(200);
        expect(own.headers.get('access-control-allow-origin')).toBeNull();
        // The same host under another scheme is another origin.
        const other = await fetch(`${openBase}/graphql?op=${STORE}`, {
            headers: from(openBase.replace('http://', 'https://')),
        });
        expect(other.status).toBe(403);
    });

    it('takes the store\u2019s own origin from the host when a proxy rewrites the host', async () => {
        const fronted = createServer({
            host: hostOf(),
            origins: { allowed: [], own: 'https://shop.example' },
        });
        const frontedBase = await listening(fronted);
        try {
            const own = await fetch(`${frontedBase}/graphql?op=${STORE}`, {
                headers: from('https://shop.example'),
            });
            expect(own.status).toBe(200);
            expect(own.headers.get('access-control-allow-origin')).toBeNull();
        } finally {
            await closed(fronted);
        }
    });

    it('lets a page on another origin read the store version and the request id, and tells it the methods the path takes', async () => {
        const answer = await fetch(`${openBase}/graphql?op=${STORE}`, {
            headers: from('https://host.example'),
        });
        const exposed = answer.headers.get('access-control-expose-headers')?.split(', ');
        expect(exposed).toEqual(expect.arrayContaining([VERSION_HEADER, 'x-request-id']));
        const preflight = await fetch(`${wideBase}/events`, {
            method: 'OPTIONS',
            headers: { ...from('https://host.example'), 'access-control-request-method': 'POST' },
        });
        expect(preflight.headers.get('access-control-allow-methods')).toBe('POST');
    });
});

describe('what every answer carries', () => {
    it('says a JSON body is only JSON, loads nothing, and keeps no refusal', async () => {
        const answered = await fetch(`${demoBase}/graphql?op=${STORE}`);
        expect(answered.headers.get('x-content-type-options')).toBe('nosniff');
        expect(answered.headers.get('content-security-policy')).toBe(
            "default-src 'none'; frame-ancestors 'none'"
        );
        const missing = await fetch(`${demoBase}/elsewhere`);
        expect(missing.status).toBe(404);
        expect(missing.headers.get('cache-control')).toBe('no-store');
        expect(missing.headers.get('x-content-type-options')).toBe('nosniff');
        // An answer with no body carries them too.
        const kept = await fetch(`${demoBase}/events`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify([
                { id: 'h1', kind: 'view', at: 1, sku: 'SL-00001', session: 't' },
            ]),
        });
        expect(kept.status).toBe(204);
        expect(kept.headers.get('x-content-type-options')).toBe('nosniff');
        expect(kept.headers.get('content-security-policy')).toContain("default-src 'none'");
    });

    it('reads a body exactly at the limit and refuses one byte past it with a 413 that closes the connection', async () => {
        const prefix = '{ store { name } } # ';
        const padding = 16 * 1024 - JSON.stringify({ query: prefix }).length;
        const sized = (extra: number) =>
            fetch(`${bareBase}/graphql`, {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ query: `${prefix}${'x'.repeat(padding + extra)}` }),
            });
        const read = await sized(0);
        expect(read.status).toBe(200);
        expect(await read.json()).toEqual({ data: { store: { name: 'ShelfLens' } } });
        const refused = await sized(1);
        expect(refused.status).toBe(413);
        expect(refused.headers.get('connection')).toBe('close');
        expect(await refused.json()).toEqual(errorBody(413, 'the request body is too large'));
    });

    it('answers a body past the limit with a 413 the client can read, however large', async () => {
        const response = await fetch(`${demoBase}/graphql`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            // Far past what the connection's buffers hold, so the rest has to be read and dropped.
            body: JSON.stringify({ query: `{ store { name } } # ${'x'.repeat(768 * 1024)}` }),
        });
        expect(response.status).toBe(413);
        expect(await response.json()).toEqual(errorBody(413, 'the request body is too large'));
    });
});

describe('behind a proxy', () => {
    const listen = async (trustProxy: boolean) => {
        const server = createServer({
            host: hostOf(),
            rateLimitPerMinute: 1,
            trustProxy,
            origins: { allowed: [] },
        });
        return { base: await listening(server), close: () => closed(server) };
    };
    const asking = (base: string, client: string, headers: Record<string, string> = {}) =>
        fetch(`${base}/graphql?op=${STORE}`, {
            headers: { 'x-forwarded-for': client, ...headers },
        });

    it('counts the connection, not a forwarded address anyone could send, unless told a proxy sets it', async () => {
        const open = await listen(false);
        try {
            expect((await asking(open.base, '10.0.0.1')).status).toBe(200);
            // Another forwarded address is the same connection, so it is the same client.
            expect((await asking(open.base, '10.0.0.2')).status).toBe(429);
        } finally {
            await open.close();
        }
        const proxied = await listen(true);
        try {
            expect((await asking(proxied.base, '10.0.0.1')).status).toBe(200);
            expect((await asking(proxied.base, '10.0.0.2')).status).toBe(200);
            expect((await asking(proxied.base, '10.0.0.1')).status).toBe(429);
            // What a client puts before the proxy's own entry is not who it is, and a
            // port is not another client.
            expect((await asking(proxied.base, 'made-up, 10.0.0.2')).status).toBe(429);
            expect((await asking(proxied.base, '10.0.0.1:5678')).status).toBe(429);
        } finally {
            await proxied.close();
        }
    });

    it('reads its own scheme from a proxy only when told one sets it', async () => {
        const open = await listen(false);
        const host = new URL(open.base).host;
        try {
            // Claiming https over a plain connection does not make the page its own.
            const claimed = await asking(open.base, '10.0.0.3', {
                origin: `https://${host}`,
                'x-forwarded-proto': 'https',
            });
            expect(claimed.status).toBe(403);
        } finally {
            await open.close();
        }
        const proxied = await listen(true);
        const proxiedHost = new URL(proxied.base).host;
        try {
            const own = await asking(proxied.base, '10.0.0.4', {
                origin: `https://${proxiedHost}`,
                'x-forwarded-proto': 'https',
            });
            expect(own.status).toBe(200);
        } finally {
            await proxied.close();
        }
    });
});

describe('the rate limit', () => {
    it('forgets a client once its window has ended, so it keeps only the last minute', () => {
        let at = 0;
        const limit = createRateLimit(5, () => new Date(at));
        for (let client = 0; client < 100; client += 1) limit.allow(`client-${String(client)}`);
        expect(limit.tracked()).toBe(100);
        at = 61_000;
        limit.allow('later');
        expect(limit.tracked()).toBe(1);
    });
});
