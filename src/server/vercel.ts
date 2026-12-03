/**
 * Vercel Function entry: the same Hono API as the Node server, as a Node.js
 * request listener. `npm run build:vercel` bundles this file into
 * `.vercel/output/functions/api.func`.
 *
 * The dataset is generated once per function instance (on cold start, about
 * 0.35 s for the default 100,000 rows) and reused by every request it serves.
 */
import { getRequestListener } from '@hono/node-server';
import { createApp } from './app.ts';
import { loadDataset, readDatasetConfig } from './dataset.ts';
import { SECURITY_HEADERS } from './securityHeaders.ts';

const { store } = loadDataset(readDatasetConfig());
const app = createApp({ store });

export default getRequestListener(async (request) => {
  const response = await app.fetch(request);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    response.headers.set(name, value);
  }
  return response;
});
