import type { SearchQuery } from '../generated/operations.js';

/**
 * The filters a shopper is choosing from, held in place while they choose.
 *
 * The engine lists a facet's values by count and leaves out the ones with no results, so each tick
 * would put the other lists in a new order, and a second tap would land on whatever moved. The
 * values and their order are remembered here for one search, and later answers to it change only
 * the counts.
 */

type Facet = SearchQuery['search']['facets'][number];

/** One of a list's values. It has no count where the answer cannot say what it is. */
export interface Choice {
    readonly value: string;
    readonly count?: number;
}

interface Band {
    readonly from: number | null;
    readonly to: number | null;
    readonly count: number;
}

/** A facet as it is drawn, with its values in the places they are held in. */
export type DrawnFacet =
    | { readonly name: string; readonly buckets: readonly Choice[] }
    | { readonly name: string; readonly ranges: readonly Band[] };

/** A facet's values in order, and the most of them one answer has listed. */
interface Places {
    readonly values: readonly string[];
    readonly most: number;
}

/** The places of every facet, and the search they are for. */
export interface Held {
    readonly search: string;
    readonly facets: Readonly<Record<string, Places>>;
}

const keyOf = (band: Band): string => `${band.from}-${band.to}`;

/**
 * The rating bands worth offering, strictest first. A looser band that finds
 * no more than the stricter one before it adds nothing to choose, unless it
 * is the one chosen. It is not "Any rating", which also keeps what nobody rated.
 */
export const distinctBands = <T extends { readonly from: number | null; readonly count: number }>(
    bands: readonly T[],
    chosen: number | undefined
): T[] =>
    bands.filter(
        (band, index) =>
            index === 0 || band.count !== bands[index - 1]?.count || chosen === band.from
    );

/** What one answer offers of a facet, in its own order. */
const offered = (facet: Facet, rating: number | undefined): string[] => {
    if ('buckets' in facet) return facet.buckets.map((bucket) => bucket.value);
    if (!('ranges' in facet)) return [];
    const counted = facet.ranges.filter((band) => band.count > 0);
    return (facet.name === 'rating' ? distinctBands(counted, rating) : counted).map(keyOf);
};

/**
 * The places to hold after an answer: the ones held already for the same search, with what is new
 * at the end, or the answer's own order where it sets one. Gives back the same object where nothing
 * changes, so holding it again draws nothing.
 */
export const hold = (
    held: Held | undefined,
    search: string,
    facets: readonly Facet[],
    { sets, rating }: { readonly sets: boolean; readonly rating: number | undefined }
): Held => {
    const before = held?.search === search && !sets ? held.facets : {};
    const next: Held = {
        search,
        facets: Object.fromEntries(
            facets.map((facet) => {
                const values = offered(facet, rating);
                const places = before[facet.name];
                return [
                    facet.name,
                    {
                        values: [...new Set([...(places?.values ?? []), ...values])],
                        most: Math.max(places?.most ?? 0, values.length),
                    },
                ];
            })
        ),
    };
    return held && JSON.stringify(held) === JSON.stringify(next) ? held : next;
};

/** An answer's facets with their values in the places held for them. */
export const inPlace = (held: Held, facets: readonly Facet[]): DrawnFacet[] =>
    facets.flatMap((facet): DrawnFacet[] => {
        const { name } = facet;
        const { values, most } = held.facets[name] ?? { values: [], most: 0 };
        if ('buckets' in facet) {
            const counts = new Map(facet.buckets.map((bucket) => [bucket.value, bucket.count]));
            // The engine cuts a long list short, always at the same length. An answer that lists
            // fewer values than another did is whole, so what it leaves out has no results. One
            // that lists as many may be cut, so a value it leaves out has a count nobody knows.
            const whole = facet.buckets.length < most;
            return [
                {
                    name,
                    buckets: values.map((value) => {
                        const count = counts.get(value) ?? (whole ? 0 : undefined);
                        return { value, ...(count !== undefined && { count }) };
                    }),
                },
            ];
        }
        // A band goes in its own place, since the answer lists every one, whatever it counts.
        return 'ranges' in facet
            ? [{ name, ranges: facet.ranges.filter((band) => values.includes(keyOf(band))) }]
            : [];
    });
