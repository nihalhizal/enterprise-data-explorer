import type { QueryIssue } from './searchParams.ts';

export const API_ROUTES = {
  health: '/api/health',
  orders: '/api/orders',
} as const;

export type ApiErrorCode = 'INVALID_QUERY' | 'NOT_FOUND' | 'INTERNAL_ERROR';

/** Every non-2xx API response has this shape. */
export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    issues?: QueryIssue[];
  };
}

export interface HealthResponse {
  status: 'ok';
  rows: number;
}
