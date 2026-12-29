# @jasonsdevspace/shelflens

[![npm version](https://img.shields.io/npm/v/@jasonsdevspace/shelflens)](https://www.npmjs.com/package/@jasonsdevspace/shelflens)
[![checks](https://img.shields.io/github/actions/workflow/status/jasonsdevspace/shelflens/deploy.yml?branch=main&label=checks)](https://github.com/jasonsdevspace/shelflens/actions/workflows/deploy.yml)
[![MIT license](https://img.shields.io/npm/l/@jasonsdevspace/shelflens)](https://github.com/jasonsdevspace/shelflens/blob/main/packages/engine/LICENSE)

A product search engine with typo tolerance, synonyms, facets, merchandising rules and an
explanation for every result. It has no dependencies and does no I/O, so it runs the same in Node,
in a browser and in a test.

[Live storefront](https://jasonsdevspace.com/shelflens/) ·
[Changelog](https://github.com/jasonsdevspace/shelflens/blob/main/packages/engine/CHANGELOG.md) ·
[Source](https://github.com/jasonsdevspace/shelflens/tree/main/packages/engine)

To try it on your own products before you install it,
[load a CSV or JSON file](https://jasonsdevspace.com/shelflens/try/) into the live storefront,
which reads and searches it in your browser and uploads nothing.

```sh
npm install --save-exact @jasonsdevspace/shelflens
```

It needs Node 22 or later, or a current browser. The install pins one exact version, since even a
patch can change what a search finds.

```ts
import { createEngine } from '@jasonsdevspace/shelflens';

const engine = createEngine(documents, {
    fields: { name: { weight: 3 }, brand: { weight: 2 }, description: { weight: 1 } },
    attributes: { brand: 'keyword', color: 'keyword', price: 'number', inStock: 'boolean' },
    facets: { brand: { kind: 'keyword', attribute: 'brand' } },
    synonyms: [{ kind: 'one-way', from: 'trainers', to: 'sneakers' }],
});

const result = engine.search({
    query: 'trail runn',
    prefixLastTerm: true,
    filters: [{ attribute: 'price', range: { to: 15000 } }],
    sort: [{ by: 'relevance', direction: 'desc' }],
    page: 1,
    pageSize: 20,
});
// result.hits holds each match's id, score and matches. result.facets holds the filter counts.
```

A document is an id, some searchable text by field, and some attributes to filter and sort by.
The engine knows nothing about products. Whoever owns the catalog decides what becomes a document.

## How matching works

- **The same normalization on both sides.** Accents are folded, case is folded, hyphenated words
  produce both their parts and the joined form, and plurals are reduced. Whatever happens to the
  catalog when it is indexed happens to the query when it is searched, so "Café", "T-Shirt" and
  "shoes" are found by "cafe", "tshirt" and "shoe".
- **Every word must match.** A document matches a query when each query word is found, in any
  field, by any of the ways below. A match in a heavily weighted field such as the name outranks
  the same match in a description.
- **Exact first, then one typo.** The fuzzy pass, which allows one inserted, deleted, substituted
  or swapped character per word, runs only when the exact pass finds nothing the fixed filters let
  through. A correctly typed query is never diluted with corrections of itself, and the result says
  which pass it came from.
- **Nothing is still an answer.** When a search finds nothing, `recover` offers what would: the
  phrase with a word two typos off replaced by the most used word near it, the phrase with the words
  nothing matched left out, or failing that without its rarest word, and a count of what the same
  phrase finds without its filters. Each is offered only if it finds something. A second argument
  names filters it should not drop, such as the category a shopper is browsing.
- **Synonyms widen the query, not the index.** A rule can be one way or equivalent, a
  multi-word synonym counts only where every word is present, and rules chain through a phrase
  they share.
- **The last word can be a prefix**, for search as you type, when the request says so.
- **A phrase is read up to 16 words**, well past what a shopper types. A longer one, such as a
  paragraph pasted into a search box, is searched by its first 16 words rather than refused, and the
  result does not say it was cut. Any punctuation but an apostrophe splits a word, so "t-shirt" is
  two and "men's" is one. A last word past the limit is not matched as a prefix.
- **A word is made of the letters a to z and digits**, with accents taken off. A piece with none,
  such as a lone dash or a word in another alphabet, is not searched for or counted, and `recover`
  neither offers it nor names it as left out.
- **A rule and a recovery read the same words.** A rule on a longer phrase applies to any query with
  the same first 16 words. A correction from `recover` is made of the words read, and the shorter
  phrase it offers names the words past the limit among the ones it left out, unless the phrase has
  them already.

Every hit carries its matches: which query word matched which indexed term, in which field, by
which route, and for how much. That is what an explain mode shows.

## Filters, sorting and paging

- Filters narrow what a query finds: a single value, any of several, or a numeric range whose upper
  bound is exclusive. A filter on an attribute the config does not declare, or one its attribute's
  kind cannot take, such as a word for a number, is an `EngineError`, since that is the caller's
  mistake and not an empty result.
- `fixedFilters` holds the filters a shopper did not choose and cannot take off, such as who may see
  what. They narrow as filters do, no facet counts past them, and `recover` keeps them in every
  search it makes. A filter on who may see a product belongs here.
- Sorts take any declared attribute, `relevance`, or `id` for the order the documents were indexed
  in, each clause breaking the ties of the one before it, and every sort ends on the id. Documents
  that tie on everything asked for still come back in one fixed order, so paging never shows a
  document twice or skips one. A sort declared as scoped to a filter, such as a position within a
  category, falls back to relevance when the filter is absent, and the result reports the sort
  actually applied. When no sort is asked for, a query sorts by relevance, browsing one value of a
  scope sorts by its scoped sort, and anything else comes in index order.
- Pages are one-based. A page past the end is empty rather than an error. The page size is clamped
  to a limit, and a query can be paged only so far, while the total still reports every match. A
  page or a size of `NaN`, as a failed parse gives, is read as none asked for.

## Facets

A facet is a filter the shopper could add next, with a count beside each choice. Keyword facets
list an attribute's values, range facets count documents into fixed bands with exclusive upper
bounds, and stats facets report the smallest and largest value for a slider.

Each facet is counted over the documents that match the query and every filter except the shopper's
own on its attribute. Selecting "Red" never drops "Blue" to zero in the same facet, so a shopper can
always widen a selection, while a filter on a different attribute narrows every facet as expected.

A search counts every facet the config declares, or only the ones its `facets` names, and an empty
list counts none. A facet named more than once is returned once, in the place it was first named,
since a second answer is always the same as the first. A name the config does not have is an
`EngineError`.

## Merchandising rules

A rule names when it applies, to certain queries or inside a filter and optionally between two
dates, and what it does: pin products to the top, boost or bury them, or hide them. Rules are
checked when the engine is created, so a rule that names a product or an attribute that does not
exist, does nothing, or has a weight that is not a finite number above zero is refused at startup.
`engine.reconfigure({ rules })` applies new rules over the same index without rebuilding it.

Beside the rules, `signals` names how often each document was chosen, from whatever the host
collected. A chosen document's relevance score is multiplied by a bounded weight, rising with the
log of the count to a cap of 1.25, so the first few choices count most and a thousand more change
nothing. The cap sits below the smallest boost a merchandiser would write, and a document a rule
pinned or buried takes no signal at all, so the crowd never moves what a merchandiser placed. A
hit that was raised says so, with the count and the weight. `engine.reconfigure({ signals })`
applies new counts over the same index.

Boosts and buries change the relevance score, so they mean nothing under any other sort. Pins still
apply under a sort scoped to the rule's own filter, which is how a category's merchandising
survives its position sort, while a boost or a bury in that rule is set aside there. A hide says
what may be shown rather than where, so it holds under every sort. A rule whose pins, boosts or
buries are set aside by the sort is reported in the result's `rules.setAside`, with its name and
how many of each gave way, so a page can say which rules sorting by price switched off and what
each one lost. Every effect a rule has on a result is recorded on that hit, alongside its matches,
for explain mode.

## What it exports

`createEngine(documents, config)` builds an engine, and its `search`, `recover` and
`reconfigure` are the whole interface. Beside it, the package exports:

- `EngineError`, the error the engine throws for a document, a config or a request it refuses,
  with a `code` of the type `EngineErrorCode`.
- `signalWeight`, `SIGNAL_CAP` and `SIGNAL_SATURATION`, so a host can show what a count of
  choices does to a score.
- `normalize`, `foldAccents`, `tokenize` and `stem`, the rules the engine applies to the catalog
  and the query alike, for a host that has to match text the same way.
- `withinEdits` and `withinOneEdit`, the edit-distance checks the fuzzy pass and the recovery use.

And the types of everything it takes and gives: `Engine`, `EngineConfig`, `Document`, `TextField`,
`AttributeKind`, `AttributeValue`, `SynonymRule`, `FacetConfig`, `Rule`, `RuleTrigger`,
`RuleAdjustment`, `SearchRequest`, `Filter`, `SortClause`, `SearchResult`, `Hit`, `TermMatch`,
`MatchKind`, `MatchMode`, `RuleEffect`, `SetAside`, `SignalEffect`, `Facet`, `ValueBucket`,
`RangeBucket` and `Recovery`.

## Where it comes from

This is the engine under [ShelfLens](https://github.com/jasonsdevspace/shelflens), a search demo
whose [live storefront](https://jasonsdevspace.com/shelflens/) runs it in a service worker. The
choices behind it, each with the alternative it rejected and the test behind it, are that
repository's [decision records](https://github.com/jasonsdevspace/shelflens/tree/main/docs/decisions).

## Versions and license

Versions follow semantic versioning. Until 1.0.0, a minor version may change the public types, and
the [changelog](https://github.com/jasonsdevspace/shelflens/blob/main/packages/engine/CHANGELOG.md)
says what each version changed. The license is
[MIT](https://github.com/jasonsdevspace/shelflens/blob/main/packages/engine/LICENSE).
