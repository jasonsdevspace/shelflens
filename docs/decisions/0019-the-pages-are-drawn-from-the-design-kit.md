# 19. The pages are drawn from the design kit, and the store keeps what is its own

**Status:** accepted

## Context

ShelfLens drew every page from styles of its own: a theme script, a set of tokens, base rules, the
strip and the footer, buttons, fields, callouts and an explainer layout. The portfolio and its
other demos need the same pieces, so they moved into `@jasonsdevspace/design-kit`, published on
npm, and the store was left holding copies that would drift from it. The store is held to a
Lighthouse score, an axe audit, a bundle budget and a screenshot of every view, and its widget
draws inside a shadow root on pages the store does not own.

## Options

**How the kit arrives.** Copy its files into the repository, and the copies drift from the kit as
the store's own would. Point at its source in a workspace or a git address, and a change to the kit
reaches the store with no change of the store's to hold it to its checks. Or install it from npm
at a pinned version, as a reader of the kit would.

**How much at once.** Take the whole kit in one change, and every screenshot moves at once, for
reasons that cannot be told apart. Or take one layer at a time, the theme script first, then the
tokens, the base, the chrome, the controls and the explainer, each held to every check before the
next.

**Where the kit falls short.** Wait for the kit before taking a piece, and keep the store's own copy
until then. Restyle the kit's pieces from the store's sheet wherever the store would draw them
differently, and drift from the kit through overrides of its own. Or take each piece as the kit
draws it, keep the smallest workaround of the store's own where the kit cannot do what the page
needs, and file what the kit is missing against the kit.

**What moves.** Everything that looks like the kit, and the kit grows pieces only one demo draws. Or
only what the kit's other users draw the same way, with the store keeping what is the store's.

## Decision

**From npm, pinned, one layer at a time.** The store installs the kit at an exact version, so it
takes the kit as any other project would and a new version is a change of its own. Each layer was
its own pull request, and each screenshot it moved was taken again for a reason it names.

**What moved to the kit.**

- The theme script that runs before the page paints, from the kit's Vite plugin, with the policy
  allowing it by the hash the kit gives for it.
- The tokens: every color role, space, size and line height, the corners, the raised shadow, the
  scrim and the focus ring, named by the kit's `--dk-` roles.
- The base: the border box, the body's type, the one focus ring, a heading's weight and the cut to
  motion, with the kit's line heights for text and headings.
- The strip and the footer, drawn by the kit's React components on the store's pages, and the skip
  link too on the pages written by hand, which write the kit's markup for each.
- Every bordered button, every field and select, and every line the page sets apart, as the kit's
  `Button`, `InputField`, `SelectField` and `Callout`, or as their classes where the page draws the
  element itself, with a failure in the callout's tone for something that went wrong.
- The explainer's layout: its header, numbered sections and the steps of a search.

**What stayed the store's.**

- **Its palette.** The store takes the kit's roles, and sets again the few it draws its own way:
  the highlight, the tour's raised panel, the kit's danger role and a wider measure for a page of
  reading. The rating, a swatch's edge and the weight of the store's mark keep names of their own.
- **The widget's frame.** The widget draws in a shadow root on someone else's page, where the kit's
  sheets did not reach, so its frame carried every role it read in a sheet only the widget loaded,
  until the widget loaded the kit's sheets into its root, as the amendment for that says.
- **The store's own components.** The facets, the cards, the search box, the tour, the rules panel
  and the mapping of a visitor's columns are what the store exists to show, and no other demo draws
  them.
- **A few pieces the kit does not have.** The large button that ends a step, the button that
  reads as text, the tour's quiet Close and the muted line the store calls a notice. The large
  button and the text button became the kit's with its 0.4.0 pieces, and the tour's Close became
  its quiet text button with design kit 0.9.8, and the notice became its muted line with design
  kit 0.9.11, as those amendments say.
- **The prose on the widget's demo pages,** in a sheet beside those pages, since the explainer no
  longer shares it.

**Where the kit fell short,** the store took the piece anyway, kept a small workaround where the
page needed one, and filed each gap against the kit:

- `Button`'s props have no place for a ref, so a button the page moves focus to is a plain button
  that wears the kit's class.
- The strip draws no room for switches still on their way, so the store's sheet draws an empty box
  in its place while the store loads.
- The kit's skip link waits above what holds it, which is out of sight only at the top of a page,
  so the way past the filters, at the top of their column, is clipped to nothing until a keyboard
  gives it focus.
- An empty live callout still draws its ground, so the store holds each one out of sight until it
  has words.
- The kit's footer cannot mark its link to the explainer as the current page, so on the explainer
  that link goes unmarked while the strip's is marked.

**Amended with design kit 0.1.0-next.3.** The kit took each gap above, and all but one of the
store's workarounds went with them. A button the page moves focus to is the kit's `Button`, holding
its ref. The strip keeps the room of the demo's switches while the store loads, with no box of the
store's. The way past the filters wears the kit's skip link, which now waits clipped to nothing
where it sits. Its column is always positioned, so it shows at the column's top when a keyboard
gives it focus. The footer on the explainer marks its link there as the current page, as the
strip's does, and the kit draws that link, in the strip and the footer, at the heading's weight. A
live callout the store mounts empty now draws nothing, but the store still holds it out of sight
until it has words, since an empty one stays in the flow, and some sit in a grid whose gap would
open around it.

