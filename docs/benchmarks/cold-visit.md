# Cold first visit

Run `npm run bench:cold` to reproduce it. The raw results are in [cold-visit.json](cold-visit.json).

A first visit with nothing cached: the page downloads, registers the worker, the worker
downloads the catalog and the rules, opens the catalog and builds the store, claims the page, and
the shopper can search. Each run is a fresh browser context against the production build. In this
first table it is served locally, so the numbers leave out the network and show what the browser
itself has to do.

| Recorded   | Commit    | Machine                | Node     |
| ---------- | --------- | ---------------------- | -------- |
| 2026-12-29 | `87d8567` | Apple M2 Max, 12 cores | v24.22.2 |

What a first visit downloads, each as a server sends it:

| Catalog (gzip) | Page (gzip) | Worker (gzip) |
| -------------- | ----------- | ------------- |
| 83 KB          | 118 KB      | 69 KB         |

| Run    | Ready to search | Catalog and rules downloaded | Catalog opened | Store built | First suggestion |
| ------ | --------------- | ---------------------------- | -------------- | ----------- | ---------------- |
| 1      | 143 ms          | 15 ms                        | 3 ms           | 61 ms       | 109 ms           |
| 2      | 151 ms          | 15 ms                        | 4 ms           | 62 ms       | 109 ms           |
| 3      | 140 ms          | 14 ms                        | 3 ms           | 61 ms       | 107 ms           |
| 4      | 138 ms          | 14 ms                        | 3 ms           | 59 ms       | 106 ms           |
| 5      | 139 ms          | 14 ms                        | 3 ms           | 61 ms       | 107 ms           |
| Median | 140 ms          | 14 ms                        | 3 ms           | 61 ms       | 107 ms           |

"Ready to search" is measured from the start of navigation to the search box appearing, which
happens once the worker has claimed the page. The worker reports its own three timings. The first
suggestion is measured from typing to the first suggestion appearing, and includes the popover's
pause for the typing to stop. The page marks each of these moments itself, and the typing starts
once the first results are drawn. Records before 2026-12-20 timed both from outside the page, which
added the wait until the harness next looked.

## Over a slow phone connection

The same visit over a line of 1.6 Mbps, shared by everything that comes down. Each answer waits a
round trip of 150 ms first, and the first on a connection waits two more. The page's processor is
slowed 4 times. A browser's own slowing does not reach what a worker downloads, so the slow line
sits in front of the server, and the worker's processor is not slowed.

| Run    | Ready to search | Catalog and rules downloaded | Catalog opened | Store built | First suggestion |
| ------ | --------------- | ---------------------------- | -------------- | ----------- | ---------------- |
| 1      | 3209 ms         | 600 ms                       | 4 ms           | 66 ms       | 110 ms           |
| 2      | 3203 ms         | 599 ms                       | 3 ms           | 63 ms       | 108 ms           |
| 3      | 3196 ms         | 597 ms                       | 3 ms           | 61 ms       | 110 ms           |
| 4      | 3196 ms         | 594 ms                       | 3 ms           | 62 ms       | 110 ms           |
| 5      | 3197 ms         | 597 ms                       | 3 ms           | 61 ms       | 109 ms           |
| 6      | 3192 ms         | 598 ms                       | 3 ms           | 61 ms       | 108 ms           |
| 7      | 3190 ms         | 593 ms                       | 3 ms           | 61 ms       | 109 ms           |
| Median | 3196 ms         | 597 ms                       | 3 ms           | 61 ms       | 109 ms           |

### What packing the catalog changed

Until 2026-12-28 the worker downloaded the catalog whole, 332 KB compressed. A build that did so, at
`38bf89e`, and the same build with the catalog packed were then visited in turn on the same laptop,
over this line, seven times each. These are the medians, with the range of the runs:

| Catalog | Ready to search        | Catalog and rules downloaded | Catalog opened | Store built      |
| ------- | ---------------------- | ---------------------------- | -------------- | ---------------- |
| Whole   | 4512 ms (4504 to 4535) | 1921 ms (1911 to 1931)       | none           | 62 ms (61 to 63) |
| Packed  | 3195 ms (3186 to 3206) | 596 ms (593 to 603)          | 3 ms (3 to 4)  | 63 ms (61 to 65) |

The runs behind "Ready to search", in milliseconds, were 4517, 4504, 4510, 4530, 4535, 4512 and 4512
with the catalog whole, and 3194, 3193, 3195, 3206, 3206, 3196 and 3186 with it packed.

