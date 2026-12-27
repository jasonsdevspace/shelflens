import {
    BATCH_LIMIT,
    BODY_LIMIT_BYTES,
    type EventKind,
    SKU_LIMIT,
    type StoreEvent,
} from '@shelflens/api';

import { trackingAllowed } from '../privacy.js';
import { randomId } from './session.js';

/**
 * Collects what the shopper does and sends it in batches, without ever
 * getting in the page's way.
 *
 * Recording an event is a push onto a queue. The queue is sent after a
 * short pause, and when the page is hidden or left, with `sendBeacon`, so
 * no request is ever awaited and a page being closed still delivers. A
 * beacon says only whether the browser took it, so a batch the browser
 * refused stays queued for the next try, and the store keeps each id
 * once in case a batch was taken and delivered twice. A beacon never says
 * the host refused it, so a batch is no larger than a host reads, and the
 * rest of a long queue follows in another. Nothing is sent until the host
 * says the API can answer, which on a first visit is when the worker claims
 * the page. When the browser sends Global Privacy
 * Control nothing is queued at all, so there is nothing to send. When
 * `sendBeacon` is missing, everything queued stays queued, bounded, and
 * the page is none the worse.
 *
 * Making a collector does nothing to the page. The host attaches it to
 * the window for as long as the host lives, so a host rendered twice, as
 * React does in development, attaches once.
 */

/** What the page records. The id and the time are added here. */
export interface Recorded {
    readonly kind: EventKind;
    readonly phrase?: string | undefined;
    readonly sku?: string | undefined;
    readonly position?: number | undefined;
}

export interface Collector {
    readonly record: (event: Recorded) => void;
    /** Send what is queued now, if the host is ready and the browser takes it. */
    readonly flush: () => void;
    /**
     * Sends when the page is hidden or left. Returns what undoes it, which
     * sends first, so a host can attach for as long as it lives.
     */
    readonly attach: (
        target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>
    ) => () => void;
}

export interface CollectorOptions {
    /** Where batches go. */
    readonly url: string;
    /** Resolves once the host can receive. Nothing is sent before. */
    readonly ready?: Promise<void>;
    /** Whether the visitor allows collection. Off under Global Privacy Control. */
    readonly allowed?: boolean;
    /** Hands a batch to the browser. True when the browser took it. */
    readonly send?: (url: string, body: string) => boolean;
    /** How long to wait after a record before sending, in milliseconds. */
    readonly pauseMs?: number;
    /** How many events to hold while they cannot be sent. */
    readonly queueLimit?: number;
    readonly now?: () => number;
    readonly id?: () => string;
    /** The tab the events happen in. Asked for each time, so storage may change it. */
    readonly session?: () => string | undefined;
}

export const PAUSE_MS = 2_000;
const QUEUE_LIMIT = 200;

const beacon = (url: string, body: string): boolean => {
    if (typeof navigator === 'undefined' || typeof navigator.sendBeacon !== 'function')
        return false;
    try {
        return navigator.sendBeacon(url, body);
    } catch {
        return false;
    }
};

const stripUndefined = (
    event: Recorded,
    id: string,
    at: number,
    session: string | undefined
): StoreEvent => ({
    id,
    kind: event.kind,
    at,
    ...(event.phrase !== undefined && { phrase: event.phrase }),
    ...(event.sku !== undefined && { sku: event.sku }),
    ...(event.position !== undefined && { position: event.position }),
    ...(session !== undefined && { session }),
});

/** The first events of the queue, as many as one batch may carry, as the JSON of each. */
const nextBatch = (queue: readonly StoreEvent[]): readonly string[] => {
    const encoder = new TextEncoder();
    const batch: string[] = [];
    // Each event brings the comma after it, or the closing bracket, and the opening one is counted.
    let bytes = 1;
    for (const event of queue.slice(0, BATCH_LIMIT)) {
        const json = JSON.stringify(event);
        bytes += encoder.encode(json).length + 1;
        // An event too large for the server on its own still goes, alone, so the ones behind it are
        // not refused with it.
        if (batch.length > 0 && bytes > BODY_LIMIT_BYTES) break;
        batch.push(json);
    }
    return batch;
};

/**
 * A view goes at once rather than after the pause. The page it opened asks
 * what to show beside the product, and that answer counts what this tab
 * viewed before, so the view before this one should already be there.
 */
const AT_ONCE: ReadonlySet<EventKind> = new Set(['view']);

export const createCollector = ({
    url,
    ready = Promise.resolve(),
    allowed = trackingAllowed(),
    send = beacon,
    pauseMs = PAUSE_MS,
    queueLimit = QUEUE_LIMIT,
    now = Date.now,
    id = randomId,
    session = () => undefined,
}: CollectorOptions): Collector => {
    let queue: StoreEvent[] = [];
    let armed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const flush = () => {
        if (timer !== undefined) {
            clearTimeout(timer);
            timer = undefined;
        }
        // Batch by batch until the queue is empty or the browser declines one.
        while (armed && queue.length > 0) {
            const batch = nextBatch(queue);
            if (!send(url, `[${batch.join(',')}]`)) return;
            queue = queue.slice(batch.length);
        }
    };

    const onHidden = () => {
        if (typeof document === 'undefined' || document.visibilityState === 'hidden') flush();
    };

    const schedule = () => {
        timer ??= setTimeout(flush, pauseMs);
    };

    void ready.then(
        () => {
            armed = true;
            if (queue.length > 0) schedule();
        },
        () => undefined
    );

    return {
        record: (event) => {
            if (!allowed) return;
            // A catalog saved before ids had a limit may hold a longer one. An event that named it
            // would have its whole batch refused, so it is left out and the rest still count.
            if (event.sku !== undefined && event.sku.length > SKU_LIMIT) return;
            queue.push(stripUndefined(event, id(), now(), session()));
            if (queue.length > queueLimit) queue = queue.slice(queue.length - queueLimit);
            if (AT_ONCE.has(event.kind)) flush();
            // Whatever the browser declined, or did not get asked for, waits for the pause.
            if (queue.length > 0) schedule();
        },
        flush,
        attach: (target) => {
            target.addEventListener('pagehide', flush);
            target.addEventListener('visibilitychange', onHidden);
            return () => {
                flush();
                target.removeEventListener('pagehide', flush);
                target.removeEventListener('visibilitychange', onHidden);
            };
        },
    };
};
