# 22. A brand is tokens first, and a part only where it moves or draws something

**Status:** accepted

## Context

The store draws every color, size, space and corner from named values, the tokens of my design
system, design-kit, with the store's own set over them
([record 19](0019-the-pages-are-drawn-from-the-design-kit.md)). Nothing showed a visitor, or a
developer weighing the store, that the same store can wear another brand. A page that does has to
look like another shop at a glance, stay the same store underneath, and go on working as the store
changes, with no one remembering that a second look exists.

The brand is Jasonby, a made-up outfitter, with colors, type, corners and a logo of its own. A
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

**Tokens carry everything that is a value.** `apps/storefront/src/jasonby/tokens.css` holds
Jasonby's palette in both themes, the face, the weight and the size of the two page headings, the
corners and the width of the column. It sets design-kit's tokens and the store's own on the root.
Two of design-kit's pieces take a value of their own, as design-kit lets a page do. The row of
categories has its own accent, so the line under the current one can be yellow in the dark theme
while buttons and links are not. The picture beside a card's words keeps design-kit's usual corner,
since a control's larger one would cut the line around it short. `main.tsx` beside it loads the
sheet after the store's, since both set the root with the same weight and the later wins.

**A part takes over where a brand moves things or draws its own content.** The order of the header,
what a card shows and where the filters sit are not values, and a token cannot change them. The rule
for each is that the page gives what to draw, and the component keeps its link, its keyboard use and
what it announces. A place for a part is added with the design that needs it, never ahead of it.

**The one part is a suggestion in the search box.** `App` takes `parts`, one setting with a name for
each place a page may draw, and `suggestion` is the one name in it. A part is a function the
component calls with what the place shows and with the content the store draws there. The page can
return that content as it is, add to it or draw its own, so one mechanism does all three. A part
that returns nothing leaves the store's content. What it returns is drawn inside the option. The
search box keeps the option itself, with its role, its highlight, the count it announces and what a
press or Enter does, and the option is named by the words drawn in it. So a part holds nothing to
press or to focus, and whatever a visitor needs from it is in words.

Jasonby's part draws a product as a block of its first color, its whole name, its price, its rating
and a member price in words. A phrase keeps what the store draws. The rest of the page is drawn from
tokens and from what `App` takes from any page: the name in the masthead, the room kept while the
store starts, a line above a product and the bar that links the demo's designs. Its results and an
open product each have a function that arranges them, as record 23 says.

Three other ways for a design to reach a place lost. A setting of its own for each place, handed
down from the page, gives a brand as many places to look as it has parts. A shared context the
components read their parts from saves handing them down, and took the widget past its size limit
when both were measured, since the widget carries the search box and draws no part. Named places
that a page fills with finished elements cannot see the product each option is for.

Every design but the store's own says that its brand is made up and links to the guide on building
one. The words are in `apps/storefront/src/app/MadeUp.tsx`, so they are the same in each design, and
the design chooses their place. Jasonby has them beside its results heading and above a product.

**Amended when a brand arranged the top of the store.** `parts` takes `layout` too, with a function
for each region that is handed the region's finished pieces and returns where they go
([record 23](0023-a-brand-arranges-the-top-of-the-store.md)). Jasonby's header is a dark band with
its logo, its categories and its search field, and its strip holds Explain ranking and Rules on a
wide screen. Its sheet draws the band and where the pieces stand, and still names none of the
store's classes. On the band the focus ring and the line under the current category are yellow in
both themes.

**Amended when a brand drew its own cards.** `parts` takes `card` too, for all that is drawn inside
a product's card, with the color to lead with picked by the store
([record 24](0024-a-brands-card-is-one-part.md)).

**The logo is drawn.** It is a plain J with one slanted cut through its stem, on a yellow tile, with
the name beside it in capitals drawn for this page from straight lines and arcs, so no font's
license applies and it is the same on every device. The word itself is there for a screen reader. In
forced colors the name takes the link's color and the tile keeps its own two. The browser's tab has
an icon of its own, `apps/storefront/jasonby/icon.svg`, the J drawn again for that size with no
cut, since the cut blurs at 16 pixels. ShelfLens's own pages share
`apps/storefront/icon.svg`, a filled lens with goods on a shelf inside it, on a blue tile.

**Amended when the logo was sent once.** The logo's shapes are in the page's HTML alone, where the
build writes them from `apps/storefront/src/jasonby/logo.ts`. The page's script reads them back
before it draws, as it does the links between the designs, so both draw the same logo. They were in
the script too. The bundle test measured that script at 117,707 bytes with them and 117,141 without,
each on design-kit 0.9.17 and with the wait for Try again that came in the same change. In a page
whose HTML lacked them, the logo's room would be empty and its name still read.

