/**
 * The page's download budget. `npm run budget` holds this and the budgets below over the files the
 * build ships. The bundle test, which most of the histories below quote, measured another bundler's
 * output, and held the same limits until it was found to force raises the shipped files did not
 * need.
 *
 * The popover is the first thing a shopper waits for, so the page that
 * carries it has a size budget the build enforces. React is most of it.
 * Measured at 72 KB compressed when the budget was set, and the page must
 * hold nothing from GraphQL: the operations are generated as names, the
 * hash of each one's text, so no parser, printer or query text is needed in
 * the browser. Raised from 100 KB to 104 KB for the visit counter, which adds
 * about 2 KB, when the bundle test measured the page at 99 KB without it.
 * Raised to 105 KB for design kit 0.9.7, whose button, fields, callout and
 * chrome grew from 0.7.0 with no new piece in the page: the bundle test
 * measured the page at 105,943 bytes before and 106,786 after, and the build
 * at 101.8 KB before and 102.4 KB after. Raised to 106 KB for design kit
 * 0.9.10, whose live callout holds its words back 100 ms after it mounts so a
 * screen reader hears them: the bundle test measured the page at 107,083
 * bytes on 0.9.8 and 107,405 on 0.9.10, 115 bytes under the old limit.
 * Raised to 111 KB when the store's own status lines and moves of focus gave
 * way to the design kit's StatusProvider and useStatus, its focus hooks and
 * its arrival: the bundle test measured the page at 107,464 bytes before,
 * with the kit's empty state and loading line already in, and 113,597 after.
 * Raised to 113 KB when the store's own filter drawer gave way to the design
 * kit's side dialog, opened with attachDialog: the bundle test measured the
 * page at 113,597 bytes before and 114,616 after, and the build at 108.7 KB
 * before and 109.7 KB after. Raised to 114 KB when the results and the
 * filter drawer took the design kit's kept focus, with the drawer's own
 * request for focus as it is taken away, and the facets were held to the
 * search the shown answer is for: the bundle test measured the page at
 * 115,663 bytes before and 115,754 after, and the build at 110.8 KB before
 * and 110.9 KB after. Raised to 115 KB for design kit 0.9.14, whose kept
 * focus moves focus on from a part taken away whole, which let the drawer
 * drop its own request for focus as it goes: the bundle test measured the
 * page at 116,210 bytes before and 116,837 after, and the build at
 * 111.4 KB before and 111.9 KB after. Raised to 116 KB when the search box
 * took a part, which lets a page draw a suggestion's content: the bundle
 * test measured the page at 117,750 bytes before and 117,796 after, and the
 * build at 113.2 KB before and after. Raised to 117 KB when the store took a
 * bar that links the demo's designs, whose links follow the visitor's search
 * and take along who they shop as: the bundle test measured the page at
 * 118,734 bytes before and 118,936 after, and the build at 114.0 KB before
 * and 114.1 KB after. Raised to 120 KB when the footer took design-kit's
 * theme switch, with design-kit 0.9.22: the bundle test measured the page at
 * 119,767 bytes before and 122,033 after, and the build at 115.4 KB before
 * and 117.1 KB after.
 */
export const BUDGET_BYTES = 120 * 1024;

/**
 * The widget's budget. It carries the box, the client, a React of its own
 * and design-kit's sheets, without the rules for classes it never writes.
 * When the budget was set it held no sheets of the kit's, React was nine
 * tenths of it, and it measured 76 KB compressed, by this build and by the
 * shipped file alike. Raised from 85 KB to 95 KB when the widget loaded the
 * design kit's three sheets into its shadow root in place of its own copies
 * of the kit's tokens and rules: the bundle test, which now minifies each
 * inlined sheet with esbuild, measured the widget at 79,997 bytes before
 * and 96,784 after, and the build, which minifies with Lightning CSS, at
 * 76.3 KB before and 93.0 KB after. Lowered to 84 KB when the build began
 * to leave out the design-kit rules for classes the widget never writes:
 * the bundle test measured the widget at 97,277 bytes before and 84,229
 * after, and the build at 93.4 KB before and 80.6 KB after.
 */
export const WIDGET_BUDGET_BYTES = 84 * 1024;

