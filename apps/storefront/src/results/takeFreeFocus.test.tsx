import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { takeFreeFocus } from './takeFreeFocus.js';

/** Try again in what holds it, with a search box beside it for a visitor to go to. */
const Failure = ({
    held = false,
    around = false,
    failed = true,
}: {
    /** Whether the callout holds its buttons `inert`. */
    readonly held?: boolean;
    /** Whether what the callout sits in is `inert` too. */
    readonly around?: boolean;
    readonly failed?: boolean;
}) => (
    <>
        <input aria-label="Search" />
        <div inert={around}>
            {failed && (
                <div inert={held}>
                    <button ref={takeFreeFocus}>Try again</button>
                </div>
            )}
        </div>
    </>
);

/** Observers are told of a change in a microtask, which a turn of the task queue waits out. */
const told = () => new Promise((done) => setTimeout(done));
const tryAgain = () => screen.getByText('Try again');

describe('focus on Try again as it mounts', () => {
    // The test document focuses a control inside an inert part, which every browser refuses.
    beforeEach(() => {
        // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its element below.
        const { focus } = HTMLElement.prototype;
        vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (
            this: HTMLElement,
            options
        ) {
            if (!this.closest('[inert]')) focus.call(this, options);
        });
    });
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('is given at once where nothing holds the button', () => {
        render(<Failure />);
        expect(tryAgain()).toHaveFocus();
    });

    it('waits for the callout to let go of the button', async () => {
        const { rerender } = render(<Failure held />);
        await told();
        expect(document.body).toHaveFocus();
        rerender(<Failure />);
        await told();
        expect(tryAgain()).toHaveFocus();
    });

    it.each([
        ['the callout', { around: true }],
        ['what the callout sits in', { held: true }],
    ])('waits for both where %s lets go first', async (_, still) => {
        const { rerender } = render(<Failure held around />);
        rerender(<Failure {...still} />);
        await told();
        expect(document.body).toHaveFocus();
        rerender(<Failure />);
        await told();
        expect(tryAgain()).toHaveFocus();
    });

    it('stays where the visitor has moved it during the wait', async () => {
        const { rerender } = render(<Failure held />);
        const box = screen.getByRole('textbox', { name: 'Search' });
        box.focus();
        rerender(<Failure />);
        await told();
        expect(box).toHaveFocus();
    });

    it('is asked for no more by a button that has gone, and is given to the next one', async () => {
        const { rerender } = render(<Failure held />);
        const gone = tryAgain();
        const holder = gone.parentElement;
        rerender(<Failure failed={false} />);
        holder?.removeAttribute('inert');
        await told();
        // eslint-disable-next-line @typescript-eslint/unbound-method -- the mock itself is read.
        expect(vi.mocked(HTMLElement.prototype.focus).mock.contexts).not.toContain(gone);
        rerender(<Failure held />);
        rerender(<Failure />);
        await told();
        expect(tryAgain()).not.toBe(gone);
        expect(tryAgain()).toHaveFocus();
    });
});
