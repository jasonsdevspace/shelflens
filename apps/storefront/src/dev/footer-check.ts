/** Where a page's own footer holds the theme switch, as the last thing in it. */
export const THEME_SWITCH = '<!-- theme-switch -->';
const FOOTER_END = /<!-- theme-switch -->\s*<\/footer>/;
const FOOTER = '<footer class="dk-footer">';

/**
 * Fails on a page whose footer has no place for the theme switch, or whose place for it is anywhere
 * but last in the one footer, since the page would otherwise build with the switch missing or out
 * of place and nothing would say so.
 */
export const checkFooter = (html: string, path: string): void => {
    const places = html.split(THEME_SWITCH).length - 1;
    const footers = html.split(FOOTER).length - 1;
    if (places !== footers || places > 1 || (places === 1 && !FOOTER_END.test(html))) {
        throw new Error(`${path} needs ${THEME_SWITCH} once, last in its footer`);
    }
};
