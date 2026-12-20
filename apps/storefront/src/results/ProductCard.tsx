import type { ReactNode } from 'react';

import { isPlainClick } from '../app/StateLink.jsx';
import { useStoreInfo } from '../app/StoreContext.jsx';
import { count, formatCount } from '../format/count.js';
import { formatPriceRange } from '../format/money.js';
import { formatAverage, ratingText } from '../format/rating.js';
import type { CardFragment, SearchQuery } from '../generated/operations.js';
import { Swatch } from '../search/Swatch.jsx';
import { Stars } from './Stars.jsx';

export type Hit = SearchQuery['search']['items'][number];

export interface ProductCardProps {
    readonly product: CardFragment;
    /** Where the card leads, so it is a real link that opens in a new tab too. */
    readonly href: string;
    readonly onOpen: () => void;
    /** What a page draws in the link, handed the store's own content. */
    readonly draw?: ((content: ReactNode) => ReactNode) | undefined;
    /** Why the product ranked where it did, shown in explain mode. */
    readonly explain?: ExplainProps | undefined;
}

interface ExplainProps {
    readonly rank: number;
    readonly hit: Hit;
    /** Whether a phrase was typed, so "did not match it" means something. */
    readonly phrase: boolean;
}

type Match = NonNullable<Hit['explanation']>['matches'][number];
type Effect = NonNullable<Hit['explanation']>['rules'][number];

const ROUTES: Partial<Record<Match['route'], (match: Match) => string>> & {
    readonly EXACT: (match: Match) => string;
} = {
    EXACT: (m) => `"${m.typed}" matched "${m.matched}" in the ${m.field}`,
    PREFIX: (m) => `"${m.typed}" is the start of "${m.matched}" in the ${m.field}`,
    SYNONYM: (m) => `"${m.typed}" is a synonym of "${m.matched}" in the ${m.field}`,
    CORRECTED: (m) => `"${m.typed}" is one typo away from "${m.matched}" in the ${m.field}`,
};

/** A route the page does not know yet still reads as a match. */
const matchText = (match: Match): string => (ROUTES[match.route] ?? ROUTES.EXACT)(match);

type Popularity = NonNullable<NonNullable<Hit['explanation']>['popularity']>;

/** What the opens did, in the shopper's words: in how many visits, and by how much. */
const popularityText = ({ clicks, weight }: Popularity, locale: string): string =>
    `Opened from the results in ${count(clicks, 'earlier visit', 'earlier visits', locale)}, score raised by ${Math.round((weight - 1) * 100)}%`;

const effectText = (effect: Effect): string => {
    const weight = effect.weight === null ? '' : ` ${effect.weight}×`;
    if (effect.action === 'PIN') return `Pinned to the top by rule ${effect.ruleId}`;
    if (effect.action === 'BOOST') return `Boosted${weight} by rule ${effect.ruleId}`;
    return `Buried${weight} by rule ${effect.ruleId}`;
};

/**
 * Why one result ranked where it did, in plain words, in the order the
 * question is asked: where it landed, what a rule did to it, what the
 * clicks collected so far did, then what it matched. Rendered only once
 * the answer carrying the explanation has landed, so turning explain mode
 * on never shows a bare rank.
 */
const Explanation = ({ rank, hit, phrase }: ExplainProps) => {
    const { locale } = useStoreInfo();
    if (!hit.explanation) return null;
    const { matches, rules, popularity } = hit.explanation;
    return (
        // Written out, since Safari drops a list's role where its markers are taken off.
        <ul className="card-explain" aria-label={`Why this is result ${rank}`} role="list">
            <li>
                Result {rank}
                {hit.score !== undefined && `, score ${hit.score.toFixed(2)}`}
            </li>
            {hit.product.membersOnly && <li>Shown to members only</li>}
            {rules.map((effect, index) => (
                <li
                    key={`${effect.ruleId}-${effect.action}-${index}`}
                    className="card-explain-rule"
                >
                    {effectText(effect)}
                </li>
            ))}
            {popularity && <li>{popularityText(popularity, locale)}</li>}
            {matches.map((match, index) => (
                <li key={index}>{matchText(match)}</li>
            ))}
            {phrase && matches.length === 0 && rules.length > 0 && (
                <li>Did not match the search</li>
            )}
        </ul>
    );
};

/**
 * A product as one of the design kit's tiles: one link, its swatch the picture at its start, named
 * by the product's name first with a pause after it, then its brand, its price and its rating, and
 * the reasons it ranked there listed under it in explain mode. The link carries the product's sku,
 * which is how focus finds the card again when the product closes.
 */
export const ProductCard = ({ product, draw, href, onOpen, explain }: ProductCardProps) => {
    const { locale } = useStoreInfo();
    const content = (
        <>
            <Swatch
                className="dk-row-picture"
                color={product.colors[0]}
                brand={product.brand.name}
            />
            <span className="dk-row-text">
                <span className="dk-row-title">{product.name}</span>
                <span className="dk-visually-hidden">,</span>{' '}
                <span className="dk-row-detail">{product.brand.name}</span>
                <span className="card-price">
                    {formatPriceRange(product.price.min, product.price.max, locale)}
                </span>
                {product.price.memberPrice && <span className="card-member">Member price</span>}
                {/* Every card has a rating line, so one with none reads as none rather than as missing. */}
                {product.rating && product.rating.count > 0 ? (
                    <span className="dk-row-detail card-rating">
                        {/* What is seen, hidden from a screen reader in one place. */}
                        <span className="card-rating-seen" aria-hidden="true">
                            <Stars average={product.rating.average} />
                            <span className="card-rating-average">
                                {formatAverage(product.rating.average, locale)}
                            </span>
                            <span>({formatCount(product.rating.count, locale)})</span>
                        </span>
                        {/* The rating in words, said once in place of the stars and the figures. */}
                        <span className="dk-visually-hidden">
                            {ratingText(product.rating.average, product.rating.count, locale)}
                        </span>
                    </span>
                ) : (
                    <span className="dk-row-detail card-rating">No ratings yet</span>
                )}
                {!product.inStock && <span className="card-stock">Out of stock</span>}
            </span>
            <span className="dk-row-sign" aria-hidden="true">
                ›
            </span>
        </>
    );
    return (
        <li>
            <a
                className="dk-row"
                href={href}
                data-sku={product.sku}
                onClick={(event) => {
                    if (!isPlainClick(event)) return;
                    event.preventDefault();
                    onOpen();
                }}
            >
                {draw?.(content) ?? content}
            </a>
            {explain && <Explanation {...explain} />}
        </li>
    );
};
