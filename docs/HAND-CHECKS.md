# Checked by hand

No test here runs a screen reader, a phone's own keyboard or a Windows contrast theme, so these
walks are made by hand on [the live demo](https://jasonsdevspace.com/shelflens/). They cover the
main parts built in this repository. The pieces that come from my design system, design-kit, have
[walks of their own](https://github.com/jasonsdevspace/design-kit/blob/main/docs/hand-checks/README.md).

## When and with what

A walk is due before a storefront release that changes what it covers, with TalkBack in Chrome on
Android, VoiceOver in Safari on an iPhone or iPad, and VoiceOver in Safari on a Mac. NVDA in Chrome
on Windows is walked from time to time, and in Firefox now and then, and no release waits for
either. The contrast theme is looked at when a release changes a color, an edge or a focus ring.

Words `in this type` are the page's own and should be heard as written, with `N` for a number and
capitals for a name the page fills in. Each reader adds words of its own, such as a control's kind
or its place in a list. The results line is what the page says about three quarters of a second
after the results settle: `N results for "jacket"`, or `All products, N products` with no search,
then `, page 1 of N` where there is more than one page.

Each walk starts from a fresh load of [the store](https://jasonsdevspace.com/shelflens/) unless its
first step opens another page. If the tour is open, or a phone offers it, press Close, or Not now on
a phone, before any walk but its own. A phone here means a window up to 768 pixels wide, so most
iPads take the wide screen's steps.

## The walks

### Suggestions in the store

1. If the empty box offers recent searches, press Clear beside them. `Recent searches cleared` is
   heard. Then search for `boots`. The results line is heard once, and focus stays in the box.
2. Empty the box. `1 recent search` is heard, and `boots` is in the list.
3. Type `boot` and wait. `1 recent search and N suggestions` is heard once, after the typing stops.
   A letter typed slowly, as with a phone's reader, brings a count of its own.
4. Press the down arrow through the list. Each suggestion is read as it is reached, a product with
   its brand and price. On a phone, swipe to the suggestions instead, and end the walk here.
5. Press Escape. The list closes and `boot` is still in the box. NVDA may take the first press to
   leave focus mode. If so, press it again, then NVDA+Space to type in the box.
6. With a keyboard, empty the box, type `boot` again and press the down arrow right after the last
   letter, before any product shows. The store answers in about a tenth of a second, so this can
   take a few tries. `boots` stays highlighted as the store's suggestions join the list. It should
   be heard once and in full, then the count, so listen for it said twice or cut off.
7. Press Enter. The results line says `N results for "boots"`, and not `"boot"`.

### Suggestions in the embedded search

1. Straight after the walk above, so `boots` is the one recent search, open [the search box on
   another site's page](https://jasonsdevspace.com/shelflens/widget/). Go to the box, which is
   empty, and walk steps 2 to 4 above. The same words are heard.
2. Press Enter on `boots`, or double-tap it on a phone. The store opens and its results line is
   heard.

### The phone's keyboard over the suggestions

This one needs no reader. Walk it on both phones, in the store and in the embedded search.

1. Tap the box and type `boot`, with the phone's keyboard up. The list fits between the box and the
   keyboard, or opens above the box where there is more room.
2. Scroll the list to its end. The last suggestion can be read whole, clear of the keyboard.
3. Tap it. Its product or its search opens.

### A filter ticked in each kind of panel

1. On a wide screen, search the store for `jacket` and tick a brand in the column beside the
   results. It is read as checked, then the results line is heard once, and the reader is still on
   that brand.
2. On a wide screen, search for `jacket` in [the store as another
   brand](https://jasonsdevspace.com/shelflens/jasonby/) and open Color. The panel is named
   `Filter by color`, heard on the way into it. Tick a color, and the results line is heard once
   with the panel still open.
3. Press Done. Focus is back on the Color button, now with `1 on` in its name.
4. On a phone, search the store for `jacket` and open Filters. `Filters` is heard, and no results
   line. Tick a brand, and the results line is heard once inside the panel.
5. Press `Show N results` at the bottom. Focus is back on the Filters button, now with `1 on` in its
   name, and the results line is heard once more.

### The next page of results

1. Open the store with no search and press Next under the results. The results heading takes focus
   and is read, `All products, N products`.
2. Wait. The results line follows, ending in `, page 2 of N`.

### A product opened and closed

1. Search for `jacket` and open a product. Its name is read as a heading. `Loading the product.` may
   come first if the answer is slow.
2. Press Back to results. Focus is on the card of the same product, which is read by its name first,
   and the results line is heard.

### A rule refused, previewed and saved

1. Search for `jacket` and press Rules. The results line is heard again. On a wide screen the panel
   is a region named `Rules`, before the results, so go back to reach it. On a phone, press Edit
   rules, and `Rules` is heard as the panel opens.
2. Press Add a rule. Focus is in the Name field.
3. Press Save rule with no product named. Focus moves to the Product field, read with its hint, then
   `Error:`, which the page does not show, and `Name at least one product.`
4. Choose a product from the list the field offers, or type `SL-01302`, a jacket on the first page.
   On a wide screen,
   `Previewing a draft rule. Shoppers see the saved rules until you press “Save rule”.` is heard,
   and the results line. On a phone only the results line is heard, since the panel covers the page.
5. Type a name for the rule and press Save rule. Focus is on the panel's heading,
   `Rules for “jacket”`, and `Rule saved. The store is now version VERSION.` is heard, then the
   results line.
6. In the panel, press Discard your rules. `Discard your rules? They cannot be brought back.` is
   heard with focus on Keep them. Press `Yes, discard`. `The store’s own rules are back.` is heard,
   focus is on the panel's heading, and the results line follows.

### A file refused and a column changed

1. Save a file named `empty.csv` that holds only the line `Name,Price`. For a phone, make it on a
   computer and put it where the phone's file picker can reach it. Open [the page for your own
   products](https://jasonsdevspace.com/shelflens/try/), press Choose a file and choose it. Focus is
   still on Choose a file. `Error:` is heard, which the page does not show, and then:
   `This file has no products in it. It needs a header row with at least one product under it.`
2. Press `Try it with a sample of 200 products`. The heading `What is in sample-products.csv` is
   read.
3. Set Description to the Brand column.
   `Brand no longer has a column, since Brand went to Description.` is heard, then
   `Preview updated. The first product is NAME, PRICE.`, both in one message.

### The tour

1. On a wide screen, press Close if the tour is already open, then press Tour at the top of the
   store. On a phone, press Start where a first visit offers it, or Tour. Focus is on Close, in a
   region named `Tour`.
2. If the tour is not on `Stop 1 of N`, press Previous until it is. Each stop is heard on the way.
   Then press Next. `Stop 2 of N. A burst of keystrokes is one request.` is heard, then the stop's
   text, and none of the test files under it.
3. Press Try it. Focus is in the search box. A count of recent searches follows if this browser has
   any.
4. Go back to the tour and press Close. Focus is on the Tour button.

### A Windows contrast theme

This one needs no reader. Walk it in Chrome on Windows in Night sky and then in Desert.

1. Open Shoes in the store. The chosen category is marked apart from the others.
2. Type `boot` and press the down arrow. The suggestion reached has an outline.
3. Tick a brand, which looks different from the rest. Tab from the top of the page to the first few
   products. Each stop has a ring.
4. Open the store as another brand. Its logo keeps its own colors, and each color on a card has an
   edge.

## When each was last walked

The version is the top entry in the storefront's [changelog](../apps/storefront/CHANGELOG.md), with
the commit where the demo has moved on since that release. A walk has a line for each reader it was
walked with, so add a line for another reader rather than write over one. Anything heard that
differs from the steps is written under the table.

| Walk                                      | Date           | Version        | Reader and browser |
| ----------------------------------------- | -------------- | -------------- | ------------------ |
| Suggestions in the store                  | None on record | None on record | None on record     |
| Suggestions in the embedded search        | None on record | None on record | None on record     |
| The phone's keyboard over the suggestions | None on record | None on record | None on record     |
| A filter ticked in each kind of panel     | None on record | None on record | None on record     |
| The next page of results                  | None on record | None on record | None on record     |
| A product opened and closed               | None on record | None on record | None on record     |
| A rule refused, previewed and saved       | None on record | None on record | None on record     |
| A file refused and a column changed       | None on record | None on record | None on record     |
| The tour                                  | None on record | None on record | None on record     |
| A Windows contrast theme                  | None on record | None on record | None on record     |
