// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { ApiErrorBody, HealthResponse } from '../shared/api.ts';
import type { OrderPage } from '../shared/query.ts';
import { createApp } from './app.ts';
import { generateOrders } from './data/generateOrders.ts';
import { createOrderStore, type OrderStore } from './query/orderStore.ts';

const rows = generateOrders({ count: 1_500, seed: 7 });
const store = createOrderStore(rows);
const app = createApp({ store });

// The type parameter only annotates the parsed body; responses are asserted in each test.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
async function getJson<T>(path: string, target = app) {
  const response = await target.request(path);
  return { response, body: (await response.json()) as T };
}

describe('GET /api/health', () => {
  it('reports the dataset size', async () => {
    const { response, body } = await getJson<HealthResponse>('/api/health');
    expect(response.status).toBe(200);
    expect(body).toEqual({ status: 'ok', rows: 1_500 });
  });
});

describe('GET /api/orders', () => {
  it('returns the first page with defaults', async () => {
    const { response, body } = await getJson<OrderPage>('/api/orders');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toMatch(/application\/json/);
    expect(body).toMatchObject({
      pageIndex: 0,
      pageSize: 100,
      pageCount: 15,
      totalRows: 1_500,
      totalUnfiltered: 1_500,
    });
    expect(body.rows.map((r) => r.id)).toEqual(rows.slice(0, 100).map((r) => r.id));
  });

  it('applies paging, sorting and filters from the URL', async () => {
    const { body } = await getJson<OrderPage>(
      '/api/orders?page=2&pageSize=5&sort=amount.desc&region=Europe,Africa&amount=1000..',
    );
    const expected = rows
      .filter((r) => (r.region === 'Europe' || r.region === 'Africa') && r.amount >= 1000)
      .sort((a, b) => b.amount - a.amount);
    expect(body.totalRows).toBe(expected.length);
    expect(body.pageIndex).toBe(1);
    expect(body.rows.map((r) => r.id)).toEqual(expected.slice(5, 10).map((r) => r.id));
  });

  it('reports query engine time and allows shared caching', async () => {
    const response = await app.request('/api/orders?pageSize=1');
    expect(response.headers.get('server-timing')).toMatch(
      /^query;desc="Query engine";dur=\d+\.\d{2}$/,
    );
    expect(response.headers.get('cache-control')).toBe('public, max-age=0, s-maxage=3600');
  });

  it('returns 400 with every issue for an invalid query', async () => {
    const { response, body } = await getJson<ApiErrorBody>(
      '/api/orders?page=0&stauts=delivered&amount=abc',
    );
    expect(response.status).toBe(400);
    expect(response.headers.get('cache-control')).toBeNull();
    expect(body.error.code).toBe('INVALID_QUERY');
    expect(body.error.issues?.map((i) => i.param)).toEqual(['page', 'stauts', 'amount']);
  });
});

describe('errors', () => {
  it('returns a JSON 404 for unknown API routes', async () => {
    const { response, body } = await getJson<ApiErrorBody>('/api/unknown');
    expect(response.status).toBe(404);
    expect(body.error).toEqual({ code: 'NOT_FOUND', message: 'No API route for GET /api/unknown' });
  });

  it('returns 405 for unsupported methods on API paths', async () => {
    const response = await app.request('/api/orders', { method: 'POST' });
    expect(response.status).toBe(405);
  });

  it('hides internal error details and reports them to the error hook', async () => {
    const failure = new Error('database password is hunter2');
    const failingStore: OrderStore = {
      size: 0,
      warm: () => undefined,
      query: () => {
        throw failure;
      },
    };
    const onUnexpectedError = vi.fn();
    const failingApp = createApp({ store: failingStore, onUnexpectedError });

    const { response, body } = await getJson<ApiErrorBody>('/api/orders', failingApp);
    expect(response.status).toBe(500);
    expect(body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' } });
    expect(JSON.stringify(body)).not.toContain('hunter2');
    expect(onUnexpectedError).toHaveBeenCalledWith(failure);
  });
});
