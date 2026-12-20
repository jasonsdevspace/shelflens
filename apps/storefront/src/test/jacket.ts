import type { ProductPieces } from '../app/parts.js';

const usd = (amount: number) => ({ amount, currency: 'USD' });

/** A product as its own page reads it, for a test that draws one with no store behind it. */
export const jacket: ProductPieces['product'] = {
    sku: 'SL-1',
    name: 'Ridgeback Relaxed Puffer Jacket',
    description: 'A jacket for wet fields and long walks.',
    material: 'Fleece',
    colors: ['Rust', 'Heather Gray', 'Mustard'],
    sizes: ['S'],
    inStock: true,
    brand: { name: 'Ridgeback' },
    categoryPath: [{ id: 'clothing', name: 'Clothing' }],
    membersOnly: false,
    price: { memberPrice: false, listPrice: null, min: usd(34500), max: usd(36000) },
    rating: { average: 5, count: 544 },
    variants: [{ sku: 'SL-1-S', color: 'Rust', size: 'S', inStock: true, price: usd(34500) }],
};