The live site's host compresses less than this server does, and sent the whole catalog as 355 KB.
None of this was measured on a real phone.

## A visitor's catalog at the cap

The page at `try/` with a file of 10,000 products, the cap,
written as the sample is and 3.3 MB as a CSV. Each run is a fresh
browser: the file is picked, read and mapped in the page, then search is pressed and the catalog
goes to the page's own worker, which checks it and builds the store. "Laptop" is the machine as
it is. "Phone" slows the processor 4 times, as Lighthouse slows it for mobile, but a browser
can slow only the page and not its worker, so the worker times its own share and the wait on a
phone scales that share too. The cap was chosen for a phone to start its store within two
seconds, and that column is the wait.

| Run            | Reading the file | Pressing search to searching | The worker's share | Wait on a phone | Box to results drawn | Key to suggestion |
| -------------- | ---------------- | ---------------------------- | ------------------ | --------------- | -------------------- | ----------------- |
| Laptop 1       | 139 ms           | 390 ms                       | 271 ms             | as measured     | 32 ms                | 110 ms            |
| Laptop 2       | 140 ms           | 395 ms                       | 273 ms             | as measured     | 32 ms                | 110 ms            |
| Laptop 3       | 140 ms           | 396 ms                       | 274 ms             | as measured     | 31 ms                | 107 ms            |
| Laptop, median | 140 ms           | 395 ms                       | 273 ms             | as measured     | 32 ms                | 110 ms            |
| Phone 1        | 544 ms           | 1005 ms                      | 282 ms             | 1852 ms         | 124 ms               | 110 ms            |
| Phone 2        | 547 ms           | 1017 ms                      | 270 ms             | 1827 ms         | 125 ms               | 111 ms            |
| Phone 3        | 550 ms           | 1013 ms                      | 270 ms             | 1822 ms         | 121 ms               | 112 ms            |
| Phone, median  | 547 ms           | 1013 ms                      | 270 ms             | 1827 ms         | 124 ms               | 111 ms            |

"Reading the file" is from picking it to the review being ready, and includes guessing the
mapping and making the whole catalog. "Pressing search to searching" includes sending the
catalog to the worker, its check, the build and the store's first page, as measured, with the
worker at full speed. The worker's share is its own work: reading the catalog it was sent, checking
it, versioning it and building the store, without the transfer of the file or any wait behind
another build. "Box to results drawn" is from the search box showing to the first results being
drawn, and a key pressed in that time can wait for the drawing. "Key to suggestion" is from typing,
once those results are drawn, to the first suggestion. It includes the popover's pause for the
typing to stop, and on a phone its answer from the worker is not slowed either. Every interval is
marked by the page itself as it happens.

### What the last column held before

Until 2026-12-20 this table ended in one figure, from the search box showing to the first
suggestion. On the phone it read 135 ms on 2026-11-04, at `2d919c0`, and 257 ms on 2026-12-19, at
`0bfdb12`. Both builds were then measured again on the same laptop, by a script that visited them in
turn and marked the two steps that took its place. These are the medians for the phone, with the
range of the runs:

| Build     | Box to results drawn | Key to suggestion   |
| --------- | -------------------- | ------------------- |
| `2d919c0` | 88 ms (86 to 93)     | 109 ms (107 to 110) |
| `0bfdb12` | 126 ms (123 to 139)  | 109 ms (108 to 110) |

The runs behind the drawing, in milliseconds, were 93, 89, 88, 86, 87, 89, 87 and 88 at `2d919c0`,
and 139, 127, 132, 123, 123, 133, 123 and 125 at `0bfdb12`. Compare these two builds with each other
and not with the table above, since one build can read 10 ms apart or more from one set of runs to
the next.

A key's answer is the same in both builds. The results are drawn about 40 ms later, in good part
because the pages took up the style sheets of design-kit, the author's design system, between the
two. The browser tries many of their rules on each element it draws, and most are for pieces this
page does not use. The clearest single step came with the move to design-kit 0.9.11, which took that
time from 115 ms to 134 ms in one set of runs and from 122 ms to 131 ms in another.

The rest of the rise was the harness. It looked for the box at growing intervals and typed once it
saw it. Once the results took longer to draw, its look usually fell during or after the drawing
instead of before it, so it typed about 130 ms later. Even one build could read 100 ms apart from
run to run.

The phone is simulated: Chromium on a laptop, with the page's processor slowed 4 times. None of
this was measured on a real phone.
