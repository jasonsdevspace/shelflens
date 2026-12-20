import { StatusProvider } from '@jasonsdevspace/design-kit/react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { jasonbyLayout, JasonbyLogo } from '../your-brand/Jasonby.jsx';
import { jasonbyRoom } from '../your-brand/Rooms.jsx';
import { PageTop } from './PageTop.jsx';
import type { Arriving, Layout } from './parts.js';
import { NoScript, Preparing } from './Preparing.jsx';
import { STORE_ROOM } from './StoreRoom.jsx';

/** What a page's first screen holds. Its script has to draw the same, so the two are given alike. */
interface FirstScreen {
    /** Where the brand leads, relative to the page. */
    readonly home: string;
    /** The classes of the page's main column. */
    readonly main: string;
    /** What the masthead calls the store. ShelfLens unless given. */
    readonly brand?: ReactNode;
    /** The pieces a page over the shipped catalog waits for, as they will be drawn. */
    readonly room?: Arriving;
    /** Where the page puts them, where it arranges them itself. */
    readonly layout?: Layout;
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
    // The store's masthead fills in once the store is ready, as Jasonby's does, which is the same
    // store with no tour. The try page's never does.
    '/index.html': {
        home: './',
        main: 'content dk-padded',
        room: STORE_ROOM,
    },
    '/your-brand/index.html': {
        home: './',
        main: 'content dk-padded',
        brand: <JasonbyLogo />,
        room: jasonbyRoom,
        layout: jasonbyLayout,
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
export const drawFirst = ({ home, main, brand, room, layout }: FirstScreen): string =>
    renderToStaticMarkup(
        <StatusProvider>
            <PageTop home={home} brand={brand} waiting room={room} layout={layout} />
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
