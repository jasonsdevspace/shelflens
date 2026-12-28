import { Button, useKeptFocus, usePopover } from '@jasonsdevspace/design-kit/react';
import { useId, useState } from 'react';

import type { FilterKind, ResultsPieces } from '../app/parts.js';
import { SkipLink } from '../app/SkipLink.jsx';
import { isPlainClick } from '../app/StateLink.jsx';
import { PRODUCTS_ID } from './Toolbar.jsx';

/** One kind of filter: a button that says how many of its choices are on, over its own panel. */
const Kind = ({ title, chosen = 0, choices }: FilterKind) => {
    const id = useId();
    const button = usePopover();
    // A choice the answer leaves out goes from under focus, which stays in the panel.
    const panel = useKeptFocus<HTMLDivElement>(id);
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
                ref={panel}
                popover=""
                role="group"
                aria-label={`Filter by ${title.toLowerCase()}`}
                tabIndex={-1}
                onClick={(event) => {
                    // A link leads to other results, whose choices replace it, so the panel closes
                    // first and focus goes back to the button.
                    const { target, currentTarget } = event;
                    if (
                        target instanceof Element &&
                        target.closest('a[href]') &&
                        isPlainClick(event)
                    ) {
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
 * A button for each kind of filter.
 *
 * While focus is among them, which it is as long as a panel is open, the kinds stay the ones it
 * found there. So no button moves from under a pointer or an open panel, and a kind the answer
 * leaves out says so in its panel. Once focus leaves, the kinds are the answer's again.
 */
const Kinds = ({ kinds }: { readonly kinds: readonly FilterKind[] }) => {
    const [held, setHeld] = useState<readonly FilterKind[]>();
    const shown =
        held?.map(
            ({ name, title }) =>
                kinds.find((kind) => kind.name === name) ?? {
                    name,
                    title,
                    choices: <div className="hint">Nothing to choose with these filters on.</div>,
                }
        ) ?? kinds;
    return (
        shown.length > 0 && (
            <div
                className="filter-kinds"
                role="group"
                aria-label="Narrow the results"
                // Safari gives a button no focus as it is pressed, and the group takes it instead,
                // so it does not leave before the press is over.
                tabIndex={-1}
                onFocus={() => setHeld(shown)}
                onBlur={({ currentTarget, relatedTarget }) => {
                    // A window that loses focus leaves it on the control, so it has not left.
                    if (
                        !currentTarget.contains(relatedTarget) &&
                        !currentTarget.contains(document.activeElement)
                    ) {
                        setHeld(undefined);
                    }
                }}
            >
                {shown.map((kind) => (
                    <Kind key={kind.name} {...kind} />
                ))}
            </div>
        )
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
    filterKinds,
    sort,
    chips,
}: Pick<ResultsPieces, 'filters' | 'filterKinds' | 'sort' | 'chips'>) => (
    <div className="filter-line">
        <div className="filter-row">
            {filterKinds?.length ? <SkipLink to={PRODUCTS_ID}>Skip to results</SkipLink> : null}
            {filters}
            {filterKinds && <Kinds kinds={filterKinds} />}
            {sort}
            {chips}
        </div>
    </div>
);
