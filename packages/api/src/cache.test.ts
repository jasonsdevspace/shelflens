import { generateCatalog } from '@shelflens/catalog';
import { describe, expect, it } from 'vitest';

import { createResponseCache, withResponseCache } from './cache.js';
import { type CacheKey, cacheKey } from './cache-key.js';
import type { Viewer } from './context.js';
import { createStoreApi, type StoreResponse } from './execute.js';
import { isRecord } from './guards.js';
import { viewerFromHeader } from './http.js';
import { createStore } from './store.js';

/** When every request in this file arrives. */
const NOW = new Date('2026-11-01T12:00:00Z');

/*
 * The cache key, and the cache built on it.
 *
 * The first test is the one the milestone exists for: a cache keyed on the
 * request alone serves a member's price, and a members-only product, to a
 * guest. The project's key does not.
 */

const catalog = generateCatalog({ seed: 42, products: 500 });
const api = createStoreApi(createStore({ catalog }));
const guest = viewerFromHeader(undefined);
const member = viewerFromHeader('member');

const discounted = catalog.products.find((p) => p.price.member.min < p.price.guest.min);
const membersOnly = catalog.products.find((p) => p.visibleTo.length === 1);
if (!discounted || !membersOnly)
    throw new Error('expected a discounted and a members-only product');

const PRODUCT = `query Product($sku: ID!) { product(sku: $sku) { sku price { min { amount } } } }`;

interface ProductAnswer {
    readonly sku: string;
    readonly amount: number;
}

/** The product an answer holds, read field by field, or null when it holds none. */
const product = (response: StoreResponse): ProductAnswer | null => {
    if (response.errors) throw new Error(JSON.stringify(response.errors));
    const found = isRecord(response.data) ? response.data['product'] : undefined;
    if (found === null) return null;
    const price = isRecord(found) ? found['price'] : undefined;
    const min = isRecord(price) ? price['min'] : undefined;
    const amount = isRecord(min) ? min['amount'] : undefined;
    const sku = isRecord(found) ? found['sku'] : undefined;
    if (typeof sku !== 'string' || typeof amount !== 'number') {
        throw new Error(`expected a product or null in ${JSON.stringify(response.data)}`);
    }
    return { sku, amount };
};

const price = (response: StoreResponse): number => {
    const answer = product(response);
    if (!answer) throw new Error('expected a product');
    return answer.amount;
};

