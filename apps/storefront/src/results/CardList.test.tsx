import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Parts } from '../app/parts.js';
import { storeInfoOf, StoreProvider } from '../app/StoreContext.jsx';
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
        listPrice: null,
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

describe('a page that draws its own cards', () => {
    const colored = (sku: string, colors: string[]) => ({ ...product(sku), colors });
    const drawn = (
        card: NonNullable<Parts['card']>,
        shown: readonly CardFragment[],
        { address = '', colors }: { address?: string; colors?: string[] } = {}
    ) =>
        render(
            <StoreProvider value={{ ...storeInfoOf(undefined), parts: { card } }}>
                <CardList
                    label="Products"
                    products={shown}
                    state={parseSearchState(address)}
                    navigate={() => undefined}
                    {...(colors && { colors })}
                />
            </StoreProvider>
        );

    it.each([
        ['its own first color, with none filtered by', '', undefined, 'Sand'],
        ['the color filtered by', '?color=Navy', undefined, 'Navy'],
        [
            'the first in the address that it comes in',
            '?color=Rust&color=Navy&color=Sand',
            undefined,
            'Navy',
        ],
        ['its own first, where it comes in none of them', '?color=Rust', undefined, 'Sand'],
        ['the color the results answer, not the address', '?color=Navy', ['Black'], 'Black'],
        ['its own first, where the results answer none', '?color=Navy', [], 'Sand'],
    ])('hands the product, its content and %s', (_, address, colors, lead) => {
        const card = vi.fn<NonNullable<Parts['card']>>(() => 'mine');
        const shown = colored('SL-1', ['Sand', 'Black', 'Navy']);
        drawn(card, [shown], { address, ...(colors && { colors }) });
        expect(card.mock.lastCall?.[0]).toEqual({ product: shown, lead });
        expect(screen.getByRole('link')).toHaveTextContent(/^mine$/);
    });

    it('hands no color for a product that has none', () => {
        const card = vi.fn<NonNullable<Parts['card']>>(() => 'mine');
        drawn(card, [colored('SL-1', [])], { address: '?color=Navy' });
        expect(card.mock.lastCall?.[0].lead).toBeUndefined();
    });

    it('can add to what the store draws, and keeps it where it draws nothing', () => {
        drawn(
            ({ product: { sku } }, content) => (sku === 'SL-1' ? <>{content} and mine</> : null),
            products
        );
        const [added, kept] = screen.getAllByRole('link');
        expect(added).toHaveAccessibleName(/^Jacket SL-1, Ridgeback.* and mine$/);
        expect(kept).toHaveAccessibleName(/^Jacket SL-2, Ridgeback/);
    });

    it('has each picture run to the card’s edges, and never beside the words as well', () => {
        drawn(() => 'mine', products);
        const list = screen.getByRole('list', { name: 'Products' });
        expect(list).toHaveClass('dk-rows-columns', 'dk-rows-pictures-flush');
        expect(list).not.toHaveClass('dk-rows-pictures-beside');
    });
});
