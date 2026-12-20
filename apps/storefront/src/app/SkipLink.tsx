/**
 * A link past what stands before a part of the page, seen only when it has focus. Focus moves by
 * script, so the address and the history stay as they are. It wears design-kit's skip link, which
 * the part around it holds at its own inset.
 *
 * A place that takes no focus of its own is lent it until focus moves on or the place is pressed.
 * Kept, it would make a press on plain text there the place's own, and the next Tab would start
 * again from its first control rather than from the press.
 */
export const SkipLink = ({ to, children }: { readonly to: string; readonly children: string }) => (
    <a
        className="dk-skip"
        href={`#${to}`}
        onClick={(event) => {
            event.preventDefault();
            const place = document.getElementById(to);
            if (!place) return;
            if (!place.hasAttribute('tabindex')) {
                place.tabIndex = -1;
                place.onblur = place.onpointerdown = () => place.removeAttribute('tabindex');
            }
            place.focus();
        }}
    >
        {children}
    </a>
);
