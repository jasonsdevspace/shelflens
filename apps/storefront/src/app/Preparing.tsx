/** The line for a browser with JavaScript turned off, about the thing that needs it. */
export const NoScript = ({ what }: { readonly what: string }) => (
    <noscript>
        <p className="dk-muted">
            {what} needs JavaScript. Turn it on in this browser and reload the page.
        </p>
    </noscript>
);

/**
 * What a page says while its store starts, in the kit's waiting lines, drawn with the page's first
 * HTML before any script loads. Each line shows once its wait has passed, timed from when the page
 * first draws it, and a screen reader hears it then. The first says the store is being prepared,
 * the next why a first visit is slow, and the last, at a wait no start should take, to reload. The
 * script keeps these elements as it takes the page over, and takes them out in the change that
 * draws the store. With scripts off the kit takes the lines out, and the line after them says what
 * to do.
 */
export const Preparing = () => (
    <>
        <div className="dk-waiting" role="status">
            <p className="dk-loading">Preparing the store.</p>
        </div>
        <div className="dk-waiting first-visit" role="status">
            <p className="dk-loading">
                A first visit takes longer, while the store is set up in this browser.
            </p>
        </div>
        <div className="dk-waiting stalled" role="status">
            <p className="dk-loading">
                This is taking longer than it should. Reload the page to try again.
            </p>
        </div>
        <NoScript what="ShelfLens" />
    </>
);
