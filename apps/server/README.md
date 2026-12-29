# @shelflens/server

The API over HTTP, for local runs and for any host that cannot run a service worker.

Three paths, `/graphql`, `/events` and `/rules`, and `GET /health`. A persisted operation is a `GET`
naming one of the storefront's operations by hash, with its variables and the store version it
expects in the URL. A full query is a `POST`, refused unless `allowFullQueries` is set, which the
public demo never does. The customer group arrives in the `shelflens-customer-group` header,
standing in for the session a real store would have. Each answer says what may be cached: `public`
for its age under the version that answered it, varying on the group, and `no-store` otherwise. Each
response carries an `x-request-id` to quote. A failure is logged under it, one inside an answer
included, with the field that failed and never the words of the search. Bodies are bounded, and each
client gets a fixed number of requests per minute before a 429, counted in memory, which is the
right trade for one instance and the wrong one for a fleet.

```bash
FULL_QUERIES=true npm run api
curl localhost:8080/graphql --header 'content-type: application/json' \
  --header 'shelflens-customer-group: member' \
  --data '{ "query": "{ store { name version } }" }'
```

The store comes from the same store host the service worker runs, `createStoreHost` in
`@shelflens/api`. A batch posted to `/events` is kept, and a request that names no store version,
which is how a page asks its first question, folds the clicks collected since into ranking before it
is answered. A request mid-visit names the version it has and keeps it. `/rules` answers 404 unless
`EDIT_RULES=true` turns it on. It then reads, replaces and resets the rules in effect, as the demo's
rules editor does in the browser, kept in memory for as long as the server runs. A save keeps the
index and applies the new set, under a new store version.

`createHandler` is the request handler on its own, for a host that already has a server, and
`createServer` wraps it in `node:http`. Either takes a `host` from `@shelflens/api` and receives
events into the store that host keeps. `createLocalHost` builds the one a local run serves, with
the events in memory, and the saved rules too where `editRules` is set. `npm run api` and the
storefront's dev server both use it, so the store that answers in development is built and refreshed
as the worker's is in production. The dev server sets `editRules`, for the rules panel.

`RULES=path` loads the merchandising the server starts with from a JSON file of the shape the demo
ships in `apps/storefront/public/rules.json`: an object with the rules under `rules`, each with an
`id`. A file of another shape, or a rule with a field of the wrong shape, stops the server before it
listens, and so does a rule that names a product or an attribute the catalog does not have, since
the store is built from the catalog and the rules before the server takes a request. Without it the
server starts with no rules.

`PORT` and `PRODUCTS` set the port and the size of the generated catalog. The server listens on this
computer alone. `HOST=0.0.0.0` lets others reach it, which a container needs before its published
port leads anywhere, and the line it starts with names the address. `FULL_QUERIES=true` takes
full queries as well as the persisted operations, which are all it runs otherwise. Behind one proxy
that adds `x-forwarded-for` and sets `x-forwarded-proto`, `TRUST_PROXY=true` lets the rate limit
count the address the proxy added, the last in the list, and the server read its own scheme from the
proxy. Without it both headers are ignored, since any client can send them, so a server behind a
proxy that ends TLS needs it, or `OWN_ORIGIN`, for its own page to be its own.

Every answer says its JSON is only JSON and loads nothing, and a refusal or a failure is never kept
by a cache. A body past 16 KB is answered with a 413, and the connection closes after it.

## A page on another origin

The widget can be mounted on a page the store does not serve, and that page's requests cross an
origin. The server refuses a request from another origin unless the host names the origin, so a page
the host did not name cannot read the catalog, send events or save rules through it.

```bash
ORIGINS=https://shop.example,https://www.shop.example npm run api
```

`ORIGINS` is a list of origins, each a scheme and a host, never a wildcard. The server answers the
browser's preflight for them, with the customer group header among those the page may send, and
every answer to them varies on the origin and the customer group. By default those origins may use
the API alone. `ORIGIN_PATHS=graphql,events` opens the events path to them too, and `rules` the
rules path once `EDIT_RULES=true` turns it on, which a host should open only to a page it would let
a merchandiser use. A request that names the server's own origin is the store's own page and needs
no leave. The server takes that origin from the request, its scheme and its host, so behind a proxy
that rewrites the host, name it with `OWN_ORIGIN=https://shop.example`. A page on another origin may
read the store version and the request id from each answer, so the widget there caches as the
store's own page does. An `ORIGINS` or `OWN_ORIGIN` entry that is not an origin, an `ORIGIN_PATHS`
entry the store has not got, or `rules` among them without `EDIT_RULES=true`, stops the server
before it listens, naming the setting.

With the server running, the host page loads the widget's file from the store's own site and mounts
the box with the server's address as the API and the store's page for searches. Build the file with
`npm run storefront`, which writes `apps/storefront/dist/widget.js`, and host that copy. A script
loaded from another site runs with the page's own power, and the demo's own copy changes with every
merge.

```html
<div id="search"></div>
<script type="module">
    import { mountShelfLens } from 'https://shop.example/widget.js';
    mountShelfLens(document.getElementById('search'), {
        apiUrl: 'https://api.shop.example/graphql',
        storeUrl: 'https://shop.example/',
    });
</script>
```

The browser test in the storefront mounts the box the same way, on a page served from an origin of
its own, with this server open to that one origin. It loads the widget's file from the build under
test, which is on another origin too.

## Before you run a store on this

The server is an example. It has no sign-in and knows nobody. Before shoppers use it:

- **Take the customer group from your own session.** It comes from a header, which anyone can send.
  `resolveRequest` in `packages/api/src/http.ts` reads it to decide what a shopper sees, and
  `createHandler` in `apps/server/src/server.ts` reads it again to count requests. Change both. The
  second alone protects nothing.
- **Then change what caches may keep.** `responseHeaders` in `packages/api/src/http.ts` calls an
  answer `public` and varies it on that header. Once the group comes from a session, a shared cache
  could hand a member's prices to a guest, or a guest's to a member. Send every answer that depends
  on the group as `no-store`, or as `private` with `vary` naming what carries the session.
- **Put a sign-in in front of `/rules`** before you set `EDIT_RULES=true`. Without one, anyone who
  can reach the server can read the rules, with the products they name, and change what every
  shopper sees. `ORIGINS` tells browsers which pages may ask. It stops nothing that is not a
  browser.
- **Keep the rule preview for your own staff.** The stored `Preview` operation tries a set of rules
  without saving it. Leave it out of the `persisted` option of `createServer`, or put it behind the
  same sign-in, and leave `FULL_QUERIES` off, since a full query can ask for a preview too.
- **Expect events that no shopper made.** `/events` takes them from anyone, and they feed the
  ranking and the products a page suggests. Decide whose you count before you rely on either.
- **Know what your logs hold.** A search is in the URL of its request, and so is the tab's random id
  where related products are asked for. A proxy that logs URLs keeps both. With full queries on, the
  server's own log names a failed field as the query named it. It also holds any error your own
  storage throws, whole.
- **Say where the server listens.** It answers this computer alone. Put a proxy on the same computer
  in front of it, or set `HOST`, before a page in a shopper's browser can reach it.
- **Name your own origin and your proxy.** Without `OWN_ORIGIN` the server reads its origin from a
  header the client sends. Behind a proxy without `TRUST_PROXY=true`, every shopper shares one
  address and one limit.
