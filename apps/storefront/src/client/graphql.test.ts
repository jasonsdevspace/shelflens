// @vitest-environment node
import { GROUP_HEADER, VERSION_HEADER } from '@shelflens/api';
import { describe, expect, it, vi } from 'vitest';

import {
    StoreDocument,
    SuggestDocument,
    type SuggestQuery,
    type SuggestQueryVariables,
    TypedDocumentString,
} from '../generated/operations.js';
import { createClient, createClientMemory, GraphQLClientError } from './graphql.js';

const answer = (body: unknown, version?: string, status = 200) =>
    new Response(JSON.stringify(body), {
        status,
        headers: {
            'content-type': 'application/json',
            ...(version !== undefined && { [VERSION_HEADER]: version }),
        },
    });

const respond = (body: unknown, version?: string, status = 200) =>
    vi.fn<typeof fetch>().mockImplementation(() => Promise.resolve(answer(body, version, status)));

const SUGGEST = { data: { suggest: { queries: [], products: [] } } };
const STORE = { data: { store: {} } };
const variables = { phrase: 'tr', limit: 5 };
const nameOf = (document: { __meta__?: Record<string, unknown> | undefined }) =>
    String(document.__meta__?.['hash']);

/** The URL a fetch was given, as text. */
const urlOf = (input: RequestInfo | URL | undefined): string => {
    if (typeof input === 'string') return input;
    if (input instanceof URL) return input.href;
    return input?.url ?? '';
};

