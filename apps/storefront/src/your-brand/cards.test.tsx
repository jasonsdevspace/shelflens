import { render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { CardFragment } from '../generated/operations.js';
import { COLOR_VALUES } from '../search/Swatch.jsx';
import { alertSaying } from '../test/dom.js';
import { network } from '../test/network.js';
import { cards, catalog, open, settled } from '../test/store.jsx';
import { jasonbyCard, jasonbyLayout } from './Jasonby.jsx';

/*
 * A product's card as Jasonby draws it, first on its own for what is read and drawn, then over the
 * real store for the color it leads with and what the store keeps.
 */

const usd = (amount: number) => ({ amount, currency: 'USD' });

const jacket: CardFragment = {
    sku: 'SL-1',
    name: 'Ridgeback Relaxed Puffer Jacket',
    brand: { name: 'Ridgeback' },
    colors: ['Rust', 'Heather Gray', 'Mustard'],
    price: { memberPrice: false, listPrice: null, min: usd(34500), max: usd(36000) },
    rating: { average: 5, count: 544 },
    inStock: true,
    membersOnly: false,
};

const draw = (change: Partial<CardFragment>, lead: string | undefined) => {
    const product = { ...jacket, ...change };
    render(<a href="./">{jasonbyCard({ product, lead }, 'what the store draws')}</a>);
    return screen.getByRole('link');
};

describe("Jasonby's card", () => {
    const start = 'Ridgeback Relaxed Puffer Jacket, $345 to $360';
    const rated = `${start}, 5.0 out of 5, from 544 ratings`;
    const member = {
        memberPrice: true,
        listPrice: { min: usd(34500), max: usd(36000) },
        min: usd(31050),
        max: usd(32400),
    };
    it.each<[string, Partial<CardFragment>, string | undefined, string]>([
        [
            'for a guest',
            {},
            'Heather Gray',
            `${rated}, Top rated, Comes in Heather Gray, Rust and Mustard`,
        ],
        [
            'for a member',
            { price: member },
            'Rust',
            'Ridgeback Relaxed Puffer Jacket, $310.50 to $324, 5.0 out of 5, from 544 ratings, Member price, guests pay $345 to $360, Top rated, Comes in Rust, Heather Gray and Mustard',
        ],
        [
            'when out of stock',
            { inStock: false, rating: { average: 4.4, count: 544 } },
            'Rust',
            `${start}, 4.4 out of 5, from 544 ratings, Out of stock, Comes in Rust, Heather Gray and Mustard`,
        ],
        [
            'with no ratings',
            { rating: null },
            'Rust',
            `${start}, No ratings yet, Comes in Rust, Heather Gray and Mustard`,
        ],
        ['in one color', { colors: ['Rust'] }, 'Rust', `${rated}, Top rated, Comes in Rust`],
        ['with no color', { colors: [] }, undefined, `${rated}, Top rated`],
        [
            'with no color and not top rated',
            { colors: [], rating: { average: 5, count: 99 } },
            undefined,
            `${start}, 5.0 out of 5, from 99 ratings`,
        ],
    ])('is read in order, each fact once, %s', (_, change, lead, name) => {
        expect(draw(change, lead)).toHaveAccessibleName(name);
    });

    it('names the color it leads with, and counts the rest', () => {
        expect(within(draw({}, 'Heather Gray')).getByText(/^Heather Gray/)).toHaveTextContent(
            /^Heather Gray \+ 2 more$/
        );
    });

    it('names a lone color with no count', () => {
        const card = draw({ colors: ['Rust'] }, 'Rust');
        expect(within(card).getByText('Rust')).toHaveTextContent(/^Rust$/);
    });

    it('draws the color it leads with first and widest, then each of the rest', () => {
        const field = draw({}, 'Heather Gray').querySelector('svg.dk-row-picture');
        expect(field).toHaveAttribute('aria-hidden', 'true');
        const bands = [...(field?.querySelectorAll('rect') ?? [])];
        expect(bands.map((band) => band.getAttribute('fill'))).toEqual(
            ['Heather Gray', 'Rust', 'Mustard'].map((color) => COLOR_VALUES[color])
        );
        const [lead = 0, ...rest] = bands.map((band) => Number(band.getAttribute('width')));
        expect(lead).toBeGreaterThan(Math.max(...rest));
        // Together they fill the field, which is twice as wide as it is tall.
        expect([lead, ...rest].reduce((sum, width) => sum + width)).toBeCloseTo(2);
    });

    it('keeps an empty field for a product with no color, so the names in a row stand level', () => {
        const bands = draw({ colors: [] }, undefined).querySelectorAll('svg rect');
        expect(bands).toHaveLength(1);
        expect(bands[0]).toHaveAttribute('fill', 'none');
    });
});

const LOOK = { parts: { layout: jasonbyLayout, card: jasonbyCard } };

const productOf = (card: Element) => {
    const found = catalog.products.find(({ sku }) => sku === card.getAttribute('data-sku'));
    if (!found) throw new Error('expected a product of the catalog');
    return found;
};
/** The color each card leads with, once its field and its words are seen to agree. */
const leads = (list: string) =>
    within(screen.getByRole('list', { name: list }))
        .getAllByRole('link')
        .map((card) => {
            const [, lead] = /Comes in (.+?)(?:,| and |$)/.exec(card.textContent) ?? [];
            expect(card.querySelector('svg rect')).toHaveAttribute(
                'fill',
                COLOR_VALUES[lead ?? '']
            );
            return lead;
        });
/** What each card leads with for the colors filtered by, worked out from the catalog. */
const expected = (list: string, filtered: readonly string[]) =>
    within(screen.getByRole('list', { name: list }))
        .getAllByRole('link')
        .map((card) => {
            const { colors } = productOf(card);
            return filtered.find((color) => colors.includes(color)) ?? colors[0];
        });

describe('the color a card leads with', () => {
    it.each([
        ['the results', 'jacket', 'Black', 'Products'],
        ["a shorter phrase's results", 'zzqx jacket', 'Black', 'Results for "jacket"'],
        ['the popular products', 'zzqx', 'Charcoal', 'Popular products'],
    ])('stays in %s until the next ones land', async (_, phrase, color, list) => {
        const net = network();
        const user = await open(`?q=${phrase}&color=${color}`, LOOK);
        await settled();
        const before = leads(list);
        expect(before).toEqual(expected(list, [color]));
        // Some card there would draw another color with the filter gone.
        expect(before).not.toEqual(expected(list, []));
        net.holds = () => true;
        await user.click(screen.getByRole('button', { name: `Remove color ${color}` }));
        await waitFor(() => expect(window.location.search).not.toContain('color'));
        expect(leads(list)).toEqual(before);
        net.holds = () => false;
        net.landed();
        await settled();
        expect(leads(list)).toEqual(expected(list, []));
    });

    it('is the second one ticked, on a product that does not come in the first', async () => {
        await open('?q=jacket&color=Black&color=Navy', LOOK);
        await settled();
        const shown = leads('Products');
        expect(shown).toEqual(expected('Products', ['Black', 'Navy']));
        expect(new Set(shown)).toEqual(new Set(['Black', 'Navy']));
    });

    it('follows the new results after a failure with the Rules editor open', async () => {
        const net = network();
        const user = await open('?q=jacket&color=Black&rules=1', LOOK);
        await settled();
        net.up = false;
        await user.click(screen.getByRole('button', { name: 'Remove color Black' }));
        await alertSaying(/The products could not be loaded/);
        net.up = true;
        await user.click(screen.getByRole('button', { name: 'Try again' }));
        await settled();
        expect(leads('Products')).toEqual(expected('Products', []));
    });
});

describe('what the store keeps of a card', () => {
    it('opens the product on a plain click, and gives its card focus on the way back', async () => {
        const user = await open('?q=jacket&color=Black', LOOK);
        await settled();
        const at = cards().length - 1;
        const card = cards()[at];
        if (!card) throw new Error('expected a card');
        const { sku, name } = productOf(card);
        const before = leads('Products');
        // The address a new tab opens, with the search it came from.
        expect(card).toHaveAttribute('href', `?q=jacket&color=Black&product=${sku}`);
        await user.click(card);
        expect(await screen.findByRole('heading', { level: 1, name })).toBeVisible();
        await user.click(screen.getByRole('button', { name: 'Back to results' }));
        await settled();
        await waitFor(() => expect(cards()[at]).toHaveFocus());
        expect(cards()[at]).toHaveAttribute('data-sku', sku);
        expect(leads('Products')).toEqual(before);
    });

    it('leaves a click that asks for a new tab to the browser', async () => {
        const user = await open('?q=jacket', LOOK);
        await settled();
        const [card] = cards();
        if (!card) throw new Error('expected a card');
        let prevented: boolean | undefined;
        // Read last, then stopped, since the test's document follows no link.
        window.addEventListener(
            'click',
            (event) => {
                prevented = event.defaultPrevented;
                event.preventDefault();
            },
            { once: true }
        );
        await user.keyboard('{Meta>}');
        await user.click(card);
        await user.keyboard('{/Meta}');
        expect(prevented).toBe(false);
        expect(window.location.search).toBe('?q=jacket');
    });

    it('draws the rail under a product with the same cards', async () => {
        const [first] = catalog.products;
        await open(`?product=${first?.sku ?? ''}`, LOOK);
        const rail = await waitFor(() => {
            const found = document.querySelector('ul.dk-rows-pictures-flush');
            if (!found) throw new Error('expected the rail');
            return found;
        });
        expect(rail.querySelector('a svg.dk-row-picture + .dk-row-text')).not.toBeNull();
    });
});
