import { moveFocus } from '@jasonsdevspace/design-kit/controls';
import { useFocusAfterDraw } from '@jasonsdevspace/design-kit/react';
import { type RefObject, useEffect, useEffectEvent, useRef } from 'react';

/*
 * Where focus goes on the results, moved by the design kit once the change is drawn. Each move
 * here steps aside if the visitor has already put focus anywhere, so it asks from no element: the
 * kit then counts focus as free only where it has fallen to the page's body.
 */

/**
 * Puts focus back where the visitor was when a product closes: on the card for the product just
 * closed, found by the sku its link carries, whatever the card is styled as, or on the results
 * heading when that card is no longer on the page. Asks once the request has settled, whether it
 * succeeded or not, and tells the caller either way, so the return is not tried again on a later
 * load. The card comes into view, while the heading takes focus where the page is.
 */
export const useReturnFocus = ({
    container,
    headingId,
    sku,
    settled,
    onDone,
}: {
    /** Where the cards are. */
    readonly container: RefObject<HTMLElement | null>;
    readonly headingId: string;
    /** The product just closed, or nothing when focus has been put back already. */
    readonly sku: string | undefined;
    readonly settled: boolean;
    readonly onDone: () => void;
}): void => {
    const focusAfterDraw = useFocusAfterDraw();
    // Asking renders again, so the caller's function, which may be new on each render, is not a
    // reason to ask again.
    const done = useEffectEvent(onDone);
    useEffect(() => {
        if (sku === undefined || !settled) return;
        const card = () =>
            [...(container.current?.querySelectorAll<HTMLElement>('a[data-sku]') ?? [])].find(
                (link) => link.dataset['sku'] === sku
            ) ?? null;
        focusAfterDraw(card, { fallbacks: [headingId], from: null, preventScroll: 'fallbacks' });
        done();
    }, [focusAfterDraw, container, headingId, sku, settled]);
};

/** Where the results and their drawer are drawn. */
const RESULTS = '.results-layout, .drawer-panel';

/**
 * Puts focus back on the page when the control that had it went away, such as a category's link
 * replaced by its children, or "Clear all filters" once nothing is ticked. Once the answer is in,
 * focus goes to the open drawer's title, or else to the results heading, so the next Tab starts
 * from there and a screen reader says where it is. Only a control that is gone counts, so a
 * browser that leaves focus on the page after a click, as Safari does, never has it moved.
 *
 * The kit moves focus for a change a page knows it makes, asked for as the change is made, and its
 * arrival moves it for a view a press brings. Neither fits here: the control goes when an answer
 * lands, long after the press, and any answer may take any control away, so no handler knows to
 * ask. This hook keeps the last control focused and asks the kit's `moveFocus` after a render that
 * removed it. It does not ask through `useFocusAfterDraw`, since asking there renders again, which
 * an effect after every render must not do.
 */
export const useKeptFocus = (headingId: string, answered: boolean): void => {
    const last = useRef<Element | null>(null);
    useEffect(() => {
        // Only a control of the results or their drawer counts, since a part of the page above
        // them, as the bar over a visitor's own products, puts focus back itself.
        const seen = (event: FocusEvent) => {
            const { target } = event;
            last.current = target instanceof Element && target.closest(RESULTS) ? target : null;
        };
        document.addEventListener('focusin', seen);
        return () => document.removeEventListener('focusin', seen);
    }, []);
    // After every render, since any change can take a control away.
    useEffect(() => {
        if (!answered || last.current?.isConnected !== false) return;
        last.current = null;
        moveFocus(() => document.querySelector('.drawer-panel:not([hidden]) .drawer-title'), {
            fallbacks: [headingId],
            from: null,
        });
    });
};
