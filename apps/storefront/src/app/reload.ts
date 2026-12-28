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

/**
 * Whether loading the page again would only bring it back as it is, given the address of the script
 * it runs and the new worker's answer to a visit. The script's name holds a hash of all it imports,
 * so the server's page names it only while a reload would run the same script. The page is read past
 * the browser's cache, which can hold the old one for minutes after a release, and without the
 * search in its address, which may never have left the browser. It says no where the server or the
 * worker does not answer in time, the server's page runs another script, the store is not the one
 * the page's results came from, or a request for something to show has failed.
 */
export const wouldBeSame = async (
    script: string,
    visit: Promise<Visited | undefined>
): Promise<boolean> => {
    if (hasFailed()) return false;
    // Read before the wait as well as after it. The new worker can answer a suggestion meanwhile,
    // whose version would hide that the results are older, and the old one can still answer a search.
    const atTakeover = shown();
    try {
        const response = await fetch(window.location.pathname, {
            cache: 'no-cache',
            signal: AbortSignal.timeout(SAME_WITHIN_MS),
        });
        if (!response.ok) return false;
        const page = await response.text();
        // An older page is known as soon as the server answers, so it never waits for the worker.
        if (!page.includes(`"${new URL(script).pathname}"`)) return false;
        const visited = await visit;
        return (
            visited !== undefined &&
            [atTakeover, shown()].every(
                (version) => version === undefined || version === visited.version
            ) &&
            !hasFailed()
        );
    } catch {
        return false;
    }
};
