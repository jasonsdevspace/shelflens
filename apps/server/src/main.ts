import { STORE_ROUTES } from '@shelflens/api';
import { generateCatalog } from '@shelflens/catalog';

import { createLocalHost, readRulesFile } from './local.js';
import { createServer, type OriginPath, type OriginsSupport } from './server.js';

/**
 * Runs the API locally over the default catalog.
 *
 *   FULL_QUERIES=true npm run api
 *   curl localhost:8080/graphql --header 'content-type: application/json' \
 *     --data '{ "query": "{ store { name version } }" }'
 *
 * `FULL_QUERIES=true` takes full queries as well as the persisted operations,
 * which are all the server runs otherwise, as the public demo runs.
 * `RULES=path` loads merchandising rules from a JSON file, validated here, and
 * `EDIT_RULES=true` lets anyone who can reach the server change them.
 * `HOST=0.0.0.0` lets other computers reach it. Without it only this one can.
 * `ORIGINS=https://a.example,https://b.example` lets pages on those origins
 * use the API, as the widget does on a page the store does not serve, and
 * `ORIGIN_PATHS=graphql,events` says which paths they may use. `OWN_ORIGIN`
 * names the store's own page when a proxy in front rewrites the host.
 */
const port = Number(process.env['PORT'] ?? 8080);
const named = process.env['HOST'] ?? '';
// Node takes an empty address for every address, so one set to nothing counts as not set.
const hostname = named === '' ? '127.0.0.1' : named;
const editRules = process.env['EDIT_RULES'] === 'true';
const products = Number(process.env['PRODUCTS'] ?? 2000);
const rules = process.env['RULES'] === undefined ? [] : readRulesFile(process.env['RULES']);
const listed = (name: string): readonly string[] =>
    (process.env[name] ?? '')
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0);
const isOriginPath = (path: string): path is OriginPath =>
    STORE_ROUTES.some((route) => route === path);
/** An origin as a browser sends it: scheme and host, no path, no trailing slash, lowercase. */
const asOrigin =
    (setting: string) =>
    (entry: string): string => {
        const origin = URL.canParse(entry) ? new URL(entry).origin : 'null';
        if (origin === 'null')
            throw new Error(`${setting} holds something that is not an origin: ${entry}`);
        return origin;
    };
const allowedOrigins = listed('ORIGINS').map(asOrigin('ORIGINS'));
const originPaths = listed('ORIGIN_PATHS').map((path) => {
    if (!isOriginPath(path))
        throw new Error(`ORIGIN_PATHS holds a path the store has not got: ${path}`);
    return path;
});
if (originPaths.includes('rules') && !editRules)
    throw new Error('ORIGIN_PATHS holds rules, which EDIT_RULES=true turns on');
const own =
    process.env['OWN_ORIGIN'] === undefined
        ? undefined
        : asOrigin('OWN_ORIGIN')(process.env['OWN_ORIGIN']);
const origins: OriginsSupport | undefined =
    allowedOrigins.length > 0 || own !== undefined
        ? {
              allowed: allowedOrigins,
              ...(originPaths.length > 0 && { paths: originPaths }),
              ...(own !== undefined && { own }),
          }
        : undefined;

const host = createLocalHost({ catalog: generateCatalog({ products }), rules, editRules });
const server = createServer({
    host,
    allowFullQueries: process.env['FULL_QUERIES'] === 'true',
    // Only behind a proxy that sets the forwarded headers, which a client could otherwise forge.
    trustProxy: process.env['TRUST_PROXY'] === 'true',
    ...(origins && { origins }),
});

// The store is built before the port is taken, so a rules file the catalog cannot
// satisfy stops the server here rather than failing every request after it.
const { api } = await host.current();
server.listen(port, hostname, () => {
    // Where it listens as Node says it, so a server others can reach says so.
    const at = server.address();
    const where =
        at === null || typeof at === 'string'
            ? at
            : `${at.family === 'IPv6' ? `[${at.address}]` : at.address}:${at.port}`;
    console.log(
        `listening on ${where}, ${products} products, ${rules.length} rules, store ${api.version}` +
            (allowedOrigins.length > 0 ? `, open to ${allowedOrigins.join(' ')}` : '')
    );
});

const shutdown = () => {
    server.close(() => process.exit(0));
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
