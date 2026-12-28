import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { jasonbyLayout } from './jasonby/Jasonby.jsx';
import { facet, heading, open, settled } from './test/store.jsx';

/*
 * Where focus goes when an answer takes away the control that had it, which the kit's kept focus
 * moves for the results and for the drawer, and where it stays while the answer is on its way.
 */

/**
 * A gate on the store's answers, set before the store opens, since its client keeps the fetch it
 * was made with. `hold` holds back every answer from then until the function it returns is called.
 */
const gateAnswers = () => {
    const served = globalThis.fetch;
    let held: Promise<void> | undefined;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        await held;
        return served(input, init);
    });
    return {
        hold: () => {
            let release: () => void = () => undefined;
            held = new Promise<void>((resolve) => {
                release = resolve;
            });
            return () => {
                held = undefined;
                release();
            };
        },
    };
};

/** Long enough for the kit to have moved focus for a change drawn before it, two frames and a task. */
const drawn = () =>
    act(
        () =>
            new Promise<void>((resolve) => {
                requestAnimationFrame(() =>
                    requestAnimationFrame(() => {
                        setTimeout(resolve, 20);
                    })
                );
            })
    );

const phone = () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query.includes('max-width'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
    }));
};

afterEach(() => {
    vi.stubGlobal('matchMedia', undefined);
});

/** Where a page has its filters in the drawer: a phone, and any screen on a page that arranges its results. */
const DRAWERS = [
    ['on a phone', true, {}],
    ["on a wide screen in Jasonby's layout", false, { parts: { layout: jasonbyLayout } }],
] as const;

/** The first link to a category under the one shown, in the column or the drawer given. */
const childLink = (within_: HTMLElement) =>
    within(within(within_).getByRole('list', { name: 'Categories' })).getAllByRole('link')[0];

describe('focus on the results while an answer is on its way', () => {
    it('keeps a chosen category link until the answer replaces it, then moves to the heading', async () => {
        const gate = gateAnswers();
        const user = await open('?category=shoes');
        await settled();
        const link = childLink(facet('Category'));
        if (!link) throw new Error('expected a category under shoes');
        link.focus();
        const release = gate.hold();
        await user.keyboard('{Enter}');
        expect(window.location.search).toMatch(/category=(?!shoes)/);
        await drawn();
        // The answer is held, so the link the visitor chose is still there and still has focus.
        expect(link).toBeInTheDocument();
        expect(link).toHaveFocus();
        release();
        await settled();
        await waitFor(() => expect(heading()).toHaveFocus());
        expect(link).not.toBeInTheDocument();
    });

    it('leaves focus on a facet ticked while the answer is held, and after it lands', async () => {
        const gate = gateAnswers();
        const user = await open('?category=shoes');
        await settled();
        const [box] = within(facet('Brand')).getAllByRole('checkbox');
        if (!box) throw new Error('expected a brand');
        const release = gate.hold();
        await user.click(box);
        expect(window.location.search).toMatch(/brand=/);
        await drawn();
        expect(box).toHaveFocus();
        release();
        await settled();
        await drawn();
        expect(box).toHaveFocus();
    });

    it('leaves focus where the visitor moved it before the answer took the control away', async () => {
        const gate = gateAnswers();
        const user = await open('?category=shoes');
        await settled();
        const link = childLink(facet('Category'));
        if (!link) throw new Error('expected a category under shoes');
        link.focus();
        const release = gate.hold();
        await user.keyboard('{Enter}');
        const sort = screen.getByRole('combobox', { name: 'Sort by' });
        sort.focus();
        release();
        await settled();
        await drawn();
        expect(link).not.toBeInTheDocument();
        expect(sort).toHaveFocus();
    });
});

describe.each(DRAWERS)('focus in the filters drawer, %s', (_, isPhone, look) => {
    it('stays on Clear all filters, which is off once nothing is left to clear', async () => {
        if (isPhone) phone();
        const user = await open('?category=shoes&brand=Ridgeback', look);
        await settled();
        await user.click(screen.getByRole('button', { name: /filters/i }));
        const drawer = screen.getByRole('dialog', { name: 'Filters' });
        const clear = within(drawer).getByRole('button', { name: 'Clear all filters' });
        expect(clear).not.toHaveAttribute('aria-disabled');
        await user.click(clear);
        await settled();
        await drawn();
        expect(window.location.search).toBe('?category=shoes');
        expect(clear).toHaveFocus();
        expect(clear).toHaveAttribute('aria-disabled', 'true');

        // A second press has nothing to clear and goes nowhere.
        const { length } = window.history;
        await user.click(clear);
        expect(window.history).toHaveLength(length);
        expect(drawer).toHaveAttribute('open');
    });

    it('goes to the drawer’s title when a category link gives way to its children', async () => {
        if (isPhone) phone();
        const user = await open('?category=shoes', look);
        await settled();
        await user.click(screen.getByRole('button', { name: /filters/i }));
        const drawer = screen.getByRole('dialog', { name: 'Filters' });
        const link = childLink(drawer);
        if (!link) throw new Error('expected a category under shoes');
        await user.click(link);
        await settled();
        await waitFor(() =>
            expect(within(drawer).getByRole('heading', { name: 'Filters' })).toHaveFocus()
        );
        expect(link).not.toBeInTheDocument();
    });
});
