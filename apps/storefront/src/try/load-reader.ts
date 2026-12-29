import type { Reader } from './reader.js';

/** How long the page goes on expecting it, which is as long as it gives the worker to start. */
const PATIENCE_MS = 30_000;

/**
 * Asks for the part that reads a file, and gives nothing where it fails or does not come in time.
 * It is never asked for twice, since browsers differ on whether a module that failed is asked for
 * again, and a reload also cures a page whose files a new build has replaced.
 */
export const loadReader = (
    load: () => Promise<{ readonly reader: Reader }> = () => import('./reader.js')
): Promise<Reader | undefined> =>
    Promise.race([
        load().then(
            ({ reader }) => reader,
            () => undefined
        ),
        new Promise<undefined>((resolve) => {
            setTimeout(() => resolve(undefined), PATIENCE_MS);
        }),
    ]);
