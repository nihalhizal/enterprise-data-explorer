/**
 * Standalone Node server.
 *
 *   node src/server/node.ts                  API only (dev, behind the Vite proxy)
 *   node src/server/node.ts --static dist    API + built frontend (production preview)
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { compress } from 'hono/compress';
import { createApp } from './app.ts';
import { loadDataset, readDatasetConfig } from './dataset.ts';
import { IMMUTABLE_ASSET_CACHE, SECURITY_HEADERS } from './securityHeaders.ts';

const { values: args } = parseArgs({
  options: {
    // The generic PORT variable is deliberately ignored: dev tools often set it for the
    // web server, which would make the API take the frontend's port.
    port: { type: 'string', default: process.env['API_PORT'] ?? '8787' },
    static: { type: 'string' },
  },
});

const port = Number(args.port);
if (!Number.isInteger(port) || port <= 0) throw new Error(`Invalid port "${args.port}"`);

const { store, config, timings } = loadDataset(readDatasetConfig());
console.log(
  `[api] ${config.rows.toLocaleString('en-US')} rows (seed ${config.seed}) · ` +
    `generated in ${timings.generateMs.toFixed(0)} ms · indexed in ${timings.indexMs.toFixed(0)} ms`,
);

const server = new Hono();
server.use(compress());
server.use(async (c, next) => {
  await next();
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) c.res.headers.set(name, value);
});
server.route('/', createApp({ store }));

if (args.static !== undefined) {
  const root = resolve(args.static);
  const indexHtml = resolve(root, 'index.html');
  if (!existsSync(indexHtml)) {
    throw new Error(`No index.html in "${root}". Run "npm run build" first.`);
  }
  const html = readFileSync(indexHtml, 'utf8');
  server.use('/assets/*', async (c, next) => {
    await next();
    if (c.res.ok) c.res.headers.set('Cache-Control', IMMUTABLE_ASSET_CACHE);
  });
  server.use('/*', serveStatic({ root: args.static }));
  // SPA fallback: any other GET renders the app, which handles its own routes.
  server.get('*', (c) => c.html(html));
}

const httpServer = serve({ fetch: server.fetch, port }, (info) => {
  const mode = args.static === undefined ? 'API' : `API + static files from ${args.static}`;
  console.log(`[api] ${mode} listening on http://localhost:${info.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    httpServer.close(() => process.exit(0));
  });
}
