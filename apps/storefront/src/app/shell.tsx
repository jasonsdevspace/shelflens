import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { renderToStaticMarkup } from 'react-dom/server';

import { PageTop } from './PageTop.jsx';
import { NoScript, Preparing } from './Preparing.jsx';
import { SwitchesRoom, WaitingRoom } from './WaitingRoom.jsx';

/**
 * The first screen of each page the store's script draws, as the script
 * first draws it, for the build to put in the page's HTML. The strip and
 * the brand show before the script runs, and the script hydrates them
 * rather than drawing them again, so nothing moves and the waiting lines
 * keep their wait. The status line is in it from the start, as the kit
 * asks, so the first words said on it are heard. Only a browser with
 * JavaScript turned off sees the line that says so.
 */
const PAGES: Readonly<
    Record<string, { readonly home: string; readonly main: string; readonly waiting: boolean }>
> = {
    // The store's masthead fills in once the store is ready, the try page's never does.
    '/index.html': { home: './', main: 'content dk-padded', waiting: true },
    '/try/index.html': { home: '../', main: 'content try', waiting: false },
};

/**
 * What the widget pages show where the search box goes, until the box
 * attaches its own root there, which takes it out of sight. It is the
 * kit's waiting line, drawn with the first HTML, which shows only after a
 * moment, as the store's does, and which the kit takes out when scripts
 * are off, where the line after it says what to do.
 */
export const WIDGET_WAITING = renderToStaticMarkup(
    <>
        <div className="dk-waiting" role="status">
            <p className="dk-loading">Loading the search box.</p>
        </div>
        <NoScript what="The search box" />
    </>
);

/** The page's first screen, as the HTML carries it. */
export const firstScreen = (page: string): string => {
    const shell = PAGES[page];
    if (!shell) throw new Error(`no first screen is written for ${page}`);
    return renderToStaticMarkup(
        <StatusProvider>
            <PageTop
                home={shell.home}
                waiting={shell.waiting}
                room={shell.waiting && <WaitingRoom />}
                toolsRoom={shell.waiting && <SwitchesRoom />}
            />
            <main className={shell.main}>
                <Preparing />
            </main>
        </StatusProvider>
    );
};