**Amended with design kit 0.1.0-next.5.** The kit's strip names its author in its first link, "Jason
Poteet", which leads to the portfolio as the footer's does, and the three pages that write the strip
by hand say so too. The store names its switches' width in the kit's `--dk-strip-tools`, so the room
the strip keeps for them is as wide as they are when they come, and nothing below the strip moves at
any width. The kit pads a callout as its other boxed text, holds the footer's sentence to the
measure, gives a summary its pointer, which the store's own rule no longer repeats, and marks an
invalid field in forced colors. A callout now takes a page's class, but the store keeps its holder,
which keeps the room below a callout and holds a live one out of sight until it has words.

**Amended with design kit 0.1.0-next.6.** The page build takes its target from the kit's
`browserFloor()` rather than writing the floor out by hand, so the target moves when the pin does. A
test holds what the kit gives to the floor this record states below, so a version of the kit that
raises its floor fails until this record says so, and a raised floor never arrives in a pull request
that shows only a version changing. The store keeps the default CSS transformer, which reads the
build target, so the kit's floor for Lightning CSS is not needed.

**Amended with design kit 0.1.0.** The store pins the kit's first stable version, which has the code
of 0.1.0-next.6, so nothing the store draws changes with it.

**Amended with design kit 0.3.0.** Since 0.2.1 the kit's footer reads as whole sentences and names the license for the store's source alone, where it read "How it works, in plain words." and put the author's other work under the store's license too. The explainer writes the same sentences by hand. The store's own sentence after them names ShelfLens rather than saying "it", which would now follow the source. The kit prints in the light theme, so the widget's host pages set their list's rust in `light-dark()` rather than by the dark theme, and it prints in its light value. The theme script sets the saved theme again on a page restored by Back, and its hash changed with it. The page's policy reads the hash from the package, so nothing in the store copies it. The kit's focus ring now reads `--dk-focus` and falls back to the accent, and the store's own rings read it the same way, so every ring stays in the accent while the store leaves `--dk-focus` unset. The store draws none of the kit's new theme switch, copy button or pill.

**Amended with design kit 0.4.0.** The kit's theme script points the browser's bar at the ground of the theme the page draws, where the page names a theme color for each scheme before it, so every page names the kit's two grounds and the bar follows the saved choice rather than the system's scheme alone. The kit takes a live callout with no words and no actions out of the flow itself, so the holder the store kept around a waiting alert is gone, and the room the store keeps below a callout sits on the callout. The strip asks for the name of the section its switches sit in, which the store writes as "Demo", the name the kit gave it before, and the strip would draw a line of its own for a visitor without script in the room it keeps, which the store turns off, since its page already says the store needs JavaScript. The raised shadow is deeper on a dark page, in one `light-dark()`, so the widget's frame carries the pair by scheme with the light value as its fallback. A field's inline padding grew by a quarter of a rem, so the sort select is wider and the toolbar's buttons sit nearer the heading, and the toolbar's screenshots were taken again for that. The kit now keeps a page's delays for a visitor who asks for less motion and cuts only the motion, so the host page's waiting line, delayed in its sheet, waits its moment for that visitor as it does for everyone, and the wait before the results dim no longer has to live in the script, where it stays since the script is where the dimming is decided. The theme script's hash changed again, and the policy reads it from the package. The store draws none of the kit's new tabs, choice field, textarea field, large and text buttons, eyebrow or warning tone, and keeps its own kinds of button and choice until a change of its own takes them.

**Amended with the kit's 0.4.0 pieces.** The store's large button, text button and the rules form's choice of what a rule does are the kit's now, as the kit's `Button` with `large` or `text`, or its `dk-button-large` and `dk-button-text` on a link or a label, and its `ChoiceField`, and the store's sheet draws none of them, keeping only where its columns put them. The kit's text button keeps a button's height, so it sits beside a block rather than in running text, and the four places the store had one inside a sentence are a sentence followed by a row of actions: the three questions, before rules are discarded, before the products are removed and before a file replaces them, which the rules panel and the page for a visitor's catalog draw from one component, and the sample line on that page. The category navigation wears the kit's tabs, a row of links among pages with the chosen one over the accent line, with the masthead's own rule standing in for the row's. The kit keeps every tab at the body's weight, the chosen one too, since a heavier word is a wider one and the tabs after it would shift as the choice moves, so the resting words are no longer medium and the chosen one no longer strong. In the filters and the rules the text buttons take the kit's height and the column sets the small size they inherit. The search box's popover headings keep their own rule, since the widget inlines only its own sheets into its shadow root, and read the kit's caps tracking, which the frame carries. Of the pieces the kit did not have, the tour's quiet Close and the muted line the store calls a notice stay the store's, and so does the option button, a choice in a list with a count or a summary beside it, which the kit's choice field does not draw.

