/**
 * Puts focus on Try again where focus has fallen to the page's body, as it does when a failure
 * takes the results' place and the control the visitor was on goes with them. Focus anywhere else,
 * such as in the search box, stays there. The callout may hold its buttons `inert` for a moment as
 * it mounts, and a browser refuses to focus one that is, so this asks once nothing around the
 * button is. It is the button's ref, so a button that goes before then is asked for no more.
 */
export const takeFreeFocus = (button: HTMLButtonElement | null) => {
    if (!button) return undefined;
    const take = () => {
        opened.disconnect();
        const held = button.closest('[inert]');
        if (held) opened.observe(held, { attributeFilter: ['inert'] });
        else if (document.activeElement === document.body) button.focus();
    };
    const opened = new MutationObserver(take);
    take();
    return () => {
        opened.disconnect();
    };
};
