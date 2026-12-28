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

/** How long a page waits to hear whether it is still the one the server gives. */
const SAME_WITHIN_MS = 5000;

/** Whether anything the page asked the store for has failed since the page opened. */
let failed = false;

/** Notes a failure the page may still be showing, which a reload clears. */
export const askFailed = (): void => {
    failed = true;
};

/** Read afresh each time, since something can fail while the server answers. */
const hasFailed = (): boolean => failed;

/**
 * Whether loading the page again would only bring it back as it is, given the address of the script
 * it runs. That script is named for a hash of all it imports, so the server's page names it only
 * while both are one build. The page is asked for past the browser's cache, which can hold the old
 * one for minutes after a release, and without the search in its address, which may never have left
 * the browser. No answer, a page that is not this one and a failure on this one each say no.
 */
export const wouldBeSame = async (script: string): Promise<boolean> => {
    if (hasFailed()) return false;
    try {
        const response = await fetch(window.location.pathname, {
            cache: 'no-cache',
            signal: AbortSignal.timeout(SAME_WITHIN_MS),
        });
        const page = await response.text();
        return response.ok && !hasFailed() && page.includes(`"${new URL(script).pathname}"`);
    } catch {
        return false;
    }
};
