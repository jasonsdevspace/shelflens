# 6. The API runs in the browser, and in Node when asked

**Status:** accepted

## Context

The demo deploys to GitHub Pages, which serves files and runs nothing. A search API that needed
a server would mean paying for one, keeping it up, and a demo that stops working the day it is
not. The project decided at the start to run as much as possible in the browser, and to weigh a
server only if a feature needed one.

The question was whether a GraphQL API could run in a service worker well enough to be the real
thing rather than a mock. A worker has no Node, no file system and a download budget.

## Options

**A. A hosted server.** Node, a container, a platform. The API would be exactly what a storefront
talks to in production. The demo would depend on it being up.

**B. The API in a service worker.** The same resolvers over the same engine, answering `fetch`
requests for `graphql`, `events` and `rules` under the site's path from inside the page. The
storefront makes real network requests and gets real responses, so every network behavior stays
real: stale responses, debounce, caching by key. Only the hop to a server is missing.

**C. Call the engine directly from the storefront.** No GraphQL at all in the demo. Fastest to
build, and the schema, the contract the whole storefront is written against, would never be
exercised.

## Decision

Option B, with option A available at any time.

- **The API package has nothing from Node in it.** The schema is generated into a TypeScript
  module beside the types, so building it reads no file, and a lint rule refuses a Node import
  anywhere in the package. A test bundles the API for a browser and fails if anything Node-only
  has crept in.
- **It is small enough to download.** The GraphQL reference library's execution core is 43 KB
  compressed, and the engine, the store search and the catalog together are 11 KB. The test keeps
  the whole API under 90 KB compressed. That is more than the worker's own limit, since the test
  bundles the schema with its descriptions.
- **The worker ships minified, without the schema's descriptions.** It is an ordinary build with one
  entry and one file, as the widget's is, since a library build leaves the blank space in an ES
  file. The descriptions tell a developer what each field is for, through a query the demo refuses,
  so the worker's build leaves them out and a visitor does not download them. The API package keeps
  them, and the Node server, which can be started to take full queries, answers with them. What
  this gives up is a small build step to keep, `apps/storefront/src/dev/worker-schema.ts`, and a
  worker that is hard to read without its source map.
- **The Node server is a thin wrapper.** `@shelflens/server` puts the same API behind `/graphql`,
  with a customer-group header, a body limit, a rate limit and a request id. It exists for local
  runs, for tests that want a real socket, and for a widget on another origin. Nothing in the API
  knows which one it is running under. It serves the store from the same store host the worker does
  ([decision 15](0015-one-store-host-for-every-transport.md)), so it folds in clicks and takes
  saved rules as the worker does.
- **The viewer comes from the request in both.** The server and the worker read the same
  header. The API only ever sees a viewer it was handed.

**Amended when a page could outlast its worker.** A page reloads once as a new build of the worker
takes over, so the two are one build. On the first visit after a release the page came from the
network and is that build already, and the reload lost what the visitor had typed and a file they
had just chosen. So the page now stays where all of these hold, and reloads as before otherwise:

- The server's page names the script this one is running. The page asks past the browser's cache and
  without the search in its address.
- The new worker's store has the version the page's results came from, where it shows any, so what
  is on the screen is still what the store holds. The version covers the products, the rules and the
  clicks, so a product opened from the results since the visit began can be enough for a reload. The
  worker gives its version in its answer to the visit, which the page announces as soon as it is
  taken over, so a rule saved while the worker was installing counts.
- No request for something to show has failed since the page opened, since a reload clears that. A
  change that failed, such as a rule that was not saved, keeps its own way to try again.

A page that cannot tell reloads. It gives the server two seconds to answer and the worker three,
both at once. An older page reloads as soon as the server answers, so it is used for two seconds at
the most. A build number shared by the page and the worker was set aside. Taken from the commit, it
would have every visitor download the worker and the products again at each release. The two pages
with the embedded search still reload, since the search box there is a file the page's own script
does not name.

A search that an old worker refuses still says it failed until the page reloads, about four seconds
later on a slow phone. It takes a release that changed a stored search, which few have, and typed
words are lost with that reload. Showing it as loading would take a wait with its own limit and a
rule for each way a worker can refuse.

## Consequences

- The demo's index is built in the worker from the shipped catalog on first load, which is why the
  catalog has a size budget and the index has a benchmark. The cold first visit is measured in
  `docs/benchmarks/cold-visit.md`: on the demo catalog the worker spends about 39 ms downloading the
  catalog and the rules and 60 ms building the store, served locally.
- A worker is one JavaScript thread. The engine's wide queries cost about a thirtieth of a second at
  the median on a hundred thousand products and well under a millisecond's worth on the demo's two
  thousand, so the page stays responsive, but a far larger catalog would need the index built off
  the main path and persisted.
- The worker carries GraphQL so the page need not, and it has a size budget of its own, held by
  `npm run budget` beside the pages'. It reads each of the page's operations once: the schema is
  built once and every query that validates is kept, so a store built again for a visit's clicks
  answers without parsing or validating again. On the demo's catalog that takes a fresh search from
  about half a millisecond to a fifth.
- Rate limiting in a worker protects nothing, since the client is the server. It is implemented
  in the Node server where it means something, and the worker does not pretend.
- Persisted operations work the same way on every host: each accepts one of the storefront's
  operations by the hash of its text and refuses full query text unless the host sets
  `allowFullQueries`, which the demo never does. So nothing a browser can send runs a query the
  storefront did not ship. Record 8 describes the caches built on that.
- A host page for the widget under the worker's scope registers the worker as the store's page
  does, and the widget never does: it is handed the API's address and knows nothing about which
  host answers. A page on another origin is answered by the Node server, which the host runs with
  that origin named and nothing else allowed. Record 12 has the widget.
- The same worker, registered again under `try/` with `?store=try`, serves a visitor's own catalog.
  It builds its store from a catalog the page hands it on a `catalog` path rather than from the
  shipped file, and keeps its answers, events and rules under names of its own, since caches and
  databases are named for the whole site and a scope does not keep them apart. The demo's worker and
  its names are unchanged, and a page counts itself ready only once the worker controlling it is the
  one it registered, so a page under `try/` never asks the demo's worker for a catalog it does not
  have.

## How it is tested

- The browser bundle test, with its size budget.
- The server tests, over a real socket: the group header, the body limit, the rate limit and the
  request id.
- The worker's schema is compared with the API's own and differs only in the descriptions. The
  bundle test and `npm run budget` refuse a worker that holds a line of them, and the Node server is
  asked for a description and answers with it.
- The worker itself is tested where it lives, in the storefront, and the browser suite runs the
  production build with the worker answering. It also takes a page over with a new worker, and holds
  which pages stay, with what was typed or chosen in them, and which reload.