**The headings have a face of their own, served with the page.** A brand's lettering should not
change with the phone in a visitor's hand, and it did. Apple's devices drew it in DIN Alternate,
Windows in Bahnschrift, and Android and Linux in their own plain face. It is now DINish SemiBold,
from the same German road lettering, cut to the characters the headings use. It comes from this site
and not from a font service, so the page asks no other site for anything. The file is in the
repository and not in a package, since a font that never changes gains nothing from a dependency.
Its license and a notice with its source and the command that cut it are served beside the page.

The page's HTML asks for the file early, so it is in before the catalog is and the first heading is
drawn in it. Where it is late or refused, the words are drawn in the device's Arial or Roboto, sized
so that real headings come out as wide as they do in DINish, and the page holds still as the file
arrives, but for a rare heading that ends a line on another word. Without that size the results
moved by a line on a phone, which Lighthouse does not see. The file holds one weight, so the quiet
words after a heading are drawn in it too.

**Yellow is an accent.** `#FFC82E` stands at 1.55 to 1 on white, so on a light ground it is never
the only sign of anything, and buttons, links and focus are ink. In the dark theme the focus ring,
the stars and the line under the current category are yellow, and buttons and links are pale.

**The same store underneath.** The page sits in the scope of the demo's worker and uses its API and
its rules, so saved rules, recent searches and clicks are shared by the two looks. It offers no
tour, whose stops tell ShelfLens's story. The store's script names nothing of it. It asks search
engines to leave it out, since it holds the same catalog as the store.

**A bar of its own links the designs, on each of them.** It stands under the portfolio strip and
over the store's header, labeled "Demo design", with a link to each design in one order. "Default"
is its name for ShelfLens's own look and is used nowhere else. The one on screen has a check and is
marked as the current page, and the others are filled in, since they are what a visitor can press.
The strip says whose work this is and who the visitor shops as, where a link to another design reads
as one more of those, and the footer is at the end of the whole page. The links are there at every
width, since two fit one row at 320 pixels and a select would hide the other design's name.

The bar's slate is the same over every design and in both themes, so it reads as the demo's and not
as part of either store. Its colors are one rule on design-kit's own names in `tokens.css`, with the
store's other values, which the widget loads too and never draws.

The label and the links stand in one place on every design, so a visitor who flips between two finds
the links where they were. The bar starts at the edge of the screen and not at a store's content,
which each design may give its own width. Every link has a mark, a check on the design on screen and
an empty ring on the others, so none changes width. Room left empty for the check would set the
other names off center.

**The list of designs is in each page's HTML.** The build writes the bar from
`src/app/designs.ts`, which no page's script imports, and the script keeps the links on the search,
the filters, the sort and an open product
([record 16](0016-the-first-screen-is-in-the-page.md) has how it takes the bar over). The links
work before the script runs, and a design added to the list is a link on every page and adds nothing
to the store's script.

**A switch takes along who the visitor shops as, and nothing keeps it.** A link to another design
ends in `#member` while the visitor shops as a member, and the page that opens reads it once and
takes it out of the address. Kept in the tab's storage, it would hold for every later load, so a
step that starts with choosing "Member" would be wrong for anyone who already had. A visitor's own
reload and an address copied from the browser each start as a guest, as they did. The page also
loads itself again, when a new build takes over or when "Try again" is pressed, and the member was
lost there too. A new build can take over seconds after the store is ready, so holding on to the
`#member` a switch brings is not enough, and the page puts it back only as it loads itself again.

**Jasonby is at `jasonby/`,** by its own name, since each design is a page beside the store. The
address it was built at, `your-brand/`, has no forward, since nothing led to it.

## Consequences

- A change to the store reaches both looks at once, and a component never asks which it is drawn in.
- Tokens cost the other pages nothing. The suggestion part costs each page with the search box a few
  dozen bytes. The bundle test measured the store's page at 117,750 bytes before it and 117,796
  after, the page for a visitor's own catalog at 123,595 and 123,673, and the widget at 97,231 and
  97,277, which leaves it 3 bytes under its limit of 95 KB. The store's budget rose to 116 KB with
  it.
- Jasonby's page was 113,862 bytes before it drew its own suggestion and 114,221 after, and the
  build measured it at 109.0 KB and 109.4 KB. Its budget was 114 KB then.
- The suggestions are asked for with each product's rating and whether its price is a member's,
  which the store and the widget do not show. Every page sends the one request, so an answer is kept
  once for all of them.
- The page drew the room it keeps while the store starts from a copy of its own until record 23,
  since a module that only this page and the store's share would be a file of its own in the build,
  one more request on the store's first visit. The room now comes from a module both already load.
- The face of the headings costs Jasonby's page one request of 9,416 bytes, with a limit of 12 KB,
  and its script 45 bytes to ask for the faces that stand in, which Firefox otherwise leaves until
  the file is in. Now and then Firefox still draws a heading without them. No other page asks for
  the file.
- The faces that stand in match the width of real headings on the whole and not one by one, so a
  rare heading can still end a line on another word when the file is late. A character the file does
  not have is drawn in the same faces.
- A page's title size holds at every width, so the sheet sets a phone's in a media query. On a
  narrow phone at a large text size it follows the screen's width, so a long word stays whole.
