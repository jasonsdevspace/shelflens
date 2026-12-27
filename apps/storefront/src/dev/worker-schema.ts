import { parse, print, stripIgnoredCharacters, visit } from 'graphql';
import type { Plugin } from 'vite';

import { SCHEMA_SOURCE } from '../../../../packages/api/src/generated/schema-source.js';

/*
 * The service worker carries the API's schema, and the schema's descriptions are for a developer
 * reading it through a query, which the demo refuses. This leaves them out of the worker. The API
 * package keeps its schema whole, so the Node server still answers with them. The worker's build
 * and the test of its size both cut the schema here.
 */

/** The module the API reads its schema from, by its path in the repository. */
export const SCHEMA_MODULE = /\/packages\/api\/src\/generated\/schema-source\.ts$/;

/**
 * A schema without its descriptions or the space between its words. The descriptions are found in
 * the parsed schema and never by a search of its text, since a field can be named description too.
 */
export const withoutDescriptions = (schema: string): string =>
    stripIgnoredCharacters(
        print(
            visit(parse(schema), {
                StringValue: (_node, key) => (key === 'description' ? null : undefined),
            })
        )
    );

/**
 * Cuts the schema of one build. `finish` fails a build that never asked for the schema's module,
 * which would otherwise ship the descriptions.
 */
export const schemaCutter = () => {
    let asked = false;
    return {
        /** The code that takes the schema module's place. */
        module: (): string => {
            asked = true;
            return `export const SCHEMA_SOURCE = ${JSON.stringify(withoutDescriptions(SCHEMA_SOURCE))};\n`;
        },
        finish: () => {
            if (!asked) {
                throw new Error(
                    'The descriptions were not left out of the worker’s schema, since its module was not found by its path.'
                );
            }
        },
    };
};

/** Vite's plugin for the worker's build: the API's schema without its descriptions. */
export const workerSchema = (): Plugin => {
    const cutter = schemaCutter();
    return {
        name: 'worker-schema',
        enforce: 'pre',
        load: {
            filter: { id: SCHEMA_MODULE },
            handler: () => ({ code: cutter.module(), map: null }),
        },
        buildEnd(error) {
            if (!error) cutter.finish();
        },
    };
};
