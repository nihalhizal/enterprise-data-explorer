# Architecture

Enterprise Data Explorer is a single-page React app over a small HTTP API. The browser never
holds the dataset: it asks the server for one page at a time, already filtered and sorted.
This page explains how the parts fit together and why they are built the way they are.

## Overview

```mermaid
flowchart LR
  subgraph Browser
    URL[Address bar<br/>?status=delayed&sort=amount.desc]
    LS[(localStorage<br/>columns, density)]
    UI[OrdersPage<br/>toolbar · grid · pagination]
    RQ[TanStack Query<br/>cache per query]
  end
  subgraph Server
    API[Hono app<br/>GET /api/orders]
    Schema[Shared Zod schema<br/>validation]
    Engine[OrderStore<br/>indexes · filters · sort]
    Data[(Synthetic orders<br/>in memory)]
  end
  URL <--> UI
  LS <--> UI
  UI --> RQ
  RQ -- same query string --> API
  API --> Schema --> Engine --> Data
```

The code is split into three folders with one rule: `shared/` imports nothing from the other
two.

| Folder        | Contains                                                                                     | Runs in        |
| ------------- | -------------------------------------------------------------------------------------------- | -------------- |
| `src/shared/` | Domain types, the query schema, the URL encoding of a query, API types                       | Browser + Node |
| `src/server/` | Hono app, data generator, query engine, Node server and Vercel Function entries              | Node           |
| `src/client/` | React app: `app/` (shell, providers), `features/orders/` (the screen), `components/`, `lib/` | Browser        |

## One query, two places

A view is described by an `OrderQuery`: page, page size, up to three sort keys, a search term
and per-column filters. `src/shared/searchParams.ts` encodes it as a readable query string:

```
?page=2&pageSize=100&sort=amount.desc,id.asc&q=group&status=delivered,delayed&amount=1000..5000
```

The same string is the browser's address bar and the API request, so any view is a shareable
link, and any link can be replayed with `curl`. Both ends validate it with the same schema
(`src/shared/query.ts`):

- The **server** rejects an invalid query with `400` and a list of issues per parameter.
- The **client** drops the invalid parts of a link, opens the rest, tells the user what was
  ignored, and rewrites the address bar without them (`replace`, so Back still works).

## State: where each piece lives

| State                                   | Lives in                                 | Why                                                                         |
| --------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------- |
| Sort, page, page size, search, filters  | The URL (`useUrlOrderQuery`)             | It describes _what_ you are looking at: shareable, bookmarkable, Back works |
| Server data                             | TanStack Query cache, keyed by the query | Caching, cancellation, retries and loading states without custom code       |
| Column order, visibility, pins, widths  | `localStorage` (`useColumnLayout`)       | A personal preference, not part of a shared link                            |
| Row density                             | `localStorage` (`density.ts`)            | Same                                                                        |
| Popover open state, draft filter values | Component state                          | Local and short-lived                                                       |

There is no global store. `useUrlOrderQuery` reads `location.search` with
`useSyncExternalStore`, so the URL is the single source of truth and there is nothing to keep
in sync. The two `localStorage` settings use a small `createPersistentStore` helper
(`src/client/lib/persistentStore.ts`): it validates what it reads, falls back to defaults
when the stored value is corrupt or from an older version, keeps working in memory when
storage is unavailable, and follows changes made in other tabs.

## Loading data

`useOrders` wraps `useQuery`:

- **`keepPreviousData`**: while the next page loads, the current one stays on screen with a
  progress bar instead of flashing a skeleton.
- **`staleTime: Infinity`**: the dataset does not change while the app is open, so going back
  to a view is instant.
- **Request cancellation**: TanStack Query passes an `AbortSignal` to `fetch`, so a request
  that is no longer needed (fast typing, quick paging) is cancelled.
- **Retries** only for network errors and `5xx` responses (twice); a `4xx` will fail the same
  way again and is shown right away.

Search input is debounced and only the first change of a search adds a history entry;
refining the term replaces it, so Back does not step through every pause in typing.

## Rendering the grid

- **TanStack Table** is used headless: it provides the column model (order, visibility,
  sizing) and sort state; all markup is our own.
