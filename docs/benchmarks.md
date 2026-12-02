# Benchmarks

Every number on this page was measured with the scripts in [`bench/`](../bench) and is stored
as raw JSON in [`docs/benchmarks/`](./benchmarks). Nothing is estimated. Rerun the scripts to
check them on your own machine; absolute numbers will differ, the relative picture should not.

## Machine

|         |                                              |
| ------- | -------------------------------------------- |
| CPU     | Apple M2, 8 cores                            |
| Memory  | 8 GB                                         |
| OS      | macOS (Darwin 25.6.0, arm64)                 |
| Node.js | 24.14.0                                      |
| Browser | Chromium 159.0.8154.6, headless (Playwright) |
| Date    | 2 December 2026                              |

## How to reproduce

```bash
npm run bench:server                       # 100k and 1M rows, ~1 minute
npm run build && npm run bench:client      # production build in headless Chromium
npm run bench:bundle                       # bundle size, total and per package
```

Each script accepts `--out <file>` to write its JSON. `bench:server` also accepts `--rows`
(repeatable, e.g. `--rows 100000 --rows 2000000`) and `--iterations`; `bench:client` accepts `--runs`.

## Server: query engine

**Method.** [`bench/server.ts`](../bench/server.ts) generates the synthetic dataset with the
default seed, builds the indexes, then runs nine representative queries: 5 warm-up runs and
40 measured runs each. _Engine_ is the time inside `store.query()`. _HTTP_ is a full request
through the Hono app in the same process (parsing, validation, query, JSON serialization),
without network. Times are medians unless marked p95.

### 1,000,000 rows

| Query                                   |   Matches | Engine before |      Engine | Engine p95 |    HTTP |
| --------------------------------------- | --------: | ------------: | ----------: | ---------: | ------: |
| First page, default order               | 1,000,000 |      0.005 ms |    0.005 ms |   0.005 ms | 0.11 ms |
| Sort by amount (desc)                   | 1,000,000 |      0.006 ms |    0.006 ms |   0.006 ms | 0.11 ms |
| Sort by customer (text)                 | 1,000,000 |      0.006 ms |    0.004 ms |   0.005 ms | 0.10 ms |
| Two-key sort (`status.asc,amount.desc`) | 1,000,000 |      311.5 ms | **15.0 ms** |    23.1 ms | 15.0 ms |
| Global search `berg`                    |    39,709 |       33.0 ms |     31.1 ms |    36.0 ms | 31.6 ms |
| Status filter + sort by due date        |    59,979 |       93.4 ms | **7.89 ms** |    11.0 ms | 7.97 ms |
| Amount and date ranges                  |    23,435 |       12.5 ms |     9.62 ms |    12.3 ms | 9.72 ms |
| Search + 2 list filters + 2-key sort    |    94,796 |      203.8 ms | **30.2 ms** |    34.5 ms | 29.9 ms |
| Last page, 1,000 rows, sorted           | 1,000,000 |      0.038 ms |    0.055 ms |    0.20 ms | 1.06 ms |

Startup at 1M rows: generating the data takes 387 ms and building the indexes 3.35 s. The
rows use about 171 MB of heap and the indexes about 238 MB.

### 100,000 rows (the default dataset)

| Query                                | Matches | Engine before |      Engine | Engine p95 |    HTTP |
| ------------------------------------ | ------: | ------------: | ----------: | ---------: | ------: |
| First page, default order            | 100,000 |      0.004 ms |    0.004 ms |   0.018 ms | 0.11 ms |
| Sort by amount (desc)                | 100,000 |      0.005 ms |    0.004 ms |   0.005 ms | 0.11 ms |
| Sort by customer (text)              | 100,000 |      0.006 ms |    0.004 ms |   0.005 ms | 0.10 ms |
| Two-key sort                         | 100,000 |       24.4 ms | **1.24 ms** |    1.62 ms | 1.33 ms |
| Global search `berg`                 |   3,897 |       2.87 ms |     2.83 ms |    2.96 ms | 2.89 ms |
| Status filter + sort by due date     |   5,983 |       1.99 ms |     0.76 ms |    0.80 ms | 0.89 ms |
| Amount and date ranges               |   2,348 |       1.26 ms |     0.95 ms |    1.00 ms | 1.06 ms |
| Search + 2 list filters + 2-key sort |   9,485 |       7.82 ms |     2.70 ms |    3.29 ms | 2.84 ms |
| Last page, 1,000 rows, sorted        | 100,000 |      0.006 ms |    0.007 ms |   0.052 ms | 0.81 ms |

Startup at 100k rows: 60 ms to generate, 288 ms to build the indexes; about 18 MB of heap for
the rows and 24 MB for the indexes.

### What changed after the first measurement

_Engine before_ is the engine as of commit `ab0f906`. The first run showed that sorting was the
bottleneck whenever it could not come straight from an index: two sort keys, or a sort after
filtering. The engine now

- keeps a dense rank per row for every field, so comparing two rows on a field is comparing
  two integers;
