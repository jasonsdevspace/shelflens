/**
 * Registers the service worker and waits until it controls the page.
 *
 * A page that registers a worker is not controlled by it until the worker
 * activates and claims it. Until then a request to `graphql` would go to
 * the network and find nothing there, so the storefront waits for control
 * before it lets the shopper search. A page that bypassed an active
 * worker, as a hard reload does, asks that worker to claim it.
 *
 * A worker that takes over a page already controlled is a new build. The
 * page reloads once, so the page and the worker answering it come from
 * the same build, rather than a returning visitor keeping the old worker
 * until the next reload. On the first visit after a release the page came from
 * the network and is that build already. A page stays, and keeps what the
 * visitor typed, where it can show that a reload would bring the same page.
 *
 * A page the worker already controls tells it a visit has begun, so the
 * clicks collected since the store was built can be folded in for this
 * visit. A page the worker claims gets the same on the claim.
 *
 * The wait always ends. A browser that cannot run a worker, or will not
 * register one, as some private windows do, is refused at once. A worker
 * whose install fails, because the catalog it builds the store from did not
 * download, is given up on as soon as it is discarded, and a start that
 * stalls with nothing failing is given up on after a time.
 */

import { isRecord } from '@shelflens/api';

/**
 * A worker as the page talks to it: where its script came from, and a message to it, with a
 * port when the page wants an answer.
 */
export interface PageWorker {
    readonly scriptURL: string;
    postMessage(message: unknown, transfer?: Transferable[]): void;
}

/** A worker installing or waiting, which the page watches in case it is discarded. */
interface IncomingWorker {
    readonly state: ServiceWorkerState;
    addEventListener(type: 'statechange', listener: () => void): void;
}

/** A registration as the page reads it: the worker active, and one installing or waiting. */
interface WorkerRegistration {
    readonly active: Pick<PageWorker, 'postMessage'> | null;
    readonly installing: IncomingWorker | null;
    readonly waiting: IncomingWorker | null;
}

/**
 * The browser's service worker container, as much of it as the page uses, so
 * the browser's own and a test's fake are both one.
 */
export interface WorkerContainer {
    readonly controller: PageWorker | null;
    register(scriptUrl: string, options: RegistrationOptions): Promise<WorkerRegistration>;
    addEventListener(type: 'controllerchange', listener: () => void): void;
}

export interface WorkerHost {
    readonly serviceWorker: WorkerContainer | undefined;
    reload(): void;
    /**
     * Whether a reload would bring the same page, given what a worker that took over answers to a
     * visit, or nothing where it did not in time. A page that cannot say reloads.
     */
    readonly wouldBeSame?: ((visit: Promise<Visited | undefined>) => Promise<boolean>) | undefined;
}

/** What the page sends a worker that is active but not in charge of it. */
export const CLAIM_MESSAGE = { type: 'shelflens:claim' } as const;

/** What a page sends its worker on each load and takeover, so the clicks and rules so far count. */
export const VISIT_MESSAGE = { type: 'shelflens:visit' } as const;

/** What the worker answers once the visit's store is ready, with that store's version. */
export const VISITED_MESSAGE = { type: 'shelflens:visited' } as const;

/** The worker's answer to a visit: its store's version, or none where it has no store built. */
export interface Visited {
    readonly version: string | undefined;
}

/** How long a page waits for that answer before going on without it. */
const VISIT_TIMEOUT_MS = 3000;

/**
 * How long a first visit waits for the store before saying it did not
 * start. The slowest phone connection measured had the store ready in about
 * ten seconds, so this leaves room for one slower still.
 */
const START_TIMEOUT_MS = 30_000;

/**
 * The browser cannot run the store, so trying again in it will not help. The page picks its words
 * by the kind of failure, so neither kind carries any, only the browser's own error where there is
 * one.
 */
export class WorkerUnsupported extends Error {}

/** The store did not start this time, so trying again may. */
export class StoreDidNotStart extends Error {}

/**
 * A visitor's own catalog lives in the worker, which the dev server does not run, so a page over
 * one works only on the built site.
 */
export class OnlyOnTheBuiltSite extends Error {
    override readonly name = 'OnlyOnTheBuiltSite';
    constructor() {
        super('the page for your own catalog runs on the built site');
    }
}

/** How a start failed: in a browser that cannot run the store, or only this time. */
export type StartFailureKind = 'unsupported' | 'unavailable';

/** Whether a start that failed can be helped by trying again in this browser. */
export const startFailure = (error: unknown): StartFailureKind =>
    error instanceof WorkerUnsupported ? 'unsupported' : 'unavailable';

/**
 * Fails once the worker being installed is discarded, which is what a failed
 * install comes to, or at once when it already has been. Never settles for
 * one that installs.
 */
const discarded = (registration: WorkerRegistration): Promise<never> =>
    new Promise((_, reject) => {
        const failed = () => reject(new StoreDidNotStart());
        const incoming = registration.installing ?? registration.waiting;
        if (!incoming) {
            failed();
            return;
        }
        const check = () => {
            if (incoming.state === 'redundant') failed();
        };
        incoming.addEventListener('statechange', check);
        check();
    });

