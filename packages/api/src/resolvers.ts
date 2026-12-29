import {
    EngineError,
    type Facet,
    type Recovery,
    type SearchResult,
} from '@jasonsdevspace/shelflens';
import type { Brand, Category, CustomerGroup, Product } from '@shelflens/catalog';
import { mostRated, recoverStore, searchStore, type StoreSearchRequest } from '@shelflens/search';

import type { Context } from './context.js';
import type { FilterAttribute, Resolvers, SearchInput } from './generated/schema.js';
import { type HitModel, hitsOf } from './hits.js';
import { paysLess } from './prices.js';
import { recommend, RECOMMENDATION_LIMIT } from './recommend.js';
import {
    attributeEnum,
    badInput,
    explanationOf,
    fromMode,
    fromSort,
    toFilter,
    toRule,
    toSort,
} from './translate.js';

/**
 * The resolvers: the schema's fields, answered from the store.
 *
 * Each resolver translates and nothing else. Searching belongs to the
 * engine and the store package. Deciding what a viewer may see belongs
 * there too. A resolver reads the viewer from the context, which the
 * request set, and never from an argument.
 */

export interface SearchResultModel {
    readonly result: SearchResult;
    readonly items: readonly HitModel[];
    /** What was asked, kept so an empty result can say what to offer instead. */
    readonly input: SearchInput;
}

/** What an empty result offers instead. Each part is resolved only when asked for. */
export interface NoResultsModel {
    readonly input: SearchInput;
    readonly recovery: Recovery;
}

export interface RelaxedModel {
    readonly input: SearchInput;
    readonly phrase: string;
    readonly dropped: readonly string[];
}

const MAX_SUGGESTIONS = 20;
/** How many products stand in for nothing. */
const POPULAR = 8;
const RELAXED_PAGE_SIZE = 12;
/** How many products stand beside one when the request does not say. */
const RAIL_DEFAULT = 6;
/** How many suggestions are given when the request does not say. */
const SUGGEST_DEFAULT = 5;

/**
 * A field's limit, between none and the most it gives. The generated type
 * says the schema's default always applies, but a null sent on purpose
 * reaches the resolver as null, and means the same as nothing sent.
 */
const limitOf = (limit: number | null | undefined, fallback: number, most: number): number =>
    Math.min(Math.max(limit ?? fallback, 0), most);

/** A browsed category is a place, not a filter the shopper chose, so it is never offered up. */
const FIXED_ATTRIBUTES = ['category'];

/** The engine's refusal of a request, reported as the caller's mistake. */
const asUserError = (error: unknown): never => {
    if (error instanceof EngineError) throw badInput(error.message);
    throw error;
};

const toStoreRequest = (input: SearchInput, context: Context): StoreSearchRequest => ({
    group: context.viewer.group,
    ...(input.phrase !== null && input.phrase !== undefined && { query: input.phrase }),
    prefixLastTerm: input.partial ?? false,
    filters: (input.filters ?? []).map(toFilter),
    sort: (input.sort ?? []).map(toSort),
    page: input.page ?? 1,
    pageSize: input.pageSize ?? 20,
    ...(input.facets !== null && input.facets !== undefined && { facets: input.facets }),
    now: context.now,
});

const runSearch = (input: SearchInput, context: Context): SearchResultModel => {
    try {
        const result = searchStore(context.store.engine, toStoreRequest(input, context));
        return { result, items: hitsOf(result, context), input };
    } catch (error) {
        return asUserError(error);
    }
};

/** How many of the most rated products are considered for their clicks. */
const POPULAR_CANDIDATES = 50;

/**
 * Among the most rated products the viewer may see in the category being
 * browsed, the most clicked first, then the most rated. Found through the
 * store like any search, so what a rule hides stays hidden here too. The
 * clicks are the ones the store was built with, so this answer may be kept
 * like any other.
 */
