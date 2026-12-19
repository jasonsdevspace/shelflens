import type { ReactNode } from 'react';

import type { Suggestion } from '../search/useSuggestions.js';

/**
 * A place in the store whose content a page may draw: a function the component calls with what the
 * place shows and the content the store draws there, which the page can leave, add to or replace.
 * The component keeps what the place does, so what comes back is only seen and read. It holds no
 * link, button or field.
 */
export type Part<Shown> = (shown: Shown, content: ReactNode) => ReactNode;

/** The places a page may draw, each by its name. A page gives only the ones it draws. */
export interface Parts {
    /**
     * Inside an option of the search box's list: a past search, a suggested phrase or a product.
     * The option is named by the words drawn in it.
     */
    readonly suggestion?: Part<Suggestion>;
}