/**
 * Registers the worker. A browser that refuses on security grounds, as some
 * private windows do, cannot run the store. Any other failure, such as the
 * script not arriving, may not happen again.
 */
const registerWorker = async (
    serviceWorker: WorkerContainer,
    scriptUrl: string,
    scope: string
): Promise<WorkerRegistration> => {
    try {
        return await serviceWorker.register(scriptUrl, { type: 'module', scope });
    } catch (error) {
        if (error instanceof DOMException && error.name === 'SecurityError') {
            throw new WorkerUnsupported('', { cause: error });
        }
        throw new StoreDidNotStart('', { cause: error });
    }
};

/**
 * Tells the worker a visit has begun and waits for its answer, so every
 * request of the visit is answered by one store. A worker that does not
 * answer in time gives nothing and is searched anyway, since a page that
 * never loads would be worse than one visit answered by two versions.
 */
export const announceVisit = (
    worker: Pick<PageWorker, 'postMessage'>,
    timeoutMs = VISIT_TIMEOUT_MS
): Promise<Visited | undefined> =>
    new Promise((resolve) => {
        const channel = new MessageChannel();
        const timer = setTimeout(() => resolve(undefined), timeoutMs);
        channel.port1.onmessage = ({ data }: MessageEvent<unknown>) => {
            clearTimeout(timer);
            const version = isRecord(data) ? data['version'] : undefined;
            resolve({ version: typeof version === 'string' ? version : undefined });
        };
        worker.postMessage(VISIT_MESSAGE, [channel.port2]);
    });

/**
 * The browser as the start uses it. A page hands over its own way to load itself again where there
 * is something to take along, as who the visitor shops as, and its way to tell whether that would
 * bring anything new.
 */
export const browserHost = (
    reload: () => void = () => window.location.reload(),
    wouldBeSame?: WorkerHost['wouldBeSame']
): WorkerHost => ({
    serviceWorker: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
    reload,
    wouldBeSame,
});

/**
 * Whether the worker controlling the page is the one this page registers.
 * A page under `try/` is controlled by the demo's worker until its own takes
 * over, and a request it made in that time would reach the wrong store. The
 * script's address is read against the page's, as registering it is.
 */
export const isOwnController = (
    controller: Pick<PageWorker, 'scriptURL'> | null,
    scriptUrl: string,
    pageUrl: string = globalThis.location.href
): boolean => controller !== null && new URL(scriptUrl, pageUrl).href === controller.scriptURL;

export const controlledByWorker = async (
    scriptUrl: string,
    scope: string,
    host: WorkerHost = browserHost(),
    startTimeoutMs = START_TIMEOUT_MS
): Promise<void> => {
    const { serviceWorker } = host;
    if (!serviceWorker) {
        throw new WorkerUnsupported();
    }
    let controlled = isOwnController(serviceWorker.controller, scriptUrl);
    let reloaded = false;
    let gaveUp = false;
    const reloadOnce = () => {
        if (reloaded) return;
        reloaded = true;
        host.reload();
    };
    /**
     * A new build has taken over. The visit is announced at once, as a reload would, so a rule
     * saved while the worker was installing counts for whatever the page asks next.
     */
    const takenOver = async (wouldBeSame: NonNullable<WorkerHost['wouldBeSame']>) => {
        const { controller } = serviceWorker;
        const same = await wouldBeSame(
            controller ? announceVisit(controller) : Promise.resolve(undefined)
        );
        // Read after the wait, since a start can give up during it. The page then says the store
        // failed, which only a reload clears.
        if (gaveUp || !same) reloadOnce();
    };
    const claimed = new Promise<void>((resolve) => {
        serviceWorker.addEventListener('controllerchange', () => {
            if (!controlled) {
                controlled = true;
                // A claim after the page gave up means the store is ready after all,
                // so the page loads again to use it rather than keep saying it failed.
                if (gaveUp) {
                    reloadOnce();
                    return;
                }
                resolve();
                return;
            }
            if (host.wouldBeSame) void takenOver(host.wouldBeSame);
            else reloadOnce();
        });
    });
    const start = async () => {
        const registration = await registerWorker(serviceWorker, scriptUrl, scope);
        if (controlled) {
            if (serviceWorker.controller) await announceVisit(serviceWorker.controller);
            return;
        }
        // Already active and not in charge: nothing is going to claim this page unasked.
        // An update installing beside it does not matter, since the active one claims.
        if (registration.active) {
            registration.active.postMessage(CLAIM_MESSAGE);
            await claimed;
            return;
        }
        // Controlled by another scope's worker, or by none: this one claims once it
        // activates, unless its install fails first.
        await Promise.race([claimed, discarded(registration)]);
    };
    // One deadline for the whole start, from fetching the script to the claim.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new StoreDidNotStart()), startTimeoutMs);
    });
    try {
        await Promise.race([start(), deadline]);
    } catch (error) {
        gaveUp = true;
        throw error;
    } finally {
        clearTimeout(timer);
    }
};
