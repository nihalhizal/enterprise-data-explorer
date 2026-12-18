# Enterprise Data Explorer

Live demo: https://enterprise-data-explorer-dusky.vercel.app

A server-driven, virtualized data grid for exploring large datasets: server-side filtering,
sorting and pagination, column management, and measured performance.

All data and brand names (e.g. _Kestrel Freight_) are fictional and generated synthetically.

![Orders table filtered by priority and region, sorted by amount](./docs/screenshots/orders-desktop.png)

| Filter editor                                                        | Display panel                                                                               | Phone                                                                |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| ![Amount range filter popover](./docs/screenshots/filter-editor.png) | ![Display panel with row density and column settings](./docs/screenshots/display-panel.png) | ![The orders table on a phone](./docs/screenshots/orders-mobile.png) |

**Read more:** [Architecture](./docs/architecture.md) · [Benchmarks](./docs/benchmarks.md)

## What works today

- **Orders table** – server-driven pagination (50–1,000 rows per page, jump to page),
  click-to-sort column headers with Shift + click for up to three sort keys, loading
  skeletons, a progress bar while the next page loads (the previous page stays visible),
  empty and error states with retry.
- **Row virtualization** – only the rows in view (plus a small overscan) are in the DOM, so a
  1,000-row page renders a few dozen rows. Built with TanStack Virtual.
- **Accessible data grid** – ARIA grid pattern with a single tab stop (roving tabindex),
  arrow-key navigation, `aria-rowcount`/`aria-rowindex` for virtualized and paged rows, and
  `aria-sort` on the primary sort column. The focused row stays mounted while scrolled away,
  so keyboard focus is never lost.
- **Search and filters** – a debounced global search box (`/` focuses it, `Esc` clears it)
  and per-column filters added from a popover: text contains, multi-select lists, number
  ranges and date ranges. Active filters show as chips that can be edited or removed. Input
  is validated with inline, screen-reader-announced messages before it reaches the URL.
- **Shareable URLs** – sort, page, page size, search and filters live in the address bar.
  Links reopen the same view, the back/forward buttons work, and a link with an invalid
  parameter still opens (the bad part is ignored and reported).
- **Query API** – `GET /api/orders` with server-side pagination, multi-column sorting,
  global search and per-column filters. Invalid queries return `400` with issues per
  parameter.
- **Synthetic dataset** – 100,000 deterministic orders by default (configurable up to 2M),
  generated in memory at startup.
- **Query engine** – per-field rank indexes are built once at startup, so single-column sorts
  need no sorting at request time. The engine is tested against a naive reference
  implementation on hundreds of random queries.

- **Column management** – show, hide, reorder and pin columns from the Display panel; resize by
  dragging a header's edge (double-click resets it) or with `Alt` + `←` / `→`. The layout is
  saved in `localStorage` and synced across open tabs; a corrupt or outdated saved layout
  falls back to the default, and "Reset columns" restores it. Pinned columns stay at the
  left edge while scrolling sideways; on screens too narrow for them, pinning pauses so the
  rest of the table can still scroll into view.

- **Row density** – compact (32 px), comfortable (40 px) or spacious (48 px) rows, chosen in the
  Display panel and saved in `localStorage`.
- **Resilient states** – a server error shows a retry panel (temporary failures are retried
  twice first), an empty result explains why and offers to clear the view, and the page
  works under a strict Content Security Policy.
- **Responsive layout** – on large screens the page is exactly one viewport tall: the grid
  takes the remaining height and pagination stays in view. On phones the page scrolls, the
  grid scrolls sideways inside its own frame, and the toolbar and pagination wrap.

Column layout and density are deliberately not part of the URL: sort, search and filters
describe _what_ you are looking at and are worth sharing, while column widths, order and row
density are personal preferences.

### Keyboard shortcuts

