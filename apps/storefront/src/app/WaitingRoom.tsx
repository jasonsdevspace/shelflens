import { Button } from '@jasonsdevspace/design-kit/react';

import { SearchBoxRoom } from '../search/SearchBox.jsx';
import { CategoryRoom } from './CategoryNav.jsx';

/**
 * The room the search box and the category links take, kept while the store is on its way: a box
 * and a row of tabs drawn as the ones that arrive, in the kit's room copy, unseen and out of reach.
 * The browser lays them out by the same rules, so at any width and text size they wrap as the real
 * ones do, the masthead is the height it will be, and nothing below it moves when they arrive. The
 * tabs are named for the root categories of the catalog the build ships, so the room holds on a
 * page that serves that catalog, whenever the categories answer. It fits no other catalog, so the
 * page for a visitor's own products gives none, and its script does not carry this one.
 */
export const WaitingRoom = () => (
    <div className="dk-room-copy" aria-hidden="true" inert>
        <SearchBoxRoom />
        <CategoryRoom names={__SHIPPED_ROOTS__.split('\n')} />
    </div>
);

/**
 * Who the visitor shops as, drawn as the store's switch is, with no state or handlers. A page over
 * the shipped catalog that offers no tour gives the strip this alone.
 */
export const ViewerRoom = () => (
    <label className="viewer">
        Shopping as
        <select className="dk-select" defaultValue="guest">
            <option value="guest">Guest</option>
            <option value="member">Member</option>
        </select>
    </label>
);

/**
 * The demo's switches as the store's page draws them once it is ready, who the visitor shops as and
 * the tour, for the strip to hold unseen while they are on their way. The browser lays them out as
 * the ones that come, so the room wraps as they will at any width and text size, and nothing below
 * the strip moves when they arrive. It fits a page that offers the tour over the shipped catalog,
 * whose member prices bring the other switch. Plain markup, since the strip never lets them be
 * reached.
 */
export const SwitchesRoom = () => (
    <>
        <ViewerRoom />
        <Button>Tour</Button>
    </>
);
