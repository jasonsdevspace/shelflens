# Changelog

The engine follows semantic versioning from its first release. Until 1.0.0, a minor version may
change the public types. Each version is published from a tag by the release workflow, with
provenance, and has a release on GitHub with the entry below as its notes, under a line that
names the package on npm and how to install that version once it is promoted.

## 0.9.1

**Upgrade if you hide products from some shoppers and show them what a result says of its rules.**
In 0.9.0 and earlier, a rule that named only hidden products was still listed, which hinted that
they exist. If you already use `fixedFilters`, upgrading is all it takes.

What a result says of its rules is read within the request's `fixedFilters`.

- **Products the fixed filters leave out are taken from a rule first.** Its pins and hides of them
  are not read, nor a boost or a bury that names only them. The counts in `rules.setAside` are of
  what is left.
- **A rule left with nothing is not listed**, in `rules.applied`, `rules.setAside` or
  `rules.setAsideBySort`. A boost or a bury on an attribute names no product, so it always counts.
- **The results, their order and the facets do not change,** and a request without `fixedFilters`
  reports what it did before.

## 0.9.0

**Upgrade if you use a filter to hide some products from some shoppers.** In 0.8.0 and earlier, a
hidden product was never in the results or added to the total. It could still change the rest of the
answer, which hinted that it exists:

- If only hidden products had the words searched for, the search found nothing, even where a product
  the shopper may see was one typo away. Without the hidden products, it would have found that one.
- For the same reason, `recover` could offer a different phrase, or none.
- A facet on the attribute that filter reads counted hidden products too.

To fix all three, upgrade, then pass that filter as `fixedFilters` to both `search` and `recover`.
Upgrading alone does not fix them. A hidden product still counts toward how common a word is, so it
can still move a hit's `score` and the order by relevance. Where that matters, build an engine for
each group of shoppers from the products it may see.

A search can name the filters that always apply, and the engine refuses a name the config does not
have and a weight that is not finite.

- **Fixed filters.** A request takes `fixedFilters`, the filters a shopper did not choose and cannot
  take off, such as who may see what. A search reads them as the bounds of the catalog: they narrow
  the results, the counts and the choice between exact matches and typos, and `recover` keeps them
  in every search it makes. If you pass a filter on who may see a product in `filters`, or as the
  second argument of `recover`, move it to `fixedFilters` on both requests. Upgrade first, since an
  earlier version ignores the field and would show what the filter hides. A request without
  `fixedFilters` finds what it found before.
- **`recover` calls its second argument `keptFilters`.** Its behavior is the same. It is for filters
  a recovery should not drop, such as the category a shopper is browsing.
- **A name the config does not have is refused**, as a facet, a sort or a filter, and one that every
  JavaScript object answers to, such as `constructor`, is no exception. The `EngineError` has the
  code `unknown_facet` for a facet and `unknown_attribute` for a sort or a filter.
- **A rule's weight must be finite.** A weight of `Infinity` is an `invalid_rule`, so an engine with
  such a rule is not created. To put a document first, use `pin`.
- **A page or a page size of `NaN`** is read as none asked for, so a search answers with the first
  page or the usual size.

## 0.8.0

A phrase has a longest length, as a page of results has a largest size, and a facet named twice is
counted once.

- **At most 16 words.** A search reads the first 16 words of its query and leaves out the rest, so a
  paragraph pasted into a search box is answered by how it begins. Any punctuation but an apostrophe
  splits a word, so "t-shirt" is two and "men's" is one. A last word past the limit is not matched
  as a prefix, and the result does not say a query was cut.
- **A rule's phrase is read to the same length.** A rule on a longer phrase applies to any query
  with the same first 16 words.
- **A recovery reads the same words.** The correction and the shorter phrase `recover` offers are
  made from the first 16 words. The shorter phrase's `dropped` names each word left out once, as
  typed between spaces, and with them the words past the first 16 that the phrase does not have.
- **A piece with no letter from a to z and no digit is not a word.** No search has ever read one,
  such as a lone dash, "&" or a word in another alphabet. `recover` now passes over it too, so it no
  longer appears in a phrase offered or among the words left out.
- **An empty phrase is never offered.** A word typed twice is left out or kept as one, where
  `recover` could leave out both and offer a phrase with no words in it.
- **Searches may find more.** Every word read must still match, so a query longer than 16 words can
  find what its later words used to rule out. A search of 16 words or fewer finds what it found
  before, unless a rule's phrase is longer than that and begins with the same 16.
