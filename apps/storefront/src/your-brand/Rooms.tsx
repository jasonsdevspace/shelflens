import { CategoryRoom } from '../app/CategoryNav.jsx';
import { SearchBoxRoom } from '../search/SearchBox.jsx';

/*
 * What Tarrowby's page holds unseen while the store is on its way: the search box and the
 * categories in the masthead, and who the visitor shops as in the strip, which has no tour beside
 * it here. The store's own rooms draw the same and are not imported, since a module that only this
 * page and the store's share would be a file of its own in the build, which the store's first visit
 * would then fetch as well. The page's first screen is drawn with the store's, and a test holds
 * these to it.
 */

export const MastheadRoom = () => (
    <div className="dk-room-copy" aria-hidden="true" inert>
        <SearchBoxRoom />
        <CategoryRoom names={__SHIPPED_ROOTS__.split('\n')} />
    </div>
);

export const ViewerRoom = () => (
    <label className="viewer">
        Shopping as
        <select className="dk-select" defaultValue="guest">
            <option value="guest">Guest</option>
            <option value="member">Member</option>
        </select>
    </label>
);
