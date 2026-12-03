import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { parseSearchState } from '../app/url.js';
import type { CardFragment } from '../generated/operations.js';
import { CardList } from './CardList.jsx';

const product = (sku: string): CardFragment => ({
    sku,
    name: `Jacket ${sku}`,
    brand: { name: 'Ridgeback' },
    colors: ['Charcoal'],
    price: {
        min: { amount: 34500, currency: 'USD' },
        max: { amount: 34500, currency: 'USD' },
        memberPrice: false,
    },
    rating: null,
    inStock: true,
    membersOnly: false,
});

const products = [product('SL-1'), product('SL-2')];

const list = (explain: boolean) =>
    render(
        <CardList
            label="Products"
            products={products}
            state={parseSearchState('')}
            navigate={() => undefined}
            explainOf={
                explain
                    ? (index) => ({
                          rank: index + 1,
                          hit: { product: products[index] ?? product('SL-0') },
                          phrase: false,
                      })
                    : undefined
            }
        />
    );

describe('the cards', () => {
    it('are the kit’s tiles in columns, with each picture beside the words', () => {
        list(false);
        const cards = screen.getByRole('list', { name: 'Products' });
        expect(cards).toHaveClass(
            'dk-rows',
            'dk-rows-tiles',
            'dk-rows-columns',
            'dk-rows-pictures-beside'
        );
        expect(screen.getAllByRole('link').map((link) => link.dataset['sku'])).toEqual([
            'SL-1',
            'SL-2',
        ]);
    });

    it('stand in one column in explain mode', () => {
        list(true);
        const cards = screen.getByRole('list', { name: 'Products' });
        expect(cards).toHaveClass('dk-rows', 'dk-rows-tiles');
        expect(cards).not.toHaveClass('dk-rows-columns');
    });
});
