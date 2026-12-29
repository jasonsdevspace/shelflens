import type { Catalog, PriceRange, Product, Variant } from './types.js';

/**
 * The catalog in the short form the site ships, and back again.
 *
 * A catalog says most things more than once, and the worker downloads all of it before the first
 * search. This form writes each thing once, a field at a time for every product together, since the
 * values of one field are alike and compress well:
 *
 * - **A variant is its place.** Every product comes in every one of its colors and sizes, in order,
 *   so the place says the color, the size and the code. What is written is a 1 or a 0 for whether
 *   each is in stock, and the prices of the sizes.
 * - **What can be worked out is left out.** That is the brand's name, the category's path and the
 *   price ranges.
 *
 * The file is named for this layout, `catalog.packed-1.json`, and nothing inside it says which
 * layout it has. Change the layout and change the name with it, so a worker is never handed a layout
 * it cannot read from a copy the browser kept.
 */

/** The name the site ships the file under, which changes whenever the layout does. */
export const PACKED_CATALOG_FILE = 'catalog.packed-1.json';

/** One price for every size, or one for each size in order. */
type Prices = number | readonly number[];

/** What the short form writes for a product. */
interface PackedProduct extends Omit<Product, 'brand' | 'categoryPath' | 'variants' | 'price'> {
    /** A 1 for each variant in stock and a 0 for each that is not, color by color. */
    readonly stock: string;
    readonly prices: Prices;
    readonly memberPrices: Prices;
}

/** The values of each field, in the order of the products. */
type Columns<Row> = { readonly [Field in keyof Row]: readonly Row[Field][] };

/** @public */
export interface PackedCatalog extends Omit<Catalog, 'products'> {
    readonly products: Columns<PackedProduct>;
}

/** One price where every size costs the same, as most products do. */
const shortest = (prices: readonly number[]): Prices => {
    const [first] = prices;
    return first !== undefined && prices.every((price) => price === first) ? first : prices;
};

const packProduct = (product: Product): PackedProduct => {
    // The first color's variants, since a size costs the same in every color.
    const bySize = product.variants.slice(0, product.sizes.length);
    return {
        ...product,
        stock: product.variants.map(({ inStock }) => (inStock ? '1' : '0')).join(''),
        prices: shortest(bySize.map(({ price }) => price)),
        memberPrices: shortest(bySize.map(({ memberPrice }) => memberPrice)),
    };
};

/**
 * The catalog in its short form. It is opened again and compared, so a catalog that does not fit
 * the layout, such as one with a color not made in every size, is refused here and not in a
 * visitor's search.
 */
export const packCatalog = (catalog: Catalog): PackedCatalog => {
    const rows = catalog.products.map(packProduct);
    const column = <Field extends keyof PackedProduct>(field: Field) =>
        rows.map((row) => row[field]);
    const packed: PackedCatalog = {
        ...catalog,
        products: {
            sku: column('sku'),
            name: column('name'),
            description: column('description'),
            brandId: column('brandId'),
            categoryId: column('categoryId'),
            colors: column('colors'),
            sizes: column('sizes'),
            material: column('material'),
            tags: column('tags'),
            stock: column('stock'),
            prices: column('prices'),
            memberPrices: column('memberPrices'),
            rating: column('rating'),
            visibleTo: column('visibleTo'),
            position: column('position'),
            createdAt: column('createdAt'),
        },
    };
    // As text, so a field left out or out of its order counts as a difference too.
    const { products } = unpackCatalog(packed);
    for (const [index, product] of catalog.products.entries()) {
        if (JSON.stringify(products[index]) !== JSON.stringify(product)) {
            throw new Error(`the product ${product.sku} does not fit the packed catalog's layout`);
        }
    }
    return packed;
};

const priceAt = (prices: Prices, size: number): number =>
    typeof prices === 'number' ? prices : (prices[size] ?? Number.NaN);

const rangeOf = (prices: Prices): PriceRange =>
    typeof prices === 'number'
        ? { min: prices, max: prices }
        : { min: Math.min(...prices), max: Math.max(...prices) };

const variantsOf = ({
    sku,
    colors,
    sizes,
    stock,
    prices,
    memberPrices,
}: Pick<
    PackedProduct,
    'sku' | 'colors' | 'sizes' | 'stock' | 'prices' | 'memberPrices'
>): Variant[] =>
    colors.flatMap((color, colorIndex) =>
        sizes.map((size, sizeIndex) => ({
            sku: `${sku}-${colorIndex + 1}${sizeIndex + 1}`,
            color,
            size,
            price: priceAt(prices, sizeIndex),
            memberPrice: priceAt(memberPrices, sizeIndex),
            inStock: stock[colorIndex * sizes.length + sizeIndex] === '1',
        }))
    );

/** The value for one product, from a field's column or a list the catalog looks things up in. */
const found = <T>(value: T | undefined): T => {
    if (value === undefined) throw new Error('the packed catalog is missing a value');
    return value;
};

/** The catalog as it was before it was packed, field for field and in the same order. */
export const unpackCatalog = ({ products: columns, ...rest }: PackedCatalog): Catalog => {
    const brands = new Map(rest.brands.map(({ id, name }) => [id, name]));
    const paths = new Map(rest.categories.map(({ id, path }) => [id, path]));
    const products = columns.sku.map((sku, index): Product => {
        const at = <T>(column: readonly T[]): T => found(column[index]);
        const brandId = at(columns.brandId);
        const categoryId = at(columns.categoryId);
        const colors = at(columns.colors);
        const sizes = at(columns.sizes);
        const prices = at(columns.prices);
        const memberPrices = at(columns.memberPrices);
        return {
            sku,
            name: at(columns.name),
            description: at(columns.description),
            brandId,
            brand: found(brands.get(brandId)),
            categoryId,
            categoryPath: found(paths.get(categoryId)),
            colors,
            sizes,
            material: at(columns.material),
            tags: at(columns.tags),
            variants: variantsOf({
                sku,
                colors,
                sizes,
                stock: at(columns.stock),
                prices,
                memberPrices,
            }),
            price: { guest: rangeOf(prices), member: rangeOf(memberPrices) },
            rating: at(columns.rating),
            visibleTo: at(columns.visibleTo),
            position: at(columns.position),
            createdAt: at(columns.createdAt),
        };
    });
    return { ...rest, products };
};
