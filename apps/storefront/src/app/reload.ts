import type { CustomerGroup } from '../client/graphql.js';

/*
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
