import { attachDialog, moveFocus, type OpenDialog } from '@jasonsdevspace/design-kit/controls';
import { Button, useKeptFocus } from '@jasonsdevspace/design-kit/react';
import { type ReactNode, useCallback, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * A panel over the results, for a phone: the design kit's panel from the side.
 *
 * A button opens it as a modal dialog, so the browser holds focus inside it and makes the page
 * behind it inert, and Escape, its Close, its button at the bottom and a tap on the scrim each close
 * it and hand focus back to the button. The facets and the rules panel both take this shape, with
 * their own words on the buttons. What it holds is drawn only while it is open, unless it is kept,
 * as a form being typed must be so it keeps what was typed.
 */

export interface DrawerProps {
    /** What the opening button says. */
    readonly opener: ReactNode;
    readonly title: string;
    /** What the button at the bottom says, which closes the drawer. */
    readonly done: string;
    /** Whether what the drawer holds stays mounted while it is closed, as a form being typed must. */
    readonly keep?: boolean;
    /** The id of where focus goes if the drawer is taken away while focus is in it. */
    readonly away: string;
    readonly children: ReactNode;
}

export const Drawer = ({ opener, title, done, keep = false, away, children }: DrawerProps) => {
    const id = useId();
    const open = useRef<OpenDialog>(undefined);
    const [shown, setShown] = useState(false);
    // A later answer can take away the control that had focus inside, such as a category's link
    // replaced by its children, and the kit then moves focus to the drawer's title.
    const body = useKeptFocus<HTMLDivElement>(`${id}-title`);
    const attach = useCallback(
        (dialog: HTMLDialogElement) => {
            const held = new AbortController();
            open.current = attachDialog(dialog, { signal: held.signal });
            dialog.addEventListener('close', () => setShown(false), { signal: held.signal });
            return () => {
                held.abort();
                /*
                 * A screen widened past the drawer's width, as a tablet turned on its side is, takes
                 * the whole drawer away with the control that had focus in it. The kit's kept focus
                 * leaves a part that is taken away to the page, so the drawer asks for its way out as
                 * it goes, while focus is still in it.
                 */
                if (dialog.contains(document.activeElement)) {
                    moveFocus(away, { from: null });
                }
            };
        },
        [away]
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
                    className="dk-dialog dk-dialog-side"
                    aria-labelledby={`${id}-title`}
                >
                    <h2 id={`${id}-title`} className="dk-dialog-title" tabIndex={-1}>
                        {title}
                    </h2>
                    <form className="dk-close" method="dialog">
                        <Button type="submit" text quiet value="close">
                            <span aria-hidden="true">×</span>
                            <span className="dk-visually-hidden">Close</span>
                        </Button>
                    </form>
                    <div className="drawer-body" ref={body}>
                        {(shown || keep) && children}
                    </div>
                    <form className="dk-dialog-actions" method="dialog">
                        <Button type="submit" accent>
                            {done}
                        </Button>
                    </form>
                </dialog>,
                document.body
            )}
        </div>
    );
};
