import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { alertSaying } from '../test/dom.js';
import { network } from '../test/network.js';
import { heading, open, settled } from '../test/store.jsx';
import { jasonbyLayout } from './Jasonby.jsx';

/*
 * The results as Jasonby arranges them, over the real store: where focus goes as an answer, a
 * failure or a chip removed changes what is drawn, and what holds still through all of them.
 */

const LOOK = { parts: { layout: jasonbyLayout } };
const THREE = '?brand=Northwind&brand=Ridgeback&color=Black';

const chips = () => screen.queryAllByRole('button', { name: /^Remove / });
const chip = (at: number) => {
    const found = chips().at(at);
    if (!found) throw new Error('expected a chip');
    return found;
};
const tryAgain = () => screen.findByRole('button', { name: 'Try again' });
const failed = () => alertSaying(/The products could not be loaded/);
const results = () => {
    const found = document.querySelector('.results-layout');
    if (!found) throw new Error('expected the results');
    return found;
};
/**
 * The results section is named by the results heading where there is one, and by nothing else. The
 * heading of a failure has no id to name it by.
 */
const expectNamedWhereItCan = () => {
    const name = results().querySelector('.results-main')?.getAttribute('aria-labelledby');
    const named = screen.queryByRole('heading', { level: 1 })?.getAttribute('id');
    expect(name ?? null).toBe(named ?? null);
};

describe('a request that fails', () => {
    type User = Awaited<ReturnType<typeof open>>;
    it.each([
        [
            'after a sort',
            (user: User) =>
                user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'price-asc'),
        ],
        ['after a chip is removed', (user: User) => user.click(chip(0))],
        [
            'after Clear all',
            (user: User) => user.click(screen.getByRole('button', { name: 'Clear all' })),
        ],
        [
            'after a tick in the open drawer',
            async (user: User) => {
                await user.click(screen.getByRole('button', { name: /^All filters/ }));
                const drawer = screen.getByRole('dialog', { name: 'Filters' });
                const free = within(drawer)
                    .getAllByRole('checkbox')
                    .find((box) => !box.matches(':checked'));
                if (!free) throw new Error('expected a filter that is off');
                await user.click(free);
            },
        ],
    ])('puts focus on Try again, %s, and on the heading once it works', async (_, change) => {
        const net = network();
        const user = await open(THREE, LOOK);
        await settled();
        net.up = false;
        await change(user);
        await failed();
        await waitFor(async () => expect(await tryAgain()).toHaveFocus());
        expect(screen.queryByRole('dialog')).toBeNull();
        expectNamedWhereItCan();
        net.up = true;
        await user.keyboard('{Enter}');
        await waitFor(() => expect(heading()).toHaveFocus());
        expectNamedWhereItCan();
    });

    it.each([
        ['Jasonby', LOOK],
        ['ShelfLens', {}],
    ])(
        'moves focus from a first failure to the loading line, then to the heading, on %s',
        async (_, look) => {
            const net = network();
            net.searches = false;
            await open('?q=jacket', look);
            net.searches = true;
            net.holds = () => true;
            await userEvent.setup().click(await tryAgain());
            const line = await screen.findByText('Loading products.');
            await waitFor(() => expect(line.closest('section')).toHaveFocus());
            net.holds = () => false;
            net.landed();
            await waitFor(() => expect(heading()).toHaveFocus());
        }
    );

    it.each([
        ['a new search', 'Jasonby', LOOK],
        ['a new search', 'ShelfLens', {}],
        ['a category', 'Jasonby', LOOK],
        ['a category', 'ShelfLens', {}],
    ])(
        'leaves focus on %s asked for after a first failure as it loads, on %s',
        async (way, _, look) => {
            const net = network();
            net.searches = false;
            const user = await open('?q=jacket', look);
            await tryAgain();
            net.searches = true;
            net.holds = () => true;
            const searching = way === 'a new search';
            const asked = searching
                ? screen.getByRole('combobox', { name: 'Search the store' })
                : within(screen.getByRole('banner')).getByRole('link', { name: 'Shoes' });
            if (searching) {
                await user.clear(asked);
                await user.type(asked, 'boot{Enter}');
            } else {
                await user.click(asked);
            }
            await screen.findByText('Loading products.');
            // Focus a press asks for moves a frame later, so this waits past it.
            await act(() => new Promise((next) => setTimeout(next, 100)));
            expect(asked).toHaveFocus();
            net.holds = () => false;
            net.landed();
            // A typed search keeps the box, and a link pressed leads to the results it brings.
            await waitFor(() => expect(heading()).toBeInTheDocument());
            await act(() => new Promise((next) => setTimeout(next, 100)));
            expect(searching ? asked : heading()).toHaveFocus();
        }
    );
});