const popularFor = (input: SearchInput, context: Context): Product[] => {
    const { signals, clicked: chosen } = context.store;
    const result = mostRated(context.store.engine, {
        group: context.viewer.group,
        filters: (input.filters ?? []).filter((f) => f.attribute === 'CATEGORY').map(toFilter),
        limit: chosen ? POPULAR_CANDIDATES : POPULAR,
        now: context.now,
    });
    const products = hitsOf(result, context).map((hit) => hit.product);
    if (!chosen) return products;
    // A stable sort, so among equal clicks the rating order above holds.
    return products
        .map((product, index) => ({ product, index, clicks: signals[product.sku] ?? 0 }))
        .sort((a, b) => b.clicks - a.clicks || a.index - b.index)
        .slice(0, POPULAR)
        .map(({ product }) => product);
};

/** What to offer instead of nothing, asked for only when nothing was found. */
const whenEmpty = (input: SearchInput, context: Context): NoResultsModel => ({
    input,
    recovery: recoverStore(context.store.engine, toStoreRequest(input, context), FIXED_ATTRIBUTES),
});

const priceFor = (product: Product, group: CustomerGroup, currency: string) => {
    const memberPrice = paysLess(product, group);
    return {
        min: { amount: product.price[group].min, currency },
        max: { amount: product.price[group].max, currency },
        memberPrice,
        // The list price is what a guest pays and sees, so a member may see it beside their own.
        listPrice: memberPrice
            ? {
                  min: { amount: product.price.guest.min, currency },
                  max: { amount: product.price.guest.max, currency },
              }
            : null,
    };
};

const categoryOf = (id: string, context: Context): Category => {
    const category = context.store.categories.get(id);
    if (!category) throw new Error(`a product names a category that does not exist: ${id}`);
    return category;
};

const brandOf = (id: string, context: Context): Brand => {
    const brand = context.store.brands.get(id);
    if (!brand) throw new Error(`a product names a brand that does not exist: ${id}`);
    return brand;
};

/**
 * A facet's attribute as the schema names it. One the schema does not name
 * is a mistake in the store's configuration, not the request's, so it fails
 * as ours.
 */
const facetAttribute = (facet: Facet): FilterAttribute => {
    const attribute = attributeEnum(facet.attribute);
    if (attribute === undefined) {
        throw new Error(
            `a facet reports an attribute the schema does not name: ${facet.attribute}`
        );
    }
    return attribute;
};

