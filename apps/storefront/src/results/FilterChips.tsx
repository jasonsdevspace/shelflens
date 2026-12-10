import { Button, useFocusAfterDraw } from '@jasonsdevspace/design-kit/react';
import { useRef } from 'react';

import { type StoreInfo, useStoreInfo } from '../app/StoreContext.jsx';
import {
    type SearchState,
    withoutFilters,
    withoutPrice,
    withoutRating,
    withoutValue,
} from '../app/url.js';
import type { Navigate } from '../app/useUrlState.js';
import { priceBandText } from '../format/money.js';
import { ratingBandText } from '../format/rating.js';

/** One filter that is on, as its chip shows it and a screen reader names it, and the state without it. */
interface Applied {
    readonly key: string;
    readonly label: string;
    /** What the filter is, so two values alike in different facets are told apart. */
    readonly facet: string;
    readonly without: SearchState;
}

/** Every filter that is on, in the order the column lists them, each with the state that drops it. */
const appliedFilters = (state: SearchState, store: StoreInfo): Applied[] => [
    ...(['brand', 'color', 'size'] as const).flatMap((name) =>
        state[name].map((value) => ({
            key: `${name}:${value}`,
            label: value,
            facet: name,
            without: withoutValue(state, name, value),
        }))
    ),
    ...(state.price
        ? [
              {
                  key: 'price',
                  label: priceBandText(state.price, store.currency, store.locale),
                  facet: 'price',
                  without: withoutPrice(state),
              },
          ]
        : []),
    ...(state.rating !== undefined
        ? [
              {
                  key: 'rating',
                  label: ratingBandText(state.rating, store.locale),
                  facet: 'rating',
                  without: withoutRating(state),
              },
          ]
        : []),
];

/**
 * The filters that are on, under the results heading, each a chip that
 * removes itself, then the way to clear them all. Focus goes to the chip
 * that takes the removed one's place, or to the results heading once none
 * is left, so a keyboard is never left on nothing.
 */
export const FilterChips = ({
    state,
    navigate,
    heading,
}: {
    readonly state: SearchState;
    readonly navigate: Navigate;
    /** The results heading's id, where focus goes once no chip is left. */
    readonly heading: string;
}) => {
    const store = useStoreInfo();
    const list = useRef<HTMLUListElement>(null);
    const focusAfterDraw = useFocusAfterDraw();
    const applied = appliedFilters(state, store);
    // Asked as the chip is pressed, and moved by the kit once the state without it has drawn.
    const remove = (index: number, without: SearchState) => {
        focusAfterDraw(
            () => {
                const chips =
                    list.current?.querySelectorAll<HTMLButtonElement>('button.dk-pill') ?? [];
                return chips[Math.min(index, chips.length - 1)] ?? null;
            },
            { fallbacks: [heading] }
        );
        navigate(without);
    };
    if (applied.length === 0) return null;
    return (
        // Written out, since Safari drops a list's role where its markers are taken off.
        <ul ref={list} className="dk-pills" aria-label="Filters on" role="list">
            {applied.map((filter, index) => (
                <li key={filter.key}>
                    {/* Named by what pressing it does, the filter's own words inside the name. */}
                    <button
                        type="button"
                        className="dk-pill"
                        onClick={() => remove(index, filter.without)}
                    >
                        {/* The space outside the hidden words, where no engine trims it. */}
                        <span className="dk-visually-hidden">{`Remove ${filter.facet}`}</span>{' '}
                        <span className="dk-pill-label">{filter.label}</span>
                        <span aria-hidden="true">×</span>
                    </button>
                </li>
            ))}
            <li>
                <Button text onClick={() => remove(0, withoutFilters(state))}>
                    Clear all
                </Button>
            </li>
        </ul>
    );
};
