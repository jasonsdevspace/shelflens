import { Button, useArrivalFocus, useSaid } from '@jasonsdevspace/design-kit/react';
import { useState } from 'react';

import { Ask } from '../app/Ask.jsx';
import { ProblemAlert } from '../app/ProblemAlert.jsx';
import { count } from '../format/count.js';
import { DEFAULT_LOCALE } from '../format/locale.js';
import type { Table } from './csv.js';
import type { Mapping } from './mapping.js';
import { MappingEditor, Preview } from './MappingEditor.jsx';
import type { LoadResult, RowNote } from './to-catalog.js';
import { BACK_LABEL, searchLabel } from './words.js';

/** The rows a load left out or filled in, the first twenty of them, folded away. */
const RowNotes = ({
    notes,
    summary,
}: {
    readonly notes: readonly RowNote[];
    readonly summary: string;
}) =>
    notes.length === 0 ? null : (
        <details className="try-skipped">
            <summary>{summary}</summary>
            <ul>
                {notes.slice(0, 20).map((note) => (
                    <li key={note.label}>
                        {note.label}: {note.reason}
                    </li>
                ))}
            </ul>
        </details>
    );

/**
 * Whether the file was refused, kept once it is put right, so the products that then show are
 * said. It is right only once every row is checked, since the refusal can come from a row further
 * down than the first ones shown.
 */
const useRefusal = (ok: boolean, partial: boolean) => {
    const [refusal, setRefusal] = useState<'none' | 'refused' | 'righted'>('none');
    if (!ok && refusal !== 'refused') setRefusal('refused');
    if (ok && !partial && refusal === 'refused') setRefusal('righted');
    return refusal;
};

/** What the file holds, which column feeds what, and the way on. */
export const Review = ({
    name,
    table,
    mapping,
    result,
    partial,
    note,
    problem,
    replacing,
    back,
    onSearch,
    onAnother,
    onMapping,
    onReplace,
    onKeepProducts,
}: {
    /** Whether products are loaded, when the visitor came here from searching them. */
    readonly back?: boolean | undefined;
    readonly name: string;
    readonly table: Table;
    readonly mapping: Mapping;
    readonly result: LoadResult;
    readonly partial: boolean;
    readonly note?: string | undefined;
    readonly problem?: string | undefined;
    readonly replacing?: boolean | undefined;
    readonly onSearch: () => void;
    readonly onAnother: () => void;
    readonly onMapping: (mapping: Mapping, note?: string) => void;
    readonly onReplace: () => void;
    readonly onKeepProducts: () => void;
}) => {
    // While the question is asked, it holds focus rather than the heading, which the kit leaves
    // where a view put it as it drew.
    const heading = useArrivalFocus<HTMLHeadingElement>(name);
    const checking = partial
        ? `Checking all ${count(table.rows.length, 'row', 'rows', DEFAULT_LOCALE)}.`
        : '';
    useSaid(result.ok ? checking : '');
    const refusal = useRefusal(result.ok, partial);
    return (
        <section className="try-stage" aria-labelledby="try-review">
            <h1 id="try-review" ref={heading} tabIndex={-1}>
                What is in {name}
            </h1>
            <p>
                {count(table.rows.length, 'row', 'rows', DEFAULT_LOCALE)} and{' '}
                {count(table.headers.length, 'column', 'columns', DEFAULT_LOCALE)}.
            </p>
            {/* One alert, so a problem and a mapping that cannot make a catalog are heard together,
            directly under the heading that takes focus. */}
            <ProblemAlert
                problem={
                    [problem, result.ok ? undefined : result.error]
                        .filter((line) => line !== undefined)
                        .join(' ') || undefined
                }
            />
            {/* The answer first, then the way on, then the guess, so a right guess needs no scrolling
            and a wrong one is put right just below. */}
            {result.ok ? (
                <>
                    <Preview
                        catalog={result.catalog}
                        stock={mapping.inStock !== undefined}
                        note={note}
                        afterRefusal={refusal !== 'none'}
                        hold={refusal === 'refused' && partial}
                    />
                    {checking && <p className="dk-muted">{checking}</p>}
                    {partial ? null : (
                        <>
                            <RowNotes
                                notes={result.skipped}
                                summary={`${count(result.skipped.length, 'row is', 'rows are', DEFAULT_LOCALE)} left out`}
                            />
                            <RowNotes
                                notes={result.notes}
                                summary={`${count(result.notes.length, 'row needed', 'rows needed', DEFAULT_LOCALE)} a default`}
                            />
                        </>
                    )}
                    {replacing === true ? (
                        <Ask
                            question="Searching this file replaces your products and discards the rules you saved for them. Search it anyway?"
                            yes="Yes, search this file"
                            no="Keep my products"
                            onYes={onReplace}
                            onNo={onKeepProducts}
                        />
                    ) : (
                        <div className="dk-actions">
                            <Button accent large onClick={onSearch}>
                                {partial
                                    ? 'Search these products'
                                    : searchLabel(result.catalog.products.length)}
                            </Button>
                            <OtherWays back={back} onAnother={onAnother} onBack={onKeepProducts} />
                        </div>
                    )}
                </>
            ) : (
                <div className="dk-actions">
                    <OtherWays back={back} onAnother={onAnother} onBack={onKeepProducts} />
                </div>
            )}
            <MappingEditor table={table} mapping={mapping} onChange={onMapping} />
        </section>
    );
};

/** The ways off a file: another file, or back to the products already loaded. */
const OtherWays = ({
    back,
    onAnother,
    onBack,
}: {
    readonly back?: boolean | undefined;
    readonly onAnother: () => void;
    readonly onBack: () => void;
}) => (
    <>
        <Button onClick={onAnother}>Choose another file</Button>
        {back === true && <Button onClick={onBack}>{BACK_LABEL}</Button>}
    </>
);
