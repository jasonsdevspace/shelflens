import { renderToStaticMarkup } from 'react-dom/server';

import type { Parts } from '../app/parts.js';
import { storeInfoOf, StoreProvider } from '../app/StoreContext.jsx';
import { parseSearchState } from '../app/url.js';
import type { CardFragment } from '../generated/operations.js';
import { jasonbyCard } from '../jasonby/Jasonby.jsx';
import { CardList } from '../results/CardList.jsx';
import { filledShare } from '../results/Stars.jsx';

/*
 * The cards in the guide's drawing of one product going from the store's card to Jasonby's. The
 * store's own list draws them, so they change when it does. The build puts them in the page.
 */

const usd = (amount: number) => ({ amount, currency: 'USD' });

const AVERAGE = 4.6;

/** The product in every step, as the catalog has it. A browser test holds it to the real store. */
const BELT: CardFragment = {
    sku: 'SL-00003',
    name: 'Brightwater Studio Belt',
    brand: { name: 'Brightwater' },
    colors: ['Charcoal', 'Rust', 'Cream'],
    price: { memberPrice: false, listPrice: null, min: usd(9500), max: usd(9500) },
    rating: { average: AVERAGE, count: 345 },
    inStock: true,
    membersOnly: false,
};

/**
 * The belt's card in its list. The link becomes a plain element, since a drawing leads nowhere, and
 * the width of the filled stars goes to the sheet, since the page's policy refuses a style in the
 * markup.
 */
const drawn = (parts?: Parts): string =>
    renderToStaticMarkup(
        <StoreProvider value={{ ...storeInfoOf(undefined), parts }}>
            <CardList products={[BELT]} state={parseSearchState('')} navigate={() => undefined} />
        </StoreProvider>
    )
        .replace(/<a [^>]*>/, '<div class="dk-row">')
        .replace('</a>', '</div>')
        .replace(/ style="width:[^"]*"/, '');

/** The card each step shows, the store's own and the one Jasonby's part draws. */
export const CARDS: Readonly<Record<string, string>> = {
    store: drawn(),
    jasonby: drawn({ card: jasonbyCard }),
};

/** How much of the store's five stars the belt's rating fills. */
export const FILLED = filledShare(AVERAGE);