/**
 * The page for a visitor's own catalog: the store's page, with the file
 * chooser and the handing over of a catalog beside it. The part that reads a
 * file was in it until it began to load on its own, so the measurements before
 * that hold both. Measured at 99 KB compressed when the budget was set. Raised
 * from 115 KB to 116 KB for design kit 0.9.10, whose live callout holds its
 * words back 100 ms after it mounts so a screen reader hears them: the bundle
 * test measured the page at 117,622 bytes on 0.9.8 and 117,967 on 0.9.10.
 * Raised to 122 KB when the store's own status lines and moves of focus gave
 * way to the design kit's StatusProvider and useStatus, its focus hooks and
 * its arrival, landing after the kit's empty state and loading line: the
 * bundle test measured the page at 117,967 bytes before both, 118,034 with
 * the empty state and loading line, and 124,088 with the hooks as well.
 * Raised to 124 KB when the store's own filter drawer gave way to the design
 * kit's side dialog, opened with attachDialog: the bundle test measured the
 * page at 124,088 bytes before and 125,170 after, and the build at 119.3 KB
 * before and 120.2 KB after. Raised to 125 KB for design kit 0.9.14, whose
 * kept focus moves focus on from a part taken away whole: the bundle test
 * measured the page at 126,856 bytes before and 127,462 after, and the
 * build at 122.0 KB before and 122.5 KB after. Lowered to 121 KB when the
 * part that reads a file began to load on its own, with a budget below: the
 * build measured the page at 124.9 KB before and 119.3 KB after.
 */
export const TRY_BUDGET_BYTES = 121 * 1024;

/**
 * The part of that page that reads a visitor's file and shows what is in it, which the page asks
 * for as it starts and a visitor whose products are kept does not wait for. Measured at 7.4 KB
 * when the budget was set. The two budgets together allow 4.5 KB more than the one did while the
 * page held both.
 */
export const READER_BUDGET_BYTES = 8.5 * 1024;

/**
 * Jasonby's page at jasonby/: the store's page in another brand's look, without the tour, and with
 * a logo, a line that says the brand is made up, its own arrangement, its own cards and its own
 * drawing of a suggested product. When the budget was set, before the last three, the bundle test
 * measured the page at 113,862 bytes and the build at 109.0 KB. Raised to 115 KB when Jasonby took
 * a button for each kind of filter, each over a panel of its own: the bundle test measured the page
 * at 116,304 bytes before and 117,510 after, and the build at 111.3 KB before and 112.7 KB after.
 * Raised to 117 KB when the footer took design-kit's theme switch, with design-kit 0.9.22: the
 * bundle test measured the page at 117,405 bytes before and 119,695 after, and the build at
 * 113.2 KB before and 114.8 KB after.
 */
export const JASONBY_BUDGET_BYTES = 117 * 1024;

/**
 * The face of Jasonby's headings, which its page alone downloads. A font file is compressed as it
 * is, so this counts its own bytes. Measured at 9,416 bytes when the budget was set. The rest is
 * room for a few more characters.
 */
export const JASONBY_FONT_BUDGET_BYTES = 12 * 1024;

/**
 * The service worker, which a visit downloads once and keeps. It carries
 * the engine, the API with its schema and its persisted operations, and
 * GraphQL itself, which is the most of it and the reason the pages carry
 * none. Measured at 74 KB compressed when the budget was set. Lowered from
 * 85 KB to 74 KB when its build began to minify it and to leave out the
 * schema's descriptions: the bundle test, which minified it already, measured
 * the worker at 76,954 bytes before and 72,947 after, and the build at
 * 81.9 KB before and 68.4 KB after.
 */
export const WORKER_BUDGET_BYTES = 74 * 1024;

/**
 * The demo's catalog, which the store's first visit downloads and indexes in
 * the browser, in its packed form. Measured at 83 KB compressed when the budget was set. Lowered
 * from 400 KB when the catalog began to ship packed, which took it from 332 KB.
 */
export const CATALOG_BUDGET_BYTES = 96 * 1024;

/**
 * A sentence only the golden queries hold, which the tests read and nothing
 * shipped should. The budget check and the bundle test refuse any file with
 * it, and a test holds it to the golden queries' own text, so rewording them
 * cannot leave the check looking for nothing.
 */
export const FIXTURE_PROBE = 'a two-word product name outranks products matching one word';

/**
 * A line of one of the schema's descriptions, which the worker's build leaves out and nothing else
 * shipped should hold. The budget check refuses any file with it, the bundle test refuses a worker
 * with it, and a test holds it to the schema's own text, as the golden queries' sentence is held to
 * theirs.
 */
export const SCHEMA_PROBE = 'An empty phrase browses, which is how a category page works.';
