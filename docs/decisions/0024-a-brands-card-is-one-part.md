# 24. A brand's card is one part, and the store picks the color it leads with

**Status:** accepted

## Context

Jasonby's cards lead with color. Each has a field of the product's colors across its top, then its
name, its price with its rating, and whether it is top rated. The store's card has a swatch beside
the brand, the price and five stars. Tokens cannot turn one into the other, and [record
22](0022-a-brand-is-tokens-first-then-parts.md) gives a brand a part where it draws its own content.

A shopper who filters by Rust wants to see each jacket in Rust. The address changes as a filter is
ticked, and the results that answer it land a moment later. A card that read its color from the
address would change before its results did.

## Options

**A part for each piece of the card,** its name, its price, its rating and its picture. A brand
could change one and keep the rest. Jasonby changes the order, joins two of them on a line and adds
one, so it would need them all and a way to arrange them.

**One part for the card,** handed the product and the store's own content, as a suggestion is.

**The brand picks the color.** The part would be handed the filters as well. Each brand would then
have to know which filters the results on the page answer.

## Decision

**`parts` takes `card`, one part for all that is drawn inside a card.** It is handed the product,
the color to lead with and the content the store draws. It can draw its own, add to the store's, or
return nothing and leave the store's. It draws every card: the results, what is offered when nothing
matches, and the products under a product.

**The store keeps what a card does.** It keeps the list, the link with its address, the plain click,
the new tab, focus on the way back from the product, and the reasons under a card in explain mode.
The link is named by the words drawn in it, so a part holds no link or button of its own.

**The store picks the color to lead with.** It is the first one in the address that the product
comes in, so ticking a second color leaves the cards that match the first as they are. With none
ticked it is the product's own first. While the next results are on their way, the color is the one
the results on the page answer.

**A brand's picture runs to the card's edges.** A list of cards drawn by a part wears design-kit's
`dk-rows-pictures-flush` in place of `dk-rows-pictures-beside`, so the first element of the part is
the picture. Jasonby's page writes no rule over a tile. In explain mode the cards stand in one
column and the picture is beside the words, in the shape the page sets and at its width, up to a
quarter of the screen.

**The part reaches a card through the store's context.** Cards are drawn in four places, and the
context already goes to each. [Record 22](0022-a-brand-is-tokens-first-then-parts.md) turned that
down for a suggestion, since it cost the widget bytes. The widget draws no card and did not grow.

**Jasonby's card says its colors in words.** It shows the color it leads with and counts the rest,
such as "Rust + 2 more", since all the names together wrapped on most cards on a phone. A screen
reader hears them all. "Top rated" is 4.5 or more from at least 100 ratings. The rule is Jasonby's
own, in `apps/storefront/src/your-brand/top-rated.ts`.

**A member price says what guests pay.** "Member price, $345 to $360 for guests" could be read as
the member's own price. The line now reads "Member price, guests pay $345 to $360", on Jasonby's
cards and on the product page of both looks.

## Consequences

- The store's page went from 118,576 bytes to 118,707, Jasonby's from 115,198 to 115,822 and the
  page for a visitor's own catalog from 124,472 to 124,602, as the bundle test measures them. No
  budget rose.
- A card's request asks for the price guests pay, which the store's own card does not show. Every
  page sends the one request, so an answer is kept once for all of them.
- Jasonby's card needs design-kit 0.9.17, for the picture at a tile's edges, the badge and the shape
  of a picture beside the words.
- Where the price and the rating do not fit on one line, as with a price range at 320 pixels, the
  rating moves to the next.

## How it is tested

- `apps/storefront/src/results/CardList.test.tsx` gives the list a part and holds what it is handed,
  each way the color is picked, the store's card where the part returns nothing, and the list to one
  of design-kit's two picture classes.
- `apps/storefront/src/your-brand/cards.test.tsx` holds the whole name of Jasonby's card for a
  guest, a member and each thing a product can lack. Over the real store it holds the color until
  the next results land, in the results, a shorter phrase's and the popular products, and after a
  failure. It holds the plain click, the click for a new tab and focus on the way back.
- `apps/storefront/src/your-brand/top-rated.test.ts` holds the rule at its edges.
- `apps/storefront/e2e/your-brand-cards.spec.ts` holds two whole rows on a laptop, to a guest and,
  in Arial, to a member, the field's shape and its reach to the card's edges, the rating at the edge
  and then on its own line, a range of what guests pay whole on one line, and the short field in
  explain mode. It holds the edge of each color in both themes and its fill in forced colors, and
  runs axe for a member over the results, explain mode, the popular products and the products under
  a product, in both themes.
