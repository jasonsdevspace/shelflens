import { useKeptFocus } from '@jasonsdevspace/design-kit/react';
import type { MouseEvent, ReactNode } from 'react';

import { SearchBoxRoom } from '../search/SearchBox.jsx';
import { CategoryRoom } from './CategoryNav.jsx';
import type { Arriving, Layout } from './parts.js';
import { Strip } from './Portfolio.jsx';
import { SkipLink } from './SkipLink.jsx';
import { ViewerRoom } from './ViewerSwitch.jsx';

/**
 * The pieces every page over the shipped catalog waits for, drawn as the ones that arrive. The
 * browser lays them out by the same rules, so at any width and text size they wrap as the real ones
 * do and nothing below them moves when they come. The tabs are named for the root categories of the
 * catalog the build ships, so a page over another catalog gives no room.
 */
export const roomFor = (): Arriving => ({
    search: <SearchBoxRoom />,
    categories: <CategoryRoom names={__SHIPPED_ROOTS__.split('\n')} />,
    viewer: <ViewerRoom />,
});

/** A piece of the masthead on its way, which takes its room, out of sight and out of reach. */
const unseen = (piece: ReactNode) => (
    <div className="dk-room-copy" aria-hidden="true" inert>
        {piece}
    </div>
);

/** The room of a button that a narrower screen has in the results, and not in the strip. */
const wide = (piece: ReactNode) => piece && <span className="strip-wide">{piece}</span>;

/**
 * Holds what a page arranges in the strip. Explain ranking and Rules leave it for the results as
 * the screen narrows, so focus on either goes to the results heading, or to Try again where the
 * results did not load. While they load there is neither, and the brand is the next stop on.
 */
const Tools = ({ children }: { readonly children: ReactNode }) => {
    const kept = useKeptFocus<HTMLDivElement>(
        () => document.querySelector('main :is(h1[tabindex], .dk-callout-danger button)'),
        { fallbacks: [() => document.querySelector('.brand')] }
    );
    return (
        <div className="tools" ref={kept}>
            {children}
        </div>
    );
};

/** What the strip holds at its end, or nothing, so a page with no switch has no empty landmark. */
const toolsOf = (
    { viewer, explain, rules, tour }: Arriving,
    arrange: Layout['tools']
): ReactNode => {
    if (!(viewer || explain || rules || tour)) return null;
    if (arrange) return <Tools>{arrange({ viewer, explain, rules, tour })}</Tools>;
    return (
        <>
            {viewer}
            {tour}
        </>
    );
};

/**
 * The top of the store's pages: the portfolio strip, with the demo's own switches in a section of
 * their own at its end, the bar that links the demo's designs, and the masthead with the brand and
 * whatever the masthead holds once the store is ready. The switches are the demo's, not the
 * store's, so they sit in the strip that says whose work it is, and the masthead is what a shopper
 * uses. The build puts the same markup into the page's own HTML, so it shows before the script runs
 * and nothing moves when the script takes over.
 */
export const PageTop = ({
    home,
    brand = 'ShelfLens',
    onHome,
    waiting = false,
    room,
    pieces,
    layout,
    designs,
}: {
    /** Where the brand leads, relative to the page. */
    readonly home: string;
    /** What the masthead calls the store, inside the link home. */
    readonly brand?: ReactNode;
    readonly onHome?: ((event: MouseEvent<HTMLAnchorElement>) => void) | undefined;
    /** Whether the store is on its way, rather than here or never coming. */
    readonly waiting?: boolean;
    /**
     * The pieces as they will be drawn, which the masthead and the strip hold unseen while the
     * store is on its way, so each keeps its room and nothing below it moves when they arrive.
     */
    readonly room?: Arriving | undefined;
    /** The pieces, once the store is ready. */
    readonly pieces?: Arriving | undefined;
    /** Where the pieces go, on a page that arranges them. */
    readonly layout?: Layout | undefined;
    /**
     * What the "Demo design" bar holds, as HTML, on a page that has one. The build writes it, and
     * the page's script reads it back from the page, so both draw the same bar and the script
     * carries no list of designs. React sets it again if it has to draw the page afresh.
     */
    readonly designs?: string | undefined;
}) => {
    const held = waiting ? room : undefined;
    const { search, categories } = held
        ? { search: unseen(held.search), categories: unseen(held.categories) }
        : { ...pieces };
    const link = (
        <a className="brand" href={home} onClick={onHome}>
            {brand}
        </a>
    );
    return (
        <>
            <SkipLink to="main-content">Skip to content</SkipLink>
            {/* The strip draws the switches in a landmark of their own, named for them, so a screen
                reader finds them. While it only keeps their room, the section is unnamed, so no
                landmark is offered for it. */}
            <Strip
                tools={toolsOf({ ...pieces }, layout?.tools)}
                toolsWaiting={held !== undefined}
                toolsRoom={
                    held &&
                    toolsOf(
                        { ...held, explain: wide(held.explain), rules: wide(held.rules) },
                        layout?.tools
                    )
                }
            />
            {designs && (
                <nav
                    className="dk-look dk-look-dark dk-band dk-band-apart dk-hidden-in-print designs"
                    aria-label="Demo design"
                    dangerouslySetInnerHTML={{ __html: designs }}
                />
            )}
            {layout?.masthead ? (
                <header>{layout.masthead({ brand: link, search, categories })}</header>
            ) : (
                <header className="masthead">
                    <div className="masthead-row">
                        {link}
                        {search}
                        {categories}
                    </div>
                </header>
            )}
        </>
    );
};
