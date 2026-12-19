import type { ReactNode } from 'react';

import { useStoreInfo } from '../app/StoreContext.jsx';
import { count } from '../format/count.js';
import { Drawer } from './Drawer.jsx';

/**
 * The facets as a drawer, on a phone, and on any screen while the Rules editor has their column.
 * The shopper can tick several facets and then see the results in one step.
 */

export interface FacetDrawerProps {
    /** How many facets are narrowing the results, shown on the button. */
    readonly active: number;
    /** How many results the current facets give, shown on the way out. */
    readonly total: number;
    /** The results heading's id, where focus goes if the drawer is taken away while it has it. */
    readonly heading: string;
    /** What says the results on the drawer's status line while it is open. */
    readonly speaker: ReactNode;
    readonly children: ReactNode;
}

export const FacetDrawer = ({ active, total, heading, speaker, children }: FacetDrawerProps) => {
    const { locale } = useStoreInfo();
    return (
        <Drawer
            opener={
                <>
                    Filters
                    {active > 0 && (
                        <>
                            {/* The badge is the number alone, so it is said in words. */}
                            <span className="drawer-badge" aria-hidden="true">
                                {' '}
                                {active}
                            </span>
                            <span className="dk-visually-hidden">, {active} on</span>
                        </>
                    )}
                </>
            }
            title="Filters"
            done={`Show ${count(total, 'result', 'results', locale)}`}
            away={heading}
            speaker={speaker}
        >
            {children}
        </Drawer>
    );
};
