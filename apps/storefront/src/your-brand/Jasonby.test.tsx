import { readFileSync } from 'node:fs';

import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { COLOR_VALUES } from '../search/Swatch.jsx';
import type { Suggestion } from '../search/useSuggestions.js';
import { Banner, JasonbyLogo, jasonbySuggestion } from './Jasonby.jsx';

const linkBack = () => screen.getByRole('link', { name: 'See this page as ShelfLens' });

/** Goes to an address as the store does, by the history and the event the browser's back sends. */
const goTo = (address: string) =>
    act(() => {
        window.history.pushState(null, '', address);
        window.dispatchEvent(new PopStateEvent('popstate'));
    });

afterEach(() => window.history.replaceState(null, '', '/'));

describe("Jasonby's logo", () => {
    it('is read as the one word, with the drawing for the eye alone', () => {
        render(
            <a href="./">
                <JasonbyLogo />
            </a>
        );
        const link = screen.getByRole('link');
        expect(link).toHaveAccessibleName('Jasonby');
        const drawing = link.querySelector('svg');
        expect(drawing).toHaveAttribute('aria-hidden', 'true');
        expect(drawing).toHaveAttribute('focusable', 'false');
    });

    it('has the tile and the ink of the icon in the browser’s tab', () => {
        const { container } = render(<JasonbyLogo />);
        const icon = new DOMParser().parseFromString(
            readFileSync('apps/storefront/your-brand/icon.svg', 'utf8'),
            'image/svg+xml'
        );
        const look = (within: ParentNode) =>
            ['rect', 'path'].map((shape) =>
                ['width', 'height', 'rx', 'fill'].map((of) =>
                    within.querySelector(shape)?.getAttribute(of)
                )
            );
        expect(look(icon)).toEqual(look(container));
    });
});

describe('the line above a product', () => {
    beforeEach(() => goTo('/?q=jacket&product=SL-00141'));

    it('is not there on the results, which have it beside their heading', () => {
        goTo('/?q=jacket');
        const { container } = render(<Banner />);
        expect(container).toBeEmptyDOMElement();
    });

    it('says the brand is made up, and the way to ShelfLens', () => {
        const { container } = render(<Banner />);
        expect(container).toHaveTextContent(
            /^Jasonby is a made-up brand\. See this page as ShelfLens$/
        );
    });

    it('is read in its place, as no live region', () => {
        const { container } = render(<Banner />);
        expect(container.querySelector('[role], [aria-live]')).toBeNull();
    });

    it('leads back on the search in the address, and follows it as the visitor changes it', () => {
        goTo('/?q=jacket&brand=Ridgeback&product=SL-00141');
        render(<Banner />);
        expect(linkBack()).toHaveAttribute('href', '/?q=jacket&brand=Ridgeback&product=SL-00141');
        goTo('/?q=boot&sort=price-asc&page=2&product=SL-00002&explain=1&rules=1');
        expect(linkBack()).toHaveAttribute(
            'href',
            '/?q=boot&sort=price-asc&page=2&product=SL-00002&explain=1&rules=1'
        );
    });
});

describe('a suggestion in the search box', () => {
    type Product = Extract<Suggestion, { readonly kind: 'product' }>['product'];

    const boot: Product = {
        sku: 'SL-1',
        name: 'Ostara Voyager Rain Boot',
        colors: ['Sand', 'Navy'],
        brand: { name: 'Ostara' },
        price: {
            memberPrice: false,
            min: { amount: 11500, currency: 'USD' },
            max: { amount: 13000, currency: 'USD' },
        },
        rating: { average: 4.4, count: 587 },
    };

    /** Drawn in an option of a list, as the search box draws it. */
    const draw = (suggestion: Suggestion) => {
        render(
            <ul role="listbox" aria-label="Suggestions">
                <li role="option" aria-selected={false}>
                    {jasonbySuggestion(suggestion, 'what the store draws')}
                </li>
            </ul>
        );
        return screen.getByRole('option');
    };

    it.each([
        [
            'a rating once, in words',
            {},
            'Ostara Voyager Rain Boot, $115 to $130, 4.4 out of 5, from 587 ratings',
        ],
        ['no rating', { rating: null }, 'Ostara Voyager Rain Boot, $115 to $130, No ratings yet'],
        [
            'a member price',
            { price: { ...boot.price, memberPrice: true } },
            'Ostara Voyager Rain Boot, $115 to $130, 4.4 out of 5, from 587 ratings, Member price',
        ],
    ])('reads a product by its name, its price and %s', (_, change, words) => {
        const option = draw({ kind: 'product', product: { ...boot, ...change } });
        expect(option).toHaveAccessibleName(words);
    });

    it("draws the product's first color, as a drawing that is not read", () => {
        const option = draw({ kind: 'product', product: boot });
        expect(option.querySelector('.jasonby-color')).toHaveAttribute('aria-hidden', 'true');
        expect(option.querySelector('.jasonby-color rect')).toHaveAttribute(
            'fill',
            COLOR_VALUES['Sand']
        );
    });

    it.each(['recent', 'query'] as const)('leaves a %s phrase as the store draws it', (kind) => {
        expect(draw({ kind, phrase: 'boot' })).toHaveTextContent(/^what the store draws$/);
    });
});
