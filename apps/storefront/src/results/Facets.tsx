import { Button } from '@jasonsdevspace/design-kit/react';
import { Fragment, type ReactNode, useId, useState } from 'react';

import { type Category, type CategoryTree, childrenOf } from '../app/categories.js';
import type { FilterKind } from '../app/parts.js';
import { StateLink } from '../app/StateLink.jsx';
import { useStoreInfo } from '../app/StoreContext.jsx';
import {
    hasFilters,
    type PriceBand,
    type SearchState,
    withoutFilters,
    withoutPrice,
    withoutRating,
} from '../app/url.js';
import { count, formatCount } from '../format/count.js';
import { priceBandText } from '../format/money.js';
import type { SearchQuery } from '../generated/operations.js';
import { Stars } from './Stars.jsx';

/**
 * The facets beside the results.
 *
 * Each is a fieldset. The categories are links to their own pages, so a shopper can open one in a
 * new tab or copy it, and a plain click goes there in place. The rest are real inputs, so a
 * keyboard and a screen reader get them for free. The counts come from the API, which counts each
 * facet past its own filter: choosing "Red" never zeroes "Blue". Checking a box resets the page to
 * the first, since the old page number means nothing over a different set of results.
 */

type Facet = SearchQuery['search']['facets'][number];

export interface FacetsProps {
    readonly facets: readonly Facet[];
    readonly state: SearchState;
    /**
     * The search the facets' counts answer, which is the one before while the next is on its way.
     * The parts that come and go with the search follow it, so none is taken away from under focus
     * until the answer is in.
     */
    readonly answered: SearchState;
    readonly categories: CategoryTree;
    readonly onChange: (next: SearchState) => void;
}

const LISTS = ['brand', 'color', 'size'] as const;
type ListName = (typeof LISTS)[number];

const TITLES = {
    category: 'Category',
    brand: 'Brand',
    color: 'Color',
    size: 'Size',
    price: 'Price',
    rating: 'Rating',
} as const;

const toggled = (values: readonly string[], value: string): string[] =>
    values.includes(value) ? values.filter((v) => v !== value) : [...values, value];

const sameBand = (a: PriceBand | undefined, b: PriceBand): boolean =>
    a !== undefined && a.from === b.from && a.to === b.to;

const bandOf = (bucket: { from: number | null; to: number | null }): PriceBand => ({
    ...(bucket.from !== null && { from: bucket.from }),
    ...(bucket.to !== null && { to: bucket.to }),
});

/** How many results a choice gives: a number to see, and what it counts to hear. */
const FacetCount = ({ n, figure = false }: { readonly n: number; readonly figure?: boolean }) => {
    const { locale } = useStoreInfo();
    return (
        <span className={figure ? 'dk-row-figure' : 'hint'}>
            <span aria-hidden="true">{formatCount(n, locale)}</span>
            <span className="dk-visually-hidden">{`, ${count(n, 'result', 'results', locale)}`}</span>
        </span>
    );
};

const Group = ({
    title,
    id,
    name,
    children,
}: {
    readonly title: string;
    readonly id?: string | undefined;
    /** The facet's own name, so the tour can point at it. */
    readonly name: string;
    readonly children: ReactNode;
}) => (
    <fieldset className="facet" id={id} data-facet={name}>
        <legend className="facet-title">{title}</legend>
        {children}
    </fieldset>
);

/** The way up from a category: to its parent, or from a root category to every category. */
const upFrom = (state: SearchState, parent: Category | undefined): SearchState => {
    if (parent) return { ...state, category: parent.id, page: 1 };
    // Above every category, a category's own order means nothing, so it goes too.
    const { category: _category, sort, ...rest } = state;
    return { ...rest, ...(sort && sort !== 'position' && { sort }), page: 1 };
};

const CategoryFacet = ({
    facet,
    state,
    answered,
    categories,
    onChange,
}: FacetsProps & { readonly facet: Facet }) => {
    if (!('buckets' in facet)) return null;
    const counts = new Map(facet.buckets.map((bucket) => [bucket.value, bucket.count]));
    // The categories the counts are for, so a chosen link stays until the answer replaces it.
    const next = childrenOf(categories, answered.category).flatMap((category) => {
        const n = counts.get(category.id);
        return n === undefined ? [] : [{ category, n }];
    });
    // Where the shopper is, with the way up above it, so the group never goes away at a leaf.
    const current = answered.category === undefined ? undefined : categories.get(answered.category);
    const parentId = current && current.path.length > 1 ? current.path.at(-2) : undefined;
    const parent = parentId === undefined ? undefined : categories.get(parentId);
    return (
        <Group title={TITLES.category} name="category">
            {current && (
                <>
                    {/* The way up, a list of one option. */}
                    <ul className="dk-rows dk-rows-options" aria-label="Up" role="list">
                        <li>
                            <StateLink
                                to={upFrom(state, parent)}
                                navigate={onChange}
                                className="dk-row"
                            >
                                <span className="dk-row-text">
                                    <span className="dk-row-title">
                                        <span aria-hidden="true">‹</span>{' '}
                                        {parent ? parent.name : 'All categories'}
                                    </span>
                                </span>
                            </StateLink>
                        </li>
                    </ul>
                    {/* The breadcrumb names the page. This says where in the categories the shopper is. */}
                    <span className="facet-current" aria-current="location">
                        {current.name}
                    </span>
                </>
            )}
            {/* Written out, since Safari drops a list's role where its markers are taken off. */}
            <ul
                className={`dk-rows dk-rows-options facet-links${current ? ' is-nested' : ''}`}
                aria-label="Categories"
                role="list"
            >
                {next.map(({ category, n }) => (
                    <li key={category.id}>
                        <StateLink
                            to={{ ...state, category: category.id, page: 1 }}
                            navigate={onChange}
                            className="dk-row"
                        >
                            <span className="dk-row-text">
                                <span className="dk-row-title">{category.name}</span>
                            </span>
                            <FacetCount n={n} figure />
                        </StateLink>
                    </li>
                ))}
            </ul>
        </Group>
    );
};

