export { categoryNames } from './categories.js';
export {
    generateCatalog,
    /** @public */
    type GenerateOptions,
    slugify,
} from './generate.js';
export { packCatalog, PACKED_CATALOG_FILE, type PackedCatalog, unpackCatalog } from './pack.js';
export {
    type Brand,
    type Catalog,
    type Category,
    CUSTOMER_GROUPS,
    type CustomerGroup,
    /** @public */
    type PriceRange,
    type Product,
    /** @public */
    type Rating,
    type Variant,
} from './types.js';
export { SYNONYM_SUGGESTIONS } from './words.js';