| Keys                          | Action                                       |
| ----------------------------- | -------------------------------------------- |
| `/`                           | Focus the search box                         |
| `Esc` in the search box       | Clear the search                             |
| `Tab`                         | Enter or leave the grid (one tab stop)       |
| Arrow keys                    | Move one cell                                |
| `Home` / `End`                | First / last cell in the row                 |
| `Ctrl`/`Cmd` + `Home` / `End` | First / last cell in the grid                |
| `Page Up` / `Page Down`       | Move about one screen of rows                |
| `Enter` / `Space` on a header | Sort; with `Shift`, add a secondary sort key |
| `Alt` + `←` / `→` on a header | Make the column narrower / wider             |

## Performance

Measured on an Apple M2 with the scripts in [`bench/`](./bench); method, full tables and
limitations are in [docs/benchmarks.md](./docs/benchmarks.md).

- **Server, 1M rows:** single-column sorts come from a precomputed index (about 0.01 ms in the
  engine); a two-key sort over all rows takes 15 ms and search plus two filters plus a two-key
  sort 30 ms (median).
- **Browser, 100k rows, production build:** first page of data rendered 83 ms after navigation
  (296 ms with 4× CPU throttling); a 1,000-row page keeps about 20 rows in the DOM and scrolls
  with no long tasks.
- **Bundle:** 142.7 KB of JavaScript and 6.0 KB of CSS, gzipped.

## API

The same readable query string is used by the API and the browser address bar, so any view
can be shared as a link.

```
GET /api/orders?page=2&pageSize=100&sort=amount.desc,id.asc&q=group
               &status=delivered,delayed      # enum: any of the values
               &customer=holdings             # text: contains, case-insensitive
               &amount=1000..5000             # number range: 1000.. | ..5000 | 250
               &createdAt=2025-01-01..        # date range (inclusive)
```

| Parameter    | Meaning                                                      |
| ------------ | ------------------------------------------------------------ |
| `page`       | 1-based page number (default 1)                              |
| `pageSize`   | 1–1000 (default 100)                                         |
| `sort`       | Comma-separated `field.asc` / `field.desc`, max three        |
| `q`          | Search across id, customer, country and sales rep            |
| _field name_ | Filter on that column; the syntax depends on the column type |

Response: `{ rows, pageIndex, pageSize, pageCount, totalRows, totalUnfiltered }`. The
`Server-Timing` header reports the time spent in the query engine. `GET /api/health` returns
`{ status, rows }`.

## Tech stack

- React 19, TypeScript 6 (strict), Vite 8, Tailwind CSS 4
- TanStack Query 5 (server state), TanStack Table 9 (headless table model), TanStack
  Virtual 3 (row virtualization)
- Radix UI Popover (accessible filter popovers)
- Hono API on Node.js 24 (TypeScript runs natively via type stripping, no build step)
- Zod schemas shared by client and server
- Vitest + React Testing Library, Playwright + axe-core
- ESLint (typescript-eslint strict, jsx-a11y strict), Prettier, GitHub Actions CI

## Project structure

```
src/
  shared/   Domain types, query schema, URL encoding – used by client and server
  server/   Hono app, Node entry point, data generator, query engine
  client/   React application
e2e/        Playwright end-to-end and accessibility tests
bench/      Server, browser and bundle benchmarks
scripts/    Vercel build output, README screenshots
docs/       Architecture, benchmark results, screenshots
```

The design, state placement and trade-offs are explained in
[docs/architecture.md](./docs/architecture.md).

## Getting started

Requires Node.js 24 (the repository pins **24.14.0** in `.nvmrc`).

```bash
nvm use
npm install
npm run dev        # web on http://localhost:5173, API on http://localhost:8787
```

Optional settings live in `.env` (see [`.env.example`](./.env.example)): `DATASET_ROWS`,
`DATASET_SEED`, `API_PORT`.

## Scripts

| Command                | What it does                                                  |
| ---------------------- | ------------------------------------------------------------- |
| `npm run dev`          | Start the API (with watch) and the Vite dev server together   |
| `npm run build`        | Typecheck and build the frontend into `dist/`                 |
| `npm run build:vercel` | Build, then write the Vercel deployment to `.vercel/output`   |
| `npm start`            | Serve the built frontend and the API on http://localhost:4173 |
| `npm run typecheck`    | TypeScript project references build (no emit)                 |
| `npm run lint`         | ESLint                                                        |
| `npm run format`       | Format with Prettier                                          |
| `npm test`             | Unit and integration tests (Vitest)                           |
| `npm run test:e2e`     | Playwright end-to-end + axe accessibility checks              |
| `npm run check`        | Typecheck, lint, format check, unit tests and build           |
| `npm run bench:server` | Query engine and API benchmark at 100k and 1M rows            |
| `npm run bench:client` | Browser benchmark of the production build (run `build` first) |
| `npm run bench:bundle` | Bundle size, total and per package                            |
| `npm run screenshots`  | Recreate the README screenshots (run `build` first)           |

