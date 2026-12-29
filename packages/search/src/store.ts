import {
    createEngine,
    type Engine,
    EngineError,
    type Facet,
    type Filter,
    type Recovery,
    type SearchRequest,
    type SearchResult,
    type SortClause,
} from '@jasonsdevspace/shelflens';
import type { Catalog, CustomerGroup } from '@shelflens/catalog';

import {
    COMPLETION_WORDS,
    priceAttribute,
    priceFacet,
    priceStatsFacet,
    storeConfig,
    toDocuments,
} from './documents.js';

/**
 * Searching as a shopper.
 *
 * The shopper never names a customer group's price attribute or the
 * visibility rule. They search "price" and see what they may see, and the
 * group decides the rest. Everything that differs between a guest and a
 * member is applied here, in one place, which is what a cache key has to
 * account for later.
 */

export interface StoreSearchRequest extends Omit<
    SearchRequest,
    'filters' | 'fixedFilters' | 'sort' | 'facets'
> {
    readonly group: CustomerGroup;
    /** Filters as the shopper sees them, where `price` is the group's price. */
    readonly filters?: readonly Filter[];
    readonly sort?: readonly SortClause[];
    /** Facet names as the shopper sees them, where `price` is the group's price. */
    readonly facets?: readonly string[];
}

/** The facet names a shopper sees, in the order a page shows them. */
export const SHOPPER_FACETS = ['category', 'brand', 'color', 'size', 'price', 'rating'] as const;

/** Every facet a shopper can ask for. The price stats come only when named, for a slider's ends. */
const OFFERED_FACETS: ReadonlySet<string> = new Set([...SHOPPER_FACETS, 'priceStats']);

/** The engine's name for a facet the shopper named, refused when the store does not offer it. */
const forGroup = (name: string, group: CustomerGroup): string => {
    if (!OFFERED_FACETS.has(name)) throw new EngineError('unknown_facet', `no facet named ${name}`);
    return name === 'price'
        ? priceFacet(group)
        : name === 'priceStats'
          ? priceStatsFacet(group)
          : name;
};

const asShopperFacet = (facet: Facet, group: CustomerGroup): Facet =>
    facet.name === priceFacet(group)
        ? { ...facet, name: 'price', attribute: 'price' }
        : facet.name === priceStatsFacet(group)
          ? { ...facet, name: 'priceStats', attribute: 'price' }
          : facet;

export const createStoreEngine = (catalog: Catalog): Engine =>
    createEngine(toDocuments(catalog), storeConfig());

/**
 * The store's own filter on every search. A product the group may not see is not merely hidden
 * from the page. It is out of the results, the counts and the totals.
 */
const visibleTo = (group: CustomerGroup): readonly Filter[] => [
    { attribute: 'visibleTo', eq: group },
];

/** The shopper's filters as the engine names them, prices by the group's column. */
const engineFilters = (filters: readonly Filter[], group: CustomerGroup): Filter[] =>
    filters.map((filter) =>
        filter.attribute === 'price' ? { ...filter, attribute: priceAttribute(group) } : filter
    );

/**
 * What to offer when a search found nothing. The group's visibility holds
 * throughout, and so does any filter on the attributes named to be kept,
 * such as the category a shopper is browsing, which is a place rather
 * than a filter they chose.
 */
export const recoverStore = (
    engine: Engine,
    request: StoreSearchRequest,
    keptAttributes: readonly string[] = []
): Recovery => {
    const { group, filters = [], sort: _sort, facets: _facets, ...rest } = request;
    const named = engineFilters(filters, group);
    return engine.recover(
        {
            ...rest,
            fixedFilters: visibleTo(group),
            filters: named.filter((filter) => !keptAttributes.includes(filter.attribute)),
        },
        named.filter((filter) => keptAttributes.includes(filter.attribute))
    );
};

export const searchStore = (engine: Engine, request: StoreSearchRequest): SearchResult => {
    const { group, filters = [], sort = [], facets = [...SHOPPER_FACETS], ...rest } = request;
    const result = engine.search({
        ...rest,
        fixedFilters: visibleTo(group),
        filters: engineFilters(filters, group),
        sort: sort.map((clause) =>
            clause.by === 'price' ? { ...clause, by: priceAttribute(group) } : clause
        ),
        facets: facets.map((name) => forGroup(name, group)),
    });
    return {
        ...result,
        sort: result.sort.map((clause) =>
            clause.by === priceAttribute(group) ? { ...clause, by: 'price' } : clause
        ),
        facets: result.facets.map((facet) => asShopperFacet(facet, group)),
    };
};

/** What a most rated list is asked for: who is looking, where, how many, and when. */
export interface MostRatedRequest {
    readonly group: CustomerGroup;
    /** Where to look, such as the category being browsed. Everywhere when there are none. */
    readonly filters?: readonly Filter[];
    readonly limit: number;
    readonly now?: Date | undefined;
}

/**
 * The products a group may see with the most ratings, then the highest
 * rated among equals, found through the store like any search, so what the
 * group may not see and what a rule hides stay out. The one list the rail
 * falls back on and the nothing-found page offers, under one name.
 */
export const mostRated = (
    engine: Engine,
    { group, filters = [], limit, now }: MostRatedRequest
): SearchResult =>
    searchStore(engine, {
        group,
        filters,
        sort: [
            { by: 'ratingCount', direction: 'desc' },
            { by: 'rating', direction: 'desc' },
        ],
        pageSize: limit,
        facets: [],
        ...(now && { now }),
    });

/** Whose search, for what, and when, for rules with a window. */
interface PhraseRequest {
    readonly group: CustomerGroup;
    readonly query: string;
    readonly now?: Date | undefined;
}

/**
 * Every word a completion may use from the products a phrase finds for a group. It is the engine's
 * own answer, so a synonym or a typo in the phrase finds what a search for it would.
 *
 * The products are sorted by something other than relevance, though their order is not read, since
 * the engine sets pins aside under such a sort and still leaves out what a rule hides. A product
 * pinned to these words is not one they match, so a search for them and one of its words may find
 * nothing.
 */
export const wordsFound = (
    engine: Engine,
    { group, query, now }: PhraseRequest
): ReadonlySet<string> => {
    const { facets } = engine.search({
        query,
        fixedFilters: visibleTo(group),
        sort: [{ by: 'ratingCount', direction: 'desc' }],
        pageSize: 1,
        facets: [COMPLETION_WORDS],
        ...(now && { now }),
    });
    return new Set(
        facets.flatMap((facet) =>
            facet.kind === 'keyword' ? facet.buckets.map((bucket) => bucket.value) : []
        )
    );
};
