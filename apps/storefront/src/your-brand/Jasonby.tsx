import type { Layout, Part, ProductPieces, ShownCard } from '../app/parts.js';
import type { OtherLook } from '../app/Portfolio.jsx';
import { useStoreInfo } from '../app/StoreContext.jsx';
import { serializeSearchState } from '../app/url.js';
import { useUrlState } from '../app/useUrlState.js';
import { formatCount } from '../format/count.js';
import { listOf } from '../format/list.js';
import { formatPriceRange } from '../format/money.js';
import { formatAverage, ratingText } from '../format/rating.js';
import { memberLine } from '../product/lines.js';
import { Stars } from '../results/Stars.jsx';
import { COLOR_VALUES } from '../search/Swatch.jsx';
import type { Suggestion } from '../search/useSuggestions.js';
import { topRated } from './top-rated.js';

/**
 * Jasonby's logo, which the masthead draws inside its link home: a plain J with one slanted cut
 * through its stem, on a yellow tile, and the name beside it. The name is drawn as shapes, so it is
 * the same on every device, over the word itself, which a screen reader hears. The tile keeps its
 * own two colors wherever it is drawn, forced colors included. The browser's tab has the J with no
 * cut, drawn again for that size in the `icon.svg` beside the page's HTML.
 */
export const JasonbyLogo = () => (
    <>
        <svg className="jasonby-logo" viewBox="0 0 124 32" aria-hidden="true" focusable="false">
            <rect width="32" height="32" rx="7" fill="#FFC82E" />
            <path
                d="M19 4.5H25.5V12.5L19 15.75ZM6.5 17H13V18A3 3 0 0 0 19 18L25.5 14.75V18A9.5 9.5 0 0 1 6.5 18Z"
                fill="#171812"
            />
            <path
                className="jasonby-name"
                fillRule="evenodd"
                d="M48.2 9H50.8V18.6A4.4 4.4 0 0 1 42 18.6V18H44.6V18.6A1.8 1.8 0 0 0 48.2 18.6ZM55.8 9H59L63 23H60.2L59.4 20H55.4L54.6 23H51.8ZM57.4 12.9L56.1 17.6H58.7ZM73.2 13.15A4.15 4.15 0 0 0 69.05 9H68.15A4.15 4.15 0 0 0 68.15 17.3H69.05A1.55 1.55 0 0 1 69.05 20.4H68.15A1.55 1.55 0 0 1 66.6 18.85H64A4.15 4.15 0 0 0 68.15 23H69.05A4.15 4.15 0 0 0 69.05 14.7H68.15A1.55 1.55 0 0 1 68.15 11.6H69.05A1.55 1.55 0 0 1 70.6 13.15ZM80.1 9A5.2 5.2 0 0 1 85.3 14.2V17.8A5.2 5.2 0 0 1 74.9 17.8V14.2A5.2 5.2 0 0 1 80.1 9ZM80.1 11.6A2.6 2.6 0 0 0 77.5 14.2V17.8A2.6 2.6 0 0 0 82.7 17.8V14.2A2.6 2.6 0 0 0 80.1 11.6ZM87.4 9H90.3L94.8 17.8V9H97.4V23H94.5L90 14.2V23H87.4ZM100.3 9H105.7A3.7 3.7 0 0 1 108 15.6A4 4 0 0 1 105.9 23H100.3ZM102.9 11.4V14.2H105.4A1.4 1.4 0 0 0 105.4 11.4ZM102.9 16.6V20.6H105.6A2 2 0 0 0 105.6 16.6ZM111.1 9H114L116.6 14.7L119.2 9H122.1L117.9 17.6V23H115.3V17.6Z"
            />
        </svg>
        <span className="dk-visually-hidden">Jasonby</span>
    </>
);

/** The store as ShelfLens, which the line and the footer both lead back to. */
export const shelfLens: OtherLook = {
    href: import.meta.env.BASE_URL,
    words: 'See this page as ShelfLens',
};

/**
 * Jasonby's line, which says the brand is made up and links to the same page as ShelfLens, on the
 * search the visitor is on. It is there when the store arrives and never changes but for where its
 * link leads, so it is read in its place and is no live region.
 */
const Line = () => {
    const [state] = useUrlState();
    return (
        <p className="jasonby-line">
            Jasonby is a <span className="jasonby-whole">made-up</span> brand.{' '}
            <a href={`${shelfLens.href}${serializeSearchState(state)}`}>{shelfLens.words}</a>
        </p>
    );
};

