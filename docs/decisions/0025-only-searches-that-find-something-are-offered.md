# 25. Only searches that find something are offered

**Status:** accepted

## Context

The search box finishes the last word of a phrase. It did so whatever words came before it, so
`ridgeback trail ba` offered "ridgeback trail backpack", which finds nothing. Over phrases cut at
each letter from the demo's product names, about a third of the searches offered found nothing. On a
catalog with more words it was nearly two thirds.

Every search offered should find a product the shopper may see. The API has 50 ms to answer a
suggestion, on a phone as well as a laptop, and every keystroke asks for one.

## How the ways were measured

On two catalogs. One is the demo's, 2,000 products made from 121 words. The other has 10,000
products, the most a visitor can load, with names made from about 5,600 words of a dictionary. The
second stands in for a store with a wide vocabulary and is not one. Its words fall together by
chance, where a real store's names repeat the same few phrases.

The times are for the completions alone, on an Apple M2 Max with Node 24. Each is the fastest of
three runs, at the 95th percentile and at the slowest phrase. They include the most used words
followed by each letter, where the most products match.

The offers are counted against trying every word, which misses none, for a guest and up to five a
phrase. The phrases are the names cut at each letter, those of two words or more, drawn at random:
3,000 on the demo, and three draws of 900 on the wide catalog. The wide figures are the three draws
together.

The letters are the options below. Every way is measured with each search tried before it is
offered.

| Way                                                  | Demo, p95 and slowest | Wide, p95 and slowest | Fewer offers, demo and wide |
| ---------------------------------------------------- | --------------------- | --------------------- | --------------------------- |
| A. Try every word                                    | 0.30 and 0.68 ms      | 55 and 136 ms         | none                        |
| B. Try up to 50 words                                | 0.29 and 0.65 ms      | 9.1 and 17 ms         | none and 13%                |
| C. Words from the products the typed phrase finds    | 0.32 and 0.75 ms      | 3.0 and 4.6 ms        | 9% and 21%                  |
| **D. Words from the products the words before find** | 0.19 and 0.41 ms      | 1.3 and 2.4 ms        | 8% and 20%                  |
| E. An index of our own                               | 0.17 and 0.38 ms      | 0.59 and 1.4 ms       | 10% and 21%                 |

## Options

**A. Try every word.** Each word that starts with the letters typed is searched for with the words
before it, until enough find something.

- For: it is the least code, it misses no offer, and nothing is added to the index.
- Against: one keystroke cost up to 642 searches on the wide catalog. That is 55 ms at the 95th
  percentile and 136 ms at the slowest on a laptop, over the 50 ms before a phone is counted.

**B. Try words up to a limit.** The same, stopping after 50.

- For: the time has a bound, and on the demo it misses nothing.
- Against: it leaves out the rarer words, which are often the ones that fit. On the wide catalog 50
  of 2,033 phrases lost every offer, as many as under C, where D lost 2. It is also the slowest of
  the four that fit the budget.

**C. Take the words from the products the typed phrase finds.** The engine has already found them to
show beside the suggestions.

- For: the words come from the products on show.
- Against: an unfinished word can find nothing where the finished one would. "Accessorie" finds
  nothing, so "accessories" is never offered, and "quarter-z" never becomes "quarter-zip".

**D. Take the words from the products the words before the last one find.** The engine is asked for
those words alone, and counts the words of every product it finds.

- For: it is quick on both catalogs, it finishes the words C cannot, and the engine reads the words
  before as it does in any search, with synonyms, typos, hyphens and spellings.
- Against: it leaves out a search that finds something only by a looser match. The index holds each
  product's words once more.

**E. An index of our own,** from each word to the products that use it.

- For: it is the quickest.
- Against: it knows nothing of synonyms or typos, so a phrase with either before the last word is
  offered nothing. Without a search of each offer it also offers what a rule hides. Teaching it both
  would be a second engine to keep in step with the first.

## Decision

Option D, with each search tried before it is offered.

**The words before the last one decide.** The store's search counts a facet over the words of each
product's name, brand and categories, for the shopper's group. Only those words can finish the
phrase, the ones most used among the products the group may see first. The published engine does not
change.

**A hyphenated word counts by its parts too,** as the engine indexes it, so "t sh" is finished as "t
shirt" and finds every T-Shirt. A part is offered only where some product has it as a word.