- Cards kept the store's least width until Jasonby arranged its results, where two stand side by
  side on a phone. The products under a product took the same width when Jasonby drew its own cards.
- The browser's gray for a field's hint falls short of 4.5 to 1 on Jasonby's grounds. The page's own
  sheet drew it in the quiet text until design-kit did, in 0.9.17.
- The link to the design on screen takes no `#member`, since a link to the page's own address with
  only that added would put it back without a load. Pressed by a member, it loads the page again as
  a guest, as a reload does.
- The bar costs the store's script the upkeep of its links. The bundle test measured the store's
  page at 118,734 bytes before it and 119,048 after, Jasonby's at 116,028 and 116,259, the page for
  a visitor's own catalog at 124,656 and 124,903, and the widget at 84,271 and 84,360. The store's
  budget rose to 117 KB with it.
- The heading has not been looked at on a Windows machine, which now draws it from the same file. A
  browser test draws it in that face, in the ones that stand in for it, in the device's own, in a
  wider one and in a narrower one, at three widths and twice the text. In the wider one, a long word
  breaks where it does not fit.
- A change to the look is made in the page's own folder, and beside the page's HTML, in the tab's
  `icon.svg` and in what `index.html` names, the two colors for the browser's bar and the font's
  address. A new font also changes its license and notice in `apps/storefront/public/jasonby/font/`.
  Tests hold the icon's tile and colors to the logo's and the two colors to the tokens.

## How it is tested

- `apps/storefront/src/tokens.test.ts` holds both palettes to 4.5 to 1 for text and 3 to 1 for a
  control's edge, the focus ring, the stars and the line under the current category, in both
  themes. It holds Jasonby's sheet to the root and the two pieces above, with nothing in it but
  names design-kit, the store or the page's own sheet reads.
- `apps/storefront/src/theme.test.ts` holds each page's color for the browser's bar to the ground
  its own tokens set.
- `apps/storefront/src/app/shell.test.tsx` holds the first screen in the page's HTML to what its
  script draws first.
- `apps/storefront/src/search/SearchBox.test.tsx` gives the search box a part and holds the options
  to their role and count, the highlighted one to its name, and the announcement and Enter to what
  they are without it. `apps/storefront/src/App.start.test.tsx` holds `App` to handing the part on.
- `apps/storefront/src/jasonby/Jasonby.test.tsx` holds the logo to the one word a screen reader
  hears, the tab's icon to the logo's tile and colors, the line above a product to its words, to
  its link to the guide and to no live region, and a suggested product to what is read for it, its
  rating once.
- `apps/storefront/e2e/customize.spec.ts` holds every design on the list but the first to showing
  that line on its results and above a product, and follows its link.
- `apps/storefront/src/app/shell.test.tsx` also holds every design on the list to a first screen
  with the whole bar in it, in order, its own link marked as the current page.
  `apps/storefront/src/App.start.test.tsx` holds the links to the address as the visitor changes it
  and goes back, and the group to one switch, with a `#` of any other kind left alone. The token
  test holds the bar's pairings to their ratios. `apps/storefront/e2e/worker.spec.ts` holds a member
  to one as a new build takes over and as "Try again" is pressed, and to a guest after a reload of
  their own.
- `apps/storefront/e2e/jasonby.spec.ts` follows the links both ways with a search, a filter, a sort
  and an open product, and after the search has changed, and as a member. It holds a switch on a
  product to the top of the page with focus on the name, and a product opened from there to one in
  view. It holds the bar to one set of colors on both pages in both themes, its label and links to
  one place at each width and at twice the text, and the widget's, the privacy and the visitor's own
  catalog's pages to no link to this one. It reads every design-kit color both looks set, from their
  sheets, so loading the two in the wrong order fails. It holds the logo whole, and the headings to
  their room, at 1280, 390 and 320 pixels and at twice the text, in each of the faces above, a store
  that does not start to Jasonby's name, and the logo in forced colors. It holds the J to its one
  cut, and the logo to one size beside the text. It holds every word of a suggestion whole at that
  width and size, and its color to its edge in both themes and to its own fill in forced colors.
- That file also holds the font back until the headings can be read, then lets it through and holds
  every part of the results and of a product to its place, at four widths. It holds the headings
  whole where the font is refused, the page to one request for it at the address its sheet names and
  to asking for every face that stands in, and every other page, sheet and script to naming none.
  The bundle test holds the page's script to none of the outlines the logo is drawn with, and the
  font to the hash in its notice. `npm run budget` holds the font to its limit.
- `apps/storefront/e2e/policy.spec.ts` holds each page's tab to its own brand's icon, loaded within
  the page's policy.
- The bundle test refuses Jasonby's name in the store's script and in that of the page for a
  visitor's own catalog, and `npm run budget` refuses its ground in the stylesheets of either.
- The page is in the axe, reflow, control, footer, policy and masthead checks, the Lighthouse audit
  and the screenshots the other pages are in.
