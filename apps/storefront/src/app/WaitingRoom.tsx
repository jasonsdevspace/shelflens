import { Button } from '@jasonsdevspace/design-kit/react';

import { SearchBoxRoom } from '../search/SearchBox.jsx';
import { CategoryRoom } from './CategoryNav.jsx';

/**
 * The room the search box and the category links take, kept while the store is on its way: a box
 * and a row of tabs drawn as the ones that arrive, in the kit's room copy, unseen and out of reach.
 * The browser lays them out by the same rules, so at any width and text size they wrap as the real
 * ones do, the masthead is the height it will be, and nothing below it moves when they arrive. The
 * tabs are named for the root categories of the catalog the build ships, which the store's page
 * always serves, so the room holds there whenever the categories answer. It fits no other catalog,
 * so a page over a visitor's own brings none, and does not carry it.
 */
export const WaitingRoom = () => (
    <div className="dk-room-copy" aria-hidden="true" inert>
        <SearchBoxRoom />
        <CategoryRoom names={__SHIPPED_ROOTS__.split('\n')} />
    </div>
);

/**
 * Who the visitor shops as, drawn as the store's switch is, with no state or handlers. A page with
 * no tour keeps the room of this switch alone.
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
 * the strip moves when they arrive. Only the store's page keeps the room, and its catalog offers
 * both switches. Plain markup, since the strip never lets them be reached.
 */
export const SwitchesRoom = () => (
    <>
        <ViewerRoom />
        <Button>Tour</Button>
    </>
);
