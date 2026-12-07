import { attachDialog, type OpenDialog } from '@jasonsdevspace/design-kit/controls';
import { Button } from '@jasonsdevspace/design-kit/react';
import { type ReactNode, useCallback, useId, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * A panel over the results, for a phone: the design kit's panel from the side.
 *
 * A button opens it as a modal dialog, so the browser holds focus inside it and makes the page
 * behind it inert, and Escape, its Close, its button at the bottom and a tap on the scrim each close
 * it and hand focus back to the button. The facets and the rules panel both take this shape, with
 * their own words on the buttons. What it holds stays drawn while it is closed, so a form being
 * typed keeps what was typed.
 */

export interface DrawerProps {
    /** What the opening button says. */
    readonly opener: ReactNode;
    readonly title: string;
    /** What the button at the bottom says, which closes the drawer. */
    readonly done: string;
    readonly children: ReactNode;
}

export const Drawer = ({ opener, title, done, children }: DrawerProps) => {
    const id = useId();
    const open = useRef<OpenDialog>(undefined);
    const attach = useCallback((dialog: HTMLDialogElement) => {
        const held = new AbortController();
        open.current = attachDialog(dialog, { signal: held.signal });
        return () => held.abort();
    }, []);

    return (
        <div className="drawer">
            <Button aria-haspopup="dialog" onClick={(event) => open.current?.(event)}>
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
                    <div className="drawer-body">{children}</div>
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
