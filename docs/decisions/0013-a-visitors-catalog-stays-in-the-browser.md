# 13. A visitor's catalog stays in the browser, in a store of its own

**Status:** accepted

## Context

The engine takes any documents, but the demo only ever searches the catalog the project generates,
so the package's reach has to be taken on trust. A page at `try/` lets a visitor load a file of
their own products and search it in the same storefront. Three things constrain it. The demo at the
site's root has to keep working exactly as it does, its worker, caches, rules and deep links
included, whatever a visitor loads. Nothing a visitor loads may leave their browser, since there is
no server and the page says there is none. And the storefront, its schema and its persisted
operations are built for one shape of product.

## Options

**Where the visitor's store runs.** One worker that switches between the demo's catalog and the
visitor's. Or the same worker script registered a second time, under the scope `try/`, serving
only the visitor's.

**What a visitor's file becomes.** Products of the shape the store already has, with each
column mapped onto a part of a product. Or a generic schema, where any column can be a field and
the storefront renders whatever it is given.

**Where the file is read.** In the worker, which receives the raw file. Or in the page, which
reads, maps and checks it, and hands the worker a catalog.

## Decision

A second registration, products of the existing shape, and the file read in the page.

**A store of its own.** One worker that switched catalogs would break the demo the moment a
visitor loaded a file: the tour names the demo's products, a deep link to one would find
nothing, and a tab on the demo and a tab on `try/` would fight over one store. The same script
registered under `try/` with `?store=try` is a second worker the browser keeps apart, since it
gives each page the registration with the longest matching scope. Caches and databases are named
for the whole site, not for a scope, so the visitor's worker keeps its answers, events, rules
and catalog under names of its own. The demo keeps the names it always had.

**The shape the store already has.** A generic schema would mean new generated types, new
persisted operations and every component rewritten, for a page whose point is that the same
storefront serves the visitor's products. Mapping onto the existing product shape can be undone
by deleting the page, and the parts no column feeds get stated defaults: "Unbranded", one
category, the guest price for members, in stock, and both customer groups. The store says
whether a member pays less for anything, by the same rule as a product's member price, and
whether any product is for members only. When neither holds, the page hides the group switch
rather than show one that changes nothing.

**Read in the page, kept by the worker.** The page needs the rows anyway, to say what it found
and which column feeds what, so it reads the file, guesses the mapping from the headers and the
values, and builds the catalog. It sends the catalog to the worker on a `catalog` path, and the
worker checks it with the API's `parseCatalogFile`, as a server checks a request, before keeping
the only copy in IndexedDB and building a store from it. The check and the cap on a catalog's
size are the API's, beside its check of a rules file, so the worker takes nothing from the page's
own folder. The worker sets the catalog's version from its content, so a second
file can never be answered from what the first one left in a cache, and the same file loaded
again keeps its answers.

**Amended when the part that reads a file began to load on its own.** The page asks for it as it
starts, apart from its own script. A first visit's file chooser waits for it, and a visitor whose
products are kept does not. It was split off to make room in the page, not to make the page faster:

- The page went from 124.9 KB to 119.3 KB compressed, and the part is 7.4 KB. A whole visit
  downloads about 1.8 KB more, in one more request.
- Where the part does not load, a first visit says the store could not start. A visitor with
  products goes on searching them. If they press "Choose another file", the page says to reload it
  before they pick one. The part is not asked for a second time, since browsers differ on whether a
  script that failed is fetched again.
- Loading the store's own part on demand would have saved the page more. It was left alone, since it
  added about 1.9 KB to the store and to the store as another brand, and put both past their
  budgets.

## Consequences

- The cap on a visitor's catalog is ten thousand products, the largest size the
  [catalog size benchmark](../benchmarks/catalog-size.md) found to answer within the popover's
  budget and start its store within two seconds on a phone. A file past it is refused with its
  count, and a file far past it is refused before it is read.
- No dependency reads the CSV. A spreadsheet's grammar is small, the page has a budget, and a
  hand reader covers quoted separators and line breaks, doubled quotes, a byte order mark,
  uneven rows and a semicolon or tab separator.
- A product's ID has up to 128 characters, the most an event may name, and a row with a longer one
  is left out and named. A catalog saved before there was a limit still opens and searches. What is
  clicked or viewed of a product in it with a longer ID is not counted until its ID is shortened.
- A price reads only when its cell is one, by the decimal mark its column uses, and a row that
  cannot be a product is left out and named by its place in the file. A guess can be wrong, and
  the page shows it before the visitor searches.
