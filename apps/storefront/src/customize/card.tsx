import type { Part, ShownCard } from '../app/parts.js';
import { useStoreInfo } from '../app/StoreContext.jsx';
import { formatPriceRange } from '../format/money.js';
import { COLOR_VALUES } from '../search/Swatch.jsx';

const Card = ({ product, lead = '' }: ShownCard) => {
    const { locale } = useStoreInfo();
    return (
        <>
            <svg className="dk-row-picture" viewBox="0 0 2 1" aria-hidden="true">
                <rect width="2" height="1" fill={COLOR_VALUES[lead] ?? 'none'} />
            </svg>
            <span className="dk-row-text">
                <span className="dk-row-title">{product.name}</span>
                <span className="dk-visually-hidden">,</span>{' '}
                <span>{formatPriceRange(product.price.min, product.price.max, locale)}</span>
                {product.price.memberPrice && <span>Member price</span>}
                {!product.inStock && <span>Out of stock</span>}
            </span>
        </>
    );
};

export const card: Part<ShownCard> = (shown, content) => {
    // Leave a product with no rating as the store draws it.
    const { rating } = shown.product;
    if (!rating) return content;

    // Add a label to one with many ratings.
    if (rating.count >= 1000) {
        return (
            <>
                {content} <span className="dk-badge">Popular</span>
            </>
        );
    }

    // Replace the rest with a card that leads with a color.
    return <Card {...shown} />;
};
