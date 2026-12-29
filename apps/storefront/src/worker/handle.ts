import {
    answerOf,
    createStoreHost,
    errorBody,
    type EventStore,
    type HostAnswer,
    type HostedStore,
    INTERNAL_MESSAGE,
    notReady,
    parseCatalogFile,
    parseRulesFile,
    PERSISTED_OPERATIONS,
    receiveEvents,
    resolveRequest,
    responseHeaders,
    type Route,
    routeOf,
    type RuleStore,
    type Startup,
    STORE_ROUTES,
    type StoreApi,
    VERSION_HEADER,
    withContentVersion,
} from '@shelflens/api';
import { type Catalog, type PackedCatalog, unpackCatalog } from '@shelflens/catalog';

import type { CatalogStore } from './catalog-db.js';

export interface WorkerApiOptions {
    /** Where the packed catalog is served from, for a store built from the file the site ships. */
    readonly catalogUrl?: string;
    /** Where a visitor's own catalog is kept, for a store built from that instead. */
    readonly catalogs?: CatalogStore;
    /** Where the merchandising rules JSON is served from, if the store has any. */
    readonly rulesUrl?: string;
    /** The path the site is served under, where `graphql` is answered. */
    readonly base?: string;
    readonly fetch?: typeof fetch;
    /**
     * Take full query text as well as the persisted operations. Refused unless
     * set, and the public demo never sets it.
     */
    readonly allowFullQueries?: boolean;
    /** The clock, read once for each answer, so a test can pin the time as the Node server's can. */
    readonly now?: () => Date;
    /** Where to keep answers across requests, such as a `Cache` from the Cache API. */
    readonly answers?: () => Promise<AnswerStore>;
    /** Where to keep the events the page sends. Without one, events are refused. */
    readonly events?: EventStore;
    /** Where to keep the rules a visitor saves. Without one, the rules path is refused. */
    readonly rules?: RuleStore;
    /**
     * Forgets the events collected so far. A visitor's store calls it when a
     * different catalog is loaded, since clicks on one catalog's products
     * would otherwise lift whatever shares their ids in the next.
     */
    readonly forgetEvents?: () => Promise<void>;
}

/** The part of the Cache API the worker uses. */
export interface AnswerStore {
    match(request: Request): Promise<Response | undefined>;
    put(request: Request, response: Response): Promise<void>;
    keys(): Promise<readonly Request[]>;
    delete(request: Request): Promise<boolean>;
}

/** How long the store took to start, with what the worker did to the catalog before the build. */
export interface WorkerStartup extends Startup {
    /** Opening the packed catalog once it is down, in milliseconds. Zero for a visitor's own. */
    readonly openMs: number;
}

/** What the worker tells the page once it is in charge of it. */
export interface StartedMessage extends WorkerStartup {
    readonly type: 'shelflens:started';
}

export interface WorkerApi {
    /** Build the store now rather than on the first request, and say how long it took. */
    warm(): Promise<WorkerStartup>;
    /** The response for an API request, or nothing for any other request. */
    handle(request: Request): Promise<Response | undefined>;
    /**
     * A page is loading. Build the store again if the clicks changed since
     * it was built, so the visit sees them. True when it was rebuilt.
     */
    refresh(): Promise<boolean>;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
    new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
    });

/** Whether a kept answer is still within the age its headers allow. */
const fresh = (response: Response, now: Date): boolean => {
    const maxAge = /max-age=(\d+)/.exec(response.headers.get('cache-control') ?? '')?.[1];
    const date = Date.parse(response.headers.get('date') ?? '');
    if (maxAge === undefined || Number.isNaN(date)) return false;
    return now.getTime() - date < Number(maxAge) * 1000;
};

const mayKeep = (response: Response): boolean =>
    (response.headers.get('cache-control') ?? '').startsWith('public');

/** A store asked to build before it has a catalog to build from. */
class NoCatalogError extends Error {
    constructor() {
        super('no catalog is loaded');
    }
}

/** A refusal or a failure, in the one error shape every host answers with. */
const refuse = (status: number, message: string, extensions?: Record<string, unknown>) =>
    json(status, errorBody(status, message, extensions));

/** An answer made in the API package, as the worker writes it. */
const write = ({ status, body, headers = {} }: HostAnswer): Response =>
    body === undefined ? new Response(null, { status, headers }) : json(status, body, headers);

/** A request as the API's receivers read it, from what a fetch event gives. */
const asHttp = async (request: Request) => ({
    method: request.method,
    body: request.method === 'GET' ? undefined : await request.text(),
    header: (name: string) => request.headers.get(name),
});

