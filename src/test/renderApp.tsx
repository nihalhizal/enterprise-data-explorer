import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect } from 'vitest';
import { App } from '@client/app/App';

/** Renders the whole app at `url` with a fresh query cache. */
export function renderApp(url = '/') {
  window.history.replaceState(null, '', url);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity } },
  });
  const user = userEvent.setup();
  render(<App queryClient={queryClient} />);
  return { user };
}

export const table = () => screen.getByRole('grid', { name: 'Orders' });
export const bodyRows = () => within(table()).getAllByRole('row').slice(1);
export const firstIds = (count = 3) =>
  bodyRows()
    .slice(0, count)
    .map((row) => within(row).getAllByRole('gridcell')[0]?.textContent);

export async function waitForRows() {
  await waitFor(() => {
    expect(bodyRows().length).toBeGreaterThan(0);
  });
}
