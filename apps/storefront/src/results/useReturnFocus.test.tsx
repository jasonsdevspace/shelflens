import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useKeptFocus, useReturnFocus } from './useReturnFocus.js';

/*
 * The heading is found by the id the page gives it, and a card by the
 * product its link names in data-sku, whatever either is styled as, so
 * these give them no class at all. The kit moves focus once a change is
 * drawn, a frame later, so each check waits for that frame first, those
 * that expect focus to stay where it was too.
 */

const Return = ({
    sku,
    settled = true,
    onDone = () => undefined,
}: {
    readonly sku: string;
    readonly settled?: boolean;
    readonly onDone?: () => void;
}) => {
    const main = useRef<HTMLElement>(null);
    useReturnFocus({ container: main, headingId: 'page-heading', sku, settled, onDone });
    return (
        <main ref={main}>
            <h1 id="page-heading" tabIndex={-1}>
                Jackets
            </h1>
            <a href="?product=SL-1" data-sku="SL-1">
                Ridge Jacket
            </a>
            <input type="checkbox" aria-label="Ridgeback" />
        </main>
    );
};

const Kept = ({
    control,
    above = true,
}: {
    readonly control: boolean;
    readonly above?: boolean;
}) => {
    useKeptFocus('page-heading', true);
    return (
        <>
            {above && <button type="button">Keep my products</button>}
            <div className="results-layout">
                <h1 id="page-heading" tabIndex={-1}>
                    Jackets
                </h1>
                {control && <button type="button">Clear all filters</button>}
                <input type="checkbox" aria-label="Ridgeback" />
            </div>
        </>
    );
};

/** Two frames, by which the kit has moved focus for a change drawn before them. */
const drawn = async () => {
    for (const _frame of [1, 2]) {
        await act(
            () =>
                new Promise<void>((resolve) => {
                    requestAnimationFrame(() => resolve());
                })
        );
    }
};

const focusOn = (element: HTMLElement) => {
    act(() => {
        element.focus();
    });
};

describe('focus on the results', () => {
    it('goes back to the card closed, or to the heading when it is gone', async () => {
        const { unmount } = render(<Return sku="SL-1" />);
        await drawn();
        expect(screen.getByRole('link', { name: 'Ridge Jacket' })).toHaveFocus();
        unmount();
        render(<Return sku="SL-9" />);
        await drawn();
        expect(screen.getByRole('heading', { name: 'Jackets' })).toHaveFocus();
    });

    it('leaves focus where the visitor put it while the results loaded, and says it is done', async () => {
        const onDone = vi.fn();
        const { rerender } = render(<Return sku="SL-1" settled={false} onDone={onDone} />);
        const box = screen.getByRole('checkbox', { name: 'Ridgeback' });
        focusOn(box);
        rerender(<Return sku="SL-1" onDone={onDone} />);
        await drawn();
        expect(box).toHaveFocus();
        expect(onDone).toHaveBeenCalledOnce();
    });

    it('goes to the heading when the control that had focus is gone', async () => {
        const { rerender } = render(<Kept control />);
        focusOn(screen.getByRole('button', { name: 'Clear all filters' }));
        rerender(<Kept control={false} />);
        await drawn();
        expect(screen.getByRole('heading', { name: 'Jackets' })).toHaveFocus();
    });

    it('leaves a control above the results to put focus back itself when it goes', async () => {
        const { rerender } = render(<Kept control />);
        focusOn(screen.getByRole('button', { name: 'Keep my products' }));
        rerender(<Kept control above={false} />);
        await drawn();
        expect(document.body).toHaveFocus();
    });

    it('leaves focus where the visitor moved it when a widget hid the move from the page', async () => {
        const { rerender } = render(<Kept control />);
        focusOn(screen.getByRole('button', { name: 'Clear all filters' }));
        // A widget on the page can stop focusin, so the hook never hears of this move and still
        // holds the removed button as the last control focused. Stopping it here shows that the
        // hook asks where focus is now before it moves focus.
        const hide = (event: FocusEvent) => event.stopPropagation();
        window.addEventListener('focusin', hide, { capture: true });
        const box = screen.getByRole('checkbox', { name: 'Ridgeback' });
        try {
            focusOn(box);
            rerender(<Kept control={false} />);
        } finally {
            window.removeEventListener('focusin', hide, { capture: true });
        }
        await drawn();
        expect(box).toHaveFocus();
    });
});
