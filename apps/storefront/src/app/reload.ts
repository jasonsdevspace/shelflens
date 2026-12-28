import type { CustomerGroup } from '../client/graphql.js';

/*
 * How the page loads itself again, and when: at once, or after what the visitor has typed or chosen
 * is dealt with.
 *
 * Who the visitor shops as goes from one page to the next after the # of an address, and nowhere
 * else, so nothing is kept in the browser and a shopper's group is never in a store's address for
 * longer than a page takes to open.
 */

/** What an address ends in to open its page for a member. */
export const MEMBER = '#member';

/** Who the visitor shops as now, for a reload asked for outside the page's components. */
let shopping: CustomerGroup = 'guest';

export const nowShopping = (group: CustomerGroup): void => {
    shopping = group;
};

/**
 * Loads the page again for a reason of its own, such as a new build taking over, with the visitor
 * shopping as they were. That can come long after the page opened, so the group goes back into the
 * address only here. A reload the visitor asks their browser for does not come through here, and
 * opens as a guest.
 */
export const reloadPage = (): void => {
    const { pathname, search } = window.location;
    if (shopping === 'member') window.history.replaceState(null, '', pathname + search + MEMBER);
    window.location.reload();
};

/** Whether the search box holds something other than the page's own search. */
let words = false;
/** Whether the visitor is choosing a file of their own products, or has one not yet searched. */
let file = false;
/** Whether a reload was put off. */
let putOff = false;

/**
 * Reloads for a new build taking over the page, at once where the visitor holds nothing a reload
 * would lose. Words wait for a search to be sent or a product picked, and a file until products are
 * being searched. Otherwise only a second try at something that failed ends the wait, since what
 * the page asks for meanwhile the new worker answers.
 */
export const reloadWhenSent = (): void => {
    if (words || file) putOff = true;
    else reloadPage();
};

/**
 * Whether a reload that was put off can land. With no connection it waits on, since the worker
 * answers searches without one and the page itself does not load.
 */
const canLand = (): boolean => putOff && navigator.onLine;

/** Lands a reload that was put off, and says whether it did. */
export const reloadIfPutOff = (): boolean => {
    if (!canLand()) return false;
    reloadPage();
    return true;
};

/**
 * Lands a reload that was put off on the search a visitor sent, and says whether it did. The
 * page is not told of the new address, so it neither asks for that search nor counts it before the
 * page that replaces it does.
 */
export const reloadAt = (search: string): boolean => {
    if (!canLand()) return false;
    const { pathname } = window.location;
    if (search !== window.location.search) {
        window.history.pushState(null, '', pathname + search);
        // A product's page scrolls for itself, and would hand that on with its place in the history.
        window.history.scrollRestoration = 'auto';
    }
    reloadPage();
    return true;
};

export const holdWords = (held: boolean): void => {
    words = held;
};

/** Products being searched land the reload their file put off. */
export const holdFile = (held: boolean): void => {
    const letGo = file && !held;
    file = held;
    if (letGo) reloadIfPutOff();
};