**A single word has nothing before it,** so it is finished from every word of the products the group
may see. Their use of a word sets its place in the list and its spelling. A word whose products a
rule hides is not offered. On the demo a single word gives the list it gave.

**Each is searched before it is offered,** for the same group and at the same time. A rule can hide
what the whole phrase finds, and only a search says so.

**At most twice as many searches are tried as may be offered.** The number of searches then has a
bound no rule can lift. A shopper loses an offer to it only where rules hide every product behind
more than half of the words tried, and then a word further down the list is not reached.

**A rule for the words before holds for what finishes them.** A rule that hides a product for
exactly "gift" also keeps its words from finishing "gift". Where no other product has the word,
"gift box" is not offered, though a search for it would find the product. That is accepted, since
the store asked for the product to be hidden there.

**Pins add no words.** A product pinned to "gift" need not hold the word, so a search for "gift" and
one of its other words may find nothing. The words before are searched under a sort other than
relevance, where the engine sets pins aside and still hides what a rule hides ([record
17](0017-a-sort-sets-aside-what-rules-do-to-the-order.md)).

**Recent searches stay as they are.** They are the shopper's own, kept by the page ([record
11](0011-recent-searches-are-page-state.md)), and one may find nothing today that found something
before.

## The cost accepted

The box offers fewer searches than it could: 8% to 9% fewer on the demo, by sample, and about 20%
fewer on the wide catalog, where the three draws gave 16%, 20% and 22%.

What is left out finds a product that does not hold the word as a shopper would expect. About half
of it on the demo, and more on the wide catalog, finds something only by reading the word as a typo.
"Finch co alpine shirt" finds shorts. Much of the rest matches a description, as "cobble lane studio
slim" finds a belt. Some is a loss: "northwind everyday t-shirt" finds a tee by a synonym, and is no
longer offered. So is a word the products have only in its other form, singular or plural: "low to"
is not finished as "low tops", though that finds every Low-Top, since the products hold "top" and
not "tops".

Few phrases lose every offer. Of those that had one to lose, 2 of 2,033 did on the wide catalog. On
the demo none of 2,399 did, and 1 of 2,363 did in a second draw that took in single words. The
products still show, and the shopper can still search for what they typed.

It is worth it for three reasons. Every search offered now finds something, where a third did not.
The time stays far inside the budget on a catalog of the largest size a visitor can load. And the
words offered are ones the products carry themselves, so the results are what the suggestion said.

## Consequences

- Over the sampled phrases, a whole suggestion through the API takes 0.42 ms at the 95th percentile
  on the demo, from 0.24, and 3.9 ms on the wide catalog, from 2.5. Slowed four times for a phone,
  the larger is about 15 ms of the 50. The [popover benchmark](../benchmarks/popover.md) and the
  [catalog size benchmark](../benchmarks/catalog-size.md) time other phrases, so their figures
  differ.
- Starting a store of 10,000 products takes 55 to 80 ms longer on a laptop, and holds 3 to 4 MB
  more. The demo's store takes about 18 ms longer, 60 ms from 42, once on a first visit, as the
  [cold visit benchmark](../benchmarks/cold-visit.md) records.
- The service worker grew by 0.4 KB, and no page grew. No size limit was raised.
- A phrase past 16 words is finished from what its first 16 find, as it is searched.
- An answer a cache kept from before a release can show until its age limit, as any kept answer can.

**What would bring the choice back.** A real catalog on which many phrases lose every offer. The
first thing to try then is B after D: when D offers nothing, try a few of the words it left out.

## How it is tested

- `packages/api/src/suggestions.test.ts` searches for every suggestion made over phrases cut from
  the demo's names, with the demo's rules, for a guest and a member, at the box's limit and at the
  API's largest. It also holds the words and their spelling to the products the shopper may see, a
  rule that hides a product, always and in a window, a synonym and a typo in the words before, a
  hyphenated word and a plural still being typed, phrases on both sides of 16 words, and a phrase
  with no offers that still shows its products.
- `packages/search/src/completions.test.ts` counts the searches made under a rule that hides nearly
  the whole catalog, one that hides a few of the words tried and one that pins many products. It
  finishes a hyphenated word typed as its parts, offers no part that is no product's word, and holds
  the words read from a name to the engine's own for every character.
- `packages/search/src/store.test.ts` refuses the facet of words to a search that asks for it.
- The [popover benchmark](../benchmarks/popover.md) and the [catalog size
  benchmark](../benchmarks/catalog-size.md) time a whole suggestion.