const noCatalog = () => refuse(404, 'no catalog is loaded, so there is nothing to search yet');

/** The answer when there is no store to ask: none loaded yet, or one that cannot start. */
const noStore = (error: unknown): Response =>
    error instanceof NoCatalogError ? noCatalog() : write(notReady(crypto.randomUUID(), error));

/** A file's JSON as it came, for the caller to check or to trust with its reason. */
const fetchJson = async (fetchImpl: typeof fetch, url: string, what: string): Promise<unknown> => {
    const response = await fetchImpl(url);
    if (!response.ok) throw new Error(`the ${what} came back with status ${response.status}`);
    return response.json();
};

/**
 * What a change answers when the worker refused it, since it would discard
 * the visitor's saved rules.
 */
const KEEPS_RULES = Symbol('keeps saved rules');

/**
 * The API as a `fetch` handler, which is all a service worker needs.
 *
 * The store is built the first time anything asks, from the catalog and the
 * rules the site ships beside it, and a rules file of the wrong shape, or one
 * that names what the store does not have, fails that build, so a mistake is reported rather than
 * shipped. A `GET` or `POST` to `graphql` under the base is answered here,
 * the storefront's own operations by name and full query text only when
 * allowed. Any other request is left to the network, as decision record 6
 * explains.
 *
 * Answers are cached twice: in memory on the project's one key (record 8),
 * and, when the worker is given a response store, by URL as a browser cache
 * would keep them, matched on the viewer header the answer varies on, since
 * an answer a worker makes up never enters the browser's own HTTP cache. A
 * new store version is a new URL, and the old URLs are dropped.
 *
 * Events on `events` are kept (record 9), and when a visit begins the store
 * is built again with their clicks in its ranking, as a new version, only if
 * they changed since (record 8). Rules saved on `rules` stand in for the
 * shipped file until reset, with the store built again before the save is
 * answered (record 10). Given a catalog store, the worker builds from a
 * visitor's own catalog, which `catalog` takes or removes, and until one is
 * loaded answers that there is nothing to search (record 13).
 */
