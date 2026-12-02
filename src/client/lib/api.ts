import { API_ROUTES, type ApiErrorBody, type ApiErrorCode } from '@shared/api';
import type { OrderPage, OrderQuery } from '@shared/query';
import { orderQueryToSearchParams, type QueryIssue } from '@shared/searchParams';

/** A request that reached the server and got a non-2xx answer, or never got one. */
export class ApiError extends Error {
  readonly status: number | undefined;
  readonly code: ApiErrorCode | 'NETWORK_ERROR' | 'UNEXPECTED_RESPONSE';
  readonly issues: QueryIssue[];

  constructor(
    message: string,
    options: {
      status?: number;
      code: ApiError['code'];
      issues?: QueryIssue[];
      cause?: unknown;
    },
  ) {
    super(message, { cause: options.cause });
    this.name = 'ApiError';
    this.status = options.status;
    this.code = options.code;
    this.issues = options.issues ?? [];
  }

  /** Server errors and network failures are worth retrying; bad requests are not. */
  get isRetryable(): boolean {
    return this.status === undefined || this.status >= 500;
  }
}

export function ordersUrl(query: OrderQuery): string {
  const params = orderQueryToSearchParams(query).toString();
  return params ? `${API_ROUTES.orders}?${params}` : API_ROUTES.orders;
}

export async function fetchOrders(query: OrderQuery, signal?: AbortSignal): Promise<OrderPage> {
  let response: Response;
  try {
    response = await fetch(ordersUrl(query), {
      headers: { Accept: 'application/json' },
      ...(signal ? { signal } : {}),
    });
  } catch (cause) {
    // Let React Query see aborts as aborts, not as failures.
    if (signal?.aborted) throw cause;
    throw new ApiError('Could not reach the server. Check your connection and try again.', {
      code: 'NETWORK_ERROR',
      cause,
    });
  }

  if (!response.ok) {
    const body = await readJson(response);
    if (isApiErrorBody(body)) {
      throw new ApiError(body.error.message, {
        status: response.status,
        code: body.error.code,
        ...(body.error.issues ? { issues: body.error.issues } : {}),
      });
    }
    throw new ApiError(`The server responded with status ${response.status}.`, {
      status: response.status,
      code: 'UNEXPECTED_RESPONSE',
    });
  }

  const body = await readJson(response);
  if (!isOrderPage(body)) {
    throw new ApiError('The server sent a response this app does not understand.', {
      status: response.status,
      code: 'UNEXPECTED_RESPONSE',
    });
  }
  return body;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

function isApiErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false;
  const error = value.error;
  return typeof error === 'object' && error !== null && 'message' in error && 'code' in error;
}

/** Shallow structural check; the server is trusted, this guards against proxies and HTML errors. */
function isOrderPage(value: unknown): value is OrderPage {
  if (typeof value !== 'object' || value === null) return false;
  const page = value as Record<string, unknown>;
  return (
    Array.isArray(page['rows']) &&
    typeof page['totalRows'] === 'number' &&
    typeof page['pageIndex'] === 'number' &&
    typeof page['pageCount'] === 'number'
  );
}
