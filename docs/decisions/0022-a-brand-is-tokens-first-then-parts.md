# 22. A brand is tokens first, and a part only where it moves or draws something

**Status:** accepted

## Context

The store draws every color, size, space and corner from named values, the tokens of my design
system, design-kit, with the store's own set over them
([record 19](0019-the-pages-are-drawn-from-the-design-kit.md)). Nothing showed a visitor, or a
developer weighing the store, that the same store can wear another brand. A page that does has to
look like another shop at a glance, stay the same store underneath, and go on working as the store
changes, with no one remembering that a second look exists.

The brand is Tarrowby, a made-up outfitter, with colors, type, corners and a logo of its own. A
brand can also want the header in another order, or cards drawn its own way. The first kind of
change is a set of values. The second is not.

## Options

**Fork the sheet.** Copy `styles.css` and change what the second brand wants changed. Anything can
be restyled. Every rule the store gains or fixes has to be made twice, and the copy that is
forgotten breaks on the page fewer people open.

**Override the store's classes from a second sheet.** Load the store's sheet, then a few rules on
`.masthead` and the cards. Less to copy, and the second sheet depends on the names and the structure
of markup it does not own, so a class renamed in a component breaks a brand in silence. Moving
things this way also parts the order on screen from the order a keyboard and a screen reader take.

**A theme in the script.** Pass a theme object through the components. Every component then knows
that brands exist, and every visitor to the store downloads the code that chooses between them.

**Tokens for values, and parts for the rest.** A second sheet sets the tokens again. Where a brand
moves something or draws its own content, the page hands the store a part for that place, and the
store keeps what the part does.

## Decision

**Tokens carry everything that is a value.** `apps/storefront/src/your-brand/tokens.css` holds
Tarrowby's palette in both themes, the face, the weight and the size of the two page headings, the
corners and the width of the column. It sets design-kit's tokens and the store's own on the root.
Two of design-kit's pieces take a value of their own, as design-kit lets a page do. The row of
categories has its own accent, so the line under the current one can be yellow in the dark theme
while buttons and links are not. The swatch on a card keeps design-kit's usual corner, since the
drawing's own corners are made for it. `main.tsx` beside it loads the sheet after the store's, since
both set the root with the same weight and the later wins.

**A part takes over where a brand moves things or draws its own content.** The order of the header,
what a card shows and where the filters sit are not values, and a token cannot change them. The rule
for each is that the page gives what to draw, and the component keeps its link, its keyboard use and
what it announces. The store takes no parts as it stands, since this page needs none, and a place
for one is added with the design that needs it, never ahead of it. The page is drawn from tokens and
from what `App` takes from any page: the name in the masthead, the room kept while the store starts,
a line above the results and the link to the other look.

**The logo is drawn.** It is a signpost that reads as a T on a yellow tile, with the name beside it
in capitals drawn for this page from straight lines and arcs, so no font's license applies and it is
the same on every device. The word itself is there for a screen reader. In forced colors the name
takes the link's color and the tile keeps its own two.

**Yellow is an accent.** `#FFC82E` stands at 1.55 to 1 on white, so in the light theme it is never
the only sign of anything, and buttons, links and focus are ink. In the dark theme the focus ring,
the stars and the line under the current category are yellow, and buttons and links are pale.

**The same store underneath.** The page sits in the scope of the demo's worker and uses its API and
its rules, so saved rules, recent searches and clicks are shared by the two looks. It offers no
tour, whose stops tell ShelfLens's story. It leads to ShelfLens on the search in the address, and
the store's script names nothing of it. It asks search engines to leave it out, since it holds the
same catalog as the store.

## Consequences

- A change to the store reaches both looks at once, and a component never asks which it is drawn in.
- The store's script, the script of the page for a visitor's own catalog and the widget are the size
  they were. The bundle test measured Tarrowby's page at 113,888 bytes and the build at 109.0 KB,
  and its budget is 114 KB.
- The page draws the room it keeps for the search box, the categories and the viewer switch from a
  small module of its own. A module that only this page and the store's share would be a file of its
  own in the build, one more request on the store's first visit. A test holds each room to the
  store's markup.
- The heading face is one that Apple's devices and Windows each have, `DIN Alternate` or
  `Bahnschrift`, and nothing is downloaded. Android and Linux draw the headings in their own face.
- A page's title size holds at every width, so the sheet sets a phone's in a media query. On a
  narrow phone at a large text size it follows the screen's width, so a long word stays whole.
- Cards keep the store's least width. A narrower one gives a phone two columns, where a card's
  swatch stands over its words.
- The browser's gray for a field's hint falls short of 4.5 to 1 on Tarrowby's grounds, and no token
  sets it, so the page's own sheet draws it in the quiet text.
- Who the visitor shops as is not in the address, so the other look starts as a guest, as any load
  does, and a product for members only opens as missing until the visitor switches.
- A change to the look is made in the page's own folder, with the two colors `index.html` names for
  the browser's bar, which a test holds to the tokens.

## How it is tested

- `apps/storefront/src/tokens.test.ts` holds both palettes to 4.5 to 1 for text and 3 to 1 for a
  control's edge, the focus ring, the stars and the line under the current category, in both
  themes. It holds Tarrowby's sheet to the root and the two pieces above, with nothing in it but
  names design-kit or the store reads.
- `apps/storefront/src/theme.test.ts` holds each page's color for the browser's bar to the ground
  its own tokens set.
- `apps/storefront/src/app/shell.test.tsx` holds the first screen in the page's HTML to what its
  script draws first.
- `apps/storefront/src/your-brand/Tarrowby.test.tsx` holds the logo to the one word a screen reader
  hears, and the line above the results to its words, to no live region and to a link that follows
  the address.
- `apps/storefront/e2e/your-brand.spec.ts` follows the links to ShelfLens with a search, a filter
  and an open product, and after the search has changed. It holds every other page to no link to
  this one. It reads every design-kit color both looks set, from their sheets, so loading the two in
  the wrong order fails. It holds the logo and the headings whole at 320 pixels with text at twice
  its size, a store that does not start to Tarrowby's name, and the logo in forced colors.
- The bundle test refuses Tarrowby's name in the store's script and in that of the page for a
  visitor's own catalog, and `npm run budget` refuses its ground in the stylesheets of either.
- The page is in the axe, reflow, control, footer, policy and masthead checks, the Lighthouse audit
  and the screenshots the other pages are in.
