import { useEffect } from 'react';

import type { CustomerGroup } from '../client/graphql.js';
import { MEMBER, nowShopping } from './reload.js';
import { type SearchState, serializeSearchState } from './url.js';

/*
 * What a switch to another design takes along. The links between designs are in the page's HTML,
 * so this only keeps them on the visitor's search, its filters and an open product, and on who the
 * visitor shops as. A shopper's group is never in a store's address, so it travels after the # and
 * leaves the address on arrival. A visitor's own reload and an address copied from the browser both
 * start as a guest.
 */

/**
 * Who the visitor shops as when the page opens: a member after a switch by one, or after the page
 * loaded itself again for one, or else a guest.
 */
export const groupAtStart = (): CustomerGroup =>
    window.location.hash === MEMBER ? 'member' : 'guest';

/** Keeps the links to the other designs on the page as it stands. */
export const useDesigns = (state: SearchState, group: CustomerGroup): void => {
    useEffect(() => {
        const { hash, pathname, search } = window.location;
        if (hash === MEMBER) window.history.replaceState(null, '', pathname + search);
    }, []);
    useEffect(() => {
        nowShopping(group);
        for (const link of document.querySelectorAll<HTMLAnchorElement>('.designs a')) {
            link.search = serializeSearchState(state);
            // The design on screen takes no group, since a link to the page's own address with only
            // the # added would put it back in the address without loading anything.
            link.hash = group === 'member' && !link.ariaCurrent ? MEMBER : '';
        }
    }, [state, group]);
};