/** How many of a list show before the rest are a click away. */
const SHOWN = 6;

const ListFacet = ({
    facet,
    name,
    state,
    answered,
    onChange,
}: FacetsProps & { readonly facet: Facet | undefined; readonly name: ListName }) => {
    const id = useId();
    const [all, setAll] = useState(false);
    // Entries past the first few that a tick brought into view. They stay until the list
    // is folded again, so unticking one does not pull the control out from under focus.
    const [revealed, setRevealed] = useState<readonly string[]>([]);
    const ticked = state[name].filter((value) => !revealed.includes(value));
    if (ticked.length > 0) setRevealed([...revealed, ...ticked]);
    const counted = facet && 'buckets' in facet ? facet.buckets : [];
    // A ticked value nothing else matches stays in its group, checked, so it can be unticked, and
    // stays under focus once it is, until the answer without it is in.
    const stranded = [...new Set([...answered[name], ...state[name]])]
        .filter((value) => !counted.some((bucket) => bucket.value === value))
        .map((value): { value: string; count?: number } => ({ value }));
    const listed = [...counted, ...stranded];
    const buckets = all
        ? listed
        : listed.filter((bucket, index) => index < SHOWN || revealed.includes(bucket.value));
    const title = TITLES[name];
    const fold = () => {
        setAll(!all);
        setRevealed(state[name]);
    };
    return (
        <Group title={title} id={id} name={name}>
            {buckets.map((bucket) => (
                <label key={bucket.value} className="facet-option">
                    <input
                        type="checkbox"
                        name={name}
                        value={bucket.value}
                        checked={state[name].includes(bucket.value)}
                        onChange={() =>
                            onChange({
                                ...state,
                                [name]: toggled(state[name], bucket.value),
                                page: 1,
                            })
                        }
                    />
                    <span className="facet-label">{bucket.value}</span>
                    {/* A ticked value the answer left out has no count to show. */}
                    {bucket.count !== undefined && <FacetCount n={bucket.count} />}
                </label>
            ))}
            {listed.length > SHOWN && (
                <Button text small aria-expanded={all} aria-controls={id} onClick={fold}>
                    {all
                        ? `Show fewer ${title.toLowerCase()}s`
                        : `Show all ${listed.length} ${title.toLowerCase()}s`}
                </Button>
            )}
        </Group>
    );
};

const PriceFacet = ({ facet, state, onChange }: FacetsProps & { readonly facet: Facet }) => {
    const store = useStoreInfo();
    if (!('ranges' in facet)) return null;
    const bands = facet.ranges.filter((bucket) => bucket.count > 0);
    const choose = (price: PriceBand | undefined) =>
        onChange(price ? { ...state, price, page: 1 } : withoutPrice(state));
    return (
        <Group title={TITLES.price} name="price">
            <label className="facet-option">
                <input
                    type="radio"
                    name="price"
                    checked={state.price === undefined}
                    onChange={() => choose(undefined)}
                />
                <span className="facet-label">Any price</span>
            </label>
            {bands.map((bucket) => {
                const band = bandOf(bucket);
                const text = priceBandText(band, store.currency, store.locale);
                return (
                    <label key={text} className="facet-option">
                        <input
                            type="radio"
                            name="price"
                            checked={sameBand(state.price, band)}
                            onChange={() => choose(band)}
                        />
                        <span className="facet-label">{text}</span>
                        <FacetCount n={bucket.count} />
                    </label>
                );
            })}
        </Group>
    );
};

/**
 * The rating bands worth offering, strictest first. A looser band that finds
 * no more than the stricter one before it adds nothing to choose, unless it
 * is the one chosen. It is not "Any rating", which also keeps what nobody rated.
 */
export const distinctBands = <T extends { readonly from: number; readonly count: number }>(
    bands: readonly T[],
    chosen: number | undefined
): T[] =>
    bands.filter(
        (band, index) =>
            index === 0 || band.count !== bands[index - 1]?.count || chosen === band.from
    );

