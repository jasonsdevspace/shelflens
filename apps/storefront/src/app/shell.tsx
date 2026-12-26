import { StatusProvider, ThemeSwitch } from '@jasonsdevspace/design-kit/react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { jasonbyLayout, JasonbyLogo } from '../jasonby/Jasonby.jsx';
import { jasonbyShapes } from '../jasonby/logo.js';
import { jasonbyRoom } from '../jasonby/Rooms.jsx';
import { DESIGNS } from './designs.js';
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
    /** What its "Demo design" bar holds, as HTML. */
    readonly designs?: string | undefined;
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
    '/jasonby/index.html': {
        home: './',
        main: 'content dk-padded',
        brand: <JasonbyLogo shapes={jasonbyShapes} />,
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

/** The theme switch in the footer of a page written by hand, its room kept until it is attached. */
export const THEME_SWITCH = renderToStaticMarkup(<ThemeSwitch waits />);

/** The file a design's page is written to, as the build names it. */
export const pageOf = (path: string) => `/${path}index.html`;

/**
 * What the "Demo design" bar holds on a design's page: its label and a link to each design, the
 * others filled in with an empty ring and the page's own checked and marked as the current page.
 * Both marks take the same room, so no link changes width with the design on screen. Each leads to
 * the design's page alone, and the script adds the visitor's search. Nothing on a page in no design.
 */
const designsOn = (page: string): string | undefined =>
    DESIGNS.some(({ path }) => pageOf(path) === page)
        ? renderToStaticMarkup(
              <div className="dk-actions">
                  <strong>Demo design</strong>
                  <div className="dk-actions" role="list">
                      {DESIGNS.map(({ name, path }) => {
                          const href = `${import.meta.env.BASE_URL}${path}`;
                          return (
                              <div key={path} role="listitem">
                                  {pageOf(path) === page ? (
                                      <a
                                          className="dk-button dk-button-small"
                                          href={href}
                                          aria-current="page"
                                      >
                                          <svg
                                              className="dk-icon"
                                              viewBox="0 0 16 16"
                                              aria-hidden="true"
                                          >
                                              <path d="M3 8.5 6.5 12 13 4.5" />
                                          </svg>
                                          {name}
                                      </a>
                                  ) : (
                                      <a
                                          className="dk-button dk-button-small dk-button-accent"
                                          href={href}
                                      >
                                          <svg
                                              className="dk-icon"
                                              viewBox="0 0 16 16"
                                              aria-hidden="true"
                                          >
                                              <circle cx="8" cy="8" r="5.5" />
                                          </svg>
                                          {name}
                                      </a>
                                  )}
                              </div>
                          );
                      })}
                  </div>
              </div>
          )
        : undefined;

/** A first screen as the HTML carries it. */
export const drawFirst = ({ home, main, brand, room, layout, designs }: FirstScreen): string =>
    renderToStaticMarkup(
        <StatusProvider>
            <PageTop
                home={home}
                brand={brand}
                waiting
                room={room}
                layout={layout}
                designs={designs}
            />
            <main className={main} id="main-content">
                <Preparing />
            </main>
        </StatusProvider>
    );

/** The page's first screen, as the HTML carries it. */
export const firstScreen = (page: string): string => {
    const shell = PAGES[page];
    if (!shell) throw new Error(`no first screen is written for ${page}`);
    return drawFirst({ ...shell, designs: designsOn(page) });
};