Before the first e2e run, install the browser once: `npx playwright install chromium`.

## Deploying to Vercel

The repository deploys to Vercel as is: `vercel.json` runs `npm run build:vercel`, which
writes the static frontend, the API as a single bundled Node.js function and the routing
config in Vercel's Build Output API format. Import the repository in Vercel (no framework
preset, no environment variables needed) or run `vercel deploy`.

`DATASET_ROWS` and `DATASET_SEED` can be set as environment variables. Each function instance
generates the dataset when it starts, so the first request after a cold start is slower
(measured in production below, under [Limitations](#limitations)).

To check the deployment bundle locally, run `npm run build:vercel` and start
`.vercel/output/functions/api.func/index.mjs` with any Node HTTP server; its default export
is a standard request listener.

## Limitations

- The dataset is generated in memory on every server start and is read-only. There is no
  database, no persistence and no authentication; this is a demo of the frontend and query
  design, not a product.
- Text search scans every row (31 ms at 1M rows, 3 ms at the default 100k); it has no index.
- The live demo serves the default 100,000 synthetic orders (`DATASET_ROWS` is not set).
  Larger datasets need memory: about 410 MB of heap at 1M rows, and on the benchmark machine
  about ten times longer to generate and index than 100,000 rows.
- Cold starts: each new function instance builds the dataset before it answers. Measured
  in production on 18 December 2026 (Vercel Functions, Washington region `iad1`):
  - Function logs of seven cold starts show an instance ready 1.36–1.64 s after it started,
    about 0.35 s generating the rows and 1.0 s building the indexes.
  - Two requests from Europe that started a new instance took 2.2 s from the end of the
    TLS handshake to the first byte of the response. Requests to a warm instance, not served
    from the CDN cache, took 0.36–0.53 s on a reused connection, most of it network between
    Europe and Washington.
- Performance was measured on one machine (Apple M2) in headless Chromium; Firefox, Safari
  and real mobile devices were not measured. See [Benchmarks](./docs/benchmarks.md).
- The UI is English only, with US number and date formatting.

## Security and licensing

- **Input:** every query parameter is validated against a shared schema with hard limits
  (page size ≤ 1,000, ≤ 3 sort keys, ≤ 20 filters, text ≤ 100 characters, enum values from a
  fixed list). Invalid requests get a `400` with per-parameter messages; unexpected errors
  get a generic `500` without internal details.
- **Headers:** pages and API responses send a strict Content Security Policy (own origin
  only, no inline scripts or styles), `X-Content-Type-Options`, `X-Frame-Options`,
  `Referrer-Policy`, `Permissions-Policy` and `Cross-Origin-Opener-Policy`. An end-to-end
  test checks that the app runs without CSP violations.
- **No secrets or personal data:** the app has no credentials, cookies or user accounts, and
  all records are generated. Customer and sales-rep names come from Faker's random name
  lists; any resemblance to real companies or people is coincidental. _Kestrel Freight_ is a
  made-up name.
- **Not included:** authentication and rate limiting, since the API is public and read-only.
  A real deployment would add both (for example with the Vercel Firewall).
- **Dependencies:** `npm audit` reports no known vulnerabilities (December 2026). Every
  dependency in the shipped bundle and the API function is MIT or 0BSD licensed; the build
  writes their notices to `third-party-licenses.md` next to the app. MPL-2.0 packages
  (axe-core, Lightning CSS) are build and test tools only and are not distributed.

## How this was built

Built with AI-assisted development (Claude Code). I defined the scope and architecture,
reviewed every change, and can walk through each design decision.

## License

[MIT](./LICENSE)
