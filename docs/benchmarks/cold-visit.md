# Cold first visit

Run `npm run bench:cold` to reproduce it. The raw results are in [cold-visit.json](cold-visit.json).

A first visit with nothing cached: the page downloads, registers the worker, the worker
downloads the catalog and the rules and builds the store, claims the page, and the shopper can
search. Each run is a fresh browser context against the production build served locally, so the
numbers leave out the network and show what the browser itself has to do.

| Recorded   | Commit    | Machine                | Node     |
| ---------- | --------- | ---------------------- | -------- |
| 2026-12-27 | `205197e` | Apple M2 Max, 12 cores | v24.22.2 |

What a first visit downloads, each as a server sends it:

| Catalog (gzip) | Page (gzip) | Worker (gzip) |
| -------------- | ----------- | ------------- |
| 332 KB         | 117 KB      | 68 KB         |

| Run    | Ready to search | Catalog and rules downloaded | Store built | First suggestion |
| ------ | --------------- | ---------------------------- | ----------- | ---------------- |
| 1      | 167 ms          | 40 ms                        | 60 ms       | 107 ms           |
| 2      | 159 ms          | 39 ms                        | 59 ms       | 107 ms           |
| 3      | 160 ms          | 39 ms                        | 60 ms       | 107 ms           |
| 4      | 159 ms          | 37 ms                        | 60 ms       | 107 ms           |
| 5      | 162 ms          | 39 ms                        | 60 ms       | 107 ms           |
| Median | 160 ms          | 39 ms                        | 60 ms       | 107 ms           |

"Ready to search" is measured from the start of navigation to the search box appearing, which
happens once the worker has claimed the page. The worker reports its own two timings. The first
suggestion is measured from typing to the first suggestion appearing, and includes the popover's
pause for the typing to stop. The page marks each of these moments itself, and the typing starts
once the first results are drawn. Records before 2026-12-20 timed both from outside the page, which
added the wait until the harness next looked.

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
| Laptop 1       | 142 ms           | 397 ms                       | 275 ms             | as measured     | 33 ms                | 110 ms            |
| Laptop 2       | 139 ms           | 392 ms                       | 270 ms             | as measured     | 32 ms                | 110 ms            |
| Laptop 3       | 141 ms           | 395 ms                       | 273 ms             | as measured     | 31 ms                | 110 ms            |
| Laptop, median | 141 ms           | 395 ms                       | 273 ms             | as measured     | 32 ms                | 110 ms            |
| Phone 1        | 545 ms           | 993 ms                       | 271 ms             | 1807 ms         | 118 ms               | 112 ms            |
| Phone 2        | 545 ms           | 992 ms                       | 279 ms             | 1828 ms         | 118 ms               | 110 ms            |
| Phone 3        | 548 ms           | 997 ms                       | 271 ms             | 1811 ms         | 119 ms               | 110 ms            |
| Phone, median  | 545 ms           | 993 ms                       | 271 ms             | 1811 ms         | 118 ms               | 110 ms            |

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
