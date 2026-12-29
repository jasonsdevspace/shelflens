# @shelflens/api

The store's GraphQL API: the schema the storefront is written against, and the resolvers that
answer it over `@shelflens/search`.

- **The schema is the contract.** `schema.graphql` is written and reviewed before any resolver,
  and the types on both sides are generated from it by `npm run codegen`. A change to the schema
  that breaks the client or a resolver fails the build. The decision record on its shape is
  [number 5](../../docs/decisions/0005-the-shape-of-the-api.md).
- **The viewer comes from the request.** Prices and visibility follow the customer group in the
  `shelflens-customer-group` header. There is no argument that asks for another group's prices.
  A price says whether it is below list and a product says whether it is for members only, and
  both stay inside the viewer's own view: a guest never receives either as true.
- **One cache key.** Inside the package, `cacheKey` is the only definition of what an answer is an
  answer to: the store version, the whole viewer, and the operation with its variables. The store
  host wraps every store it serves in a cache on that key, and a test shows the leak a key without
  the viewer causes. `cacheKeyOf`, which the package exports, builds the same key from parts, with
  the operation's persisted name standing for its text, for a page with nothing from GraphQL in
  it. [Decision record 8](../../docs/decisions/0008-one-cache-key.md).
- **One shape over HTTP.** `resolveRequest` says what a request means and `responseHeaders` what
  its answer may be cached as, so the Node server and the service worker cannot disagree. A
  persisted operation is a `GET` naming one of the storefront's operations by hash, from the
  manifest `npm run codegen` writes, with its variables and the version it expects in the URL. A
  full query is a `POST`, refused unless a host takes them. An answer is cacheable only under the
  version that answered it, and the viewer is a header the cache varies on.
- **A query is read once.** The schema is built once, since it describes the store's shape and not
  one store's contents, and each query that validates is kept, by its text, the most recently used
  first, up to `KEPT_QUERIES` of at most `KEPT_QUERY_LENGTH` characters, both set in
  `src/execute.ts`. A store built again for a saved rule or a visit's clicks answers the page's
  operations without parsing or validating them again. A query that fails is never kept, and one
  kept under a set of limits is checked again under any other. A host that takes full queries can
  see the page's operations pushed out by enough different ones, and reads them again when they
  return.
- **One store host.** `createStoreHost` builds the store from a catalog, the shipped rules, the
  rules a merchandiser saved and the clicks collected so far, and builds it again as a new version
  when a visit begins after new clicks or a set of rules is saved. One change happens at a time,
  and a build over the same catalog keeps its index. The service worker, the Node server and the
  dev server all serve the store it holds, so none of them can rank differently.
  [Decision record 15](../../docs/decisions/0015-one-store-host-for-every-transport.md).
- **Requests have limits.** Depth and width are checked at validation. A client's own mistake
  comes back with a message and a code. A resolver's failure comes back as one fixed message
  with a path, never the reason. `failuresIn` gives a host the reasons, to log.
- **Nothing from Node.** The schema is inlined into a generated module, lint refuses a Node import,
  and a test bundles the package for a browser under a size budget, because the demo runs it in a
  service worker. The worker's build leaves the schema's descriptions out, and this package keeps
  them. [Decision record 6](../../docs/decisions/0006-the-api-runs-in-the-browser.md) explains why.

```ts
import { createStoreHost, GROUP_HEADER, viewerFromHeader } from '@shelflens/api';

const host = createStoreHost({ source: () => Promise.resolve({ catalog, rules: [] }) });
const { api } = await host.current();
const response = await api.run(
    { query: '{ search(input: { phrase: "boot" }) { total } }' },
    viewerFromHeader(request.headers.get(GROUP_HEADER)),
    // When the request arrived, which a rule with a window reads.
    new Date()
);
```

`apps/server` puts this behind HTTP, and `apps/storefront` puts it in a service worker.
