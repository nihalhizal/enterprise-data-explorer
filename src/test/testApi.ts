import { vi } from 'vitest';
import { createApp } from '../server/app.ts';
import { generateOrders } from '../server/data/generateOrders.ts';
import { createOrderStore } from '../server/query/orderStore.ts';
import type { Order } from '../shared/orders.ts';

export interface TestApiOptions {
  rows?: number;
  seed?: number;
  /** Return this status (with an API error body) instead of calling the real app. */
  failWith?: () => number | undefined;
}

export interface TestApi {
  orders: Order[];
  requests: string[];
}

/**
 * Replaces `fetch` with the real Hono API running in-process, so component
 * tests exercise the actual client/server contract without a network.
 */
export function installTestApi({ rows = 1_500, seed = 7, failWith }: TestApiOptions = {}): TestApi {
  const orders = generateOrders({ count: rows, seed });
  const store = createOrderStore(orders);
  const app = createApp({ store, onUnexpectedError: () => undefined });
  const requests: string[] = [];

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    requests.push(url);
    init?.signal?.throwIfAborted();
    const status = failWith?.();
    if (status !== undefined) {
      return new Response(
        JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } }),
        { status, headers: { 'Content-Type': 'application/json' } },
      );
    }
    return app.request(url, init);
  });

  return { orders, requests };
}