describe('the client', () => {
    it('names a persisted operation in a GET, with the variables, the version and the viewer', async () => {
        const fetchImpl = respond(SUGGEST, 'v1');
        const client = createClient({ url: '/graphql', group: 'member', fetch: fetchImpl });

        const data = await client.query(SuggestDocument, variables);
        expect(data.suggest).toEqual({ queries: [], products: [] });
        expect(client.version).toBe('v1');

        await client.query(SuggestDocument, { phrase: 'tra', limit: 5 });
        const [first, second] = fetchImpl.mock.calls.map(([url, init]) => ({
            url: new URL(urlOf(url), 'http://local'),
            init,
        }));
        expect(first?.init?.method).toBe('GET');
        expect(first?.url.pathname).toBe('/graphql');
        expect(first?.url.searchParams.get('op')).toBe(nameOf(SuggestDocument));
        expect(first?.url.searchParams.get('variables')).toBe('{"phrase":"tr","limit":5}');
        expect(first?.url.searchParams.has('v')).toBe(false);
        expect(new Headers(first?.init?.headers).get(GROUP_HEADER)).toBe('member');
        expect(second?.url.searchParams.get('v')).toBe('v1');
    });

    it('leaves the variables out of the URL when there are none, and keeps a query the URL has', async () => {
        const fetchImpl = respond(STORE);
        await createClient({ url: '/graphql', fetch: fetchImpl }).query(StoreDocument, {});
        expect(urlOf(fetchImpl.mock.calls[0]?.[0])).toBe(`/graphql?op=${nameOf(StoreDocument)}`);
        await createClient({ url: '/graphql?trace=1', fetch: fetchImpl }).query(StoreDocument, {});
        expect(urlOf(fetchImpl.mock.calls[1]?.[0])).toBe(
            `/graphql?trace=1&op=${nameOf(StoreDocument)}`
        );
    });

    it('remembers an answer, and asks once for each question', async () => {
        const fetchImpl = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(answer(SUGGEST, 'v1'))
            .mockResolvedValueOnce(answer(STORE, 'v1'));
        const memory = createClientMemory();
        const client = createClient({ url: '/graphql', fetch: fetchImpl, memory });

        await client.query(SuggestDocument, variables);
        await client.query(SuggestDocument, variables);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(memory.answers.size).toBe(1);

        await client.query(StoreDocument, {});
        await client.query(StoreDocument, {});
        expect(fetchImpl).toHaveBeenCalledTimes(2);
        expect(memory.answers.size).toBe(2);
    });

    it('asks again under a new version, and answers from memory when an older one comes back', async () => {
        const fetchImpl = vi
            .fn<typeof fetch>()
            .mockResolvedValueOnce(answer(SUGGEST, 'v1'))
            .mockResolvedValueOnce(answer(STORE, 'v2'))
            .mockResolvedValueOnce(answer(SUGGEST, 'v2'))
            .mockResolvedValueOnce(answer(SUGGEST, 'v1'));
        const memory = createClientMemory();
        const client = createClient({ url: '/graphql', fetch: fetchImpl, memory });

        await client.query(SuggestDocument, variables);
        await client.query(StoreDocument, {});
        expect(client.version).toBe('v2');
        await client.query(SuggestDocument, variables);
        expect(fetchImpl).toHaveBeenCalledTimes(3);
        expect(urlOf(fetchImpl.mock.calls[2]?.[0])).toContain('v=v2');

        // An older instance answers a new question, and the client follows it back to version
        // one. What it remembered under each version is still there, so the question it first
        // asked under version one is answered from memory rather than asked again.
        await client.query(SuggestDocument, { ...variables, phrase: 'tra' });
        expect(client.version).toBe('v1');
        await client.query(SuggestDocument, variables);
        expect(fetchImpl).toHaveBeenCalledTimes(4);
        expect(memory.answers.size).toBe(4);
    });

    it('forgets an answer past its age', async () => {
        let clock = 0;
        const fetchImpl = respond(SUGGEST, 'v1');
        const client = createClient({
            url: '/graphql',
            fetch: fetchImpl,
            memory: createClientMemory({ maxAgeMs: 1000 }),
            now: () => clock,
        });
        await client.query(SuggestDocument, variables);
        clock = 999;
        await client.query(SuggestDocument, variables);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        clock = 1000;
        await client.query(SuggestDocument, variables);
        expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    it('remembers no more answers than its memory holds', async () => {
        const memory = createClientMemory({ size: 2 });
        const client = createClient({
            url: '/graphql',
            fetch: respond(SUGGEST, 'v1'),
            memory,
        });
        await client.query(SuggestDocument, { phrase: 'a', limit: 5 });
        await client.query(SuggestDocument, { phrase: 'b', limit: 5 });
        expect(memory.answers.size).toBe(2);
        await client.query(SuggestDocument, { phrase: 'c', limit: 5 });
        expect(memory.answers.size).toBe(2);
    });

    it('lets the least recently used answer go first when the memory is full', async () => {
        const fetchImpl = respond(SUGGEST, 'v1');
        const client = createClient({
            url: '/graphql',
            fetch: fetchImpl,
            memory: createClientMemory({ size: 2 }),
        });
        await client.query(SuggestDocument, { phrase: 'a', limit: 5 });
        await client.query(SuggestDocument, { phrase: 'b', limit: 5 });
        // Asking for the first again makes the second the least recently used.
        await client.query(SuggestDocument, { phrase: 'a', limit: 5 });
        await client.query(SuggestDocument, { phrase: 'c', limit: 5 });
        expect(fetchImpl).toHaveBeenCalledTimes(3);

        await client.query(SuggestDocument, { phrase: 'a', limit: 5 });
        expect(fetchImpl).toHaveBeenCalledTimes(3);
        await client.query(SuggestDocument, { phrase: 'b', limit: 5 });
        expect(fetchImpl).toHaveBeenCalledTimes(4);
    });

    it('forgets every answer and the version it saw when asked', async () => {
        const fetchImpl = respond(SUGGEST, 'v1');
        const memory = createClientMemory();
        const client = createClient({ url: '/graphql', fetch: fetchImpl, memory });
        await client.query(SuggestDocument, { phrase: 'a', limit: 5 });
        await client.query(StoreDocument, {});

        memory.forget();
        expect(memory.answers.size).toBe(0);
        expect(client.version).toBeUndefined();

        await client.query(StoreDocument, {});
        expect(fetchImpl).toHaveBeenCalledTimes(3);
        expect(
            new URL(urlOf(fetchImpl.mock.calls[2]?.[0]), 'http://local').searchParams.has('v')
        ).toBe(false);
    });

    it('shares a memory between viewers, keeping their answers apart', async () => {
        const fetchImpl = respond(SUGGEST, 'v1');
        const memory = createClientMemory();
        const guest = createClient({ url: '/graphql', fetch: fetchImpl, memory });
        const member = createClient({ url: '/graphql', group: 'member', fetch: fetchImpl, memory });
        await guest.query(SuggestDocument, variables);
        await member.query(SuggestDocument, variables);
        await guest.query(SuggestDocument, variables);
        expect(fetchImpl).toHaveBeenCalledTimes(2);
        expect(member.version).toBe('v1');
        expect(urlOf(fetchImpl.mock.calls[1]?.[0])).toContain('v=v1');
    });

    it('posts the text of a document that has no name', async () => {
        const fetchImpl = respond(SUGGEST);
        const client = createClient({ url: '/graphql', fetch: fetchImpl });
        const unnamed = new TypedDocumentString<SuggestQuery, SuggestQueryVariables>(
            '{ suggest(phrase: "tr") { queries } }'
        );
        await client.query(unnamed, variables);
        const [url, init] = fetchImpl.mock.calls[0] ?? [];
        expect(url).toBe('/graphql');
        expect(init?.method).toBe('POST');
        expect(JSON.parse(typeof init?.body === 'string' ? init.body : '')).toEqual({
            query: '{ suggest(phrase: "tr") { queries } }',
            variables,
        });
    });

    it('refuses a document with neither a name nor text, and sends nothing', async () => {
        const fetchImpl = respond(SUGGEST);
        const client = createClient({ url: '/graphql', fetch: fetchImpl });
        const empty = new TypedDocumentString<SuggestQuery, SuggestQueryVariables>('');
        await expect(client.query(empty, variables)).rejects.toThrow('neither a persisted name');
        expect(fetchImpl).not.toHaveBeenCalled();
    });

    it('remembers nothing of an answer that says it is volatile', async () => {
        const fetchImpl = respond({ ...SUGGEST, extensions: { volatile: true } }, '1');
        const memory = createClientMemory();
        const client = createClient({ url: '/graphql', fetch: fetchImpl, memory });
        await client.query(SuggestDocument, variables);
        await client.query(SuggestDocument, variables);
        expect(fetchImpl).toHaveBeenCalledTimes(2);
        expect(memory.answers.size).toBe(0);
    });

    it('throws the errors the API returned, and remembers nothing', async () => {
        const memory = createClientMemory();
        const client = createClient({
            url: '/graphql',
            memory,
            fetch: respond({
                errors: [{ message: 'too deep', extensions: { code: 'QUERY_TOO_DEEP' } }],
            }),
        });
        const failure = await client
            .query(SuggestDocument, variables)
            .catch((error: unknown) => error);
        if (!(failure instanceof GraphQLClientError))
            throw new Error("expected the client's error");
        expect(failure.message).toBe('too deep');
        expect(memory.answers.size).toBe(0);
    });

    it('fails on an error it cannot read, rather than taking the data beside it, and remembers nothing', async () => {
        const memory = createClientMemory();
        const client = createClient({
            url: '/graphql',
            memory,
            fetch: respond({ ...SUGGEST, errors: ['boom', { extensions: { code: 'X' } }] }),
        });
        const failure = await client
            .query(SuggestDocument, variables)
            .catch((error: unknown) => error);
        if (!(failure instanceof GraphQLClientError))
            throw new Error("expected the client's error");
        expect(failure.errors).toEqual([]);
        expect(memory.answers.size).toBe(0);
    });

    it('fails on an errors field that is not a list, rather than taking the data beside it', async () => {
        const memory = createClientMemory();
        const client = createClient({
            url: '/graphql',
            memory,
            fetch: respond({ ...SUGGEST, errors: 'boom' }),
        });
        const failure = await client
            .query(SuggestDocument, variables)
            .catch((error: unknown) => error);
        expect(failure).toBeInstanceOf(GraphQLClientError);
        expect(memory.answers.size).toBe(0);
    });

    it('takes the data beside a null errors field, which says there were none', async () => {
        const client = createClient({
            url: '/graphql',
            fetch: respond({ ...SUGGEST, errors: null }),
        });
        expect(await client.query(SuggestDocument, variables)).toEqual(SUGGEST.data);
    });

    it('throws on a response that is not an answer at all', async () => {
        const client = createClient({
            url: '/graphql',
            fetch: respond('bad gateway', undefined, 502),
        });
        await expect(client.query(SuggestDocument, variables)).rejects.toThrow('status 502');
    });

    it('tells of a query that failed, and not of one that answered or was abandoned', async () => {
        const onFailure = vi.fn();
        const asking = (fetchImpl: typeof fetch) =>
            createClient({ url: '/graphql', fetch: fetchImpl, onFailure });
        await asking(respond(SUGGEST, 'v1')).query(SuggestDocument, variables);
        const controller = new AbortController();
        controller.abort();
        const abandoned = asking(() => Promise.reject(new DOMException('', 'AbortError')));
        await expect(
            abandoned.query(SuggestDocument, variables, { signal: controller.signal })
        ).rejects.toThrow();
        expect(onFailure).not.toHaveBeenCalled();

        const refused = asking(respond({}, undefined, 404));
        await expect(refused.query(SuggestDocument, variables)).rejects.toThrow();
        expect(onFailure).toHaveBeenCalledOnce();
    });

    it('passes the signal through, so a request can be abandoned', async () => {
        const fetchImpl = respond(SUGGEST);
        const client = createClient({ url: '/graphql', fetch: fetchImpl });
        const controller = new AbortController();
        await client.query(SuggestDocument, variables, { signal: controller.signal });
        expect(fetchImpl.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
    });
});
