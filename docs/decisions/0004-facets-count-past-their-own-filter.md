# 4. Facets count past their own filter

**Status:** accepted

## Context

A facet shows a shopper what they could filter by next, with a count beside each choice. The
counts have to answer the right question. After selecting "Red", the color facet that counts only
red products shows "Blue: 0", and the shopper can never widen the selection without first
clearing it. Every working storefront avoids that, and the way it does so has a cost.

## Options

**A. Conjunctive counts.** Every facet is counted over the documents that pass every filter. One
pass over the candidates serves all facets. The facet a shopper just used collapses to the value
they chose.

**B. Disjunctive counts per facet.** Each facet is counted over the documents that pass every
filter except those on its own attribute. Selecting "Red" leaves the color facet counting all
colors, while still narrowing the brand facet. This is what shoppers expect.

**C. Precomputed bitmaps.** A bit set per attribute value, intersected per facet. Fastest at
query time, at the cost of building and holding a bitmap per value per attribute.

## Decision

Option B, computed on the fly.

- **One pass set is shared.** The filters are evaluated once per candidate. A facet with no
  filter on its own attribute uses that set as it is. Only an attribute the shopper has filtered
  on gets a pass set of its own, with its filters left out, and every facet on it shares that one.
- **The counts are over the query's candidates**, including pinned products and excluding hidden
  ones, so the facets describe exactly the list the shopper is looking at.
- **Keyword values are counted once per document**, however many times a document carries the
  same value.
- **Keyword values are counted by code.** When the index is built, each distinct value of a keyword
  attribute a facet counts gets a small integer code, and each document's values are held as codes,
  each one once. A facet counts into an array indexed by code, held between searches, and reads back
  and clears only the codes its matches carried, so a narrow query costs what its matches cost
  however many distinct values the attribute has. Only the reported buckets turn their codes back
  into values. Counting by string meant a map lookup and an update per value per candidate, which on
  a wide query was most of the facets' cost.

**Amended when the storefront held its filters in place.** The engine reports a list's values by
count and leaves out the ones with no results, so each tick put the other lists in a new order. A
second tap on its way to one color landed on another. The engine still reports them that way, since
a package cannot know who is in the middle of choosing. The storefront now holds the order for one
phrase, category and shopper group, and later answers change only the counts.

- An answer with no filters on sets the order, except where a tick in the lists took the last filter
  off, since a finger may still be on them. A new value goes to the end of its list, and a price or
  rating band in its own place.
- A choice with no results stays, says 0 and is off. A ticked one can always be taken off.
- The engine cuts a long list short, so a value left out of it may still have products. A list that
  gives as many values as the store's limit shows no count for one it leaves out, which can be
  ticked. A shorter list is whole, and what it leaves out is at 0. Sizes were cut at 20 with more in
  the catalog, and now share the limit of 100 the other lists have.

This has costs. A shopper takes the other filter off before ticking a choice that is off. A page
opened with filters in its address starts from that answer's order, so a common value can stay
behind "Show all" until the filters are cleared or a new search starts.

Three other ways were weighed. A choice at 0 that can still be ticked leads to an empty page with
nothing to say so first. One that leaves moves everything below it. Asking a second question, for
the search with no filters, can move the lists as its answer lands after the first.

**Amended when a search could name its fixed filters.** A store that shows some products to some
shoppers adds a filter the shopper did not choose and cannot take off. A request names those as
`fixedFilters`, apart from the shopper's own, and no facet counts past them. They are on the
request, so whatever passes a request on passes them too. A second argument to `search` was the
other choice, and is easy to leave behind. The category a shopper browses stays among their own
filters, since its facet has to count past it.

## Consequences

- On the benchmark catalog, counting eight facets over a hundred thousand candidates was about half
  of a wide query's time, roughly 45 of 93 milliseconds, while values were counted by string.
  Counted by code, a browse of everything with every facet takes 17 milliseconds in all. On the
  demo catalog it is not measurable. Option C would sit behind the same facet interface.
- The codes cost memory: one integer for each value of each faceted keyword attribute on each
  document, about five megabytes on the benchmark catalog.
- A range facet counts each document into every band it falls in, so overlapping bands such as
  "4 and up" and "3 and up" both count a product rated 4.5. That is a feature of the config, not
  a quirk.
- A stats facet with no values reports a count of zero and no bounds, rather than infinities.

## How it is tested

- A test selects "Red" and asserts the color facet still counts Blue and Black, then adds a brand
  filter and asserts the color facet narrows. Removing the own-filter exemption fails it.
- The exclusive upper bound of a range, and the cap on keyword values.
- A document carrying the same value twice counts once beside a document carrying it alone, and a
  keyword facet on an attribute that holds no words counts nothing. A narrow search counted after
  a wide one counts as it did before it, and an attribute no keyword facet counts is not coded.
- The benchmark reports every query with every facet counted.
- The storefront's unit tests hold the order, the count of 0 and the value with no count. A browser
  test ticks a brand and a color in both designs and finds every option where it was.