describe('an answer held back', () => {
    it.each([
        ['Jasonby', LOOK, '.results-products'],
        ['ShelfLens', {}, '.results-layout'],
    ])('is waited for until it lands, and marks one part of %s busy', async (_, look, part) => {
        const net = network();
        const user = await open('?q=jacket', look);
        await settled();
        net.holds = () => true;
        await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'price-asc');
        let waited = false;
        const waiting = settled().then(() => {
            waited = true;
        });
        // Longer than it takes to look again.
        await act(() => new Promise((next) => setTimeout(next, 200)));
        expect(waited).toBe(false);
        expect([...document.querySelectorAll('[aria-busy]')]).toEqual([
            document.querySelector(part),
        ]);
        net.holds = () => false;
        net.landed();
        await waiting;
        expect(waited).toBe(true);
    });
});

describe('what the brand adds', () => {
    it('is not dimmed as the first results load, and its products alone are as the next do', async () => {
        vi.stubGlobal('matchMedia', undefined);
        const net = network();
        net.holds = () => true;
        const opening = open('?q=jacket', LOOK);
        await screen.findByText('Loading products.');
        // Longer than the wait before results dim.
        await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
        expect(results()).not.toHaveClass('is-loading');
        expectNamedWhereItCan();
        net.holds = () => false;
        net.landed();
        const user = await opening;
        await settled();
        expectNamedWhereItCan();

        net.holds = () => true;
        await user.selectOptions(screen.getByRole('combobox', { name: 'Sort by' }), 'price-asc');
        await waitFor(() => expect(results()).toHaveClass('is-loading'));
        const products = results().querySelector('.results-products');
        expect(products).toContainElement(screen.getByRole('list', { name: 'Products' }));
        const line = document.querySelector<HTMLElement>('.jasonby-line');
        expect(line).toHaveTextContent(/^Jasonby is a made-up brand\. See how it's built$/);
        expect(products).not.toContainElement(line);
        net.holds = () => false;
        net.landed();
        await settled();
    });
});

describe('the chips beside Filters and Sort', () => {
    it('hand focus to the one that takes a removed one’s place, to the last, then to the heading', async () => {
        const user = await open(THREE, LOOK);
        await settled();
        expect(chips()).toHaveLength(3);
        const third = chip(2).getAttribute('aria-label') ?? chip(2).textContent;
        await user.click(chip(1));
        await settled();
        expect(chips()).toHaveLength(2);
        expect(chip(1)).toHaveTextContent(/Black/);
        expect(third).toMatch(/Black/);
        await waitFor(() => expect(chip(1)).toHaveFocus());
        await user.click(chip(1));
        await settled();
        expect(chips()).toHaveLength(1);
        await waitFor(() => expect(chip(0)).toHaveFocus());
        await user.click(chip(0));
        await settled();
        expect(chips()).toHaveLength(0);
        await waitFor(() => expect(heading()).toHaveFocus());
    });

    it('hand focus to the heading from Clear all', async () => {
        const user = await open(THREE, LOOK);
        await settled();
        await user.click(screen.getByRole('button', { name: 'Clear all' }));
        await settled();
        await waitFor(() => expect(heading()).toHaveFocus());
    });
});