- The request that hands the worker a catalog tells the browser never to take it to the network, so
  "Nothing is uploaded" holds however the page and its worker start. With no worker to answer, the
  browser refuses the request, and the page says the store could not be reached.
- Every change to the visitor's store runs one at a time, and a catalog the store cannot be
  built from is not kept. Loading a new catalog forgets the last one's saved rules and clicks,
  since they name its products. A file with no id column numbers its products by their place,
  so a kept rule would pin whatever row moved into that place. The worker refuses a new file or
  a removal that would discard a visitor's saved rules unless the request says the visitor
  agreed, deciding in the same turn as the change, so a rule saved in another tab a moment
  before is never lost unasked. The same file loaded again names the same products, so its
  rules and clicks are kept and nothing is asked. The page asks then, and a visitor who keeps
  them is taken back to the products and the search they left.
- Pressed while the products are being searched, "Choose another file" adds a plain step to the
  browser's history, at the page's own address, and Back from there does what "Back to your
  products" does. The step carries no mark and has no address of its own, since either would need
  rules for reloads, removals and changes under way. That has costs. Forward opens the store's first
  page rather than the chooser. Focus is not placed after the browser's Back to a search, so a
  keyboard starts at the top of the page. After "Back to your products" the same search is in the
  history twice, so the next Back shows it once more. After a new file is loaded, the next Back
  shows the last search, or the product that was open, over the new products. Back pressed while a
  file is being handed to the store changes nothing on the page. Where a Back does not end on the
  products, since the store did not take that file, the products could not be read or another file
  was chosen meanwhile, the next Back goes past the last search, and out of the page where there is
  no earlier one. "Back to your products" still returns to it.
- Every tab of the site shares the one worker, so another tab can remove or replace the products
  a tab is searching. A tab coming back into view reads what is loaded, and says the products
  were removed in another tab, or searches the ones loaded there and says so, rather than
  failing to search.
- The rules editor works on a visitor's store as it does on the demo's. The store over a
  visitor's catalog ships no rules, so discarding them leaves none. A save builds a new store
  over the index already built, which at the cap takes a few milliseconds on a laptop rather
  than a cold build's third of a second
  ([decision 15](0015-one-store-host-for-every-transport.md)). Loading a new catalog still builds
  everything, at the cost the [catalog size benchmark](../benchmarks/catalog-size.md) records.
- The widget over a visitor's catalog runs on a made-up store's page at `try/widget/`, embedded
  as a store would embed it and showing the snippet a store adds. The visitor's worker answers
  only the pages it controls, those under `try/`, and it keeps the catalog in this site's
  storage. Another site cannot reach that storage, and an iframe of `try/` on another site is
  given storage of its own, which starts empty. So the widget over a visitor's catalog cannot run
  on another site without sending the file there, which this record rules out. A store embedding
  the package on its own site points the same snippet at its own API, over its own catalog, as
  record 12 says. With nothing loaded, the page says so and links to "Choose a file".
- A visitor's store keeps its own list of recent searches, so a phrase searched on the demo is
  never offered over a visitor's products, or the other way round.
- The page for a visitor's catalog runs only on the built site, where its worker does. The dev
  server answers the demo's API and nothing else.

## How it is tested

- The readers, the guessed mapping and the conversion, each case a test, and a store built from
  the sample file that answers a search, a filter count and a member price.
- The worker's catalog path: nothing to search before a load, a load answered from, a second
  catalog with nothing of the first served, a refused catalog leaving the last in place, and a
  load and a removal arriving together.
- In a real browser, the sample loaded as a visitor would, then a suggestion, a filter, a sort,
  a second page, explain mode and a product, with every request on the page's own origin and
  the file's contents reaching only this page's worker, and the demo beside it unchanged.
- In a real browser, a made-up file the demo does not have: a product pinned and shown pinned
  in explain mode, saved, kept across a reload and absent from the demo, the question when a
  new file would replace them, kept and then answered yes, and the rules gone once it is loaded.
  Discarding gives back the engine's order.
- In a real browser on a desktop and a phone, the made-up store's page under `try/widget/` over a
  made-up file: a suggestion only that file has, the list over the page's banner and out of its
  clipping box, every request on the page's own origin and every search sent to the visitor's
  store under `try/`, Enter and a pick landing on the visitor's store, and the notice with
  nothing loaded.
- In a real browser, the part that reads a file held back and refused. A first visit is offered a
  file only once the page can read one, or is told the store could not start. Kept products are
  searched without it, and choosing another file says to reload.
