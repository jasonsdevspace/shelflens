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
first screen paints in the theme the portfolio saved.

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
  time. The explainer at `about/` is plain HTML and has no root to fill.
- The script draws over the frame rather than hydrating it, so a difference between the two shows
  as movement, which the test and the layout shift gate catch, rather than as an error in the
  browser.

## How it is tested

- `apps/storefront/src/app/shell.test.tsx`: while the store is still starting, the store's
  first render is exactly `firstScreen('/index.html')` as the browser reads it, and the page at
  `try/` is exactly `firstScreen('/try/index.html')`. The page's markup carries the line for a browser without
  JavaScript, a page with no first screen is refused, and the status line says nothing, then that
  the store is being prepared, then why it is slow.
- `apps/storefront/src/App.start.test.tsx`: the masthead keeps its room only while the store is
  on its way, so a store that cannot start gives it up, and a masthead that is not the store's own
  keeps none.
- `apps/storefront/e2e/start.spec.ts`, with JavaScript turned off: the strip and the brand
  show on the store's page and on `try/`, each says what to do, and the widget's page takes out
  its loading line from its own sheet with no style in its head. The waiting masthead is the
  height of the ready one at every width at the default text size and on a phone, a wider phone
  and a tablet at twice that size, and its tabs are named for the shipped catalog's roots.
- `apps/storefront/src/search/SearchBox.test.tsx`: the room's field is the same kind of field as
  the search box's, so every browser lays the two out alike.
- `npm run lighthouse` in CI, on a first visit: every page scores at least ninety for performance,
  shifts its layout by no more than a tenth and paints its largest content within two and a half
  seconds (`apps/storefront/src/bench/lighthouse.ts`).
