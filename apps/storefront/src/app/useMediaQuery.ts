import { useCallback, useSyncExternalStore } from 'react';

/**
 * Whether a media query matches, kept current as the viewport changes.
 *
 * The layout decides most things in CSS. This is for the few places where
 * the markup itself has to differ, such as the rules panel, a column on a
 * wide screen and a drawer on a phone. Without `matchMedia`, as in a test
 * document, nothing matches.
 */
export const useMediaQuery = (query: string): boolean => {
    const subscribe = useCallback(
        (onChange: () => void) => {
            if (typeof window.matchMedia !== 'function') return () => {};
            const list = window.matchMedia(query);
            list.addEventListener('change', onChange);
            return () => list.removeEventListener('change', onChange);
        },
        [query]
    );
    const read = useCallback(
        () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
        [query]
    );
    // While the page hydrates its first screen the screen's own answer, since that screen draws the
    // same at every width, and nothing where the first screen is built.
    const atStart = useCallback(() => typeof window !== 'undefined' && read(), [read]);
    return useSyncExternalStore(subscribe, read, atStart);
};

/**
 * The width up to which the results page stacks, with the facets and the Rules editor in drawers.
 */
export const NARROW = '(max-width: 48rem)';

/**
 * The width up to which Explain ranking and Rules stay in the results where a page arranges the
 * strip, since beside its links they would take a second line.
 */
export const STRIP_NARROW = '(max-width: 56rem)';

/**
 * Where the tour is a sheet across the bottom rather than a box in the corner: on a phone, and on a
 * screen too short to show much of the page beside the box, such as a phone held sideways.
 */
export const TOUR_SHEET = `${NARROW}, (max-height: 34rem)`;