- **TanStack Virtual** renders only the rows in view plus a small overscan. A 1,000-row page
  keeps about 20 rows in the DOM ([benchmarks](./benchmarks.md#client-production-build-in-the-browser)).
- **CSS grid rows** share one `grid-template-columns`, so header and body columns always line
  up, and column widths change without re-rendering cells.
- **Pinned columns** use `position: sticky` with offsets computed from the widths. When the
  pinned columns would take more than 60% of the grid's width (a phone), pinning pauses so
  the rest of the table can still be scrolled into view.

### Accessibility

The table follows the ARIA grid pattern:

- One tab stop for the whole grid (roving `tabindex`); arrow keys, `Home`/`End`,
  `Ctrl`+`Home`/`End` and `Page Up`/`Page Down` move between cells.
- `aria-rowcount` and `aria-rowindex` describe the full result set, so a screen reader
  announces "row 4,201 of 9,485" even though only a few rows exist in the DOM.
- The focused row stays mounted while it is scrolled out of view, so focus is never lost to
  virtualization.
- `aria-sort` on the primary sort column. The result count is a status region, and column
  moves and resizes are announced through live regions.
- Popovers (Radix) move focus into the panel and return it to the button that opened them;
  removing a filter chip sends focus to "Add filter" instead of losing it. Filter input
  errors are linked with `aria-describedby` and announced.

`eslint-plugin-jsx-a11y` (strict) runs on every commit, and axe-core checks the main screen,
the popovers and the error and empty states in end-to-end tests, on desktop and mobile
viewports.

## The server

### API

`src/server/app.ts` creates a Hono app with no Node-specific code. It is mounted by two
entries:

- `src/server/node.ts`: a Node server for development (behind the Vite proxy) and for
  `npm start`, which also serves the built frontend.
- `src/server/vercel.ts`: a Vercel Function, bundled into one file by
  `scripts/build-vercel.ts`.

Responses carry a `Server-Timing` header with the time spent in the query engine, and
`Cache-Control: s-maxage=3600`, since the dataset never changes during a deployment. Errors
never expose internals: unexpected exceptions are logged and answered with a generic `500`.

### Dataset

`generateOrders` builds deterministic synthetic orders from a seed with Faker and a seeded
random generator (100,000 by default, up to 2,000,000 via `DATASET_ROWS`). Every server
instance generates the same data, so serverless instances agree with each other without a
database.

### Query engine

`src/server/query/orderStore.ts` answers a query in three steps:

1. **Filter.** Predicates run on typed columns (enum codes in `Uint8Array`, numbers in
   `Float64Array`, dates as day numbers in `Int32Array`), cheapest first, so most rows are
   rejected by an integer comparison.
2. **Sort.** At startup every field gets a dense rank per row (equal values, equal rank) and a
   precomputed ascending order. A single-key sort without filters is that order, read
   forwards or backwards: no sorting at request time. Otherwise the matches are sorted by
   rank, with a stable counting sort per key or a comparison sort, whichever is cheaper for
   the result size.
3. **Page.** Only the requested slice is turned into row objects.

The engine is tested against a naive reference implementation on hundreds of random queries.
Measured effect of the design, before and after: [benchmarks](./benchmarks.md#server-query-engine).

## Deployment

`npm run build:vercel` writes `.vercel/output` in Vercel's
[Build Output API](https://vercel.com/docs/build-output-api) format: the static frontend,
the API as one bundled Node.js function (about 0.5 MB, no `node_modules`), and a routing
config. `vercel.json` only points Vercel at that command. Producing the output ourselves
keeps the deployment independent of framework detection and lets the exact function bundle
be started and tested locally.

Both the Node server and the Vercel config send the same security headers
(`src/server/securityHeaders.ts`): a Content Security Policy that allows only the app's own
origin, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`
and `Cross-Origin-Opener-Policy`. Hashed assets under `/assets/` are cached for a year.

## Testing

| Layer         | Tool                                     | What it covers                                                                             |
| ------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------ |
| Unit          | Vitest                                   | URL encoding, schema, generator, query engine (against a reference), layout and grid logic |
| Component     | Vitest + Testing Library                 | The real app against the real Hono app in process (no mocked API)                          |
| End-to-end    | Playwright, Chromium desktop and Pixel 7 | Main flows on the production build, error and empty states, CSP                            |
| Accessibility | axe-core in Playwright                   | WCAG 2.2 AA rules on the main screen, popovers, error and empty states                     |
| Performance   | Scripts in `bench/`                      | Engine and API timings, browser rendering, bundle size ([results](./benchmarks.md))        |

## Trade-offs

- **In-memory data instead of a database.** It keeps the demo self-contained and makes the
  engine the interesting part. A real product would push filtering and sorting into a
  database; the API contract would not change.
- **Server-side everything.** Sorting and filtering 100,000 rows in the browser would also be
  possible, but it would mean downloading all of them and would not scale to the 1M-row case.
  The server-side design keeps the client's memory and bundle independent of dataset size.
- **No global state library.** The URL, TanStack Query and two small persistent stores cover
  every piece of state; a store would add a second source of truth.
- **Hand-written grid on headless libraries** instead of a full data-grid component, so the
  accessibility, virtualization and layout behaviour are explicit and tested.
