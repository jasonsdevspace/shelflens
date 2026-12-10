import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import { renderToStaticMarkup } from 'react-dom/server';

import { PageTop } from './PageTop.jsx';
import { Preparing } from './Preparing.jsx';
import { SwitchesRoom, WaitingRoom } from './WaitingRoom.jsx';

/**
 * The first screen of each page the store's script draws, as the script
 * first draws it, for the build to put in the page's HTML. The strip and
 * the brand show before the script runs, and when it runs it draws the
 * same thing again, so nothing moves. The status line is in it from the
 * start, as the kit asks, so the first words said on it are heard. Only a
 * browser with JavaScript turned off sees the line that says so.
 */
const PAGES: Readonly<
    Record<string, { readonly home: string; readonly main: string; readonly waiting: boolean }>
> = {
    // The store's masthead fills in once the store is ready, the try page's never does.
    '/index.html': { home: './', main: 'content dk-padded', waiting: true },
    '/try/index.html': { home: '../', main: 'content try', waiting: false },
};

/** The line for a browser with JavaScript turned off, about the thing that needs it. */
const noScript = (what: string) =>
    `<noscript><p class="dk-muted">${what} needs JavaScript. Turn it on in this browser and reload the page.</p></noscript>`;

export const NO_SCRIPT = noScript('ShelfLens');

/**
 * What the widget pages show where the search box goes, until the box
 * covers it. The loading line shows only after a moment, as the store's
 * does, and a browser with JavaScript turned off sees the other line
 * instead, since the host's sheet hides the first when scripts are off.
 * It keeps a status of its own rather than the kit's status line: it is
 * drawn with the first HTML, before any script loads, so no kit status line
 * exists yet.
 */
export const WIDGET_WAITING = `<p class="dk-muted widget-waiting" role="status">Loading the search box.</p>${noScript('The search box')}`;

/** The page's first screen, without the line for a browser with JavaScript turned off. */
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

/** The page's first screen as the HTML carries it. */
export const shellFor = (page: string): string =>
    firstScreen(page).replace('</main>', () => `${NO_SCRIPT}</main>`);
