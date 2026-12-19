import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { CardFragment } from '../generated/operations.js';
import { type Hit, ProductCard } from './ProductCard.jsx';

const product: CardFragment = {
    sku: 'SL-00001',
    name: 'Ridgeback Relaxed Puffer Jacket',
    brand: { name: 'Ridgeback' },
    colors: ['Charcoal'],
    price: {
        min: { amount: 34500, currency: 'USD' },
        max: { amount: 36000, currency: 'USD' },
        memberPrice: false,
        listPrice: null,
    },
    rating: { average: 5, count: 544 },
    inStock: true,
    membersOnly: false,
};

const hitWith = (explanation: Hit['explanation']): Hit => ({
    product,
    score: 25.34,
    ...(explanation !== undefined && { explanation }),
});

const card = (hit: Hit) =>
    render(
        <ul>
            <ProductCard
                product={product}
                href="/?product=SL-00001"
                onOpen={() => undefined}
                explain={{ rank: 1, hit, phrase: true }}
            />
        </ul>
    );

describe('the explanation on a card', () => {
    it('says a boost by its factor, a typo as one typo away, and a rule-placed product plainly', () => {
        card(
            hitWith({
                matches: [],
                rules: [{ ruleId: 'summer-promo', action: 'BOOST', weight: 1.5 }],
                popularity: null,
            })
        );
        expect(screen.getByText('Boosted 1.5× by rule summer-promo')).toBeInTheDocument();
        expect(screen.getByText('Did not match the search')).toBeInTheDocument();
        expect(document.querySelector('.card-rating .dk-visually-hidden')).toHaveTextContent(
            '5.0 out of 5, from 544 ratings'
        );
    });

    it('says a close match is one typo away from the word it found', () => {
        card(
            hitWith({
                matches: [
                    { typed: 'jackit', matched: 'jacket', field: 'name', route: 'CORRECTED' },
                ],
                rules: [],
                popularity: null,
            })
        );
        expect(
            screen.getByText('"jackit" is one typo away from "jacket" in the name')
        ).toBeInTheDocument();
    });

    it('lists the reasons under the tile, in the same item, with the rule line set apart', () => {
        card(
            hitWith({
                matches: [{ typed: 'jacket', matched: 'jacket', field: 'name', route: 'EXACT' }],
                rules: [{ ruleId: 'featured-jackets', action: 'PIN', weight: null }],
                popularity: null,
            })
        );
        const reasons = screen.getByRole('list', { name: 'Why this is result 1' });
        const tile = screen.getByRole('link');
        expect(tile.nextElementSibling).toBe(reasons);
        expect(tile.parentElement).toBe(reasons.parentElement);
        expect(screen.getByText('Pinned to the top by rule featured-jackets')).toHaveClass(
            'card-explain-rule'
        );
    });

    it('answers where it landed, what a rule did, then what it matched, in that order', () => {
        card(
            hitWith({
                matches: [{ typed: 'jacket', matched: 'jacket', field: 'name', route: 'EXACT' }],
                rules: [{ ruleId: 'featured-jackets', action: 'PIN', weight: null }],
                popularity: { clicks: 3, weight: 1.1 },
            })
        );
        const lines = screen
            .getAllByRole('listitem')
            .filter((item) => item.closest('.card-explain'))
            .map((item) => item.textContent);
        expect(lines).toEqual([
            'Result 1, score 25.34',
            'Pinned to the top by rule featured-jackets',
            'Opened from the results in 3 earlier visits, score raised by 10%',
            '"jacket" matched "jacket" in the name',
        ]);
    });

    it('says one click in the singular, and nothing when nothing was clicked', () => {
        card(hitWith({ matches: [], rules: [], popularity: { clicks: 1, weight: 1.05 } }));
        expect(
            screen.getByText('Opened from the results in 1 earlier visit, score raised by 5%')
        ).toBeInTheDocument();
    });

    it('says when the product is shown to members only, before the rules', () => {
        card({
            ...hitWith({ matches: [], rules: [], popularity: null }),
            product: { ...product, membersOnly: true },
        });
        expect(screen.getByText('Shown to members only')).toBeInTheDocument();
    });

    it('waits for the answer that carries it, rather than showing a bare rank', () => {
        card(hitWith(undefined));
        expect(screen.queryByRole('list', { name: /Why this is result/ })).toBeNull();
        expect(screen.queryByText(/Result 1/)).toBeNull();
    });
});

