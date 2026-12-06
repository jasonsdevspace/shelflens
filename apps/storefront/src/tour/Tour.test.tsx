import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { render as draw, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { serializeSearchState } from '../app/url.js';
import { heard, toHaveHeardOnly, toHear } from '../test/heard.js';
import { STOPS } from './stops.js';
import { Tour } from './Tour.jsx';

/** Drawn under the kit's status line, as the page draws the tour. */
const render = (ui: ReactNode) => draw(ui, { wrapper: StatusProvider });

describe('the tour panel', () => {
    it('shows the stop it is given, links it to its page, and asks for the next', async () => {
        const navigate = vi.fn();
        const onClose = vi.fn();
        const onIndex = vi.fn();
        const user = userEvent.setup();
        const second = STOPS[1];
        if (!second?.to) throw new Error('expected a second stop with a page');
        render(
            <Tour index={1} onIndex={onIndex} navigate={navigate} onClose={onClose} takeFocus />
        );

        expect(screen.getByRole('complementary', { name: 'Tour' })).toBeInTheDocument();
        expect(document.querySelector('.tour-count')).toHaveTextContent(
            `Stop 2 of ${STOPS.length}`
        );
        expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(second.title);
        expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
        expect(screen.getByRole('link', { name: 'Try it' })).toHaveAttribute(
            'href',
            serializeSearchState(second.to) || '?'
        );
        await user.click(screen.getByRole('link', { name: 'Try it' }));
        expect(navigate).toHaveBeenCalledWith(second.to);
        await user.click(screen.getByRole('button', { name: 'Next' }));
        expect(onIndex).toHaveBeenCalledWith(2);
        await user.click(screen.getByRole('button', { name: 'Previous' }));
        expect(onIndex).toHaveBeenCalledWith(0);
    });

    it('has no link on the stop the page cannot reach, and finishes by closing', async () => {
        const onClose = vi.fn();
        const user = userEvent.setup();
        render(
            <Tour
                index={STOPS.length - 1}
                onIndex={vi.fn()}
                navigate={vi.fn()}
                onClose={onClose}
                takeFocus={false}
            />
        );
        expect(screen.queryByRole('link', { name: 'Try it' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Close' })).not.toHaveFocus();
        await user.click(screen.getByRole('button', { name: 'Finish' }));
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('shows how far through the tour the stop is, makes Try it the strong action and Close the quiet one', () => {
        render(<Tour index={1} onIndex={vi.fn()} navigate={vi.fn()} onClose={vi.fn()} takeFocus />);
        const done = document.querySelector<HTMLElement>('.tour-progress-done');
        // The document keeps a length to a few places, as a browser does.
        expect(done?.style.inlineSize).toMatch(/%$/);
        expect(Number.parseFloat(done?.style.inlineSize ?? '')).toBeCloseTo(
            (2 / STOPS.length) * 100,
            3
        );
        // The bar repeats the count, which is said with the stop already.
        expect(document.querySelector('.tour-progress')).toHaveAttribute('aria-hidden', 'true');
        expect(screen.getByRole('link', { name: 'Try it' })).toHaveClass('dk-button-accent');
        const close = screen.getByRole('button', { name: 'Close' });
        expect(close).toHaveClass('dk-button', 'dk-button-text', 'dk-button-quiet');
        expect(close).not.toHaveClass('tour-close');
    });

    it('starts a finished tour over at its first stop', async () => {
        const onIndex = vi.fn();
        const user = userEvent.setup();
        render(
            <Tour
                index={STOPS.length - 1}
                onIndex={onIndex}
                navigate={vi.fn()}
                onClose={vi.fn()}
                takeFocus={false}
            />
        );
        await user.click(screen.getByRole('button', { name: 'Finish' }));
        expect(onIndex).toHaveBeenCalledWith(0);
    });

    it('says where the stop is with the stop, and leaves the test files out of what is heard', async () => {
        const second = STOPS[1];
        if (!second) throw new Error('expected a second stop');
        render(<Tour index={1} onIndex={vi.fn()} navigate={vi.fn()} onClose={vi.fn()} takeFocus />);
        await toHear(`Stop 2 of ${String(STOPS.length)}. ${second.title}. ${second.body}`);
        for (const test of second.tests) expect(heard().join(' ')).not.toContain(test);
    });

    it('says each stop it moves to once, as it is drawn', async () => {
        const [first, second] = STOPS;
        if (!first || !second) throw new Error('expected two stops');
        const { rerender } = render(
            <Tour index={0} onIndex={vi.fn()} navigate={vi.fn()} onClose={vi.fn()} takeFocus />
        );
        await toHear(`Stop 1 of ${String(STOPS.length)}. ${first.title}. ${first.body}`);
        rerender(
            <Tour index={1} onIndex={vi.fn()} navigate={vi.fn()} onClose={vi.fn()} takeFocus />
        );
        await toHaveHeardOnly([
            `Stop 1 of ${String(STOPS.length)}. ${first.title}. ${first.body}`,
            `Stop 2 of ${String(STOPS.length)}. ${second.title}. ${second.body}`,
        ]);
    });

    it('keeps Previous focusable but off at the first stop, so pressing it there goes nowhere', async () => {
        const onIndex = vi.fn();
        const user = userEvent.setup();
        render(<Tour index={0} onIndex={onIndex} navigate={vi.fn()} onClose={vi.fn()} takeFocus />);
        const previous = screen.getByRole('button', { name: 'Previous' });
        expect(previous).toHaveAttribute('aria-disabled', 'true');
        expect(previous).toBeEnabled();
        await user.click(previous);
        expect(onIndex).not.toHaveBeenCalled();
    });

    it('closes on Escape from inside it', async () => {
        const onClose = vi.fn();
        const user = userEvent.setup();
        render(<Tour index={1} onIndex={vi.fn()} navigate={vi.fn()} onClose={onClose} takeFocus />);
        expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus();
        await user.keyboard('{Escape}');
        expect(onClose).toHaveBeenCalledOnce();
    });
});
