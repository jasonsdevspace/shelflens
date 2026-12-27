import { defaultClientConditions, defineConfig } from 'vite';

import { SOURCE_CONDITION } from '../../source-condition.js';
import { workerSchema } from './src/dev/worker-schema.js';

/**
 * The service worker as one file, beside the page it serves.
 *
 * An ordinary build with one entry and no chunks, since the worker cannot
 * load any of its own, rather than library mode, which leaves whitespace in
 * an ES file: the browser installs this file as it is, so it is minified
 * like the page. It writes into the page's output directory after the page
 * has been built, so it must not empty it.
 */
export default defineConfig({
    // Each workspace package's source, by the condition its exports name.
    resolve: { conditions: [SOURCE_CONDITION, ...defaultClientConditions] },
    plugins: [workerSchema()],
    build: {
        outDir: 'dist',
        emptyOutDir: false,
        sourcemap: true,
        rolldownOptions: {
            input: 'src/worker/sw.ts',
            output: {
                format: 'es',
                entryFileNames: 'sw.js',
                codeSplitting: false,
            },
        },
    },
});
