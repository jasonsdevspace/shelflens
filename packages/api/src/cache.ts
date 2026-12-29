import { type CacheKey, cacheKey } from './cache-key.js';
import type { Viewer } from './context.js';
import type { StoreApi, StoreRequest, StoreResponse } from './execute.js';
import { touch } from './recent.js';

/**
 * The API with its answers remembered.
 *
 * A storefront asks the same few questions over and over: the same
 * category page, the same facet counts, the same popular phrase. Each is
 * answered once per key and served from memory after that, for a while
 * and up to a count and a size, with the most recently used kept longest.
 * Identical requests in flight share one run, however long it takes. An
 * answer with errors is not kept, so a failure is retried on the next ask.
 *
 * The key is the project's one definition, so this layer cannot serve one
 * group's answer to another. Rules with a time window are the one thing
 * the key does not see, which is what the age limit is for. An answer that
 * says it is volatile, because it read the events collected so far, is
 * not kept at all.
 */

export interface ResponseCacheOptions {
    /** How many answers to keep. */
    readonly maxEntries?: number;
    /**
     * How large the kept answers may be together, in characters of JSON. In memory they take five
     * to six times that, so the 10 million kept by default come to about 56 MB.
     */
    readonly maxSize?: number;
    /** How long an answer may be served after it arrived, in milliseconds. */
    readonly maxAgeMs?: number;
}

interface ResponseCache {
    readonly size: number;
    readonly hits: number;
    readonly misses: number;
    clear(): void;
}

export interface CachedStoreApi extends StoreApi {
    readonly cache: ResponseCache;
}

interface Entry {
    /** When the answer arrived, or when it was asked for while in flight. */
    at: number;
    settled: boolean;
    /** The answer's length as JSON, once it is kept. */
    size: number;
    readonly response: Promise<StoreResponse>;
}

/**
 * The cache with its key supplied, which only the leak test should do.
 * Not exported from the package, so a host cannot bypass the one key.
 */
export const createResponseCache = (
    api: StoreApi,
    { maxEntries = 1000, maxSize = 10_000_000, maxAgeMs = 5 * 60_000 }: ResponseCacheOptions,
    key: CacheKey
): CachedStoreApi => {
    const entries = new Map<string, Entry>();
    /** The size of every settled answer in `entries`. */
    let kept = 0;
    let hits = 0;
    let misses = 0;

    const drop = (id: string) => {
        kept -= entries.get(id)?.size ?? 0;
        entries.delete(id);
    };

    /**
     * Lets the oldest go until both limits are met. One still on its way has no size to give back,
     * so only their number lets it go.
     */
    const trim = () => {
        for (const [id, entry] of entries) {
            const tooMany = entries.size > maxEntries;
            if (!tooMany && kept <= maxSize) return;
            if (tooMany || entry.settled) drop(id);
        }
    };

    const run = (request: StoreRequest, viewer: Viewer, clock: Date): Promise<StoreResponse> => {
        const at = clock.getTime();
        const id = key({ version: api.version, viewer, request });
        const found = entries.get(id);
        if (found && (!found.settled || at - found.at < maxAgeMs)) {
            hits += 1;
            touch(entries, id, found);
            return found.response;
        }
        if (found) drop(id);
        misses += 1;
        const settle = (entry: Entry | undefined, answer?: StoreResponse) => {
            // Only this run's own entry. It may have been evicted and replaced.
            if (entry?.response !== response) return;
            const size = answer && JSON.stringify(answer).length;
            // One that could never fit is let go alone, rather than every other with it.
            if (size === undefined || size > maxSize) {
                entries.delete(id);
                return;
            }
            entry.settled = true;
            entry.at = at;
            entry.size = size;
            kept += size;
            // Arriving counts as a use, or the slowest answers would be the first let go.
            touch(entries, id, entry);
            trim();
        };
        const response: Promise<StoreResponse> = api.run(request, viewer, clock).then(
            (answer) => {
                const keep = !answer.errors && !answer.extensions?.volatile;
                settle(entries.get(id), keep ? answer : undefined);
                return answer;
            },
            (error: unknown) => {
                settle(entries.get(id));
                throw error;
            }
        );
        entries.set(id, { at, settled: false, size: 0, response });
        trim();
        return response;
    };

    return {
        schema: api.schema,
        version: api.version,
        run,
        cache: {
            get size() {
                return entries.size;
            },
            get hits() {
                return hits;
            },
            get misses() {
                return misses;
            },
            clear() {
                entries.clear();
                kept = 0;
            },
        },
    };
};

export const withResponseCache = (
    api: StoreApi,
    options: ResponseCacheOptions = {}
): CachedStoreApi => createResponseCache(api, options, cacheKey);
