import type { Layout, Part } from '../app/parts.js';
import type { OtherLook } from '../app/Portfolio.jsx';
import { useStoreInfo } from '../app/StoreContext.jsx';
import { serializeSearchState } from '../app/url.js';
import { useUrlState } from '../app/useUrlState.js';
import { formatCount } from '../format/count.js';
import { formatPriceRange } from '../format/money.js';
import { formatAverage, ratingText } from '../format/rating.js';
import { Stars } from '../results/Stars.jsx';
import { COLOR_VALUES } from '../search/Swatch.jsx';
import type { Suggestion } from '../search/useSuggestions.js';

/**
 * Jasonby's logo, which the masthead draws inside its link home: a signpost that reads as a J on a
 * yellow tile, and the name beside it. The name is drawn as shapes, so it is the same on every
 * device, over the word itself, which a screen reader hears. The tile keeps its own two colors
 * wherever it is drawn, forced colors included.
 */
export const JasonbyLogo = () => (
    <>
        <svg className="jasonby-logo" viewBox="0 0 124 32" aria-hidden="true" focusable="false">
            <rect width="32" height="32" rx="4" fill="#FFC82E" />
            <path
                d="M11 5H22L27 8.5L22 12H20V20A7 7 0 0 1 6 20V18H11V20A2 2 0 0 0 15 20V12H11Z"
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

/**
 * Where Jasonby puts the store's pieces: the logo, the categories and the search field in a dark
 * band, who the visitor shops as beside the demo's two buttons in the strip, and the results on the
 * whole width under one line of controls, with the drawers opening from the right.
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
            <div className="jasonby-products">{products}</div>
        </>
    ),
    drawers: 'end',
};
