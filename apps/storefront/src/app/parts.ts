import type { ReactNode } from 'react';

import type { CardFragment, ProductQuery } from '../generated/operations.js';
import type { Suggestion } from '../search/useSuggestions.js';

/**
 * A place in the store whose content a page may draw: a function the component calls with what the
 * place shows and the content the store draws there, which the page can leave, add to or replace.
 * A part that returns nothing leaves the store's content. One that returns a component which then
 * renders nothing still leaves the place empty, since the store sees only that something came back.
 */
export type Part<Shown> = (shown: Shown, content: ReactNode) => ReactNode;

/**
 * A region of the store, as a page arranges it: a function handed the region's finished pieces,
 * which returns where each goes. A piece the page has nothing for at the time is empty and draws
 * nothing. The order written is the order read.
 */
export type Region<Pieces> = (pieces: Pieces) => ReactNode;

export interface MastheadPieces {
    /** The link home, with the brand in it. */
    readonly brand: ReactNode;
    readonly search?: ReactNode;
    readonly categories?: ReactNode;
}

export interface ToolPieces {
    /** Who the visitor shops as, where the store has groups to choose between. */
    readonly viewer?: ReactNode;
    /** Explain ranking and Rules, on the results of a wide screen. */
    readonly explain?: ReactNode;
    readonly rules?: ReactNode;
    /** The tour, where the page offers one. */
    readonly tour?: ReactNode;
}

/** One kind of filter that has something to choose, such as Color. */
export interface FilterKind {
    readonly name: string;
    readonly title: string;
    /** How many of its choices are on, or nothing for the categories, which are links. */
    readonly chosen?: number | undefined;
    /** Its choices under its title, as the column and the drawer draw them. */
    readonly choices: ReactNode;
}

/**
 * The results page, in the order the store draws it. Nothing found, a failure, the loading line and
 * every notice about the answer come in `products`, so a page that places it has them all. While
 * the first results load, and where a failure is all the page shows, it is the only piece.
 */
export interface ResultsPieces {
    /** The way up through the categories. */
    readonly trail?: ReactNode;
    readonly heading?: ReactNode;
    /** The button of the filters' drawer, where there is anything to narrow. */
    readonly filters?: ReactNode;
    /**
     * Each kind of filter on its own, for a page that gives each a button, as `FilterRow` draws
     * them.
     */
    readonly filterKinds?: readonly FilterKind[] | undefined;
    /** Explain ranking and Rules, where the strip does not have them. */
    readonly explain?: ReactNode;
    readonly rules?: ReactNode;
    /** On a phone, the button that opens the Rules editor. */
    readonly edit?: ReactNode;
    readonly sort?: ReactNode;
    /** The filters that are on, each a button that takes it off. */
    readonly chips?: ReactNode;
    /** The notices, the cards and the pages, or what stands in their place. */
    readonly products: ReactNode;
}

/**
 * A product, in the order the store draws it. While it is on its way, and where it is missing or did
 * not load, the store draws the page itself.
 */
export interface ProductPieces {
    readonly product: NonNullable<ProductQuery['product']>;
    /** The color to lead with, as its card does. */
    readonly lead: string | undefined;
    /** The button that closes the product. */
    readonly back: ReactNode;
    /** Where it sits in the store, its name, and the lines under it. */
    readonly summary: ReactNode;
    readonly description: ReactNode;
    /** The table of sizes and colors, under its heading. */
    readonly sizes: ReactNode;
    /** The products that go with it, once they are in. */
    readonly rail?: ReactNode;
}

/** Every piece but the brand, all of which arrive with the store. */
export type Arriving = Omit<MastheadPieces, 'brand'> & ToolPieces;

export interface Layout {
    /** What the header holds, its ground and its sides included. */
    readonly masthead?: Region<MastheadPieces>;
    /**
     * What the strip holds at its end. On a wide screen Explain ranking and Rules are only here, so
     * a function that leaves one out takes it off the page. A narrower screen has them in the
     * results.
     */
    readonly tools?: Region<ToolPieces>;
    /** The results. A page that arranges them has its filters in the drawer at every width. */
    readonly results?: Region<ResultsPieces>;
    /** An open product. */
    readonly product?: Region<ProductPieces>;
    /** The side a drawer opens from, the start of the line unless this says the end. */
    readonly drawers?: 'end';
    /** What the button of the filters' drawer says, "Filters" unless this says otherwise. */
    readonly filtersLabel?: string;
}

/** What a page's card is drawn from. */
export interface ShownCard {
    readonly product: CardFragment;
    /** The color to lead with: the first one filtered by that it comes in, or its own first. */
    readonly lead: string | undefined;
}

/** The places a page may draw, each by its name. A page gives only the ones it draws. */
export interface Parts {
    /**
     * Inside an option of the search box's list: a past search, a suggested phrase or a product.
     * The option is named by the words drawn in it. An option's content is read as one name, so a
     * link, button or field in it can't be reached by a screen reader, and a press on it chooses
     * the option.
     */
    readonly suggestion?: Part<Suggestion>;
    /**
     * Inside a product's card, which is one link, so it holds no link, button or field of its own.
     * The link is named by the words drawn in it, the product's name first. Its first element is
     * the picture, with `dk-row-picture`, which runs to the card's edges, and then the words.
     */
    readonly card?: Part<ShownCard>;
    /** Where the pieces of the header, the strip, the results and a product go. */
    readonly layout?: Layout;
}
