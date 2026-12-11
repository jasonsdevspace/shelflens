import { useFocusAfterDraw } from '@jasonsdevspace/design-kit/react';
import { type RefObject, useEffect, useEffectEvent } from 'react';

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
