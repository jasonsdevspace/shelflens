import type { MouseEvent, ReactNode } from 'react';

import { SearchBoxRoom } from '../search/SearchBox.jsx';
import { CategoryRoom } from './CategoryNav.jsx';
import { Strip } from './Portfolio.jsx';

/**
 * The room the search box and the category links take, kept while the store is on its way: a box
 * and a row of tabs drawn as the ones that arrive, unseen and out of reach. The browser lays them
 * out by the same rules, so at any width and text size they wrap as the real ones do, the masthead
 * is the height it will be, and nothing below it moves when they arrive. The tabs are named for the
 * root categories of the catalog the build ships, which the store's page always serves, so the
 * room holds there whenever the categories answer. No other catalog's page keeps a room.
 */
const MastheadRoom = () => (
    <div className="masthead-room" aria-hidden="true">
        <SearchBoxRoom />
        <CategoryRoom names={__SHIPPED_ROOTS__} />
    </div>
);

/**
 * The top of the store's pages: the portfolio strip, with the demo's own switches in a section of
 * their own at its end, and the masthead with the brand and whatever the masthead holds once the
 * store is ready. The switches are the demo's, not the store's, so they sit in the strip that says
 * whose work it is, and the masthead is what a shopper uses. The build puts the same markup into
 * the page's own HTML, so it shows before the script runs and nothing moves when the script takes
 * over.
 */
export const PageTop = ({
    home,
    onHome,
    waiting = false,
    tools,
    children,
}: {
    /** The demo's own switches, in the strip's own section, once the store is ready. */
    readonly tools?: ReactNode;
    /** Where the brand leads, relative to the page. */
    readonly home: string;
    readonly onHome?: ((event: MouseEvent<HTMLAnchorElement>) => void) | undefined;
    /**
     * Whether the masthead is waiting for the search box and the links the
     * store's page puts beside the brand, and the strip for the demo's
     * switches, so each keeps the room they take and nothing below it moves
     * when they arrive.
     */
    readonly waiting?: boolean;
    readonly children?: ReactNode;
}) => (
    <>
        {/* The strip draws the switches in a landmark of their own, named for them, so a screen
        reader finds them. While it only keeps their room, the section is unnamed, so no landmark
        is offered for it. */}
        <Strip tools={tools} toolsWaiting={waiting} />
        <header className="masthead">
            <div className="masthead-row">
                <a className="brand" href={home} onClick={onHome}>
                    ShelfLens
                </a>
                {waiting ? <MastheadRoom /> : children}
            </div>
        </header>
    </>
);