- sorts filtered or multi-key results with a stable counting sort per key (least significant
  key first), or with a comparison sort on the ranks when the result set is small enough for
  that to be cheaper;
- evaluates filters on typed columns (enum codes, numbers, day numbers) instead of row
  objects, cheapest predicate first.

Single-key sorts without filters were already served from a precomputed order and stay at a
few microseconds. The cost of the change is a slower start (index build 2.66 s → 3.35 s at
1M rows) for the typed columns. Text search still scans every row and is now the slowest
query; an n-gram index would help, at a significant memory cost, and is not built.

The engine is tested against a naive reference implementation on hundreds of random queries,
and the sort routine has its own tests for both the counting-sort and the comparison branch.

## Client: production build in the browser

**Method.** [`bench/client.ts`](../bench/client.ts) starts the production server with the
default 100,000-row dataset and loads it in headless Chromium at 1280×800, in a fresh browser
context per run (no HTTP cache). Each scenario runs 5 times; the table shows medians. The
second column throttles the CPU 4× through the Chrome DevTools Protocol to approximate a slower
laptop. All times are taken inside the page (`performance.now()`), so Playwright's own
overhead is not included.

| Metric                                            | No throttling | 4× CPU throttling |
| ------------------------------------------------- | ------------: | ----------------: |
| First contentful paint                            |         84 ms |            248 ms |
| Navigation → first page of data rendered          |         83 ms |            296 ms |
| Click sort → new data on screen                   |         47 ms |             69 ms |
| Click next page → new data on screen              |         31 ms |             29 ms |
| 1,000-row page: rows in the DOM                   |            21 |                20 |
| 1,000-row page: elements in the grid              |           738 |               708 |
| 1,000-row page: elements in the document          |           816 |               786 |
| Scroll through 1,000 rows (120 frames): p95 frame |         17 ms |             18 ms |
| Scroll: slowest frame                             |         18 ms |             26 ms |
| Scroll: long tasks (> 50 ms)                      |             0 |                 0 |

"New data on screen" runs from the click to the first animation frame after the grid shows
different, loaded rows: request, server query, response and render. A 1,000-row page keeps
about 20 rows in the DOM because of virtualization; without it, the grid would hold 1,000 rows
of 10 cells each. A 16.7 ms frame is one frame at 60 Hz, so a p95 of 17–18 ms means scrolling
kept up with the display.

## Bundle size

**Method.** [`bench/bundle.ts`](../bench/bundle.ts) runs the production Vite build twice into a
temporary folder: once as shipped, and once split into one chunk per npm package to see where
the bytes come from. Sizes are minified, and gzip at level 9. 1 KB = 1,024 bytes.

| Shipped               | Minified |     Gzip |
| --------------------- | -------: | -------: |
| JavaScript (one file) | 462.6 KB | 142.7 KB |
| CSS                   |  24.2 KB |   6.0 KB |

Largest packages (gzip, measured split per package, so the parts add up to a little more than
the single file):

| Package                                        |    Gzip | Share of JS |
| ---------------------------------------------- | ------: | ----------: |
| react-dom                                      | 62.4 KB |         41% |
| Application code                               | 16.4 KB |         11% |
| @tanstack/react-virtual                        | 10.6 KB |          7% |
| @radix-ui/react-popover                        |  9.7 KB |          6% |
| @tanstack/query-core                           |  8.8 KB |          6% |
| zod (`zod/mini`)                               |  8.3 KB |          6% |
| @tanstack/react-table                          |  8.2 KB |          5% |
| @floating-ui (3 packages, used by the popover) | 12.6 KB |          8% |

The full list is in [`benchmarks/bundle.json`](./benchmarks/bundle.json).

### What changed after the first measurement

The first measurement was 524.7 KB minified and 159.6 KB gzip, with the full `zod` package at
25.0 KB gzip. The shared query schema and the saved-layout validation now use `zod/mini`, which
has the same validation behaviour with a smaller, tree-shakeable API: zod went to 8.3 KB and the
JavaScript total to 142.7 KB gzip (−11%). The server keeps the English error messages it
returns in `400` responses by loading the English locale itself; the browser bundle does not
include any locale.

Splitting React and the other dependencies into separate chunks was tried and not kept: the app
has one screen that needs all of its code at first paint, so splitting adds requests without
loading less. It would pay off with more routes, or for caching across deploys.

## Limitations

- One machine, one run of each script. Medians of 40 (server) or 5 (client) samples reduce
  noise but do not remove it; differences of a few percent, and sub-millisecond values in
  general, are within noise.
- The client runs against `localhost`, so network latency is close to zero. On a real network,
  every click adds a round trip.
- 4× CPU throttling is an approximation of a slower device, not a measurement on one. Mobile
  devices were not measured.
- The scroll test moves the grid programmatically, one step per animation frame. It measures
  rendering cost, not the feel of a trackpad or touch scroll.
- Headless Chromium only; Firefox and Safari were not measured.
- The server keeps the whole dataset in memory. At 1M rows that is about 410 MB of heap, which is
  fine for a demo but would call for a database in a real deployment.
