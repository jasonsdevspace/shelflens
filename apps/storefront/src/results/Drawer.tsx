import { attachDialog, type OpenDialog } from '@jasonsdevspace/design-kit/controls';
import { Button, StatusProvider, useKeptFocus } from '@jasonsdevspace/design-kit/react';
import { type ReactNode, useCallback, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * A panel over the results, for what has no column beside them: design-kit's panel from the side.
 *
 * A button opens it as a modal dialog, so the browser holds focus inside it and makes the page
 * behind it inert, and Escape, its Close, its button at the bottom and a tap on the scrim each
 * close it and hand focus back to the button. The facets and the rules panel both take this shape,
 * with their own words on the buttons. What it holds is drawn only while it is in sight, its motion
 * as it closes included, unless it is kept, as a form being typed must be so it keeps what was
 * typed.
 *
 * The page behind an open drawer is inert, its status line included, so the drawer has a line of
 * its own inside the dialog, which takes the words of every part the drawer holds.
 */

export interface DrawerProps {
    /** What the opening button says. */
    readonly opener: ReactNode;
    readonly title: string;
    /** What the button at the bottom says, which closes the drawer. */
    readonly done: string;
    /** What stands beside that button, such as a way to clear what the drawer holds. */
    readonly beside?: ReactNode;
    /** Whether what the drawer holds stays mounted while it is closed, as a form being typed must. */
    readonly keep?: boolean;
    /**
     * The id of where focus goes if the drawer is taken away while focus is in it, or closes once
     * the button that opened it is gone.
     */
    readonly away: string;
    /** What speaks on the drawer's own status line, mounted only while the drawer is in sight. */
    readonly speaker: ReactNode;
    /** Whether it opens from the end of the line, the right in English, rather than the start. */
    readonly end?: boolean | undefined;
    readonly children: ReactNode;
}

export const Drawer = ({
    opener,
    title,
    done,
    beside,
    keep = false,
    away,
    speaker,
    end = false,
    children,
}: DrawerProps) => {
    const titleId = useId();
    const open = useRef<OpenDialog>(undefined);
    const [shown, setShown] = useState(false);
    /*
     * A later answer can take away the control that had focus inside, such as a category's link
     * replaced by its children, and the kit then moves focus to the drawer's title. A screen
     * widened until what the drawer holds has a column, as a tablet turned on its side can be,
     * takes the whole drawer away, title and all, so focus goes on to the place named by `away`.
     */
    const kept = useKeptFocus<HTMLDialogElement>(titleId, { fallbacks: [away] });
    const attach = useCallback(
        (dialog: HTMLDialogElement) => {
            const held = new AbortController();
            const letGo = kept(dialog);
            // Where the button that opened the drawer is gone as it closes, focus goes to `away`.
            open.current = attachDialog(dialog, {
                returnTo: () => document.getElementById(away),
                signal: held.signal,
            });
            dialog.addEventListener(
                'close',
                () => {
                    // It slides out after it closes, and one opened again meanwhile stays full.
                    void Promise.allSettled(
                        dialog.getAnimations().map((motion) => motion.finished)
                    ).then(() => setShown(dialog.open));
                },
                { signal: held.signal }
            );
            return () => {
                held.abort();
                letGo?.();
            };
        },
        [away, kept]
    );

    return (
        <div className="drawer">
            <Button
                aria-haspopup="dialog"
                onClick={(event) => {
                    setShown(true);
                    open.current?.(event);
                }}
            >
                {opener}
            </Button>
            {/* On the page's body, so nothing the results do, such as dimming or turning busy
                while they load, reaches the drawer. */}
            {createPortal(
                <dialog
                    ref={attach}
                    className={`dk-dialog dk-dialog-side${end ? '-end' : ''}`}
                    aria-labelledby={titleId}
                >
                    <StatusProvider>
                        {shown && speaker}
                        <h2 id={titleId} className="dk-dialog-title" tabIndex={-1}>
                            {title}
                        </h2>
                        <form className="dk-close" method="dialog">
                            <Button type="submit" text quiet />
                        </form>
                        <div className="drawer-body">{(shown || keep) && children}</div>
                        <form className="dk-dialog-actions" method="dialog">
                            {beside}
                            <Button type="submit" accent className="drawer-done">
                                {done}
                            </Button>
                        </form>
                    </StatusProvider>
                </dialog>,
                document.body
            )}
        </div>
    );
};

/** What the button of the filters' drawer says: how many facets are narrowing the results. */
export const FiltersLabel = ({
    active,
    words = 'Filters',
}: {
    readonly active: number;
    readonly words?: string | undefined;
}) => (
    <>
        {words}
        {active > 0 && (
            <>
                {/* The badge is the number alone, so it is said in words. */}
                <span className="drawer-badge" aria-hidden="true">
                    {' '}
                    {active}
                </span>
                <span className="dk-visually-hidden">{`, ${active} on`}</span>
            </>
        )}
    </>
);
