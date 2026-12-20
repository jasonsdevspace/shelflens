import { Button, usePopover } from '@jasonsdevspace/design-kit/react';
import { useId } from 'react';

import type { FilterKind, ResultsPieces } from '../app/parts.js';
import { isPlainClick } from '../app/StateLink.jsx';
import { PRODUCTS_ID, SkipToResults } from './SkipToResults.jsx';

/** One kind of filter: a button that says how many of its choices are on, over its own panel. */
const Kind = ({ title, chosen = 0, choices }: FilterKind) => {
    const id = useId();
    const button = usePopover();
    return (
        <>
            <Button ref={button} popoverTarget={id}>
                <span className="dk-button-label">
                    {title}
                    {chosen > 0 && (
                        <>
                            <span className="dk-visually-hidden">{chosen} on</span>{' '}
                            <span className="filter-count" aria-hidden="true">
                                {chosen}
                            </span>
                        </>
                    )}
                </span>
                <svg className="dk-icon" viewBox="0 0 16 16" aria-hidden="true">
                    <path fill="currentColor" d="M3 5.5h10L8 10.5z" />
                </svg>
            </Button>
            <div
                className="dk-panel dk-popover"
                id={id}
                popover=""
                role="group"
                aria-label={`Filter by ${title.toLowerCase()}`}
                tabIndex={-1}
                onClick={(event) => {
                    // A link leads to other results, whose choices replace it, so the panel closes
                    // first and focus goes back to the button.
                    const { target, currentTarget } = event;
                    if (target instanceof Element && target.closest('a') && isPlainClick(event)) {
                        currentTarget.hidePopover();
                    }
                }}
            >
                <div className="filter-choices">{choices}</div>
                <div className="dk-dialog-actions">
                    <Button popoverTarget={id} popoverTargetAction="hide">
                        Done
                    </Button>
                </div>
            </div>
        </>
    );
};

/**
 * The filters on one line: the way past them, the button that opens them all, one for each kind,
 * the sort, and the chips under them. `filter-row.css`, which a page that draws this loads, shows
 * the kinds where the line is wide enough for them, and otherwise leaves the rest as they would
 * stand without them. The line's own width decides it, since the Rules editor narrows the line and
 * not the window.
 */
export const FilterRow = ({
    filters,
    filterKinds = [],
    sort,
    chips,
}: Pick<ResultsPieces, 'filters' | 'filterKinds' | 'sort' | 'chips'>) => (
    <div className="filter-line">
        <div className="filter-row">
            {filterKinds.length > 0 && <SkipToResults to={PRODUCTS_ID} />}
            {filters}
            {filterKinds.length > 0 && (
                <div className="filter-kinds" role="group" aria-label="Narrow the results">
                    {filterKinds.map((kind) => (
                        <Kind key={kind.name} {...kind} />
                    ))}
                </div>
            )}
            {sort}
            {chips}
        </div>
    </div>
);
