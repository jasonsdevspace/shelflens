import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { COLOR_VALUES } from '../search/Swatch.jsx';
import { nth } from '../test/dom.js';
import { jacket } from '../test/jacket.js';
import { network } from '../test/network.js';
import { cards, catalog, heading, open, settled } from '../test/store.jsx';
import { jasonbyCard, jasonbyLayout } from './Jasonby.jsx';

/*
 * A product as Jasonby arranges it, first on its own for what is drawn of its colors, then over the
 * real store for the color it leads with, where focus goes, and the Rules editor it was opened over.
 */

const draw = (change: Partial<typeof jacket>, lead: string | undefined) =>
    render(
        jasonbyLayout.product?.({
            product: { ...jacket, ...change },
            lead,
            back: 'back',
            summary: 'summary',
            description: 'description',
            sizes: 'sizes',
        })
    ).container;

const fills = (field: Element | null) =>
    [...(field?.querySelectorAll('rect') ?? [])].map((band) => band.getAttribute('fill'));

describe("a product's colors on Jasonby's page", () => {
    it('are a field half again as tall as a card’s, led by the color given, and named in words', () => {
        const page = draw({}, 'Heather Gray');
        const field = page.querySelector('svg');
        expect(field).toHaveAttribute('viewBox', '0 0 2 1.5');
        expect(field).toHaveAttribute('aria-hidden', 'true');
        expect(fills(field)).toEqual(
            ['Heather Gray', 'Rust', 'Mustard'].map((color) => COLOR_VALUES[color])
        );
        expect(page).toHaveTextContent('Top rated, Comes in Heather Gray, Rust and Mustard');
    });

    it('have no field and no words where the catalog gives none', () => {
        const page = draw({ colors: [], rating: null }, undefined);
        expect(page.querySelector('svg')).toBeNull();
        expect(page).not.toHaveTextContent(/Comes in|Top rated/);
        expect(page).toHaveTextContent(/summary.*description/);
    });
});

const LOOK = { parts: { layout: jasonbyLayout, card: jasonbyCard } };
const SEARCH = '?q=jacket&color=Black&color=Navy';
const back = () => screen.findByRole('button', { name: 'Back to results' });

describe('a product opened from its card', () => {
    it('leads with the color its card led with, and gives the card focus on the way back', async () => {
        const user = await open(SEARCH, LOOK);
        await settled();
        // A card that leads with a filtered color that is not the product's own first one.
        const card = cards().find((found) => {
            const own = catalog.products.find((one) => one.sku === found.getAttribute('data-sku'));
            const [first = ''] = own?.colors ?? [];
            return fills(found.querySelector('svg'))[0] !== COLOR_VALUES[first];
        });
        if (!card) throw new Error('expected a card led by a color filtered by');
        const sku = card.getAttribute('data-sku');
        const led = fills(card.querySelector('svg'));
        await user.click(card);
        await waitFor(() => expect(heading()).toHaveFocus());
        expect(fills(document.querySelector('.jasonby-picture'))).toEqual(led);
        await user.click(await back());
        await settled();
        await waitFor(() => expect(document.activeElement).toHaveAttribute('data-sku', sku));
    });

    it('puts focus on its name once Try again brings it', async () => {
        const net = network();
        const user = await open('?q=jacket', LOOK);
        await settled();
        net.up = false;
        await user.click(nth(cards(), 3, 'a fourth card'));
        const again = await screen.findByRole('button', { name: 'Try again' });
        expect(heading()).toHaveTextContent('This product could not be loaded.');
        net.up = true;
        await user.click(again);
        await waitFor(() => expect(document.querySelector('.jasonby-view')).not.toBeNull());
        await waitFor(() => expect(heading()).toHaveFocus());
        expect(heading()).toHaveAttribute('id', 'product-heading');
    });

    it('puts the Rules editor away while it is open, and back with its results', async () => {
        const editor = () => screen.queryByRole('complementary', { name: 'Rules' });
        const user = await open('?q=jacket&explain=1&rules=1', LOOK);
        await settled();
        expect(editor()).not.toBeNull();
        await user.click(nth(cards(), 0, 'a card'));
        await waitFor(() => expect(heading()).toHaveAttribute('id', 'product-heading'));
        expect(editor()).toBeNull();
        await user.click(await back());
        await settled();
        expect(editor()).not.toBeNull();
        expect(window.location.search).toContain('rules=1');
    });
});
