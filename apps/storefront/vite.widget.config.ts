import { browserFloor } from '@jasonsdevspace/design-kit/vite';
import react from '@vitejs/plugin-react';
import { defaultClientConditions, defineConfig } from 'vite';

import { SOURCE_CONDITION } from '../../source-condition.js';
import { widgetSheets } from './src/dev/widget-sheets.js';

/**
 * The widget as one file, beside the page, for a host page to load.
 *
 * An ordinary build with one entry and no chunks, rather than library
 * mode, which leaves whitespace in an ES file: a host loads this file
 * into a browser as it is, so it is minified like the page. It writes into
 * the page's output directory after the page and the worker have been
 * built, so it must not empty it.
 */
export default defineConfig({
    // Each workspace package's source, by the condition its exports name.
    resolve: { conditions: [SOURCE_CONDITION, ...defaultClientConditions] },
    plugins: [widgetSheets(), react()],
    build: {
        outDir: 'dist',
        emptyOutDir: false,
        sourcemap: true,
        // The design kit's browser floor for the sheets the widget inlines, so the minifier leaves
        // each light-dark() as it is written. A wider target rewrites it into switches set on the
        // page's root, which a rule inside the widget's shadow root never sees, so the widget
        // would draw no color. The script keeps Vite's default target, which the floor is within.
        cssTarget: browserFloor(),
        rolldownOptions: {
            input: 'src/widget/index.tsx',
            preserveEntrySignatures: 'exports-only',
            output: {
                format: 'es',
                entryFileNames: 'widget.js',
                codeSplitting: false,
            },
        },
    },
});
