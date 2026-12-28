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
/** The search in the address when a reload was put off, while one is. */
let putOffAt: string | undefined;

const land = () => {
    window.removeEventListener('popstate', moved);
    putOffAt = undefined;
    reloadPage();
};

const moved = () => {
    // A link within the page announces itself as a search does, with the address's search as it was.
    if (!file && window.location.search !== putOffAt) land();
};

/**
 * Reloads for a new build taking over the page, at once where the visitor holds nothing a reload
 * would lose. Words wait for a search to be sent, or for the search in the address to change, as a
 * filter, another page of results and Back change it. A file waits until it is let go. Emptying the
 * box or leaving it is not the end of typing, so neither reloads.
 */
export const reloadWhenSent = (): void => {
    if (!words && !file) {
        reloadPage();
        return;
    }
    if (putOffAt !== undefined) return;
    putOffAt = window.location.search;
    window.addEventListener('popstate', moved);
};

/** Lands a reload that was put off, and says whether there was one. */
export const reloadIfPutOff = (): boolean => {
    if (putOffAt === undefined) return false;
    land();
    return true;
};

export const holdWords = (held: boolean): void => {
    words = held;
};

/** A file that is let go lands the reload it put off, unless words are held too. */
export const holdFile = (held: boolean): void => {
    const letGo = file && !held;
    file = held;
    if (letGo && !words) reloadIfPutOff();
};
