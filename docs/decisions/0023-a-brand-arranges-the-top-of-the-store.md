# 23. A brand arranges the top of the store with a function for each region

**Status:** accepted

## Context

Jasonby's look is tokens, with one part that draws a suggestion
([record 22](0022-a-brand-is-tokens-first-then-parts.md)). Its design wants more than values at the
top of the page: a dark band with the logo, then the categories, then the search field, where
ShelfLens puts the search box before the categories. It also wants Explain ranking and Rules in the
strip beside who the visitor shops as, since they show how the demo works and are no part of the
shop.

The store keeps the room of everything there while it starts
([record 16](0016-the-first-screen-is-in-the-page.md)), so whatever arranges the pieces has to
arrange their room as well. The order on screen also has to stay the order a keyboard and a screen
reader take.

## Options

**Areas in CSS.** The store names an area for each piece and a brand's sheet places them. It costs
no script. The order seen then parts from the order read, which is what record 22 turned down for
the same reason.

**One function for the whole page.** A brand could move anything, and would have to place the status
line, the alerts and the notices too, and could leave one out.

**A function for each region.** A brand is handed the finished pieces of one region and returns
where they go.

## Decision

**`parts` takes `layout`, which holds a function for each region.** `masthead` is handed the link
home with the logo in it, the search box and the categories. `tools` is handed who the visitor shops
as, Explain ranking, Rules and the tour. A piece the page has nothing for at the time is handed over
empty and draws nothing, so an element written around it is written only where the piece is there,
if an empty one would show. The order a function writes is the order read. A page that gives no
`layout` draws the store's own order.

**The store keeps everything a piece does.** It keeps the header and the strip as landmarks, the
address, the requests, what each control does, what is announced and where focus goes. A region's
function holds no hooks and no state, and returns a component where it needs either.

**Explain ranking and Rules stand in the strip on the results of a screen wider than 56rem,** for a
page that arranges the strip. On a narrower one they are in the results, where a phone's Edit rules
follows Rules, and a product page has neither. The rest of the page changes at 48rem. Between
48rem and 54rem, in a wide face, the two buttons would take the strip onto a second line. A product
page has neither button, so it would lose that line as it loads and move. The script and the store's
sheet each write the width, and a test holds them to one value.

In the strip, Explain ranking stays where nothing is found, so the row holds still from search to
search. Both buttons also stay where the products do not load and the failure is all the page shows,
on the first search or a later one. There each reads as unavailable and not on, whatever the address
asks for, and keeps focus, until Try again is pressed. While products load a press counts, and the
editor opens with the answer. The alternative, an editor with no results beside it, would need a way
past it and a place for focus of its own. With the editor open already, a later failure takes the
place of the products alone and both buttons work. Rules closes the editor, keeps focus, and is then
unavailable with the failure alone on the page.

**Focus is never left behind.** A button that moves between the strip and the results is drawn again
in its new place, so focus on it goes to the results heading, whichever way the screen changes.

| Step                                                       | Focus                                                                |
| ---------------------------------------------------------- | -------------------------------------------------------------------- |
| Rules or Explain ranking is pressed in the strip           | Stays on it                                                          |
| The screen narrows past 56rem with focus on either         | The results heading                                                  |
| The same, where the products did not load                  | Try again                                                            |
| The same, while the first products load                    | The brand, the next stop after the strip                             |
| The screen widens past 56rem with focus on either          | The results heading                                                  |
| The screen narrows past 48rem with focus in the editor     | The results heading, and the rule half typed waits behind Edit rules |
| The products do not load, with focus on Rules in the strip | Stays on Rules                                                       |

**One `room` on `App` holds the pieces as they will be drawn,** in place of one setting for the
masthead and another for the strip. The same functions place it, so a brand writes its arrangement
once. `roomFor` in `apps/storefront/src/app/PageTop.tsx` gives the pieces every page over the
shipped catalog waits for, and a page adds its own: the store its tour, and Jasonby the store's own
Explain ranking and Rules. The store hides the pieces while they wait, so a brand cannot leave a
search box that takes focus and does nothing.

