# 16. The first screen is in the page, drawn by the components the script uses

**Status:** accepted

## Context

The store's pages are a root element that a script fills. Until the script has downloaded and
run, the page is blank, and when it runs, the portfolio strip, the brand and the room for the
search box arrive together and push everything down. The first visit is the slowest, since the
worker installs, downloads the catalog and builds the store before the search box can appear
([record 6](0006-the-api-runs-in-the-browser.md)). A visitor who arrives from the portfolio
should see whose demo it is at once, and a browser with JavaScript turned off should be told why
nothing else comes.

## Options

**Leave the root empty until the script runs.** Nothing to keep in step. The page is blank for as
long as the script takes, and the strip and the masthead move the page when they appear.

**Write the first screen into each page's HTML by hand.** The strip and the brand show at once.
The markup is a second copy of the components, and the first change made to one copy and not the
other moves the page when the script takes over.

**Render the whole store at build time.** The products, counts and prices come from the worker in
the visitor's browser, under the visitor's saved rules, clicks and customer group, none of which
exist when the site is built. A page rendered at build time would show a store the worker does
not serve.

**Render the frame at build time, from the same components.** Only what does not depend on the
store: the strip, the masthead with the brand, and an empty content area with the line that says
the store is starting.

## Decision

The frame, rendered at build time from the components the script draws.

`firstScreen` in `apps/storefront/src/app/shell.tsx` renders `PageTop` and `Preparing` inside
the page's `main` with React's static renderer, for the store's page and for the page at `try/`.
The Vite plugin `pageShell` in `apps/storefront/src/dev/shell-plugin.ts` puts that markup in
place of the mark in each page's root. It loads the components through Vite, so they see the
site's base as the page does, once for a build and afresh for each page the dev server sends. The
script then mounts and draws the same markup over it, so nothing moves.

The store's masthead is drawn waiting. Beside the brand it holds hidden copies of the search box
and of the category tabs, in the classes of the ones that arrive, so the browser lays them out by
the same rules and the masthead is the height it will be at any width and text size, and nothing
below it moves when they arrive. The copies are out of sight and out of reach, and the field is
off. The tabs are named for the root categories of the catalog the build ships, which the store's
page always serves, and the build writes those names into the page as a constant from the
generator call that writes the catalog. The store's own entry and its first screen hand the room
to the masthead, so no other page carries it. The page at `try/` has no search box in its masthead
and keeps no room. The status
line in `main` is empty at first, says the store is being prepared after a moment, and says why a
first visit is slow after a few seconds more, so a usual start never flickers a line.

A `noscript` line inside `main` tells a browser with JavaScript turned off that the page needs it
and how to turn it on. The widget's host pages get a loading line where the search box mounts, with
a `noscript` line beside it, and their own sheet shows the loading line after the same pause and
takes it out when scripts are off. Another plugin puts the theme script in each page's head, so the
first screen paints in the saved theme.

**Amended with design kit 0.9.12.** The status line in `main` is the kit's waiting lines, each a
`dk-waiting` status of its own holding one `dk-loading` line, which the kit shows once its wait has
passed, timed from when the page first draws it, and a screen reader hears then. The first says the
store is being prepared after the kit's moment, the next why a first visit is slow after five
seconds, and the last, after twenty, to reload, which also gives a way forward where the script is
blocked or fails. The script now hydrates the first screen rather than drawing it again, since a
line drawn again would start its wait over, blink out and back, and could be heard twice, as the
kit's decision 38 sets out. Both entries call React's `hydrateRoot`, and the component that draws
the lines draws the `noscript` line after them, so the script's first render holds every element the
HTML does.

A hydrating render reads an outside store's value for the server, so the address and the media
queries the store reads give the browser's own value there, since the first screen draws the same
whatever they say, and a state set from them as the store starts would otherwise start from no
address and a wide screen. With scripts off the kit takes the lines out. The widget's host pages
wait in the same line, which the widget's own root takes out of sight as it attaches, so their sheet
keeps no rule for it.

**Amended when a page could give the store its name.** A page that gives the masthead its room
keeps it while the store is on its way, whether or not the page offers the tour. The strip's room
follows the masthead's, so a page that gives none keeps neither. The masthead's room still fits only
the shipped catalog, so the page at `try/` gives none. A page may also give the masthead another
name, in its first screen and in its script alike, and `PageTop` draws both.