- **A facet named more than once is returned once.** A second answer is always the same as the
  first, so it comes only in the place it was first named, where it used to come back each time it
  was named. A caller that names a facet twice and reads the facets by position has to allow for it.

## 0.7.0

Synonym rules chain through a phrase they share.

- **Rules chain.** A phrase now offers every phrase the rules lead it to, not only the ones the
  rules on it name. A one-way rule from "raincoat" to "rain shell" and an equivalence of "rain
  shell" and "anorak" let a search for "raincoat" find an Anorak, and two equivalences that share
  "sweater" make "jumper" and "pullover" stand in for each other. A one-way rule stays one way
  along the chain, so "anorak" does not reach "raincoat", and rules that lead back to where they
  began stop there.
- **Two steps at most.** A chain ends two steps from the phrase typed, a step being one phrase a
  rule leads to, and starts from every spelling of the phrase at once, so "t shirt" goes as far as
  "tshirt" does. With "t-shirt" and "tee", "tee" and "top", and "top" and "lid" equivalent,
  "t-shirt" reaches "top" but not "lid", though "tee" reaches "lid".
- **Searches may find more.** A rule set whose rules share a phrase, or name two spellings of
  one, widens what its searches find, and a document found along a chain scores as any synonym
  match does. A hyphenated word in an
  equivalence now also offers its other spelling through the rule's other words, so with "t-shirt"
  and "tee" equivalent, "t shirt" finds a product written "Tshirt". Apart from these, a search
  finds what it found before.

## 0.6.1

Every synonym rule on a phrase applies, not only the first.

- **Every rule on a phrase is read.** Where two rules named the same phrase, only the one given
  first was used. A one-way rule from "tshirt" to "t-shirt", given before an equivalence of
  "t-shirt" and "tee", kept a search for "tshirt" or "t-shirt" from finding a Tee. A phrase now
  offers what every rule on it gives, whatever order the rules come in.

## 0.6.0

Searches do only the work their page needs, a filter its attribute cannot take is refused, and
the error codes have a type of their own.

