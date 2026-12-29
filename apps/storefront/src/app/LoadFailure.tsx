import { Button, Callout } from '@jasonsdevspace/design-kit/react';
import { type ReactNode, type Ref, useState } from 'react';

import { reloadIfPutOff } from './reload.js';

/**
 * What a page says when what it asked the store for did not arrive, in the
 * design kit's callout for something that went wrong: what failed, what to
 * do, and a button that asks again, or loads the page again where a reload
 * was put off. The reason itself is for a developer,
 * so it is shown only in development, outside the callout. Only the message
 * is the alert, so the buttons below it are not read as part of it. Where the
 * failure stands in for the whole page, what failed is the page's heading. It
 * takes no focus, so whatever sends focus to a page's heading passes it by.
 */
export const LoadFailure = ({
    what,
    reason,
    onRetry,
    retryRef,
    announce = true,
    heading = false,
    children,
}: {
    /** What could not be loaded, as the start of a sentence, such as "The products". */
    readonly what: string;
    readonly reason: string;
    readonly onRetry: () => void;
    /** The button that asks again, for a page that puts focus on it. */
    readonly retryRef?: Ref<HTMLButtonElement> | undefined;
    /**
     * Whether the message is announced. Off where focus moves to it, or another part says it. Read
     * once, as the message appears, since a message that turns into an alert later is said again.
     */
    readonly announce?: boolean;
    /** Whether what failed is the page's heading, where the page has no other. */
    readonly heading?: boolean;
    /** Another way on, beside trying again. */
    readonly children?: ReactNode;
}) => {
    const failed = `${what} could not be loaded.`;
    const [announced] = useState(announce);
    return (
        <>
            <Callout
                tone="danger"
                {...(announced ? { live: 'alert' as const } : {})}
                actions={
                    <>
                        <Button
                            ref={retryRef}
                            onClick={() => {
                                // A page a new build has taken over loads again, since asking the
                                // new worker with the old page's searches can go on failing.
                                if (!reloadIfPutOff()) onRetry();
                            }}
                        >
                            Try again
                        </Button>
                        {children}
                    </>
                }
            >
                {heading && <h1 className="dk-callout-title">{failed}</h1>}
                <p>{!heading && failed} Try again, and if it keeps happening, reload the page.</p>
            </Callout>
            {/* Outside the callout, so a developer's reason is never read as part of the alert. */}
            {import.meta.env.DEV && <p className="dk-muted">{reason}</p>}
        </>
    );
};
