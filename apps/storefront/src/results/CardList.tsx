import { useStoreInfo } from '../app/StoreContext.jsx';
import { type SearchState, serializeSearchState } from '../app/url.js';
import type { Navigate } from '../app/useUrlState.js';
import type { CardFragment } from '../generated/operations.js';
import { ProductCard, type ProductCardProps } from './ProductCard.jsx';

/** The color to lead with: the first one filtered by that the product comes in, or its own first. */
export const leadOf = (
    product: Pick<CardFragment, 'colors'>,
    filtered: SearchState['color']
): string | undefined =>
    filtered.find((color) => product.colors.includes(color)) ?? product.colors[0];

/**
 * Products as the design kit's tiles, each a link to its own page over the
 * state the list is shown in, so closing the product comes back to the same
 * list. The tiles flow into columns, each swatch small beside the words, and
 * in explain mode stand in one column, so a ranking reads top to bottom with
 * each card's reasons under it.
 */
export const CardList = ({
    products,
    state,
    navigate,
    label,
    onOpened,
    explainOf,
    colors = state.color,
}: {
    readonly products: readonly CardFragment[];
    readonly state: SearchState;
    readonly navigate: Navigate;
    /** What the list is, left out where a heading names its section already. */
    readonly label?: string;
    /** Told which card was opened and at what place, before the page moves to it. */
    readonly onOpened?: (sku: string, index: number) => void;
    /** Why the product at this place ranked there, given only in explain mode. */
    readonly explainOf?: ((index: number) => ProductCardProps['explain']) | undefined;
    /** The colors the products were filtered by, where the address is already ahead of them. */
    readonly colors?: SearchState['color'];
}) => {
    const card = useStoreInfo().parts?.card;
    return (
        // Written out, since Safari drops a list's role where its markers are taken off.
        <ul
            className={
                explainOf
                    ? 'dk-rows dk-rows-tiles'
                    : `dk-rows dk-rows-tiles dk-rows-columns dk-rows-pictures-${card ? 'flush' : 'beside'}`
            }
            aria-label={label}
            role="list"
        >
            {products.map((product, index) => (
                <ProductCard
                    key={product.sku}
                    product={product}
                    draw={
                        card &&
                        ((content) =>
                            card(
                                {
                                    product,
                                    lead: leadOf(product, colors),
                                },
                                content
                            ))
                    }
                    href={serializeSearchState({ ...state, product: product.sku })}
                    onOpen={() => {
                        onOpened?.(product.sku, index);
                        navigate({ ...state, product: product.sku });
                    }}
                    explain={explainOf?.(index)}
                />
            ))}
        </ul>
    );
};
