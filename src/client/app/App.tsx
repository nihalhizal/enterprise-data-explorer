import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { OrdersPage } from '@client/features/orders/OrdersPage';
import { AppShell } from './AppShell';
import { createQueryClient } from './queryClient';

export interface AppProps {
  /** Injected in tests; the app creates its own otherwise. */
  queryClient?: QueryClient;
}

export function App({ queryClient }: AppProps) {
  const [client] = useState(() => queryClient ?? createQueryClient());
  return (
    <QueryClientProvider client={client}>
      <AppShell>
        <OrdersPage />
      </AppShell>
    </QueryClientProvider>
  );
}