**Amended with the store as another brand.** The page at `jasonby/` has a first screen of its own
in `firstScreen`, the store's with Jasonby's logo in the masthead
([record 22](0022-a-brand-is-tokens-first-then-parts.md)). A page over the shipped catalog gives the
masthead's room, since its tabs are named for that catalog's roots, so this page gives one as the
store's does. The strip's room held who the visitor shops as alone, since the page offers no tour.
Until record 23 the page's script drew both rooms from a copy of its own, and a test held it to the
store's. The line for a browser with JavaScript turned off still names ShelfLens, which is the store
that needs it.

**Amended when a brand arranged the top of the store.** A page gives one `room`, the pieces as they
will be drawn, in place of one setting for the masthead and one for the strip
([record 23](0023-a-brand-arranges-the-top-of-the-store.md)). `PageTop` places them as it places the
ones that arrive, and hides them itself. Jasonby's script and its first screen are given the same
room, with the store's own Explain ranking and Rules in it, so the page keeps no copy of its own.
The room of the viewer switch is still a copy, which a test holds to the switch.

**Amended when the designs were linked.** The store's page and Jasonby's each hold a bar that links
the demo's designs ([record 22](0022-a-brand-is-tokens-first-then-parts.md)). `shell.tsx` writes its
links from the list of designs, and gives them to `PageTop` as HTML. Each page's script reads that
HTML back from the page before it hydrates, and gives `PageTop` the same, so the build and the
script draw the bar with one component and neither script holds the list. An empty string in its
place, with React's warning turned off, also keeps the links as long as the rest of the page
matches. Where anything else differs, as a word changed by a browser extension does, React draws the
page again from what it was given, and the bar would come back empty.

## Consequences

- The markup the script draws first has to equal the markup in the page exactly, as the browser
  reads it, or the page moves when the script takes over. A test holds the two equal for each page,
  so a change to the strip, the masthead or the status line that breaks this fails the tests.
- The design kit's status line is in the first screen of each page, as the kit asks, so the first
  words the script says on it are heard.
- The masthead's room follows the search box and the tabs with no heights to measure, since the
  copies wear their classes. A change to the markup of either has to reach its copy, beside it in
  the same file. The room holds only while the categories that answer are the shipped catalog's
  roots. The room the demo's own switches take beside the strip's links is the kit's to keep,
  while the strip is told they are on their way.
- React's static renderer runs only in the build and the dev server. Nothing in the page imports
  `shell.tsx`, so the page's bundle carries none of it.
- A page whose root asks for a first screen that has none written is refused by name at build
  time. The explainer at `about/` is plain HTML and has no root to fill, only the theme switch's
  place in its footer.
- The script hydrates the frame, so a difference between the two is an error React reports and
  recovers from by drawing the page again, which the tests refuse, and shows as movement, which the
  layout shift gate catches.

## How it is tested

- `apps/storefront/src/app/shell.test.tsx`: while the store is still starting, the store's first
  render is exactly `firstScreen('/index.html')` as the browser reads it, and the page at `try/` is
  exactly `firstScreen('/try/index.html')`, and Jasonby's page is exactly
  `firstScreen('/jasonby/index.html')`, and each hydrates its first screen with nothing for React
  to report, keeping its waiting lines. The page's markup carries the line for a browser without
  JavaScript, a page with no first screen is refused, the links between the designs are the same
  elements before and after the script takes over and are all there where React has to draw the page
  again, and the wait is said in the kit's waiting
  lines, each a status of its own, the later ones waiting longer.
- `apps/storefront/src/App.start.test.tsx`: the masthead keeps its room only while the store is
  on its way, so a store that cannot start gives it up. A page with no tour keeps the room it
  gives, and a page that gives none keeps none. A name the page gives is in the masthead while the
  store is on its way, and the same link holds it once the store is ready.
- `apps/storefront/e2e/start.spec.ts`, with JavaScript turned off: the strip and the brand show on
  the store's page, on `try/` and on `jasonby/`, the store's page and Jasonby's have the links to
  each other, each says what to do, and the kit's sheet takes
  out the widget page's waiting line with no style in its head. With JavaScript on, the store holds
  the waiting lines from its HTML, and none is taken out as the script takes over. The waiting
  masthead is the height of the ready one at every width at the default text size and on a phone, a
  wider phone and a tablet at twice that size, on the store's page, on Jasonby's and on one of
  Jasonby's products, and its tabs are named for the shipped catalog's roots on both.
- `apps/storefront/src/search/SearchBox.test.tsx`: the room's field is the same kind of field as
  the search box's, so every browser lays the two out alike.
- `npm run lighthouse` in CI, on a first visit: every page scores at least ninety for performance,
  shifts its layout by no more than a tenth and paints its largest content within two and a half
  seconds (`apps/storefront/src/bench/lighthouse.ts`).
