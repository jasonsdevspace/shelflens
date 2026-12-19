import type { ReactNode } from 'react';

import type { Suggestion } from '../search/useSuggestions.js';

/**
 * A place in the store whose content a page may draw: a function the component calls with what the
 * place shows and the content the store draws there, which the page can leave, add to or replace.
 * A part that returns nothing leaves the store's content. One that returns a component which then
 * renders nothing still leaves the place empty, since the store sees only that something came back.
 */
export type Part<Shown> = (shown: Shown, content: ReactNode) => ReactNode;

/** The places a page may draw, each by its name. A page gives only the ones it draws. */
export interface Parts {
    /**
     * Inside an option of the search box's list: a past search, a suggested phrase or a product.
     * The option is named by the words drawn in it. An option's content is read as one name, so a
     * link, button or field in it can't be reached by a screen reader, and a press on it chooses
     * the option.
     */
    readonly suggestion?: Part<Suggestion>;
}
