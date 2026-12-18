/**
 * Pages of results.
 *
 * Previous, next and the design kit's row of page numbers, which keeps the
 * first and last pages in reach, with the current one marked for assistive
 * technology. The page lives in the URL, so each step is a history entry and
 * the back button walks back through them.
 */

import { type PageGap, pageWindow } from '@jasonsdevspace/design-kit/controls';
import { Button } from '@jasonsdevspace/design-kit/react';

export interface PaginationProps {
    readonly page: number;
    readonly totalPages: number;
    readonly onPage: (page: number) => void;
}

/** What a gap in the row says to a screen reader, which passes over the ellipsis drawn for it. */
const skipped = ([from, to]: PageGap) =>
    from === to ? `Page ${from} skipped` : `Pages ${from} to ${to} skipped`;

export const Pagination = ({ page, totalPages, onPage }: PaginationProps) => {
    if (totalPages <= 1) return null;
    // An address can ask for a page past the last, which the kit's window refuses. Its row is the
    // last page's, with no number marked, since the visitor is on none of them.
    const row = pageWindow(Math.min(page, totalPages), totalPages);
    return (
        <nav className="pagination" aria-label="Pages">
            <Button off={page <= 1} onClick={() => onPage(page - 1)}>
                Previous
            </Button>
            {/* Plain, since the nav around it is the landmark and names the pages. */}
            <div className="dk-page-numbers">
                {row.map((shown) =>
                    typeof shown === 'number' ? (
                        <Button
                            key={shown}
                            current={shown === page ? 'page' : undefined}
                            aria-label={`Page ${shown}`}
                            onClick={() => onPage(shown)}
                        >
                            {shown}
                        </Button>
                    ) : (
                        <span key={`gap-${shown[0]}`} className="dk-page-gap">
                            <span className="dk-visually-hidden">{skipped(shown)}</span>
                        </span>
                    )
                )}
            </div>
            <Button off={page >= totalPages} onClick={() => onPage(page + 1)}>
                Next
            </Button>
            <span className="pagination-status">
                Page {page} of {totalPages}
            </span>
        </nav>
    );
};
