import type { CustomerGroup } from '../client/graphql.js';
import type { Visited } from '../worker/register.js';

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
const SAME_WITHIN_MS = 2000;

/** Whether something the page asked the store for, to show it, has failed since the page opened. */
let failed = false;

/** Read afresh each time, since something can fail while the server answers. */
const hasFailed = (): boolean => failed;

/**
 * Notes a failure to read what the page shows, which a reload clears. A change that failed, such as
 * a rule that was not saved, is not one, since what it holds is still there to send again.
 */
export const askFailed = (): void => {
    failed = true;
};

/** The version of the store the page's results came from, or none while it shows none. */
let shown = (): string | undefined => undefined;

/** Says how to read the version the page shows, until the function it gives back is called. */
export const nowShowing = (version: () => string | undefined): (() => void) => {
    shown = version;
    return () => {
        if (shown === version) shown = () => undefined;
    };
};

/** Whether the store of a worker that took over is the one the page's results came from. */
const holdsWhatIsShown = (visited: Visited | undefined): boolean => {
    const version = shown();
    return visited !== undefined && (version === undefined || version === visited.version);
};

/**
 * Whether loading the page again would only bring it back as it is, given the address of the script
 * it runs and the new worker's answer to a visit. That script is named for a hash of all it imports,
 * so the server's page names it only while both run the same one. The page is asked for past the
 * browser's cache, which can hold the old one for minutes after a release, and without the search in
 * its address, which may never have left the browser. No answer, a page that is not this one, other
 * products or rules in the store and a failure on this page each say no.
 */
export const wouldBeSame = async (
    script: string,
    visit: Promise<Visited | undefined>
): Promise<boolean> => {
    if (hasFailed()) return false;
    try {
        const asked = fetch(window.location.pathname, {
            cache: 'no-cache',
            signal: AbortSignal.timeout(SAME_WITHIN_MS),
        }).then(async (response) => response.ok && (await response.text()));
        const [page, visited] = await Promise.all([asked, visit]);
        return (
            page !== false &&
            page.includes(`"${new URL(script).pathname}"`) &&
            holdsWhatIsShown(visited) &&
            !hasFailed()
        );
    } catch {
        return false;
    }
};
