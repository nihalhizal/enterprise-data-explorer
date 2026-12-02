import { Hono } from 'hono';
import * as z from 'zod/mini';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import {
  API_ROUTES,
  type ApiErrorBody,
  type ApiErrorCode,
  type HealthResponse,
} from '../shared/api.ts';
import type { OrderPage } from '../shared/query.ts';
import { parseOrderSearchParams } from '../shared/searchParams.ts';
import type { OrderStore } from './query/orderStore.ts';

export interface AppOptions {
  store: OrderStore;
  /** Called for unexpected errors; defaults to `console.error`. */
  onUnexpectedError?: (error: unknown) => void;
}

// The shared schemas use Zod's mini build, which has no messages built in. API
// clients get English validation messages; the browser bundle stays without them.
z.config(z.locales.en());

/**
 * The dataset is immutable for the lifetime of a deployment, so a shared
 * cache (CDN) may keep responses; browsers always revalidate.
 */
const CACHE_CONTROL = 'public, max-age=0, s-maxage=3600';

/** HTTP API. Runtime-agnostic: used by the Node server and serverless entry. */
export function createApp({ store, onUnexpectedError = console.error }: AppOptions): Hono {
  const app = new Hono();

  app.get(API_ROUTES.health, (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json<HealthResponse>({ status: 'ok', rows: store.size });
  });

  app.get(API_ROUTES.orders, (c) => {
    const parsed = parseOrderSearchParams(new URL(c.req.url).searchParams);
    if (!parsed.success) {
      return c.json<ApiErrorBody>(
        {
          error: {
            code: 'INVALID_QUERY',
            message: 'The query parameters are invalid.',
            issues: parsed.issues,
          },
        },
        400,
      );
    }

    const start = performance.now();
    const page = store.query(parsed.query);
    const duration = performance.now() - start;

    c.header('Server-Timing', `query;desc="Query engine";dur=${duration.toFixed(2)}`);
    c.header('Cache-Control', CACHE_CONTROL);
    return c.json<OrderPage>(page);
  });

  app.all('/api/*', (c) =>
    errorResponse(c.req.method === 'GET' || c.req.method === 'HEAD' ? 404 : 405, {
      code: 'NOT_FOUND',
      message: `No API route for ${c.req.method} ${new URL(c.req.url).pathname}`,
    }),
  );

  app.onError((error) => {
    onUnexpectedError(error);
    // Never leak internals (stack traces, messages) to clients.
    return errorResponse(500, { code: 'INTERNAL_ERROR', message: 'Something went wrong.' });
  });

  return app;
}

function errorResponse(
  status: ContentfulStatusCode,
  error: { code: ApiErrorCode; message: string },
): Response {
  const body: ApiErrorBody = { error };
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=UTF-8', 'Cache-Control': 'no-store' },
  });
}