**Amended with design kit 0.9.7.** Since 0.8.1 each of the kit's tabs draws the rule along its own
foot, so the category row wears the kit's `dk-tabs-on-rule` and stands on the masthead's rule, and
the store's sheet no longer takes the row's own rule away. The categories reach down through the
masthead's padding to its rule while the brand and the search box keep the padding below them, so on
a phone, where the categories take the masthead's last row, the masthead is shorter by that padding,
and the room it keeps while the store loads was measured again. The masthead's sides read the kit's
`--dk-band-left` and `--dk-band-right`, as the strip and the footer do, so the store writes no
column inset of its own. Since 0.9.4 every button keeps a little room above and below its words,
which shows only where a text button's words wrap or the text is enlarged. Since 0.9.6 a choice
holds its words in a span of its own, so a choice in the rules form whose words wrap keeps its box
beside the first line. Since 0.9.7 the strip puts its switches on a row of their own only under
40rem, so on a narrow laptop they sit beside the links, where the strip's text is smaller than the
switches' own. The store names their width in `--dk-strip-tools` in rem rather than in the strip's
text size, which kept too little room there. A focused skip link sits in the strip's first row,
which moves the way past the filters a step higher in its column. The theme script's hash and the
browser floor did not change. The kit's React pieces bring none of its controls into the page, but
its button, fields, callout and chrome grew, so the page's budget rose from 104 KB to 105 KB. The
bundle test measured the page at 105,943 bytes before and 106,786 after, and the build at 101.8 KB
before and 102.4 KB after. Every other budget held.

**Amended with design kit 0.9.8.** The strip holds the store's switches in the room it keeps while
the store loads, unseen and out of reach, drawn as they are once the store is ready, so the room
wraps as they will at any width and text size. Only the store's page brings them, so the page for a
visitor's own catalog carries none of it. The store no longer names their width in
`--dk-strip-tools`, since on a wide screen they sit beside the links at every text size, and the
kit's reference asks for a width only where they would make the strip wrap. The tour's Close wears
the kit's `dk-button-end`, which sets its × on the content edge, in line with the stop's words
below it, with no rule of the store's. The kit's hidden text keeps no width, a pixel of height and
no margin, so it scrolls nothing whichever way a page is written, and the widget's copy of the rule
follows it. A container that wears the kit's `dk-look` takes its text and the values the kit works
out from the tokens set on it, so the test of a second design puts the look on the containers it
restyles, and every piece inside them follows its tokens. The theme script's hash and the browser
floor did not change, and every budget held.

**Amended with the kit's tiles.** The result cards are the kit's tiles in columns, each with its
swatch as the picture beside the words at the kit's size, which `dk-rows-pictures-beside` draws
since 0.9.8, so the cards left the store's own components. The store's sheet draws none of their
edge, ground, pointer highlight or grid. A pointer underlines a card's name, as it does on every kit
link, where the store drew a highlight and an accent edge that looked the same as the focus ring. In
explain mode the tiles stand in one column with each card's reasons in the store's list under it,
since the kit joins no box under a tile. The price stays the store's line under the brand, in the
body face, and the member price and the stock line keep the store's colors. The cards were the last
of the store's pages to wear the widget's copy of the hidden text rule, so only the search box
keeps it now, and the focus that returns to a card when a product closes finds it by its sku.

**Amended with design kit 0.9.10.** The page numbers mark the open page with the kit's `current`,
which draws it as the current place, the highlight over an accent line at its foot, so the store's
sheet no longer draws it in the accent and keeps only the arrow over it, since it is not a link to
anywhere. A live callout mounted on the client with its words holds them back 100 ms, so a screen
reader hears them, and the store's alert for a problem no longer mounts empty and fills itself a
moment later. The unit tests that read a live callout's words just after it mounts wait for them.
The browser floor rose with the kit's to Chrome and Edge 125, Firefox 126 and Safari 17.5. The
explainer's steps sit in its sections, which space what they hold, so they keep their step without
the browser's margins. The theme script's hash did not change. The callout's hold took both
budgets near or past their limits. The page measured 107,083 bytes on 0.9.8 and 107,405 on 0.9.10,
115 bytes under 105 KB, and the page for a visitor's own catalog 117,622 and 117,967, past 115 KB,
so the page's budget rose to 106 KB and that page's to 116 KB. Every other budget held.

**Amended with the kit's status and focus hooks.** The store speaks through the kit's
`StatusProvider` and `useStatus`, on one status line drawn with each page's first screen, the
widget's inside its own root. The results' count, the switch of viewer, the preview of a visitor's
mapping, the lines of the page for a visitor's catalog and the search box's counts are all said
there, and the store's own regions for them are gone, as is the tour's, whose stop is said there as
the visitor moves to it. The line that says the store is being prepared and the line where the
search box goes on another site's page keep a status of their own, since each is drawn with the
page's first HTML, before any script loads, so no kit status line exists yet. The results' count
settles, so a quick run of changes is said once, as it ends up. Focus moves through the kit too:
`useFocusAfterDraw` after a removed chip, the return to a card when a product closes, the product
view, Sort by relevance and the bar's Remove, and the kit's `useArrivalFocus` on the line that says
the results are loading, on the results heading as the results a press brings first draw and after a
page turned or Try again, and on the headings of the page for a visitor's catalog. Each moves focus
a frame after the change is drawn, not in the same commit. Two pieces of the store's stay over the
kit's. A hook puts focus on the drawer's title or the results heading when an answer takes away the
control that had focus, since the kit moves focus for a change a handler names or a view a press
brings, and an answer that lands later names neither, and it asks the kit's `moveFocus` to do it. A
small hook says a line drawn from the page's state each time it changes, through `useStatus`. The
kit's hooks took both budgets past their limits, on top of the kit's empty state and loading line,
which landed just before. The page measured 107,464 bytes before and 113,597 after, so its budget
rose to 111 KB. The page for a visitor's own catalog measured 117,967 bytes before both, 118,034
with the empty state and loading line, and 124,088 with the hooks as well, so its budget rose to 122
KB. Every other budget held.