**The results are a region too.** `results` is handed the category trail, the heading, the Filters
button with its drawer, each kind of filter on its own, Sort, the chips, Explain ranking, Rules,
Edit rules with its drawer, and the products. The notices about the answer, a failure, the loading
line, a search that found nothing and the pages all come inside the products, so a brand that places
the products has them all. The store keeps the status line, the notice of edited rules, the Rules
editor's column and the frame around them all. It calls the function in every state, with the
products alone while the first ones load and where a failure is all the page shows. What a brand
adds, such as Jasonby's line, then holds still through all of them.

**A page that arranges its results has every filter in the drawer, at every width,** so the products
take the whole width. The editor keeps its column on a wide screen, with Filters still in reach
beside it. `drawers` says which side the drawers open from, the start of the line unless it says the
end. While the next results load, only the products dim, so a brand's own line keeps its color.

**Each kind of filter is handed over on its own,** as a list of those with something to choose, each
with its title, how many of its choices are on, and the choices as the column and the drawer draw
them. The column, the drawer and a brand's own place are drawn from that one list, so one set of
tests holds what a filter does in all three. It is the one piece that is a list and not finished.
The store offers `FilterRow`, which draws the list as a row of buttons, each over design-kit's
panel, and a page that draws no row fetches none of it. Two other ways were turned down. A finished
row would put its script in the store's own page, which never draws one, and a row each brand writes
would leave it focus, closing and the count.

**The row's own width decides where it shows,** by a container query in the sheet, at 60.5rem. The
Rules editor narrows the row and not the window, so the window's width would be wrong there. A first
version added up the buttons' widths by script. At one width with a filter on, the row and the one
button each asked for the other without end and the page went blank, which a sheet cannot do. Where
the row has no room, All filters stands for it, as on a phone. A panel that is open, or focus on a
kind's button, keeps the row through a narrowing until the visitor moves on, so neither is taken
away. `filtersLabel` names the button that opens every filter, so on Jasonby it says the same at
every width.

**In a very wide system font, with several filters on, Sort by may take a line of its own,** at the
far end under the buttons. Everyday system fonts hold the row and Sort by in 60.5rem with a count on
every button that takes one. A font as wide as Verdana needs up to about 64rem. Holding the row back
to that would take it from everyone with a window 1024 pixels wide, and narrowing the buttons would
make them tighter for everyone.

**The buttons stay the ones focus found in the row until it leaves,** whatever an answer adds or
empties. Unticking the only choice that was left brought five more buttons and slid the open panel
along with its own, and a price could take the Rating button away under an open panel. A kind a
choice leaves empty keeps its button, and its panel says there is nothing to choose. An open panel
always has focus or its button does, since design-kit closes one that focus leaves, so focus alone
says when the visitor has moved on. The row keeps the kinds it found as its one piece of state. A
failure takes the row away, and the kinds it kept with it.

| Step                                               | Focus                                         |
| -------------------------------------------------- | --------------------------------------------- |
| A choice is made in a panel                        | Stays on it, through the answer               |
| A choice is turned off and the answer lacks it     | The panel, which stays open                   |
| A category is chosen in a panel                    | Its button, since its links are replaced      |
| Escape or Done                                     | The panel's button                            |
| A press outside, which also does what it lands on  | Where the press puts it                       |
| The products do not load after a choice in a panel | Try again                                     |
| Skip to results, the row's first stop              | The products, after the row and not before it |

**Amended when the filters kept their places.** Later answers to one search now keep every choice
where it was ([record 4](0004-facets-count-past-their-own-filter.md)). So a kind a choice leaves
with no results keeps its button after focus leaves the row too, and its panel shows its choices at
0 and off. A kind the answer leaves out altogether is still held as above, until focus leaves.

**On a page that arranges its results, the products alone say they are busy.** The frame around
everything says so on the store's own page. A panel inside it would be in a part marked busy just as
a visitor reads its new counts.

