# Catalog size benchmark

Run `npm run bench:sizes` to reproduce it. The raw results are in
[catalog-size.json](catalog-size.json).

A visitor can search their own catalog, and this says how large it can be. Each size is the
[popover benchmark](popover.md) run over a generated catalog of that many products: starting the
store once, then every prefix of every golden query as a suggestion and every golden query as a
search. A visitor may be on a phone, so each time is slowed 4 times, as
Lighthouse slows the processor for mobile. A size fits when, slowed, suggestions and searches
answer within 50 ms at the 95th percentile and the store starts within
2 seconds, the one wait after loading a file.

| Recorded   | Commit    | Machine                | Node     |
| ---------- | --------- | ---------------------- | -------- |
| 2026-12-27 | `c4a390c` | Apple M2 Max, 12 cores | v24.22.2 |

Each time is shown as measured on the laptop and then slowed for a phone, which is the number held
to the budget.

| Products | Catalog (uncompressed) | Start     | On a phone | Suggest p95 | On a phone | Search p95 | On a phone | Fits a phone |
| -------- | ---------------------- | --------- | ---------- | ----------- | ---------- | ---------- | ---------- | ------------ |
| 2000     | 3.6 MB                 | 89.1 ms   | 356.4 ms   | 0.28 ms     | 1.12 ms    | 0.21 ms    | 0.84 ms    | yes          |
| 5000     | 8.9 MB                 | 168.46 ms | 673.84 ms  | 0.58 ms     | 2.32 ms    | 0.22 ms    | 0.88 ms    | yes          |
| 10000    | 17.8 MB                | 298.88 ms | 1195.52 ms | 1.01 ms     | 4.04 ms    | 0.34 ms    | 1.36 ms    | yes          |
| 25000    | 44.7 MB                | 739.14 ms | 2956.56 ms | 2.67 ms     | 10.68 ms   | 0.68 ms    | 2.72 ms    | no           |

The largest size that fits, with every smaller one fitting too, is 10000 products,
and that is the cap on a visitor's catalog.
