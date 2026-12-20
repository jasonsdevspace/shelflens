import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import type { CardFragment } from '../generated/operations.js';
import { card } from './card.jsx';

const usd = (amount: number) => ({ amount, currency: 'USD' });

const jacket: CardFragment = {
    sku: 'SL-1',
    name: 'Ridgeback Relaxed Puffer Jacket',
    brand: { name: 'Ridgeback' },
    colors: ['Rust'],
    price: { memberPrice: false, listPrice: null, min: usd(34500), max: usd(36000) },
    rating: { average: 5, count: 544 },
    inStock: true,
    membersOnly: false,
};

it('the card the guide shows says what a shopper has to know', () => {
    const { rerender } = render(<a href="./">{card({ product: jacket, lead: 'Rust' }, null)}</a>);
    const link = screen.getByRole('link');
    expect(link).toHaveTextContent(/^Ridgeback Relaxed Puffer Jacket, \$345 to \$360$/);
    const sold = { ...jacket, inStock: false, price: { ...jacket.price, memberPrice: true } };
    rerender(<a href="./">{card({ product: sold, lead: 'Rust' }, null)}</a>);
    expect(link).toHaveTextContent('Member price');
    expect(link).toHaveTextContent('Out of stock');
});