export const resolvers: Resolvers = {
    Query: {
        search: (_root, { input }, context) => runSearch(input, context),

        suggest: (_root, { phrase, limit }, context) => {
            const count = limitOf(limit, SUGGEST_DEFAULT, MAX_SUGGESTIONS);
            const products = runSearch(
                { phrase, partial: true, pageSize: count, facets: [] },
                context
            );
            return {
                queries: context.store.completions.complete(context.store.engine, {
                    group: context.viewer.group,
                    phrase,
                    limit: count,
                    now: context.now,
                }),
                products: products.items,
            };
        },

        product: (_root, { sku }, context) => {
            const product = context.store.products.get(sku);
            return product?.visibleTo.includes(context.viewer.group) ? product : null;
        },

        preview: (_root, { input, rules }, context) => {
            // The same search over the same index, with the draft in place of the
            // store's rules. Nothing kept may answer it, and it is never kept.
            context.answer.volatile = true;
            let engine;
            try {
                engine = context.store.engine.reconfigure({ rules: rules.map(toRule) });
            } catch (error) {
                return asUserError(error);
            }
            return runSearch(input, { ...context, store: { ...context.store, engine } });
        },

        recommendations: async (_root, { sku, limit, session }, context) => {
            // Read from the events as they are now, which no cache key covers.
            context.answer.volatile = true;
            const events = (await context.events?.all()) ?? [];
            return recommend(
                {
                    sku,
                    limit: limitOf(limit, RAIL_DEFAULT, RECOMMENDATION_LIMIT),
                    session: session ?? undefined,
                },
                events,
                context
            );
        },

        categories: (_root, _args, context) => context.store.categoriesFor[context.viewer.group],

        store: (_root, _args, context) => ({
            name: context.store.name,
            currency: context.store.catalog.currency,
            locale: context.store.catalog.locale,
            version: context.store.version,
            rulesEdited: context.store.rulesEdited,
            memberPricing: context.store.memberPricing,
            membersOnlyProducts: context.store.membersOnlyProducts,
            viewer: { group: context.viewer.group === 'member' ? 'MEMBER' : 'GUEST' },
        }),
    },

    SearchResult: {
        items: ({ items }) => items,
        total: ({ result }) => result.total,
        page: ({ result }) => result.page,
        pageSize: ({ result }) => result.pageSize,
        totalPages: ({ result }) => result.totalPages,
        matching: ({ result }) => fromMode(result.mode),
        sort: ({ result }) => result.sort.map(fromSort),
        facets: ({ result }) => result.facets,
        merchandising: ({ result }) => ({
            ...result.rules,
            // A rule with no name has none to give, which the schema says as null.
            setAside: result.rules.setAside.map((rule) => ({ ...rule, name: rule.name ?? null })),
        }),
        noResults: ({ result, input }, _args, context) =>
            result.total > 0 ? null : whenEmpty(input, context),
    },

    NoResults: {
        suggestion: ({ recovery }) => recovery.correction ?? null,
        foundWithoutFilters: ({ recovery }) => recovery.foundWithoutFilters,
        relaxed: ({ input, recovery }) =>
            recovery.relaxed
                ? { input, phrase: recovery.relaxed.query, dropped: recovery.relaxed.dropped }
                : null,
        popular: ({ input }, _args, context) => popularFor(input, context),
    },

    RelaxedSearch: {
        phrase: ({ phrase }) => phrase,
        dropped: ({ dropped }) => dropped,
        result: ({ input, phrase }, _args, context) =>
            runSearch({ ...input, phrase, page: 1, pageSize: RELAXED_PAGE_SIZE }, context),
    },

    SearchHit: {
        product: ({ product }) => product,
        score: ({ hit }) => hit.score,
        explanation: ({ hit }) => explanationOf(hit),
    },

    Facet: {
        __resolveType: (facet: Facet) =>
            facet.kind === 'keyword'
                ? 'ValueFacet'
                : facet.kind === 'range'
                  ? 'RangeFacet'
                  : 'StatsFacet',
    },
    ValueFacet: {
        attribute: facetAttribute,
        buckets: (facet) => (facet.kind === 'keyword' ? facet.buckets : []),
    },
    RangeFacet: {
        attribute: facetAttribute,
        buckets: (facet) =>
            facet.kind === 'range'
                ? facet.buckets.map((bucket) => ({
                      from: bucket.from ?? null,
                      to: bucket.to ?? null,
                      count: bucket.count,
                  }))
                : [],
    },
    StatsFacet: {
        attribute: facetAttribute,
        count: (facet) => (facet.kind === 'stats' ? facet.count : 0),
        min: (facet) => (facet.kind === 'stats' ? (facet.min ?? null) : null),
        max: (facet) => (facet.kind === 'stats' ? (facet.max ?? null) : null),
    },

    Product: {
        brand: (product, _args, context) => brandOf(product.brandId, context),
        category: (product, _args, context) => categoryOf(product.categoryId, context),
        categoryPath: (product, _args, context) =>
            product.categoryPath.map((id) => categoryOf(id, context)),
        price: (product, _args, context) =>
            priceFor(product, context.viewer.group, context.store.catalog.currency),
        rating: (product) => (product.rating.count > 0 ? product.rating : null),
        inStock: (product) => product.variants.some((variant) => variant.inStock),
        membersOnly: (product) => !product.visibleTo.includes('guest'),
        addedAt: (product) => product.createdAt,
    },

    Variant: {
        price: (variant, _args, context) => ({
            amount: context.viewer.group === 'member' ? variant.memberPrice : variant.price,
            currency: context.store.catalog.currency,
        }),
    },

    Category: {
        parent: (category, _args, context) =>
            category.parentId ? (context.store.categories.get(category.parentId) ?? null) : null,
    },
};