**Amended with the kit's side dialog.** The filter drawer, which a phone has and a wide screen has
while the Rules editor is open, is the kit's panel from the side, and so is the rules panel on a
phone, a `dk-dialog dk-dialog-side` opened with `attachDialog`, with the kit's `dk-close` in its
corner and its button at the bottom in a `dk-dialog-actions`. It opens as a modal dialog, so the
browser holds focus inside it and makes the page behind it inert, and Escape, its Close, that button
and a tap on the scrim each close it and hand focus back to the button that opened it. The store's
own focus trap, Escape handling, backdrop and the CSS that drew its frame are gone. The facets are
drawn only while their drawer is open, as before, and the rules form stays drawn while its drawer is
closed, so it keeps what was typed. What the drawer holds stays the store's, the facet rows at a
thumb's height and the count on the button that opens it, since the kit has no piece for either. The
kit's dialog took both budgets past their limits. The page measured 113,597 bytes before and 114,616
after, so its budget rose to 113 KB. The page for a visitor's own catalog measured 124,088 bytes
before and 125,170 after, so its budget rose to 124 KB. Every other budget held.

**Amended with design kit 0.9.11.** The kit took every gap the store had filed but three, and the
store's workaround for each went with it.

Since 0.9.11 a text button stands at its words' width at its column's start, and the kit's `small`
sets one at the small size. Every text button in the filters and the rules takes it, Show all, Clear
all filters, Show every rule, Add a rule, Add another product, Remove rule and the answers to the
question before rules are discarded, so the store's rules that sized them and set them at the
column's start are gone.

The categories, the way up and the rules are the kit's list of options, `dk-rows dk-rows-options`,
each row a link or a button with its count in `dk-row-figure` or its summary in `dk-row-detail`, so
the option button is no longer the store's. Each list is named, the way up as a list of one row. A
row is a thumb tall at every width with its title at the medium weight, so the lists of categories
and rules are taller and a rule's name is no longer strong. A row reaches past the column by the
room its ring takes, so its words start on the column's line. The filters' titles, the place in the
categories and the text buttons start there too, and each checkbox row reaches past the column by
its highlight's inset, as a row does, so its box starts there as well.

The filters that are on are the kit's removable chips, each a `button.dk-pill` in a `dk-pills` list,
named from words out of sight before its label, such as "Remove price Under $50", so the store's
chip rules and its `aria-label` are gone. The kit's pills keep no room of their own, so the results
column gives them the toolbar's step under them, as it spaces its other pieces. The space between
the words out of sight and the label is written between them rather than inside the hidden words,
where an engine could trim it, and the unit tests and a browser test hold the whole name.

The categories wear `dk-tabs-flush`, so their words meet the column's edges, and the masthead names
the padding at its foot in `--dk-tabs-rule-inset`, so the row reaches down to its rule. Every tab
row pads each tab by the smaller step on a phone, so the root categories keep to one row with no
rule of the store's. On a phone their words start on the column's line, where they started a tab's
padding in. Each tab's words sit in a `dk-tab-label`, so a long category name breaks inside its tab.

The masthead keeps the room of the search box and the categories in the kit's `dk-room-copy`, inert
and hidden from a screen reader. Without script the copy takes no room, as nothing comes to fill it,
so the browser test of the masthead's room compares the masthead while the store is on its way with
the masthead once it is ready, from the page's first HTML on.

A button for the current page takes the arrow from the kit, and the store's own rule that gives a
button the pointer passes over it, so the page numbers keep no rule for it. The muted lines are the
kit's `dk-muted`, written on each paragraph rather than on a group, so the heading of a store that
could not start and the line that says there is no product set no color of their own. The private
line on the page for a visitor's catalog takes it too. The file field is the kit's
`label.dk-button.dk-file` and the zone around it a `dk-drop` in a `dk-field`, marked with
`data-over` while a file is dragged over it. The page counts each drag that enters and leaves the
zone, so a drag across its words or its button keeps the mark, and the store's rules for both are
gone. The store says a line from the page's state through the kit's `useSaid`, and its own hook is
gone.

The summary on the page for a visitor's catalog grows to the kit's target height. The store's views
that move focus on arrival load with the page's first script, so it needs no import of the kit's
presses. It draws no theme switch, site header, picture or `dk-page`. The theme script's hash and
the browser floor did not change. The page measured 109.7 KB of its 113 KB before and 110.1 KB
after, the page for a visitor's own catalog 120.2 KB of its 124 KB before and 120.7 KB after, and
the widget 76.2 KB of its 85 KB before and 76.3 KB after. Every budget held.

**Amended with design kit 0.9.12.** The kit took two of the three gaps left, and the store's
workaround for each went with it.