describe('the cache key', () => {
    it('leaks a member price and a hidden product to a guest when it forgets the viewer', async () => {
        const naive: CacheKey = ({ request }) =>
            `${request.query}${JSON.stringify(request.variables ?? {})}`;
        const leaky = createResponseCache(api, {}, naive);
        const safe = withResponseCache(api);

        const priced = { query: PRODUCT, variables: { sku: discounted.sku } };
        const memberPrice = price(await leaky.run(priced, member, NOW));
        expect(price(await leaky.run(priced, guest, NOW))).toBe(memberPrice);
        expect(price(await safe.run(priced, member, NOW))).toBe(memberPrice);
        expect(price(await safe.run(priced, guest, NOW))).toBeGreaterThan(memberPrice);

        const hidden = { query: PRODUCT, variables: { sku: membersOnly.sku } };
        // Which product leaked, so a key that answers a guest with another hidden one fails too.
        expect(product(await leaky.run(hidden, member, NOW))?.sku).toBe(membersOnly.sku);
        expect(product(await leaky.run(hidden, guest, NOW))?.sku).toBe(membersOnly.sku);
        expect(product(await safe.run(hidden, member, NOW))?.sku).toBe(membersOnly.sku);
        expect(product(await safe.run(hidden, guest, NOW))).toBeNull();
    });

    it('is one key for one request, however it is spelled', () => {
        const spaced = cacheKey({
            version: '1',
            viewer: guest,
            request: {
                query: '{\n  store {\n    name\n  }\n}',
                variables: { b: [1, 2], a: { y: 1, x: 2 }, skipped: undefined },
            },
        });
        const compact = cacheKey({
            version: '1',
            viewer: guest,
            request: { query: '{ store { name } }', variables: { a: { x: 2, y: 1 }, b: [1, 2] } },
        });
        expect(spaced).toBe(compact);
    });

    it('preserves meaningful whitespace inside GraphQL strings', () => {
        const request = (brand: string) => ({
            query: `{ search(input: { filters: [{ attribute: BRAND, match: { eq: "${brand}" } }] }) { total } }`,
        });
        expect(cacheKey({ version: '1', viewer: guest, request: request('Cobble Lane') })).not.toBe(
            cacheKey({ version: '1', viewer: guest, request: request('Cobble  Lane') })
        );
    });

    it('distinguishes an omitted operation name from an empty one', () => {
        const request = { query: '{ store { name } }' };
        expect(cacheKey({ version: '1', viewer: guest, request })).not.toBe(
            cacheKey({
                version: '1',
                viewer: guest,
                request: { ...request, operationName: '' },
            })
        );
    });

    it('lets an invalid query reach the API for its error response', async () => {
        const cached = withResponseCache(api);
        const unterminated = { query: '{ search(input: { phrase: "boot }' };
        await expect(cached.run(unterminated, guest, NOW)).resolves.toMatchObject({
            errors: [{ extensions: { code: 'GRAPHQL_PARSE_FAILED' } }],
        });
    });

    it('changes with the viewer, the version, the operation and the variables', () => {
        const request = { query: '{ store { name } }', variables: { a: 1 } };
        const base = cacheKey({ version: '1', viewer: guest, request });
        expect(cacheKey({ version: '1', viewer: member, request })).not.toBe(base);
        expect(cacheKey({ version: '2', viewer: guest, request })).not.toBe(base);
        expect(
            cacheKey({ version: '1', viewer: guest, request: { ...request, variables: { a: 2 } } })
        ).not.toBe(base);
        expect(
            cacheKey({
                version: '1',
                viewer: guest,
                request: { ...request, operationName: 'Other' },
            })
        ).not.toBe(base);
        expect(
            cacheKey({
                version: '1',
                viewer: guest,
                request: { ...request, variables: { b: [1, 2] } },
            })
        ).not.toBe(
            cacheKey({
                version: '1',
                viewer: guest,
                request: { ...request, variables: { b: [2, 1] } },
            })
        );
    });

    it('takes the whole viewer, so a field added later is in the key', () => {
        const request = { query: '{ store { name } }' };
        const richer: Viewer = Object.assign({ ...guest }, { tier: 'gold' });
        expect(cacheKey({ version: '1', viewer: richer, request })).not.toBe(
            cacheKey({ version: '1', viewer: guest, request })
        );
    });
});

describe('the store version', () => {
    const rule = { id: 'promo', when: { queries: ['jacket'] }, pin: [discounted.sku] };

    it('changes with the rules without being told, and holds when they are the same', () => {
        const plain = createStore({ catalog });
        const ruled = createStore({ catalog, rules: [rule] });
        const again = createStore({ catalog, rules: [{ ...rule }] });
        expect(ruled.version).not.toBe(plain.version);
        expect(again.version).toBe(ruled.version);
    });

    it('gives a different key for the same request', () => {
        const request = { query: '{ store { name } }' };
        const ruled = createStoreApi(createStore({ catalog, rules: [rule] }));
        expect(cacheKey({ version: ruled.version, viewer: guest, request })).not.toBe(
            cacheKey({ version: api.version, viewer: guest, request })
        );
    });
});

