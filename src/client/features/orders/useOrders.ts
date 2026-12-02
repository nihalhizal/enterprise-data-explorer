import type { OrderQuery } from '@shared/query';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ApiError, fetchOrders } from '@client/lib/api';

export const ordersQueryKey = (query: OrderQuery) => ['orders', query] as const;

export function useOrders(query: OrderQuery) {
  return useQuery({
    queryKey: ordersQueryKey(query),
    queryFn: ({ signal }) => fetchOrders(query, signal),
    // Keep showing the previous page while the next one loads, instead of a blank table.
    placeholderData: keepPreviousData,
    // The dataset does not change while the app is open.
    staleTime: Infinity,
    retry: (failureCount, error) =>
      failureCount < 2 && (!(error instanceof ApiError) || error.isRetryable),
  });
}