/** The line above a product, since the results have it beside their heading. */
export const Banner = () => {
    const [state] = useUrlState();
    return state.product === undefined ? null : <Line />;
};

type SuggestedProduct = Extract<Suggestion, { readonly kind: 'product' }>['product'];

/**
 * A product among the suggestions: a block of its first color, its whole name, then its price, its
 * rating and whether the price is a member's, on a line that wraps where it must. The block is a
 * drawing, so forced colors leave it its color. The words are read in the order they are seen, with
 * a pause between them, and the rating once, in words.
 */
const JasonbyProduct = ({ product }: { readonly product: SuggestedProduct }) => {
    const { locale } = useStoreInfo();
    const { price, rating } = product;
    return (
        <span className="jasonby-product">
            <svg className="jasonby-color" aria-hidden="true" focusable="false">
                <rect
                    width="100%"
                    height="100%"
                    fill={COLOR_VALUES[product.colors[0] ?? ''] ?? 'none'}
                />
            </svg>
            <span className="dk-row-text jasonby-words">
                <span className="dk-row-title">{product.name}</span>
                <span className="dk-visually-hidden">,</span>{' '}
                <span className="dk-row-detail jasonby-facts">
                    <span className="jasonby-price">
                        {formatPriceRange(price.min, price.max, locale)}
                    </span>
                    <span className="dk-visually-hidden">,</span>{' '}
                    {rating && rating.count > 0 ? (
                        <>
                            <span className="jasonby-rating" aria-hidden="true">
                                <Stars average={rating.average} />
                                {formatAverage(rating.average, locale)} (
                                {formatCount(rating.count, locale)})
                            </span>
                            <span className="dk-visually-hidden">
                                {ratingText(rating.average, rating.count, locale)}
                            </span>
                        </>
                    ) : (
                        <span>No ratings yet</span>
                    )}
                    {price.memberPrice && (
                        <>
                            <span className="dk-visually-hidden">,</span>{' '}
                            <span className="jasonby-price">Member price</span>
                        </>
                    )}
                </span>
            </span>
        </span>
    );
};

/**
 * What Jasonby draws in the search box's list: a product its own way, and a phrase as the store
 * does.
 */
export const jasonbySuggestion: Part<Suggestion> = (suggestion, content) =>
    suggestion.kind === 'product' ? <JasonbyProduct product={suggestion.product} /> : content;

/** How wide a color that does not lead is, where the field is 2 wide. */
const BAND = 0.24;

/** A product's colors, the one it leads with first. */
const colorsOf = ({ product, lead }: Pick<ProductPieces, 'product' | 'lead'> | ShownCard) =>
    lead === undefined
        ? product.colors
        : [lead, ...product.colors.filter((color) => color !== lead)];

/**
 * A product's colors as a field, the rest in bands at its end and the first in all the room they
 * leave. It is 2 to 1 on a card and 4 to 3 on the product's own page.
 */
const Field = ({
    colors,
    className = 'dk-row-picture',
    tall = 1,
}: {
    readonly colors: readonly string[];
    readonly className?: string;
    /** Its height, where it is 2 wide. */
    readonly tall?: number;
}) => {
    const wide = 2 - BAND * Math.max(colors.length - 1, 0);
    return (
        <svg
            className={className}
            viewBox={`0 0 2 ${String(tall)}`}
            aria-hidden="true"
            focusable="false"
        >
            <g className="jasonby-field">
                {(colors.length > 0 ? colors : ['']).map((color, index) => (
                    <rect
                        key={color}
                        x={index === 0 ? 0 : wide + (index - 1) * BAND}
                        width={index === 0 ? wide : BAND}
                        height={tall}
                        fill={COLOR_VALUES[color] ?? 'none'}
                        vectorEffect="non-scaling-stroke"
                    />
                ))}
            </g>
        </svg>
    );
};

/** A pause for a screen reader between two things a card says. */
const Pause = () => (
    <>
        <span className="dk-visually-hidden">,</span>{' '}
    </>
);

/**
 * What Jasonby draws in a product's card: its colors, led by the one filtered by, then its name, its
 * price with its rating, and what else there is to say. The color it leads with is named and the
 * rest are counted, and a screen reader hears them all.
 */
