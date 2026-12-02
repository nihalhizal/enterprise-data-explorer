# Enterprise Data Explorer

A server-driven, virtualized data grid for exploring large datasets: server-side filtering,
sorting and pagination, column management, and measured performance.

> **Status:** in active development. This README describes only what is already in the
> repository and is updated at every milestone.

All data and brand names (e.g. _Kestrel Freight_) are fictional and generated synthetically.

## Tech stack (current)

- React 19, TypeScript 6 (strict), Vite 8
- Tailwind CSS 4
- Vitest + React Testing Library, Playwright + axe-core
- ESLint (typescript-eslint strict, jsx-a11y strict), Prettier
- GitHub Actions CI

## Getting started

Requires Node.js 22.12+ (the repository pins **24.14.0** in `.nvmrc`).

```bash
nvm use
npm install
npm run dev        # http://localhost:5173
```

## Scripts

| Command             | What it does                                        |
| ------------------- | --------------------------------------------------- |
| `npm run dev`       | Start the Vite dev server                           |
| `npm run build`     | Typecheck and build for production into `dist/`     |
| `npm run preview`   | Serve the production build on http://localhost:4173 |
| `npm run typecheck` | TypeScript project references build (no emit)       |
| `npm run lint`      | ESLint                                              |
| `npm run format`    | Format with Prettier                                |
| `npm test`          | Unit and component tests (Vitest)                   |
| `npm run test:e2e`  | Playwright end-to-end + axe accessibility checks    |
| `npm run check`     | Typecheck, lint, format check, unit tests and build |

Before the first e2e run, install the browser once: `npx playwright install chromium`.

## License

[MIT](./LICENSE)