**Jasonby's Sort ends the line of its row, with the chips under it.** Without the row it stands
beside All filters and before the chips. Either way the order seen is the order read.

**A product is a region too.** `product` is handed the button back, the product's name with the
lines around it, its description, the table of sizes and the related products. It is also handed the
product itself and the color to lead with, the one its card led with ([record
24](0024-a-brands-card-is-one-part.md)), so a brand can draw its colors. The store keeps the
article, the focus on the name, the name of the tab, and the page with no product on it: one on its
way, one that failed and one that is not there. A page with no such region draws the store's own
order. Explain ranking, Rules and the editor belong to the results, so an open product has none of
them on either look, and the address brings them back on the way out.

**Jasonby's product stands its colors beside its name,** at 4 to 3, from the drawing its cards have
at 2 to 1. The table is under both, at the page's full width, where each of its columns has room. On
a phone the colors are over the name. The name takes focus as a product opens, so its scroll margins
bring the colors on screen with it on a phone, held either way, wherever the page stood. The colors
are named in words and are no buttons, since nothing on the page is picked. design-kit's
`dk-subject` lays the two out. It stands them side by side where the page's column is wider than
48rem, holds the colors over the name to half the screen's height, and gives a product with no color
the whole width. Around the piece the page sets the edge of the picture, the room above and below,
two spacings among the facts and the name's scroll margins, which apply at the width where the piece
stands one over the other. Until design-kit had the piece the page laid the two out with a grid of
its own.

**The band is design-kit's dark part.** It wears `dk-look dk-look-dark`, so every color design-kit
draws in it takes its dark value, the quiet text and the focus ring included. What opens from the
band, such as the suggestions, takes the page's own colors, and paper stays light. Jasonby's sheet
sets the ground alone, with `--dk-ground`.

**No check runs on a visitor's page, and no fallback.** A function that throws on the pieces it
waits for stops the build, which draws the first screen through it. Drawing the store's own order in
its place would cost every visitor bytes, and would show a store that looks broken in another way.

## Consequences

- The room is the store's own pieces or held to them, so a brand has no copy of its own to keep in
  step. Record 22's copy for Jasonby is gone, and the store's first visit fetches no more files.
- The store's page went from 117,946 bytes to 118,446, Jasonby's from 114,361 to 114,962 and the
  page for a visitor's own catalog from 123,742 to 124,300, as the bundle test measures them. The
  widget has none of this, and design-kit 0.9.17, which the band needs, took it from 84,181 to
  84,289. No budget rose.
- With the results region the store's page went from 118,446 bytes to 118,576, Jasonby's from
  114,962 to 115,198 and the page for a visitor's own catalog from 124,300 to 124,472. The filters
  and the rules now share one panel, in a column or a drawer, which paid for part of it. No budget
  rose.
- With the product region the store's page went from 118,707 bytes to 118,734, Jasonby's from
  115,822 to 116,010 and the page for a visitor's own catalog from 124,602 to 124,656. The product
  page now reads the store's answer and the brand's parts from the context the cards read, in place
  of values handed down to it, which paid for part of it. No budget rose.
- With the row of filters the store's page went from 119,048 bytes to 119,347, Jasonby's from
  116,304 to 117,510 and the page for a visitor's own catalog from 124,903 to 125,215. The row and
  its panel are 895 bytes of Jasonby's and in no other page. The rest is mostly the list the filters
  are drawn from. Jasonby's budget rose from 114 KB to 115 KB and no other did.
- The page's content is at most 76rem wide, so with the Rules editor beside it the row never has its
  width, and Jasonby shows the one button there on every screen.
- In a browser without anchor positioning a panel opens in the middle of the window, as design-kit's
  reference says.
- From Rules in the strip, a keyboard passes the header before it reaches the editor, where in
  ShelfLens the editor follows the results' own buttons. In return the button stays where it was
  pressed as the editor opens.
