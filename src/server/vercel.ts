/**
 * Vercel Function entry: the same Hono API as the Node server, as a Node.js
 * request listener. `npm run build:vercel` bundles this file into
 * `.vercel/output/functions/api.func`.
 *
 * The dataset is generated once per function instance, on cold start, and reused
 * by every request it serves. For the default 100,000 rows an instance is ready
 * about 1.6 s after it starts on Vercel (from the log line below).
 */
import { getRequestListener } from '@hono/node-server';
import { createApp } from './app.ts';
import { loadDataset, readDatasetConfig } from './dataset.ts';
import { SECURITY_HEADERS } from './securityHeaders.ts';

const { store, config, timings } = loadDataset(readDatasetConfig());
const app = createApp({ store });

// One line per cold start in the function logs, so startup cost can be read
// from real deployments rather than estimated.
console.log(
  `[api] cold start: ${config.rows} rows · generated in ${timings.generateMs.toFixed(0)} ms · ` +
    `indexed in ${timings.indexMs.toFixed(0)} ms · ready ${performance.now().toFixed(0)} ms after process start`,
);

export default getRequestListener(async (request) => {
  const response = await app.fetch(request);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(name, value);
  }
  return response;
});