The results and the filter drawer are each a part the kit's `useKeptFocus` watches, so once an
answer takes away the control that had focus, such as a category's link replaced by its children or
"Clear all filters" once nothing is ticked, the kit moves focus to the results heading or the
drawer's title. The store's own hook and its tests are gone. The kit moves focus a task after the
second frame once the control is gone, so the category links and the drawer's Clear all filters
follow the search the shown answer is for, and nothing is taken away from under focus until the
answer is in, as the store's hook waited for it. The kit moves nothing where the part it watches is
taken away, so the drawer, which a screen widened past its width takes away whole, asks the kit's
`moveFocus` for the results heading as it goes with focus inside. Browser tests hold the move on a
laptop, in the drawer on a phone and as the screen widens, and store tests hold it while an answer
is held back.

The store says it is starting in the kit's waiting lines, drawn with the page's first HTML, as
record 16 now sets out, so `Preparing` draws no timers of its own. The store's page and the page
for a visitor's catalog hydrate their first screen rather than drawing it again, so each line keeps
its wait. The widget's host pages wait in the same line where the search box goes, so
`.widget-waiting` and its rules in the host's sheet are gone.

The category trail over the results is the kit's breadcrumb, a `nav.dk-breadcrumb` around its list,
so `.crumbs` and `.crumb-list` are gone. The words out of sight that lead a card's brand, a rule's
summary and the error beside Discard your rules write their space outside the hidden span, as the
kit's do, so a name read without layout keeps it. The explainer ends on the kit's room before its
footer, with no rule of the store's.