- At 320 pixels with text at twice its size, the field and a phone's keyboard leave too little for a
  whole suggestion. There the first shows no color, so the first line of its name is whole, and a
  drag or the arrow keys bring the rest into view.
- A region that places a piece twice, or leaves one out, is the brand's mistake. The test below
  finds it in Jasonby's, and a new brand's layout is added there.

## How it is tested

- `apps/storefront/src/app/layout.test.tsx` hands each of Jasonby's regions every piece it can be
  given, and each in turn absent, and reads back what was drawn and in what order. Its list of
  pieces does not compile until it names every one. It holds that nothing but the links can be
  reached while the store is on its way, that a page with no switch offers no empty section, and
  the room of the viewer switch to the switch.
- `apps/storefront/src/App.start.test.tsx` holds focus on Rules in the strip when the products do
  not load, both buttons waiting there and not on until Try again brings results, after a first
  failure and a later one, Rules closing the editor over a failure, and Explain ranking in the strip
  where nothing is found.
- `apps/storefront/src/jasonby/results.test.tsx` holds focus on Jasonby's results through a failure
  after each kind of change, a first failure and a chip removed, and that only the products dim and
  say they are busy. After a first failure it holds that Try again alone moves focus to the loading
  line, on both looks.
- `apps/storefront/e2e/jasonby-results.spec.ts` holds two whole rows of four at 1280 by 900, the
  columns at 320 pixels, the order read to the order seen with the chips and the editor's buttons,
  and where the brand's line stands, beside a short heading and under a long one. It holds focus on
  a link to the other design through every state, and in the drawer through two choices and a zoom.
  It audits the drawer, nothing found and a failure in both themes.
- `apps/storefront/src/jasonby/product.test.tsx` holds the colors Jasonby draws and their words,
  the color a product leads with to its card's, focus back on that card and on the name after a
  failure, and the Rules editor back with the results.
- `apps/storefront/src/App.filters.test.tsx` runs one set of tests of what each filter offers,
  counts and does to the address over the column, the drawer and the row. It holds which kinds get a
  button, the count in words, and the panel closing as a link in it is followed and staying open for
  a tick.
- `apps/storefront/e2e/jasonby-filters.spec.ts` holds the filters to one line or one button at every
  width around the change, the same whichever way a width is reached, with filters on and at twice
  the text, and to one button beside the Rules editor. Sort by is on that line, and with a filter of
  each kind on it may be alone at the far end of the next. It holds a panel still and open, with
  focus, through an answer on its way, and focus after each step above but a press outside, where it
  holds that the panel closes. It holds the buttons in place, and an emptied kind's among them,
  until focus leaves the row. It audits the Category, Color, Price and Rating panels and measures
  their targets in both themes and in forced colors.
- `apps/storefront/e2e/jasonby-product.spec.ts` holds the two columns and the one, the order read
  to the order seen, the related products in whole rows, the table and those products equally far
  under what is over them, and the colors and the name on a short screen from a card and from a
  related product. It audits a product, a failure and a product that is not there in both themes.
- `apps/storefront/e2e/phone.spec.ts` runs how the drawer closes, and what is said in it, on both
  looks.
- `apps/storefront/src/tokens.test.ts` holds the sheet to the width the script moves the buttons at.
- `apps/storefront/e2e/start.spec.ts` holds the strip and the header to one height, and the strip's
  switches to one width, before and after the store is ready. It does so at each width and at twice
  the text, on the store, on Jasonby's results and on one of its products.
- `apps/storefront/e2e/jasonby.spec.ts` holds the order read to the order seen at 320, 800 and
  1280 pixels. It narrows and widens the page over a rule half typed, with focus on each button, and
  narrows it with focus in the editor, after the products fail and while they load. It holds a whole
  product above a phone's keyboard. At 320 pixels with twice the text it holds the hint and the
  first line of a product's name whole. It holds the band's colors in both themes and on paper,
  the suggestions' in both themes, and the header's pieces level with one another.
