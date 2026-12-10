import { Button } from '@jasonsdevspace/design-kit/react';

import type { StartFailureKind } from '../worker/register.js';

/** What a browser that cannot run the store is told, here and by the widget's demo. */
export const UNSUPPORTED_ADVICE =
    'It runs as a small program the page installs, and this browser did not allow it. Open this page in a regular, non-private window.';

const reloadPage = () => globalThis.location.reload();

/**
 * What a page says when its store did not start. A browser that cannot run
 * the store is told what to do instead, with nothing to retry. A store that
 * did not start this time offers to try again, which a fresh load does.
 * Shared by the store and the page for a visitor's products, so the two say
 * the same thing.
 */
export const StartFailure = ({
    kind,
    retry = reloadPage,
}: {
    readonly kind: StartFailureKind;
    /** Starts the store again. Tests pass their own, since a document cannot reload. */
    readonly retry?: (() => void) | undefined;
}) =>
    kind === 'unsupported' ? (
        <div className="standby" role="alert">
            <h1 className="standby-heading">The store could not start in this browser</h1>
            <p className="dk-muted">{UNSUPPORTED_ADVICE}</p>
        </div>
    ) : (
        <div className="standby" role="alert">
            <h1 className="standby-heading">The store could not start</h1>
            <p className="dk-muted">Check your connection and try again.</p>
            <Button onClick={retry}>Try again</Button>
        </div>
    );