- **Less work per search.** A query's words are matched narrowest first, so a common word beside a
  rare one costs what the rare one finds, and each candidate carries only a score. Why a hit
  matched, and the rule effects and signal it lists, are worked out only for the page returned. The
  typo pass adds each word's one-typo neighbors to the readings the exact pass made, and where the
  narrowest word is the same in both, keeps what the exact pass scored of it. A hide builds no set
  of candidates unless there is a pin, and a reconfigure keeps the parts of the engine its changes
  leave alone. [The
  benchmark](https://github.com/jasonsdevspace/shelflens/blob/main/docs/benchmarks/results.md) has
  the numbers.
- **A word is counted once.** Indexing splits each field's text once, for its terms and its word
  count together, and a word with an apostrophe, such as "Men's", now counts as the one word it is,
  where it counted as two. Length normalization reads that count and the field's average, so the
  scores in a field where any text has an apostrophe move a little.
- **A curly apostrophe reads as a straight one.** The curly apostrophes a word processor puts in,
  and the letter apostrophe some keyboards type, are dropped as the straight one is, so "Men’s" is
  found by "mens" and "men's" and counts as one word. They used to split the word in two, in the
  catalog, the query and the synonyms alike.
- **A word for a number or a boolean is refused.** A filter whose `eq` is a word, or any `in`
  filter, on a number or boolean attribute throws an `EngineError` with the code
  `wrong_attribute_kind`, as a range on anything but a number and true or false on anything but a
  boolean already did. It used to match nothing, so a caller that sent one now gets the error
  instead of an empty page.
- **The error codes are a type.** `EngineErrorCode` is exported, and the code `unknown_field`,
  which nothing threw, is gone from it, so code that compares against it no longer type checks.
- **Every export says what it is.** Each published function and type has a doc comment, which an
  editor shows beside it.

Every search the engine still accepts returns the same results as in 0.5.0, unless the catalog
has a word with an apostrophe.

## 0.5.0

What a sort set aside of each rule, by name.

- **What each rule lost.** A result's `rules.setAside` lists each rule the sort set aside, in the
  order of `rules.setAsideBySort`, with its `name` when it has one and how many of its `pins`,
  `boosts` and `buries` gave way. Under a sort scoped to the rule's own filter its pins hold, so
  they count as none there, and a pin is counted only where the rule would have placed it under
  relevance, so a product an earlier rule pinned or a rule hides is not counted. A rule that would
  have placed nothing and has no boost or bury is not listed. The type is exported as `SetAside`.

`rules.setAsideBySort` lists the ids of `rules.setAside`, so a rule that would have placed nothing
leaves it too, and it is deprecated in favor of `rules.setAside`. Every search returns the same
results as in 0.4.1.

## 0.4.1

The same results as 0.4.0, reported fully under a category's own sort, with the package's page
saying what it exports.

- **Set-aside boosts are reported.** Under a sort scoped to a rule's own filter, such as a
  category's position, a rule keeps its pins and hides, and its boosts and buries do nothing, as
  in 0.4.0. Such a rule is now listed in `setAsideBySort` as well, so a page can say why its boosts
  and buries did nothing. A rule that only boosts or buries is listed there alone and no longer in
  `applied`.
- **What it exports.** The README lists every value and type the package exports.

## 0.4.0

The same results as 0.3.0, for less work, and on an older Node.

- **Node 22 or later.** `engines.node` is `>=22`, where it was `>=24`, and the packed engine is
  tested on Node 22.0.0 before each release.
- **Faster wide searches.** On a hundred thousand products, a two-letter prefix with every facet
  takes about a third of the time it did at the median, and browsing everything under a fifth.
  Facets count keyword values by a code per value rather than by string, a page orders only the
  matches up to its last result rather than all of them, and a search no rule or signal touches
  leaves the scores alone.
- **Faster indexing.** Postings are appended in place and each text is normalized once, so a
  hundred thousand products index in about five sixths of the time.
- **A little more memory.** The index holds each value of a faceted keyword attribute as a code,
  about five megabytes more at a hundred thousand products.

On the same Node, every search returns what it did in 0.3.0, in the same order with the same
scores, facets and explanations. One order is now settled where it was not: a score that is not a
number, as a boost of `Infinity` on a score of zero gives, sorts last either way, where 0.3.0 left
its place to the sort. Accent folding uses the Unicode data of the Node it runs on, so on Node 22
a rare character may fold as that Node's data says.

## 0.3.0

Two changes to how a search is ordered, so a sort only reorders what relevance would show.

- **A hide holds under every sort.** A rule's hides say what may be shown, not where, so a sort
  other than relevance no longer sets them aside. Only pins, boosts and buries are, as before.
  A rule that hides is reported in `rules.applied` under any sort, and one that also pins, boosts
  or buries is in `rules.setAsideBySort` as well.
- **`id` is a sort.** `{ by: 'id' }` orders by the order the documents were indexed in, either way,
  where it used to be refused as an unknown attribute. It is the sort already used when browsing
  without a query or a scope. A config that declares an attribute named `id` sorts by that
  attribute instead.

## 0.2.1

The same engine as 0.2.0. The README now links a
[page to try it on your own products](https://jasonsdevspace.com/shelflens/try/), where the live
storefront searches a CSV or JSON file in your browser before you install anything. Nothing in
the code changed.

## 0.2.0

- Signals: `EngineConfig.signals` names how often each document was chosen, and a chosen
  document's relevance score is multiplied by a bounded weight, from one up to a cap of 1.25 at a
  hundred choices, rising with the log of the count. The cap sits below the smallest boost a
  merchandiser would write, and a document a rule pinned or buried takes no signal at all, so
  the crowd never moves what a merchandiser placed. `reconfigure` takes `signals` as it takes
  rules.
- Every hit that was raised carries `signal`, the count and the weight, for explain mode.
- `signalWeight`, `SIGNAL_CAP` and `SIGNAL_SATURATION` are exported, so a host can show what a
  count would do.

## 0.1.1

The same engine as 0.1.0, published by the release workflow from a tag on main, with provenance
linking the package to the commit and the run that built it. Nothing in the code changed.

## 0.1.0

The first release.

- One normalization for the catalog and the query: case and accents folded, hyphenated words in
  both forms, plurals reduced.
- Every word must match, in any field, with field weights. Exact first, then one typo per word.
  The last word can be a prefix, for search as you type.
- Synonyms rewrite phrases of the query, scored per typed word.
- Filters on keyword, number and boolean attributes. Sorts on any attribute or relevance, each
  clause breaking the ties of the one before, and every sort ending on the id. Sorts scoped to a
  filter fall back when the filter is absent.
- Facets that count past their own filter: keyword, range and stats.
- Merchandising rules that pin, boost, bury and hide, for queries or inside a filter, with time
  windows, checked at startup and set aside under any sort but relevance.
- An explanation on every hit, and a recovery for a search that found nothing.