The widget's copies stay. Since 0.9.12 the kit's sheets work inside a shadow root, but the widget
inlines what it loads into its one file, and the kit's three sheets put that file at 92.8 KB against
its 85 KB budget, and the widget's build keeps Vite's default target, which rewrites most of the
tokens' `light-dark()` into switches on the root that draw nothing in a shadow root.
[design-kit#1140](https://github.com/jasonsdevspace/design-kit/issues/1140) tracks the copies.

The store's unit tests run in a document that draws nothing and has no `checkVisibility`, which the
kit asks before it moves focus, so the test setup gives the document one, as it gives it a modal
dialog. The kit's tokens are set on the root, a shadow root's host and a widget's container in one
rule, so the token test reads the kit's palette from that rule. The theme script's hash and the
browser floor did not change. The page's budget rose to 114 KB for the kit's kept focus, the
drawer's own request for focus and the facets held to the answered search, when the bundle test
measured the page at 115,663 bytes before them and 115,754 after. The page measured 110.1 KB before
the move and 110.9 KB after, the page for a visitor's own catalog 120.7 KB of its 124 KB before and
121.5 KB after, and the widget 76.3 KB of its 85 KB before and after.

**Amended when the widget took the kit's sheets.** The widget loads the kit's three sheets into its
shadow root in the order a page loads them, then the store's tokens and its own rules, and its frame
wears the kit's `dk-widget`, so the kit sets its tokens again there and keeps a host page's own
`--dk-` values and the text a host hands down out. The store's tokens set its own colors on the
widget's frame in the rule that sets them on the root, so `frame-tokens.css` is gone. A browser
without `light-dark()` takes each role's light value from `light-colors.css`, behind a feature check,
since the pages the widget runs on are not the store's to hold to the floor. The frame sets the
kit's steps, corners, target and type again in em, at the kit's numbers, as the kit's reference asks
of a widget that keeps its size whatever the host's root. The kit's button writes the room around
its words and a small text button's least width in rem itself, so those parts of Clear still follow
the host's root size. The search box draws from the kit on the store's pages
and in the widget alike: its field is the kit's `dk-input` in a `dk-field`, its label is the kit's
hidden text, the popover's headings are the kit's eyebrows, and Clear is the kit's small text
button. The copy of the hidden text rule, its test and the popover's own rules for those are gone.
On a phone the kit stands the field and Clear at its target's height, so the masthead and the
popover's head are taller there. The widget's build takes the kit's browser floor as its CSS
target, so each `light-dark()` reaches the host's page as written, and a browser test holds the
widget's colors in both schemes on a page of another origin, and its light colors where
`light-dark()` is unknown. The bundle test minifies each sheet it inlines with esbuild, where the
build uses Lightning CSS. The widget's budget rose from 85 KB to 95 KB, when the bundle test
measured it at 79,997 bytes before and 96,784 after, and the build at 76.3 KB before and 93.0 KB
after. Every other budget held, and the theme script's hash and the page build's floor did not
change.

**Amended with design kit 0.9.13.** The kit took the three gaps the store still had, and its
footer changed shape.

The kit's focus code reads whether an element is in sight with no layout where `checkVisibility` is
missing, as in the store's unit tests, so the test setup no longer gives the document one. The
results heading's row is a `header`, a title row that opens with the heading, so the category trail
above it takes the kit's `--dk-space-1` from it, as from a heading alone, with no rule of the
store's between them. A browser test holds the step. The widget's frame sets the kit's new
`--dk-button-block` and `--dk-target-small` in em, at the kit's numbers, beside the steps it
already sets, so the room above and below the Clear button's words and its least width follow the
box's text rather than the host's root size. The token test holds both to the kit's numbers, and a
browser test holds Clear to one size on a host whose root is smaller or larger than 16px.

The kit's footer no longer takes the demo's name or a sentence of its own. It draws a line of
links, How it works, Source on GitHub, MIT license and the store's Search your own products, then
a line on what the site counts of a visit, ending in a link to the privacy page. The privacy page
marks that link as the current page, and the try page marks its Search your own products link. The
sentence naming ShelfLens as a portfolio project and the link to more
work on GitHub left the footer, since the strip's first link leads to the portfolio. Every page
draws it, the widget's two host pages too, after their main. The pages written by hand write the
markup the kit's component draws, which the chrome test holds, and a browser test walks every page
the build serves and holds its footer to the links, the notice and the Privacy link.

**Amended with design kit 0.9.14.** The kit's kept focus now moves focus on from a part taken
away whole with focus inside it, so the drawer no longer asks for focus itself as it goes.

Each drawer holds its whole dialog with the kit's `useKeptFocus`, with the drawer's title as the
target and the results heading as the fallback. A control an answer takes away inside the drawer
still sends focus to the title. A screen widened past the drawer's width, as a tablet turned on its
side is, takes the drawer away with its title, so focus goes on to the results heading. The filters'
drawer stays, with focus where it was, while the Rules editor is open, since the editor has their
column. Focus goes to the heading too when the drawer goes while the kit is still waiting to move
focus off a control an answer took. The drawer's own `moveFocus` call missed that case and left
focus on the page's body, and a browser test now holds it. The dialog's `returnTo` names the results
heading too, so a drawer that closes once the button that opened it is gone hands focus there rather
than to the main content.

The kit sets the footer's links on lines at least 24 pixels apart on a phone through
`dk-footer-links` on the links paragraph. The kit's `DemoFooter` writes it, and the explainer, the
privacy page and both widget host pages write it by hand, which the chrome test holds. The store
draws no stepper and gives no single element a `checkVisibility` in its unit tests, so the rest of
the release's upgrade notes ask nothing of it. The theme script's hash and the browser floor did not
change. The page's budget rose to 115 KB and the budget of the page for a visitor's own catalog to
125 KB for the kit's larger kept focus. The bundle test measured the page at 116,210 bytes on
0.9.13 and 116,837 after, and the page for a visitor's own catalog at 126,856 bytes before and
127,462 after. The build measured the page at 111.4 KB before and 111.9 KB after, and the page for
a visitor's own catalog at 122.0 KB before and 122.5 KB after. The widget held at 93.1 KB of its
95 KB.

**Amended with the store as another brand.** The page at `jasonby/` draws the store from a second
set of values for design-kit's tokens, loaded after the store's own, as
[record 22](0022-a-brand-is-tokens-first-then-parts.md) sets out. It alone sets `--dk-focus` and the
size, the face and the weight of a page's title. Its grounds are its own, so it names them for the
browser's bar where every other page names design-kit's two.

**Amended with design-kit 0.9.17.** It draws a field's hint in the quiet text, where each browser
drew a gray of its own, so the search box's hint and the widget's are darker in the light theme and
lighter in the dark one. Page numbers stand closer together, and the row for page 7 takes one line
at 320 pixels where it took two. At 48rem wide or less the strip is 8 pixels taller, since its
controls keep a gap from its edges. At 320 pixels and twice the text, the section headings of the
page on how the store works and of the privacy page are a little smaller, so fewer of them break
over several lines. Nothing in the store changed for any of these.

**Amended when the store got a link past its top.** "Skip to content" is the first stop on both
designs and on the page for a visitor's own products. The store's `SkipLink` wears `dk-skip` and
moves focus by script, since design-kit's own link writes to the address, which the store reads, and
adds a step that Back passes with nothing to show. Pressed before the script runs, it is the
browser's own jump, which does both. A member arriving from a switch of design then shops as a
guest, since the jump takes the place of the `#member` that carried the choice. That is left as it
is. On a switch the script took the link over in under 20 milliseconds, and choosing Member again
puts it right.

The main part never keeps a `tabindex`. The link lends it one, until focus moves on, the part is
pressed or the visitor goes back. Kept, it would do two things. In Chromium a press on plain text
gives focus to the nearest part that takes it, so the next Tab would go back to the first control in
the main part, with a jump. design-kit also hands focus that has lost its place to a main part that
takes it, so Try again would not get it after a failure. The products on Jasonby's page, where its
"Skip to results" leads, are lent one the same way. Back drops it since a product's card takes focus
on the way out only where focus is free.

**Amended when Try again waited for its callout.** From 0.9.19 design-kit holds a live callout's
buttons `inert` for a moment as it arrives, and a browser refuses to focus one held that way. The
store gives Try again focus once nothing around it is `inert`, and only where focus is still on the
page's body. A set wait was turned down, since it would have to match a time design-kit may change.
design-kit asks a page never to move focus to a live callout. Here focus goes to the button beside
the alert, never into it, and only once the callout lets the button take it.

**Amended with design-kit 0.9.19.** The store moves from 0.9.17, so it takes 0.9.18 too. At the
usual text size the store's pages draw as they did. On a phone at a large text size, the count
beside a category in the filters drawer stands under the category's name. At twice the text, the
titles of the page on how the store works, the guide to a design of your own, the privacy page and
the not-found page are smaller, and at 320 pixels so are the section headings of the first three. A
live callout that arrives with its words takes its room at once, where it was empty for its first
100 ms, and a screen reader still hears it. The rest of the two releases' upgrade notes ask nothing
of the store. It draws no hero, no stepper and no field with a button in a row of fields, holds no
sheet to a hash, and its tests read design-kit's sheets by class, by property or by a selector of
`tokens.css`, which keeps its form. The theme script's hash and the browser floor did not change.
The bundle test measured the page at 119,466 bytes before and 119,770 after, 38 under its limit, the
page for a visitor's own catalog at 125,355 and 125,610, and Jasonby's at 117,141 and 117,402. Every
budget held.

**Amended with design-kit 0.9.20.** design-kit now holds a page's sides at 16 pixels, where they
grew with the text, and lets a page's headings give way to a narrow screen in the order of their
levels. The store's column takes the same step, `--dk-space-4-held`, for its sides, so it starts on
the header's line at every text size. Jasonby's title on a phone keeps a limit of its own.
design-kit's reaches a title that stands straight in its page, and the store sizes the results
heading and the product's name in rules of its own. With no limit, a long word of a search broke at
320 and 390 pixels with the text at twice its size, and design-kit's share of the column leaves the
title too large for that word in a device's own face. The limit is now a share of the column where
it was a share of the screen, and never goes under the size of the text. The table's and the related
products' headings on a product's page, which drew larger than the title there, give way sooner than
it does. At the usual text size the pages draw as they did. No other upgrade note asks anything of
the store. It has no layer before design-kit's, its side step is 16 pixels at the usual text size,
and of the three heading sizes the notes name it sets one, the section title's, on those two
headings alone and never above design-kit's own size. The release changes no script.

**Amended with design-kit 0.9.21.** design-kit now holds a list of steps in a section of a page to
`--dk-measure`, as it holds the words around it. The list in the guide to a design of your own sets
a card beside each step's words, so it sets `--dk-measure` to `none` in the drawing's sheet and
keeps its column's width at every size of screen. A field, a lead paragraph or the prose of a stack
in a step would take that value too, and no step there holds one. The steps on the page on how the
store works draw as they did, since an explainer already held them to that width. A badge's color is
set by its new name, `--dk-badge-color`, in Jasonby's tokens and in the drawing's sheet at once,
since design-kit reads the new name first and a value left on the older one could lose to it. No
other upgrade note asks anything of the store.

**Amended with design-kit 0.9.22.** Every page's footer ends on design-kit's theme switch. A theme
chosen on the portfolio is saved for the whole address, so these pages drew it with nothing on them
to change it. The switch is in the footer and not in the strip at the top, since a visitor sets a
theme once or twice and the top of the page is for what the demo shows. The pages React draws give
the switch to `DemoFooter`. A page written by hand holds a comment last in its footer, which the
build fills with the same component, so no page keeps a copy of its markup, and the build fails on a
footer without one. The not-found page has it too, and so runs a script where it ran none, which
[record 18](0018-visits-are-counted-by-path.md) covers. The widget embedded in another site has
none, since its theme is that site's. The room the tour keeps is now below the footer, where it was
above it, so the end of the page scrolls clear of the tour and the switch is never left under it.
The page's budget rose to 120 KB and Jasonby's to 117 KB. Loading the switch later, from a file of
its own, made the store, Jasonby and the page for a visitor's own catalog each about 3 KB heavier
and added a request, so it comes with the page. The theme script's hash and the browser floor did
not change, and no upgrade note asks anything of the store.

**Amended with design-kit 0.9.24.** The store moves from 0.9.22, so it takes 0.9.23 too. design-kit
now gives a drawing in a hero the system's light or dark colors in a contrast theme, so the
not-found page's own rule for that is gone, and with it the last workaround the store kept. In
Chrome and Edge a side panel now slides away as it closes, and is in sight for a moment after its
`close` event. The filter drawer took out its facets at that event, so it would have left blank. It
now waits for the panel's motion, and keeps them where it has been opened again meanwhile. The
store has no sheet from the bottom, tab bar, app bar or page read right to left, and no rule of its
own that moves a panel, so no other upgrade note asks anything of it, and no budget moves.

**Amended when the filters drawer kept its options in place.** "Clear all filters" came with the
first filter, at the top of the drawer, and pushed the options down under the next tap. It is now
always in the drawer's foot, where design-kit's own filters panel has it, and off until a filter is
on. Showing it there only with a filter on was tried first. On the narrowest phones it took a second
row of the foot, over an option about to be tapped, and pressing it from further down sent the
drawer back to its top, since focus left with it for the title. Always there, nothing moves and
focus stays on the button. The button that shows the results has a least width for the same reason,
since its words are longer with more results. The cost is a second row of the foot at 320 pixels
before any filter is on, and a button that a screen reader says is unavailable until then.

## Consequences

- A fix to a button, a field or a callout is made once, in the kit, and reaches the store with the
  version that carries it.
- Body text runs at the kit's line height rather than the browser's, so every view is taller than
  it was, and every screenshot was taken again for that.
- The kit's field text is never under 16px, so the store's selects take that size on a wide screen
  too.
- The wait before the results dim lives in the script, where the dimming is decided, and the host
  page's waiting line waits its moment in its sheet. Until design kit 0.4.0 the kit cut every delay
  for a visitor who asks for less motion, so that line showed at once for them, and the dimming's
  wait could not have been a delay in a sheet. Since 0.4.0 the kit keeps a delay and cuts only the
  motion, so the line waits its moment for every visitor.
- A new version of the kit is a pull request of its own, held to the same checks, so a change in
  the kit never reaches the store unseen.
- Each workaround for a gap the kit took went with it. The holder that took a waiting callout out of
  the flow went with design kit 0.4.0, and the tab row's edges, the chips, the file field and the
  drop zone, the small text button, the masthead's room, the current page's pointer, the notice, the
  option button and the line said from the page's state went with design kit 0.9.11. The focus kept
  after a late answer, the status drawn before any script and the category trail went with design
  kit 0.9.12, and the widget's copies of the kit's tokens and rules went when the widget loaded the
  kit's sheets into its shadow root. The test setup's `checkVisibility` went with design kit
  0.9.13, and the drawer's own request for focus as it is taken away with design kit 0.9.14.
  [design-kit#1111](https://github.com/jasonsdevspace/design-kit/issues/1111) tracked each. The
  rule on the not-found page's drawing, which held it to the theme's own colors and ground in a
  contrast theme, went with design-kit 0.9.24, and the store keeps no workaround now.
- The filter drawer is the kit's side dialog, so the store keeps no drawer frame, focus trap or
  Escape handling of its own, and nothing of it is listed with the gaps above. The facet rows
  inside it and the count on its button stay the store's.
- The bundle budgets held through the kit's adoption, and every page stayed under its own. The
  page's budget rose to 105 KB with design kit 0.9.7, and to 106 KB, with the budget of the page for
  a visitor's own catalog rising to 116 KB, with design kit 0.9.10. They rose to 111 KB and 122 KB
  when the store took the kit's status and focus hooks, and to 113 KB and 124 KB when it took the
  kit's side dialog for its drawer. The page's rose to 114 KB when it took the kit's kept focus with
  design kit 0.9.12, and the widget's from 85 KB to 95 KB when it loaded the kit's sheets. With
  design kit 0.9.14 the page's rose to 115 KB and that of the page for a visitor's own catalog to
  125 KB.
- The page build takes the kit's browser floor from `browserFloor()`, which is Chrome and Edge 125,
  Firefox 126 and Safari 17.5, for its script and its sheets alike. Each `light-dark()` reaches the browser as written and picks
  by the scheme of the element that draws it. Vite's default target rewrote each one into switches
  set once on the root, which drew the same page but left any part set to the other scheme in the
  page's colors. A browser under the floor no longer gets the store's script without its colors.
  The widget's build takes the same floor as its CSS target alone, so each `light-dark()` in the
  kit's sheets and the store's tokens reaches a host's page as written, and its script keeps Vite's
  default target, since the pages it runs on are not the store's to hold to a floor. A browser
  without `light-dark()` draws the widget's light colors.

## How it is tested

- The theme test reads every page from the Vite config, holds each to asking for the kit's script,
  and holds each built page's policy to the hash of the script that lands in it.
- A browser test sets the body of every page in the dark theme to the light scheme and holds its
  text and its ground to the light theme's colors, so a build that rewrites `light-dark()` fails it.
- A token test reads every store sheet and finds no color written outside the palette. It holds
  the store's palette to every pairing the kit measures in both themes. It holds every name the
  widget reads to one the kit sets on a widget's frame, the store's tokens set there or the frame
  sets itself, and every step the frame sets in em to the kit's own number, and it finds no color
  of the store's repeated in the frame. It holds the widget's light colors to the light half of
  every color set by scheme on its frame.
- A browser test mounts the widget on a page of another origin with no sheet of the store's, under
  a light and a dark scheme, and holds its text, its field, the kit's eyebrow and text button and
  the store's own highlight to that scheme's colors, which a build that rewrites `light-dark()`
  fails.
- A class test holds every class a page written by hand wears to a rule in the kit's sheets or the
  store's, and every class a store sheet styles to something that wears it, so a class the kit
  dropped or the store deleted fails it.
- A chrome test holds the skip link, the strip and the footer written by hand to what the kit's
  components draw.
- A browser test holds every control on every page that is not off to an edge of 3 to 1 and the one
  focus ring, and each select to its caret, in both themes and on a phone.
- Browser tests hold the theme switch last in every page's footer, a saved theme shown and a choice
  kept from page to page, a footer that keeps its height as the switch is attached, and the switch
  clear of the tour as focus reaches it. A unit test fails a footer with no place for it.
- The end to end tests, the axe audits, the Lighthouse audits, the size budgets and the screenshot
  comparison ran on every layer, and each changed screenshot was accepted with the reason for it.
- `apps/storefront/e2e/skip-link.spec.ts` holds where "Skip to content" leads on both designs and on
  the page for a visitor's own products, the address and the history as it is used, the return to a
  product's card on Back, a press before the script runs, focus on Try again after it, and a press
  on plain text followed by Tab. `apps/storefront/src/results/takeFreeFocus.test.tsx` holds that Try
  again takes that focus as soon as it can, where a callout holds its buttons `inert` for a moment,
  and that a visitor who has moved on keeps theirs.
