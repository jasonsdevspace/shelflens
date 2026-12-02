import { type CategoryTree, childrenOf } from './categories.js';
import { StateLink } from './StateLink.jsx';
import { EMPTY_STATE, type SearchState } from './url.js';
import type { Navigate } from './useUrlState.js';

/**
 * The room the root categories take, for a page to keep while they are on their way: a row of tabs
 * by their names, laid out as the links are and leading nowhere.
 */
export const CategoryRoom = ({ names }: { readonly names: readonly string[] }) => (
    <div className="category-nav">
        <ul className="category-list dk-tabs dk-tabs-on-rule">
            {names.map((name) => (
                <li key={name}>
                    <span className="dk-tab">{name}</span>
                </li>
            ))}
        </ul>
    </div>
);

/** The root categories, as the store's main navigation. */
export const CategoryNav = ({
    categories,
    state,
    navigate,
}: {
    readonly categories: CategoryTree;
    readonly state: SearchState;
    readonly navigate: Navigate;
}) => {
    const roots = childrenOf(categories, undefined);
    if (roots.length === 0) return null;
    const current = state.product ? undefined : categories.get(state.category ?? '')?.path[0];
    return (
        <nav className="category-nav" aria-label="Categories">
            {/* Written out, since Safari drops a list's role where its markers are taken off. */}
            <ul className="category-list dk-tabs dk-tabs-on-rule" role="list">
                {roots.map((root) => {
                    const target: SearchState = { ...EMPTY_STATE, category: root.id };
                    return (
                        <li key={root.id}>
                            <StateLink
                                className="dk-tab"
                                to={target}
                                navigate={navigate}
                                current={current === root.id}
                            >
                                {root.name}
                            </StateLink>
                        </li>
                    );
                })}
            </ul>
        </nav>
    );
};