export const createWorkerApi = ({
    catalogUrl,
    catalogs,
    rulesUrl,
    base = '/',
    fetch: fetchImpl = fetch,
    allowFullQueries = false,
    now = () => new Date(),
    answers,
    events,
    rules,
    forgetEvents,
}: WorkerApiOptions): WorkerApi => {
    /**
     * The visitor's catalog as last read or loaded, so a file just loaded is
     * built from the catalog in hand rather than read back from IndexedDB.
     */
    let inHand: Catalog | undefined;

    /**
     * The visitor's catalog in hand, read from where it is saved when there is none yet. The
     * catalog in hand is looked at again after the read, so one loaded while the read was waiting
     * is the one kept, not the older one the read found.
     */
    const savedInHand = async (held: CatalogStore): Promise<Catalog | undefined> => {
        if (!inHand) {
            const saved = await held.current();
            inHand ??= saved;
        }
        return inHand;
    };

    /** How long opening the site's catalog took, which the store host counts as the download. */
    let openMs = 0;

    /** The catalog to build from: the visitor's, when there is a store of them, or the site's. */
    const catalogNow = async (): Promise<Catalog> => {
        if (catalogs) {
            const kept = await savedInHand(catalogs);
            if (!kept) throw new NoCatalogError();
            return kept;
        }
        if (catalogUrl === undefined) throw new Error('the worker was given no catalog to serve');
        // Written by the site's build from the generator, so it is not checked on every first
        // visit.
        // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the site's own catalog, packed by the build, which opens it and compares it
        const packed = (await fetchJson(fetchImpl, catalogUrl, 'catalog')) as PackedCatalog;
        const began = performance.now();
        const catalog = unpackCatalog(packed);
        openMs = performance.now() - began;
        return catalog;
    };

    /**
     * Drops every kept answer not for this version, or every kept answer when
     * there is no store.
     */
    const dropOthers = async (api: StoreApi | undefined) => {
        if (!answers) return;
        const kept = await answers();
        for (const request of await kept.keys()) {
            if (new URL(request.url).searchParams.get('v') !== api?.version) {
                await kept.delete(request);
            }
        }
    };

    // The store itself is the API package's host, as on every other host. What is
    // the worker's own is how requests arrive, the answers it keeps, and the catalog
    // a visitor loads.
    const host = createStoreHost({
        source: async () => {
            const [catalog, shipped] = await Promise.all([
                catalogNow(),
                rulesUrl === undefined
                    ? Promise.resolve([])
                    : fetchJson(fetchImpl, rulesUrl, 'rules file').then(parseRulesFile),
            ]);
            return { catalog, rules: shipped };
        },
        events,
        rules,
        onServed: dropOthers,
    });

    const receive = async (request: Request): Promise<Response> => {
        if (!events) return refuse(404, 'this store keeps no events');
        const http = await asHttp(request);
        // In the turn a catalog change takes, so a batch is never kept after a removal or a new
        // catalog has forgotten the clicks before it.
        return host.change(async () => {
            // Clicks before a visitor's catalog is loaded name products it does not have yet,
            // and loading one forgets them, so the batch is refused as a search or a rules
            // request is.
            if (catalogs) await catalogNow();
            return write(answerOf(await receiveEvents(http, events, now())));
        });
    };

    /** The rules path: read, replace or reset the saved set, building again on a change. */
    const receiveRuleSet = async (request: Request): Promise<Response> => {
        const http = await asHttp(request);
        try {
            return write(answerOf(await host.receiveRules(http)));
        } catch (error) {
            // Answering the rules builds the store first, and reads or writes the saved set. Either
            // can fail, and both are answered as a store that is not ready, as the Node server
            // does, so a save the browser's storage refused is logged as "found no store" too, with
            // its own error after it.
            return noStore(error);
        }
    };

    /**
     * Whether a change would discard rules the visitor saved. Asked inside the
     * same turn as the change, so a rule saved in another tab a moment before
     * is never discarded without the visitor having said so.
     */
    const discardsRules = async (discard: boolean) => {
        if (discard) return false;
        const saved = await rules?.current();
        return saved !== undefined && saved.length > 0;
    };

    /** Clears a visitor's catalog and everything made from it, rules, clicks and answers. */
    const removeCatalog = (held: CatalogStore, discard: boolean) =>
        host.change(async (): Promise<typeof KEEPS_RULES | undefined> => {
            if (await discardsRules(discard)) return KEEPS_RULES;
            await held.clear();
            inHand = undefined;
            await rules?.reset();
            await forgetEvents?.();
            host.clear();
            await dropOthers(undefined);
            return undefined;
        });

    /**
     * Keeps a new catalog and builds from it, with the rules and clicks of the
     * last one forgotten, since they name its products. A catalog the store
     * cannot be built from is not kept: the last one and its rules come back,
     * and the reason is the answer.
     */
    const loadCatalog = (
        held: CatalogStore,
        catalog: Catalog,
        options: { timing: { buildMs: number }; discard: boolean }
    ) =>
        host.change(async (rebuild): Promise<HostedStore | string | typeof KEEPS_RULES> => {
            const [previous, previousRules] = await Promise.all([
                inHand ?? held.current(),
                rules?.current(),
            ]);
            // The same file again names the same products, so its rules and clicks still hold.
            const same = previous?.version === catalog.version;
            if (!same && (await discardsRules(options.discard))) return KEEPS_RULES;
            const began = performance.now();
            await held.replace(catalog);
            inHand = catalog;
            if (!same) {
                await rules?.reset();
                await forgetEvents?.();
            }
            host.forgetSource();
            try {
                const built = await rebuild();
                options.timing.buildMs = performance.now() - began;
                return built;
            } catch (error) {
                // Back in hand first, so the next build is from the last catalog that
                // worked even if putting it back in the database fails.
                inHand = previous;
                host.forgetSource();
                await (previous ? held.replace(previous) : held.clear());
                if (previousRules) await rules?.replace(previousRules);
                const reason = error instanceof Error ? error.message : 'it could not be read';
                // Said after "since" by the page, so it reads as the reason itself.
                return reason;
            }
        });

    /** The answer to a change refused because it would discard the visitor's saved rules. */
    const rulesKept = () =>
        refuse(
            409,
            'this would discard the rules you saved, so nothing changed. Reload the page to be asked first',
            { code: 'SAVED_RULES' }
        );

    /** The catalog path: say what is loaded, load a new catalog, or remove it. */
    const receiveCatalog = async (held: CatalogStore, request: Request): Promise<Response> => {
        if (request.method === 'GET') {
            // The catalog in hand, so what this says is loaded is what the store is built from.
            const kept = await savedInHand(held);
            if (!kept) return noCatalog();
            return json(200, { version: kept.version, products: kept.products.length });
        }
        // A change that would discard the visitor's saved rules is refused
        // unless the request says the visitor agreed, so the page asks then.
        const discard = new URL(request.url).searchParams.get('discard-rules') === 'yes';
        if (request.method === 'DELETE') {
            const removed = await removeCatalog(held, discard);
            return removed === KEEPS_RULES ? rulesKept() : new Response(null, { status: 204 });
        }
        if (request.method !== 'PUT') {
            return refuse(405, 'the catalog path takes GET, PUT and DELETE');
        }
        // The worker's own work is timed, reading, checking and versioning the
        // catalog and building the store, without the transfer of the body or a
        // wait behind another build, and said in a Server-Timing header. A browser
        // cannot slow a worker, so the benchmark scales this share itself.
        const body = await request.text();
        const began = performance.now();
        let catalog: Catalog;
        try {
            catalog = withContentVersion(parseCatalogFile(JSON.parse(body)));
        } catch (error) {
            return refuse(400, error instanceof Error ? error.message : 'not a catalog');
        }
        const readMs = performance.now() - began;
        const timing = { buildMs: 0 };
        const result = await loadCatalog(held, catalog, { timing, discard });
        if (result === KEEPS_RULES) return rulesKept();
        if (typeof result === 'string') return refuse(400, result);
        return new Response(null, {
            status: 204,
            headers: {
                [VERSION_HEADER]: result.api.version,
                'server-timing': `catalog;dur=${(readMs + timing.buildMs).toFixed(1)}`,
            },
        });
    };

    const answer = async (request: Request): Promise<Response> => {
        const resolved = resolveRequest(
            { ...(await asHttp(request)), url: request.url },
            { persisted: PERSISTED_OPERATIONS, allowFullQueries }
        );
        if (resolved.kind === 'refused') {
            return refuse(resolved.status, resolved.message);
        }
        let api: StoreApi;
        try {
            api = (await host.current()).api;
        } catch (error) {
            return noStore(error);
        }
        const at = now();
        const response = await api.run(resolved.request, resolved.viewer, at);
        return json(
            200,
            response,
            responseHeaders({
                version: api.version,
                now: at,
                expected: resolved.expected,
                response,
            })
        );
    };

    /** The routes this worker answers: a visitor's catalog too, where it keeps one. */
    const served: readonly Route[] = catalogs ? [...STORE_ROUTES, 'catalog'] : STORE_ROUTES;

    /** A query, from the answers kept for its URL when one is fresh, and kept when it may be. */
    const query = async (request: Request): Promise<Response> => {
        const kept = request.method === 'GET' && answers ? await answers() : undefined;
        const held = await kept?.match(request);
        if (held && fresh(held, now())) return held;
        const response = await answer(request);
        // Kept only while the store that made it is still the one served, so
        // an answer that finishes after its catalog was replaced or removed
        // is not put back among the kept ones.
        const still = (await host.served())?.api.version === response.headers.get(VERSION_HEADER);
        if (kept && mayKeep(response) && still) {
            // An answer that cannot be kept, as when the browser's storage is full, is still the
            // answer.
            await kept.put(request, response.clone()).catch((error: unknown) => {
                console.error('an answer could not be kept', error);
            });
        }
        return response;
    };

    /** The answer to a request on one of the worker's routes, or nothing for any other. */
    const answerRoute = async (request: Request): Promise<Response | undefined> => {
        const route = routeOf(request.url, base, served);
        if (route === 'catalog' && catalogs) return receiveCatalog(catalogs, request);
        if (route === 'events') return receive(request);
        if (route === 'rules') return receiveRuleSet(request);
        if (route !== 'graphql' || (request.method !== 'GET' && request.method !== 'POST')) {
            return undefined;
        }
        return query(request);
    };

    return {
        warm: async () => {
            try {
                await host.current();
            } catch (error) {
                // A visitor's page with nothing loaded yet has nothing to warm.
                if (!(error instanceof NoCatalogError)) throw error;
            }
            const { downloadMs, buildMs } = host.startup();
            return { downloadMs: Math.max(0, downloadMs - openMs), openMs, buildMs };
        },
        refresh: () => host.refresh(),
        handle: async (request) => {
            try {
                return await answerRoute(request);
            } catch (error) {
                // The events path needs a visitor's catalog too, and has nothing to keep a batch
                // for before one is loaded. A query and the rules have answered this already.
                if (error instanceof NoCatalogError) return noCatalog();
                // As the Node server does: a failure that is ours, in the API's shape, with an id
                // to quote, and the reason kept to the console. The path is logged, never the
                // query, whose variables hold what the visitor typed.
                const requestId = crypto.randomUUID();
                console.error(
                    `request ${requestId} to ${new URL(request.url).pathname} failed`,
                    error
                );
                return refuse(500, INTERNAL_MESSAGE, { requestId });
            }
        },
    };
};