const JasonbyCard = ({ product, lead }: ShownCard) => {
    const { locale } = useStoreInfo();
    const { price, rating } = product;
    const colors = colorsOf({ product, lead });
    return (
        <>
            <Field colors={colors} />
            <span className="dk-row-text">
                <span className="dk-row-title">{product.name}</span>
                <Pause />
                <span className="jasonby-said jasonby-cost">
                    <span>{formatPriceRange(price.min, price.max, locale)}</span>
                    <Pause />
                    <span className="jasonby-rated">
                        {rating && rating.count > 0 ? (
                            <>
                                <span aria-hidden="true">
                                    <span className="jasonby-star">★</span>&nbsp;
                                    {formatAverage(rating.average, locale)}{' '}
                                    <span className="dk-row-detail">
                                        ({formatCount(rating.count, locale)})
                                    </span>
                                </span>
                                <span className="dk-visually-hidden">
                                    {ratingText(rating.average, rating.count, locale)}
                                </span>
                            </>
                        ) : (
                            <span className="dk-row-detail">No ratings yet</span>
                        )}
                    </span>
                </span>
                {price.memberPrice && (
                    <>
                        <Pause />
                        <span className="dk-row-detail jasonby-member">
                            {memberLine(price, locale)}
                        </span>
                    </>
                )}
                {!product.inStock && (
                    <>
                        <Pause />
                        <span>Out of stock</span>
                    </>
                )}
                {(topRated(rating) || colors.length > 0) && (
                    <>
                        <Pause />
                        <span className="jasonby-said jasonby-last">
                            {topRated(rating) && (
                                <>
                                    <span className="dk-badge">Top rated</span>
                                    {colors.length > 0 && <Pause />}
                                </>
                            )}
                            {colors.length > 0 && (
                                <span className="dk-row-detail">
                                    <span aria-hidden="true">
                                        {lead}
                                        {colors.length > 1 &&
                                            ` +\u00a0${String(colors.length - 1)}\u00a0more`}
                                    </span>
                                    <span className="dk-visually-hidden">
                                        Comes in {listOf(colors)}
                                    </span>
                                </span>
                            )}
                        </span>
                    </>
                )}
            </span>
        </>
    );
};

/** What Jasonby draws in every card: the results, what is offered when nothing matches and the rail. */
export const jasonbyCard: Part<ShownCard> = (card) => <JasonbyCard {...card} />;

/**
 * Where Jasonby puts the store's pieces: the logo, the categories and the search field in a dark
 * band, who the visitor shops as beside the demo's two buttons in the strip, the results on the
 * whole width under one line of controls, with the drawers opening from the right, and an open
 * product's colors beside its name.
 */
export const jasonbyLayout: Layout = {
    masthead: ({ brand, categories, search }) => (
        <div className="dk-look dk-look-dark jasonby-band">
            {brand}
            <div className="jasonby-categories">{categories}</div>
            <div className="jasonby-search">{search}</div>
        </div>
    ),
    tools: ({ viewer, explain, rules, tour }) => (
        <>
            {viewer}
            {explain}
            {rules}
            {tour}
        </>
    ),
    results: ({ trail, heading, filters, sort, chips, explain, rules, edit, products }) => (
        <>
            {trail}
            <div className="jasonby-title">
                {heading}
                <Line />
            </div>
            <div className="jasonby-bar">
                {filters}
                {sort}
                {chips}
            </div>
            <div className="jasonby-bar">
                {explain}
                {rules}
                {edit}
            </div>
            {products}
        </>
    ),
    product: ({ product, lead, back, summary, description, sizes, rail }) => {
        const colors = colorsOf({ product, lead });
        const top = topRated(product.rating);
        return (
            <>
                {back}
                <div className="jasonby-view">
                    {colors.length > 0 && (
                        <Field className="jasonby-picture" colors={colors} tall={1.5} />
                    )}
                    <div>
                        {summary}
                        <p className="jasonby-said">
                            {top && <span className="dk-badge">Top rated</span>}
                            {top && colors.length > 0 && <Pause />}
                            {colors.length > 0 && <span>Comes in {listOf(colors)}</span>}
                        </p>
                        {description}
                    </div>
                </div>
                {sizes}
                <div className="jasonby-rail">{rail}</div>
            </>
        );
    },
    drawers: 'end',
};
