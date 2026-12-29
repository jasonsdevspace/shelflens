# Accessibility

The ShelfLens demo at [jasonsdevspace.com/shelflens](https://jasonsdevspace.com/shelflens/) is built
to meet the Web Content Accessibility Guidelines, WCAG 2.2, at level AA, in the light theme and the
dark one alike. That takes in the store, the store as another brand, the page on how it works, the
guide to a design of your own, the not-found page, the page that searches a visitor's own products,
and the search box on another site's page.

## How it is checked

Each of these runs in CI on every pull request, and a finding fails the pull request.

- **Automated audits.** axe audits every page in both themes, on a desktop and a phone, with the
  page for a visitor's own products both empty and with a file loaded. It audits every page again
  at 320 pixels wide with text at twice its size, and again partway through the browser tests that
  walk the store, the tour, the rules editor, the drawers and the panels of the second brand's
  filters.
- **Contrast.** Every pairing of the store's palette, and of the second brand's, is measured in both
  themes: text at 4.5 to 1 on every ground and tint it sits on, and the edge of a control, the focus
  ring and the stars of a rating at 3 to 1. The second brand's dark header is a ground of its own,
  checked in the browser in both themes, and so are the words of its Top rated label, by axe. The
  bar that links the demo's designs has one set of colors over every design, held to the same
  ratios. In the browser, every control that is not unavailable stands out from what is behind it by
  3 to 1, through its edge or its fill. That holds on every page, in both themes, on a desktop and a
  phone.
- **Keyboard and focus.** Tab reaches every control on every page and comes back around, and each
  control draws the same focus ring, in the accent color or the one a brand sets for it. The first
  stop on each page is "Skip to content", and a product opened by its address starts past it. The
  suggestion list is a combobox, worked with the arrow keys and Escape. Opening a product moves
  focus to its name, going back returns focus to the card it was opened from, and Escape closes the
  filters drawer, which a phone has, a wide screen has while the Rules editor is open, and the
  second brand's page has at every width. On a wide screen that page also has a button for each kind
  of filter, over a panel of its choices. A choice keeps focus and the panel open while the results
  change, and a category closes it and goes back to its button, as Escape and Done do. "Skip to
  results" leads past the row. Where a failed request takes the place of the results, "Try again"
  takes focus unless it is somewhere else on the page, such as in the search box.
- **Announcements.** Each page says what changed on design-kit's status line, which is in the
  page from its first screen. The results' count is said once the visitor pauses, so stepping
  through a filter's options with the arrow keys does not bury the one they stop on. The
  filters and the rules drawers each say it on a line of their own while they are open, since the
  page behind them, its line included, is out of a screen reader's reach.
- **Targets.** On a phone, every select is at least 44 pixels tall, with text at 16 pixels so a tap
  does not zoom. At 320 pixels wide with text at twice its size, every control of the top bar and
  the tour can be tapped with nothing over it, and the page is never zoomed out.
- **Reflow.** No page scrolls sideways and no text is cut off at 320, 360, 375, 390, 412, 768 or
  1280 pixels wide. That holds with text at the browser's size and at one and a quarter, one and a
  half and twice that size. The store, the store as another brand, the page on how it works, the
  guide to a design of your own and the page for a visitor's own products are also checked before
  their script runs. Only a block of code, a table in the guide and a product's table of sizes and
  colors may scroll sideways, each in a frame of its own the keyboard can reach.
- **Text spacing.** The filters column fits every filter with the letter, word and line spacing WCAG
  asks a page to allow.
- **Screenshots.** The results toolbar, a product's heading and its table, a card with "Explain
  ranking" on and a card with focus, the second brand's masthead, results heading with its line,
  controls, first card, suggestions and a product's colors with its name and facts, the store's
  suggestions, the search box on another site's page and the filters drawer are compared with
  screenshots in both themes, so a change to a focus ring, an edge or a color fails the comparison.
- **Lighthouse.** Every page scores a hundred for accessibility, read once it is ready, the results
  and the embedded search over a visitor's own catalog included.

## Where it works

The store's build takes its target from design-kit's `browserFloor()`, which is Chrome and Edge 125,
Firefox 126 and Safari 17.5. A test checks that floor against the one [decision record
19](decisions/0019-the-pages-are-drawn-from-the-design-kit.md) states, so a version of design-kit
that raises it fails until the record is updated. Each color reaches the browser as written with
`light-dark()`, and a part of a page set to the other scheme draws that scheme's colors. The search
box on another site's page draws its light colors in a browser without `light-dark()`.

## Known limitations

- The browser tests run only in Chromium, on a desktop and a phone profile, so the other browsers at
  the floor are held to it by what they document rather than by a test here.
- No test runs a screen reader. What one would announce is checked through the names, roles and
  states the browser gives it, and through each message the status line is given. [Checked by
  hand](HAND-CHECKS.md) lists what is walked with one, with which reader, and when each walk was
  last made.
- Only a few tests run the pages in forced colors, where the system draws its own colors. They hold
  the suggestion the arrow keys reach, the line under the current category, the second brand's logo,
  the colors of its suggested products and of its cards, a card's focus ring and the edge of its Top
  rated label, four of the panels under its filter buttons, the link past the top of both designs,
  the drawing on the not-found page with either theme saved, and screenshots of both mastheads and
  the store's suggestions.
- The wider text spacing WCAG asks a page to allow is measured on the filters column alone.
- Where the search box on another site's page sits low, its list of suggestions can scroll, and
  axe's rule that a scrolling region take a tab stop is left out of the audit there. Focus stays in
  the box, as a combobox expects, and a test checks that the option the arrow keys reach stays in
  view.
- The criteria a tool cannot judge, such as whether a heading describes its section or a link's
  words say where it leads, are held by no test here.

## Reporting a barrier

If something in the demo is hard or impossible to use, open an issue with the
[bug template](https://github.com/jasonsdevspace/shelflens/issues/new?template=3-bug.md). Say what
you were trying to do and on which page, and under "Where" the browser and any assistive technology
you use. The acceptance criteria and the size are for whoever fixes it, and can be left empty. A
maintainer adds the accessibility label, and it is handled as a bug. A barrier that is also a
security issue goes to the [security policy](../.github/SECURITY.md) instead.
