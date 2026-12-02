import { SearchBoxRoom } from '../search/SearchBox.jsx';
import { CategoryRoom } from './CategoryNav.jsx';

/**
 * The room the search box and the category links take, kept while the store is on its way: a box
 * and a row of tabs drawn as the ones that arrive, unseen and out of reach. The browser lays them
 * out by the same rules, so at any width and text size they wrap as the real ones do, the masthead
 * is the height it will be, and nothing below it moves when they arrive. The tabs are named for the
 * root categories of the catalog the build ships, which the store's page always serves, so the
 * room holds there whenever the categories answer. No other catalog's page keeps a room, so only
 * the store's page brings it, and no other page carries it.
 */
export const WaitingRoom = () => (
    <div className="masthead-room" aria-hidden="true">
        <SearchBoxRoom />
        <CategoryRoom names={__SHIPPED_ROOTS__.split('\n')} />
    </div>
);