const RatingFacet = ({
    facet,
    state,
    answered,
    onChange,
}: FacetsProps & { readonly facet: Facet }) => {
    const { locale } = useStoreInfo();
    if (!('ranges' in facet)) return null;
    const counted = facet.ranges.flatMap((bucket) =>
        bucket.count > 0 && bucket.from !== null ? [{ ...bucket, from: bucket.from }] : []
    );
    // A rating the address chose that no band counts stays shown, chosen, so the column and the
    // chip above the results agree on what is on and it can be cleared here too. Cleared, it stays
    // until the answer without it is in, as a ticked value does.
    const chosen = state.rating ?? answered.rating;
    const stranded =
        chosen !== undefined && !counted.some((bucket) => bucket.from === chosen)
            ? [{ from: chosen, count: undefined }]
            : [];
    const bands: { from: number; count: number | undefined }[] = [
        ...distinctBands(counted, chosen),
        ...stranded,
    ].sort((a, b) => b.from - a.from);
    const choose = (rating: number | undefined) =>
        onChange(rating !== undefined ? { ...state, rating, page: 1 } : withoutRating(state));
    return (
        <Group title={TITLES.rating} name="rating">
            <label className="facet-option">
                <input
                    type="radio"
                    name="rating"
                    checked={state.rating === undefined}
                    onChange={() => choose(undefined)}
                />
                <span className="facet-label">Any rating</span>
            </label>
            {bands.map((bucket) => (
                <label key={bucket.from} className="facet-option">
                    <input
                        type="radio"
                        name="rating"
                        checked={state.rating === bucket.from}
                        onChange={() => choose(bucket.from)}
                    />
                    {/*
                     * Seen, the stars a card shows at that rating, then "and up". Heard, the
                     * stars are their number in words, so the band is said in full once.
                     */}
                    <span className="facet-label facet-rating">
                        <Stars average={bucket.from} />
                        <span>
                            <span className="dk-visually-hidden">
                                {count(bucket.from, 'star', 'stars', locale)}
                            </span>
                            {/* The space is outside the hidden words, so the name keeps it. */}
                            {' and up'}
                        </span>
                    </span>
                    {bucket.count !== undefined && <FacetCount n={bucket.count} />}
                </label>
            ))}
        </Group>
    );
};

/**
 * Each kind of filter that has anything to choose, in the order the store lists them, with how many
 * of its choices are on and the choices themselves as the store draws them. A kind turned off stays
 * until the answer without it is in, so none goes from under focus.
 */
export const kindsOf = (props: FacetsProps): FilterKind[] => {
    const { facets, state, answered, categories } = props;
    const facetFor = (name: string) => facets.find((facet) => facet.name === name);
    const counted = (facet: Facet | undefined) =>
        facet !== undefined && 'ranges' in facet && facet.ranges.some((bucket) => bucket.count > 0);
    const kind = (
        name: keyof typeof TITLES,
        chosen: number | undefined,
        choices: ReactNode
    ): FilterKind => ({
        name,
        title: TITLES[name],
        chosen,
        choices,
    });
    const category = facetFor('category');
    const price = facetFor('price');
    const rating = facetFor('rating');
    const below =
        category && 'buckets' in category
            ? childrenOf(categories, answered.category).some(({ id }) =>
                  category.buckets.some((bucket) => bucket.value === id)
              ) ||
              (answered.category !== undefined && categories.has(answered.category))
            : false;
    return [
        ...(category && below
            ? [kind('category', undefined, <CategoryFacet {...props} facet={category} />)]
            : []),
        ...LISTS.flatMap((name) => {
            const facet = facetFor(name);
            const on = state[name].length;
            return on + answered[name].length > 0 ||
                (facet && 'buckets' in facet && facet.buckets.length > 0)
                ? [kind(name, on, <ListFacet {...props} facet={facet} name={name} />)]
                : [];
        }),
        ...(price && counted(price)
            ? [kind('price', state.price ? 1 : 0, <PriceFacet {...props} facet={price} />)]
            : []),
        ...(rating && (counted(rating) || (state.rating ?? answered.rating) !== undefined)
            ? [
                  kind(
                      'rating',
                      state.rating === undefined ? 0 : 1,
                      <RatingFacet {...props} facet={rating} />
                  ),
              ]
            : []),
    ];
};

/**
 * Clears every filter from a drawer, which covers the chips. It is always at the drawer's foot, and
 * off while there is nothing to clear. One that came with the first filter would move an option, or
 * stand where a finger is about to land, and one that left with the last would take focus with it.
 */
export const ClearFilters = ({ state, onChange }: Pick<FacetsProps, 'state' | 'onChange'>) => (
    <Button text off={!hasFilters(state)} onClick={() => onChange(withoutFilters(state))}>
        Clear all filters
    </Button>
);

export const Facets = (props: FacetsProps) => {
    return (
        <form
            className="facets"
            aria-label="Narrow the results"
            onSubmit={(event) => event.preventDefault()}
        >
            {kindsOf(props).map(({ name, choices }) => (
                <Fragment key={name}>{choices}</Fragment>
            ))}
        </form>
    );
};
