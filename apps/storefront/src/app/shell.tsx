import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { TarrowbyLogo } from '../your-brand/Tarrowby.jsx';
import { PageTop } from './PageTop.jsx';
import { NoScript, Preparing } from './Preparing.jsx';
import { SwitchesRoom, ViewerRoom, WaitingRoom } from './WaitingRoom.jsx';

/** What a page's first screen holds. Its script has to draw the same, so the two are given alike. */
interface FirstScreen {
    /** Where the brand leads, relative to the page. */
    readonly home: string;
    /** The classes of the page's main column. */
    readonly main: string;
    /** What the masthead calls the store. ShelfLens unless given. */
    readonly brand?: ReactNode;
    /** The masthead's room, on a page whose masthead fills in once the store is ready. */
    readonly room?: ReactNode;
    /** The room of the demo's switches, on a page that gives the masthead's. */
    readonly toolsRoom?: ReactNode;
}

/**
 * The first screen of each page the store's script draws, as the script
 * first draws it, for the build to put in the page's HTML. The strip and
 * the brand show before the script runs, and the script hydrates them
 * rather than drawing them again, so nothing moves and the waiting lines
 * keep their wait. The status line is in it from the start, as the kit
 * asks, so the first words said on it are heard. Only a browser with
 * JavaScript turned off sees the line that says so.
 */
const PAGES: Readonly<Record<string, FirstScreen>> = {
    // The store's masthead fills in once the store is ready, as Tarrowby's does, which is the same
    // store with no tour. The try page's never does.
    '/index.html': {
        home: './',
        main: 'content dk-padded',
        room: <WaitingRoom />,
        toolsRoom: <SwitchesRoom />,
    },
    '/your-brand/index.html': {
        home: './',
        main: 'content dk-padded',
        brand: <TarrowbyLogo />,
        room: <WaitingRoom />,
        toolsRoom: <ViewerRoom />,
    },
    '/try/index.html': { home: '../', main: 'content try' },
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

/** A first screen as the HTML carries it. */
export const drawFirst = ({ home, main, brand, room, toolsRoom }: FirstScreen): string =>
    renderToStaticMarkup(
        <StatusProvider>
            <PageTop
                home={home}
                brand={brand}
                waiting={room !== undefined}
                room={room}
                toolsRoom={toolsRoom}
            />
            <main className={main}>
                <Preparing />
            </main>
        </StatusProvider>
    );

/** The page's first screen, as the HTML carries it. */
export const firstScreen = (page: string): string => {
    const shell = PAGES[page];
    if (!shell) throw new Error(`no first screen is written for ${page}`);
    return drawFirst(shell);
};