describe('the price on a card', () => {
    it('is marked as a member price only when the viewer pays below list', () => {
        const { unmount } = render(
            <ul>
                <ProductCard product={product} href="/" onOpen={() => undefined} />
            </ul>
        );
        expect(screen.queryByText('Member price')).toBeNull();
        unmount();
        render(
            <ul>
                <ProductCard
                    product={{ ...product, price: { ...product.price, memberPrice: true } }}
                    href="/"
                    onOpen={() => undefined}
                />
            </ul>
        );
        expect(screen.getByText('Member price')).toBeInTheDocument();
    });
});

describe('the rating on a card', () => {
    const plain = (rating: CardFragment['rating']) =>
        render(
            <ul>
                <ProductCard
                    product={{ ...product, rating }}
                    href="/?product=SL-00001"
                    onOpen={() => undefined}
                />
            </ul>
        );

    it('shows stars, the average and the count, and says it once in words', () => {
        plain({ average: 3.7, count: 1993 });
        const line = document.querySelector('.card-rating');
        // Seen: the stars, 3.7 and the count, all hidden from a screen reader in one place.
        const seen = line?.querySelector('.card-rating-seen');
        expect(seen).toHaveAttribute('aria-hidden', 'true');
        expect(seen?.querySelector('.stars')).not.toBeNull();
        expect(seen?.querySelector('.card-rating-average')).toHaveTextContent('3.7');
        expect(seen).toHaveTextContent('(1,993)');
        // Heard: the sentence, once.
        expect(line?.querySelector('.dk-visually-hidden')).toHaveTextContent(
            '3.7 out of 5, from 1,993 ratings'
        );
        expect(screen.getByRole('link')).toHaveAccessibleName(/3\.7 out of 5, from 1,993 ratings/);
        expect(screen.getByRole('link')).not.toHaveAccessibleName(/\(1,993\)/);
    });

    it('says a product with no ratings has none, rather than leaving the line out', () => {
        plain({ average: 0, count: 0 });
        expect(document.querySelector('.card-rating')).toHaveTextContent('No ratings yet');
        expect(document.querySelector('.stars')).toBeNull();
    });

    it('says the same of a product the API sends with no rating at all', () => {
        plain(null);
        expect(document.querySelector('.card-rating')).toHaveTextContent('No ratings yet');
        expect(document.querySelector('.stars')).toBeNull();
    });
});

describe('a card', () => {
    const plain = () =>
        render(
            <ul>
                <ProductCard product={product} href="/?product=SL-00001" onOpen={() => undefined} />
            </ul>
        );

    it('is a kit tile, its swatch the picture at its start and a sign at its end', () => {
        plain();
        const tile = screen.getByRole('link');
        expect(tile).toHaveClass('dk-row');
        expect(tile).toHaveAttribute('data-sku', 'SL-00001');
        expect(tile.firstElementChild).toHaveClass('dk-row-picture');
        expect(tile.firstElementChild).toHaveAttribute('aria-hidden', 'true');
        expect(tile.lastElementChild).toHaveClass('dk-row-sign');
        expect(tile.lastElementChild).toHaveAttribute('aria-hidden', 'true');
    });

    it('is named by the product first, with the kit’s pause after it', () => {
        plain();
        const title = document.querySelector('.dk-row-title');
        expect(title).toHaveTextContent('Ridgeback Relaxed Puffer Jacket');
        expect(title?.nextElementSibling).toHaveClass('dk-visually-hidden');
        expect(title?.nextElementSibling?.textContent).toBe(',');
        // The space is outside the hidden comma, as the kit writes it, so the name keeps it even
        // where nothing draws boxes, as here.
        expect(screen.getByRole('link')).toHaveAccessibleName(
            /^Ridgeback Relaxed Puffer Jacket, Ridgeback/
        );
    });

    it('says its brand and its rating as the kit’s detail, and its price as the store’s line', () => {
        plain();
        expect(screen.getByText('Ridgeback', { selector: '.dk-row-detail' })).toBeInTheDocument();
        expect(document.querySelector('.card-rating')).toHaveClass('dk-row-detail');
        expect(document.querySelector('.card-price')).not.toHaveClass('dk-row-detail');
        expect(document.querySelector('.card-price')).not.toHaveClass('dk-row-figure');
    });
});

describe('opening a card', () => {
    it('opens in place on a plain click, and leaves an Alt click to the browser', () => {
        const onOpen = vi.fn();
        render(
            <ul>
                <ProductCard product={product} href="/?product=SL-00001" onOpen={onOpen} />
            </ul>
        );
        const link = screen.getByRole('link');
        expect(fireEvent.click(link, { altKey: true })).toBe(true);
        expect(onOpen).not.toHaveBeenCalled();
        expect(fireEvent.click(link)).toBe(false);
        expect(onOpen).toHaveBeenCalledOnce();
    });
});
