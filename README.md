# Enterprise Data Explorer

A server-driven, virtualized data grid for exploring large datasets: server-side filtering,
sorting and pagination, column management, and measured performance.

> **Status:** in active development. This README describes only what is already in the
> repository and is updated at every milestone.

All data and brand names (e.g. _Kestrel Freight_) are fictional and generated synthetically.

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
docs/       Benchmark results
```

## Getting started

Requires Node.js 22.12+ (the repository pins **24.14.0** in `.nvmrc`).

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

Before the first e2e run, install the browser once: `npx playwright install chromium`.

## License

[MIT](./LICENSE)
