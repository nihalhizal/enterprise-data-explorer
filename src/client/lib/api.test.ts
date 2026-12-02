import { orderQuerySchema } from '@shared/query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, fetchOrders, ordersUrl } from './api';

const query = orderQuerySchema.parse({ sort: [{ field: 'amount', direction: 'desc' }] });
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ordersUrl', () => {
  it('builds the API URL from the query', () => {
    expect(ordersUrl(query)).toBe('/api/orders?sort=amount.desc');
    expect(ordersUrl(orderQuerySchema.parse({}))).toBe('/api/orders');
  });
});

describe('fetchOrders', () => {
  it('returns the page on success', async () => {
    const page = {
      rows: [],
      pageIndex: 0,
      pageSize: 100,
      pageCount: 1,
      totalRows: 0,
      totalUnfiltered: 0,
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(page)));
    await expect(fetchOrders(query)).resolves.toEqual(page);
  });

  it('turns an API error body into an ApiError with issues', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        json(
          {
            error: {
              code: 'INVALID_QUERY',
              message: 'The query parameters are invalid.',
              issues: [{ param: 'page', message: 'Must be a whole number of 1 or more' }],
            },
          },
          400,
        ),
      ),
    );
    const error = await fetchOrders(query).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: 'INVALID_QUERY', isRetryable: false });
    expect((error as ApiError).issues).toHaveLength(1);
  });

  it('handles non-JSON error responses, e.g. from a proxy', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 502 })),
    );
    await expect(fetchOrders(query)).rejects.toMatchObject({
      status: 502,
      code: 'UNEXPECTED_RESPONSE',
      isRetryable: true,
    });
  });

  it('rejects a 200 response with an unexpected shape', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ hello: 'world' })));
    await expect(fetchOrders(query)).rejects.toMatchObject({ code: 'UNEXPECTED_RESPONSE' });
  });

  it('reports network failures as retryable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchOrders(query)).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      isRetryable: true,
    });
  });

  it('passes aborts through untouched', async () => {
    const controller = new AbortController();
    const abortError = new DOMException('Aborted', 'AbortError');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(() => {
        controller.abort();
        return Promise.reject(abortError);
      }),
    );
    await expect(fetchOrders(query, controller.signal)).rejects.toBe(abortError);
  });
});