describe('the response cache', () => {
    const request = { query: '{ search(input: { phrase: "boot" }) { total } }' };
    const at = (ms: number) => new Date(ms);

    /** An API whose answers wait until the test releases them. */
    const delayed = () => {
        const settle: ((response: StoreResponse) => void)[] = [];
        const clocks: Date[] = [];
        const stub = {
            ...api,
            run: (_request: unknown, _viewer: unknown, now?: Date) =>
                new Promise<StoreResponse>((resolve) => {
                    if (now) clocks.push(now);
                    settle.push(resolve);
                }),
        };
        return { stub, settle, clocks };
    };

    it('answers the second identical request from memory', async () => {
        const cached = withResponseCache(api);
        const first = await cached.run(request, guest, NOW);
        const second = await cached.run(request, guest, NOW);
        expect(second).toEqual(first);
        expect(cached.cache).toMatchObject({ hits: 1, misses: 1, size: 1 });
        await cached.run(request, member, NOW);
        expect(cached.cache).toMatchObject({ hits: 1, misses: 2, size: 2 });
    });

    it('shares one run between identical requests in flight, however long it takes', async () => {
        const { stub, settle } = delayed();
        const cached = withResponseCache(stub, { maxAgeMs: 1 });
        const first = cached.run(request, guest, at(0));
        const second = cached.run(request, guest, at(5000));
        expect(settle).toHaveLength(1);
        settle[0]?.({ data: { ok: true } });
        expect(await second).toEqual(await first);
        expect(cached.cache).toMatchObject({ hits: 1, misses: 1, size: 1 });
    });

    it('ages an answer from when it arrived, by the clock it was answered at', async () => {
        const { stub, settle, clocks } = delayed();
        const cached = withResponseCache(stub, { maxAgeMs: 1000 });
        const first = cached.run(request, guest, at(0));
        settle[0]?.({ data: { ok: true } });
        await first;
        await cached.run(request, guest, at(999));
        void cached.run(request, guest, at(1000));
        expect(cached.cache).toMatchObject({ hits: 1, misses: 2 });
        expect(clocks.map((clock) => clock.getTime())).toEqual([0, 1000]);

        void withResponseCache(stub).run(request, guest, NOW);
        expect(clocks[2]?.getTime()).toBeGreaterThan(0);
    });

    it('forgets an answer after its age, and the oldest when full', async () => {
        const cached = withResponseCache(api, { maxEntries: 2, maxAgeMs: 1000 });
        await cached.run(request, guest, at(0));
        await cached.run(request, guest, at(999));
        await cached.run(request, guest, at(1000));
        expect(cached.cache).toMatchObject({ hits: 1, misses: 2 });

        const other = { query: '{ store { name } }' };
        await cached.run(other, guest, at(1000));
        await cached.run(request, guest, at(1000));
        expect(cached.cache.size).toBe(2);
        await cached.run(other, member, at(1000));
        expect(cached.cache.size).toBe(2);
        await cached.run(other, guest, at(1000));
        expect(cached.cache).toMatchObject({ misses: 5, size: 2 });
        cached.cache.clear();
        expect(cached.cache.size).toBe(0);
    });

    it('keeps no more than its size, dropping the oldest, and none larger than all of it', async () => {
        const answer = (size: number): StoreResponse => ({ data: { text: 'x'.repeat(size) } });
        let runs = 0;
        const sized = {
            ...api,
            run: ({ query }: { readonly query: string }) => {
                runs += 1;
                return Promise.resolve(answer(query === 'huge' ? 5000 : 900));
            },
        };
        const cached = withResponseCache(sized, { maxSize: 3000 });
        const ask = (query: string) => cached.run({ query }, guest, NOW);
        for (const query of ['a', 'b', 'c', 'd']) await ask(query);
        expect(cached.cache.size).toBe(3);
        await ask('d');
        expect(runs).toBe(4);
        await ask('a');
        expect(runs).toBe(5);

        // One too large to keep leaves the ones kept alone.
        await ask('huge');
        expect(cached.cache.size).toBe(3);
        await ask('a');
        expect(runs).toBe(6);
        // An answer let go gives its room back, so the cache fills to the same size again.
        for (const query of ['e', 'f', 'g']) await ask(query);
        expect(cached.cache.size).toBe(3);
        cached.cache.clear();
        for (const query of ['a', 'b', 'c', 'd']) await ask(query);
        expect(cached.cache.size).toBe(3);
    });

    it('lets kept answers go for their size, never one still on its way', async () => {
        const { stub, settle } = delayed();
        const cached = withResponseCache(stub, { maxSize: 100 });
        const large = { data: { text: 'x'.repeat(60) } };

        const slow = cached.run({ query: 'slow' }, guest, NOW);
        const first = cached.run({ query: 'first' }, guest, NOW);
        const second = cached.run({ query: 'second' }, guest, NOW);
        settle[1]?.(large);
        settle[2]?.(large);
        await Promise.all([first, second]);
        expect(cached.cache.size).toBe(2);
        // Asked again while the first ask is out, it waits for the same answer.
        const again = cached.run({ query: 'slow' }, guest, NOW);
        settle[0]?.({ data: { ok: true } });
        expect(await again).toBe(await slow);
        expect(cached.cache).toMatchObject({ hits: 1, misses: 3, size: 2 });
    });

    it('counts an answer as just used when it arrives, however long ago it was asked for', async () => {
        const { stub, settle } = delayed();
        const cached = withResponseCache(stub, { maxSize: 100 });
        const large = { data: { text: 'x'.repeat(60) } };
        const slow = cached.run({ query: 'slow' }, guest, NOW);
        const quick = cached.run({ query: 'quick' }, guest, NOW);
        settle[1]?.(large);
        await quick;
        settle[0]?.(large);
        await slow;
        await cached.run({ query: 'slow' }, guest, NOW);
        expect(cached.cache).toMatchObject({ hits: 1, misses: 2, size: 1 });
    });

    it('gives back the room of an expired answer as it is asked again', async () => {
        const { stub, settle } = delayed();
        const cached = withResponseCache(stub, { maxSize: 250, maxAgeMs: 1000 });
        const ask = async (query: string, ms: number) => {
            const asked = cached.run({ query }, guest, at(ms));
            settle.at(-1)?.({ data: { text: 'x'.repeat(60) } });
            await asked;
        };
        for (const ms of [0, 1000, 2000, 3000]) await ask('same', ms);
        for (const query of ['second', 'third']) await ask(query, 3000);
        expect(cached.cache.size).toBe(3);
    });

    it('keeps no failure where the size has no limit', async () => {
        const cached = withResponseCache(api, { maxSize: Infinity });
        await cached.run({ query: '{ nothing }' }, guest, NOW);
        expect(cached.cache.size).toBe(0);
    });

    it('keeps a recomputed expired answer as the most recently used', async () => {
        const cached = withResponseCache(api, { maxEntries: 2, maxAgeMs: 1000 });
        const second = { query: '{ store { name } }' };
        const third = { query: '{ categories { id } }' };

        await cached.run(request, guest, at(0));
        await cached.run(second, guest, at(0));
        await cached.run(request, guest, at(1000));
        await cached.run(third, guest, at(1000));
        await cached.run(request, guest, at(1000));

        expect(cached.cache).toMatchObject({ hits: 1, misses: 4, size: 2 });
    });

    it('does not let an evicted failure delete its replacement', async () => {
        const { stub, settle } = delayed();
        const cached = withResponseCache(stub, { maxEntries: 1 });
        const other = { query: '{ store { name } }' };

        const first = cached.run(request, guest, at(0));
        const evictor = cached.run(other, guest, at(0));
        const replacement = cached.run(request, guest, at(0));
        settle[0]?.({ errors: [{ message: 'old failure' }] });
        await first;
        settle[1]?.({ data: { other: true } });
        await evictor;
        settle[2]?.({ data: { ok: true } });
        await replacement;
        expect(await cached.run(request, guest, at(0))).toEqual({ data: { ok: true } });
        expect(cached.cache).toMatchObject({ hits: 1, misses: 3, size: 1 });
    });

    it('does not keep an answer that says it is volatile', async () => {
        const cached = withResponseCache(api);
        const sku = catalog.products[0]?.sku ?? '';
        const rail = { query: `{ recommendations(sku: "${sku}") { source } }` };
        const first = await cached.run(rail, guest, NOW);
        expect(first.extensions).toEqual({ volatile: true });
        await cached.run(rail, guest, NOW);
        expect(cached.cache).toMatchObject({ hits: 0, misses: 2, size: 0 });
    });

    it('does not keep a run that rejects, so the next ask runs again', async () => {
        let runs = 0;
        const flaky = {
            ...api,
            run: () => {
                runs += 1;
                return runs === 1
                    ? Promise.reject(new Error('down'))
                    : Promise.resolve<StoreResponse>({ data: { ok: true } });
            },
        };
        const cached = withResponseCache(flaky);
        await expect(cached.run(request, guest, NOW)).rejects.toThrow('down');
        expect(cached.cache.size).toBe(0);
        expect(await cached.run(request, guest, NOW)).toEqual({ data: { ok: true } });
        expect(cached.cache).toMatchObject({ hits: 0, misses: 2, size: 1 });
    });

    it('does not keep an answer with errors', async () => {
        const cached = withResponseCache(api);
        const broken = { query: '{ nothing }' };
        expect((await cached.run(broken, guest, NOW)).errors).toBeDefined();
        expect(cached.cache.size).toBe(0);
        await cached.run(broken, guest, NOW);
        expect(cached.cache.misses).toBe(2);
    });
});
