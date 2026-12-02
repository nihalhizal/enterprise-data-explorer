import { QueryClient } from '@tanstack/react-query';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@client/app/App';
import { installTestApi, type TestApi } from '../../../test/testApi';

function renderApp(url = '/') {
  window.history.replaceState(null, '', url);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity } },
  });
  const user = userEvent.setup();
  render(<App queryClient={queryClient} />);
  return { user };
}

const table = () => screen.getByRole('grid', { name: 'Orders' });
const bodyRows = () => within(table()).getAllByRole('row').slice(1);
const firstIds = (count = 3) =>
  bodyRows()
    .slice(0, count)
    .map((row) => within(row).getAllByRole('gridcell')[0]?.textContent);
const header = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) });

async function waitForRows() {
  await waitFor(() => {
    expect(bodyRows().length).toBeGreaterThan(0);
  });
}

let api: TestApi;

beforeEach(() => {
  api = installTestApi();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('OrdersPage', () => {
  it('shows a loading state, then the first page and the total count', async () => {
    renderApp();
    expect(screen.getByRole('status', { name: '' })).toHaveTextContent('Loading orders…');
    expect(table()).toHaveAttribute('aria-busy', 'true');

    await waitForRows();
    expect(firstIds()).toEqual(api.orders.slice(0, 3).map((o) => o.id));
    expect(screen.getByText('1,500 orders')).toBeInTheDocument();
    expect(screen.getByText('1–100 of 1,500')).toBeInTheDocument();
    expect(table()).toHaveAttribute('aria-rowcount', '1501');
    expect(table()).toHaveAttribute('aria-busy', 'false');
  });

  it('sorts by a column on click, toggling ascending → descending → off', async () => {
    const { user } = renderApp();
    await waitForRows();
    const byAmount = [...api.orders].sort((a, b) => a.amount - b.amount);

    await user.click(header('Amount'));
    await waitFor(() => {
      expect(firstIds(1)).toEqual([byAmount[0]?.id]);
    });
    expect(window.location.search).toBe('?sort=amount.asc');
    expect(header('Amount').closest('[role=columnheader]')).toHaveAttribute(
      'aria-sort',
      'ascending',
    );

    await user.click(header('Amount'));
    await waitFor(() => {
      expect(firstIds(1)).toEqual([byAmount.at(-1)?.id]);
    });
    expect(window.location.search).toBe('?sort=amount.desc');

    await user.click(header('Amount'));
    await waitFor(() => {
      expect(window.location.search).toBe('');
    });
    expect(header('Amount').closest('[role=columnheader]')).not.toHaveAttribute('aria-sort');
  });

  it('adds secondary sort keys with Shift + click', async () => {
    const { user } = renderApp('/?sort=status.asc');
    await waitForRows();

    await user.keyboard('{Shift>}');
    await user.click(header('Amount'));
    await user.keyboard('{/Shift}');

    await waitFor(() => {
      expect(window.location.search).toBe('?sort=status.asc,amount.asc');
    });
    expect(header('Amount')).toHaveAccessibleName(/sorted ascending, sort priority 2/);
  });

  it('pages through results and keeps the first visible row when the page size changes', async () => {
    const { user } = renderApp();
    await waitForRows();

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => {
      expect(firstIds(1)).toEqual([api.orders[100]?.id]);
    });
    expect(window.location.search).toBe('?page=2');
    expect(screen.getByText('101–200 of 1,500')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Last page' }));
    await waitFor(() => {
      expect(screen.getByText('1,401–1,500 of 1,500')).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();

    await user.selectOptions(screen.getByLabelText('Rows per page'), '500');
    await waitFor(() => {
      expect(screen.getByText('1,001–1,500 of 1,500')).toBeInTheDocument();
    });
    expect(window.location.search).toBe('?page=3&pageSize=500');
  });

  it('jumps to a typed page number, clamped to the valid range', async () => {
    const { user } = renderApp();
    await waitForRows();

    const input = screen.getByLabelText('Page number');
    await user.clear(input);
    await user.type(input, '99{Enter}');
    await waitFor(() => {
      expect(window.location.search).toBe('?page=15');
    });
    expect(input).toHaveValue('15');
  });

  it('restores state from the URL and follows browser back/forward', async () => {
    const { user } = renderApp('/?page=2&sort=amount.desc');
    await waitForRows();
    const byAmountDesc = [...api.orders].sort((a, b) => b.amount - a.amount);
    expect(firstIds(1)).toEqual([byAmountDesc[100]?.id]);

    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => {
      expect(firstIds(1)).toEqual([byAmountDesc[200]?.id]);
    });

    act(() => {
      window.history.back();
    });
    await waitFor(() => {
      expect(firstIds(1)).toEqual([byAmountDesc[100]?.id]);
    });
  });

  it('ignores invalid link parameters, says so, and cleans up the URL', async () => {
    renderApp('/?stauts=x&sort=amount.desc&amount=abc');
    await waitForRows();
    expect(
      screen.getByText(/Some parts of the link were invalid and have been ignored: stauts, amount/),
    ).toBeInTheDocument();
    expect(window.location.search).toBe('?sort=amount.desc');
  });

  it('moves an out-of-range page back to the last page', async () => {
    renderApp('/?page=999');
    await waitFor(() => {
      expect(window.location.search).toBe('?page=15');
    });
    expect(screen.getByText('1,401–1,500 of 1,500')).toBeInTheDocument();
  });

  it('shows an empty state that clears filters but keeps the sort', async () => {
    const { user } = renderApp('/?customer=zzzz-no-match&sort=amount.desc');
    expect(await screen.findByText('No orders match this view')).toBeInTheDocument();
    expect(screen.getByText('0 of 1,500 orders')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear search and filters' }));
    await waitForRows();
    expect(window.location.search).toBe('?sort=amount.desc');
  });

  it('shows an error with a working retry when loading fails', async () => {
    let failing = true;
    vi.unstubAllGlobals();
    api = installTestApi({ failWith: () => (failing ? 500 : undefined) });
    const { user } = renderApp();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Orders could not be loaded');
    // Server errors are retried automatically before the error is shown.
    expect(api.requests).toHaveLength(3);

    failing = false;
    await user.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitForRows();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('OrdersPage – virtualization and keyboard', () => {
  const tabStops = () =>
    [...table().querySelectorAll<HTMLElement>('[tabindex]')].filter((el) => el.tabIndex === 0);

  it('renders only the rows in view for a 1,000-row page', async () => {
    renderApp('/?pageSize=1000');
    await waitForRows();
    const rendered = bodyRows();
    // 800px viewport / 40px rows ≈ 19 rows, plus overscan.
    expect(rendered.length).toBeGreaterThan(10);
    expect(rendered.length).toBeLessThan(50);
    expect(rendered[0]).toHaveAttribute('aria-rowindex', '2');
    expect(table()).toHaveAttribute('aria-rowcount', '1501');
    expect(table()).toHaveAttribute('aria-colcount', '13');
  });

  it('has exactly one tab stop and moves focus with the arrow keys', async () => {
    const { user } = renderApp();
    await waitForRows();
    expect(tabStops()).toHaveLength(1);

    await user.tab(); // skip link
    await user.tab();
    expect(document.activeElement).toBe(header('Order ID'));

    await user.keyboard('{ArrowDown}');
    expect(document.activeElement).toHaveAttribute('role', 'gridcell');
    expect(document.activeElement).toHaveTextContent(api.orders[0]?.id ?? '');

    await user.keyboard('{ArrowRight}');
    expect(document.activeElement).toHaveTextContent(api.orders[0]?.customer ?? '');

    await user.keyboard('{End}');
    expect(document.activeElement).toHaveTextContent(api.orders[0]?.salesRep ?? '');
    expect(tabStops()).toEqual([document.activeElement]);

    await user.keyboard('{ArrowUp}');
    expect(document.activeElement).toBe(header('Sales rep'));
  });

  it('keeps focus on a row far outside the rendered window', async () => {
    const { user } = renderApp('/?pageSize=1000');
    await waitForRows();
    header('Order ID').focus();

    await user.keyboard('{Control>}{End}{/Control}');
    const focused = document.activeElement;
    expect(focused).toHaveAttribute('role', 'gridcell');
    expect(focused?.closest('[role=row]')).toHaveAttribute('aria-rowindex', '1001');
    expect(focused).toHaveTextContent(api.orders[999]?.salesRep ?? '');

    await user.keyboard('{Control>}{Home}{/Control}');
    expect(document.activeElement).toBe(header('Order ID'));
  });

  it('makes a clicked cell the active cell', async () => {
    const { user } = renderApp();
    await waitForRows();
    const cell = within(bodyRows()[2] as HTMLElement).getAllByRole('gridcell')[1] as HTMLElement;

    await user.click(cell);
    expect(cell).toHaveAttribute('tabindex', '0');
    expect(tabStops()).toEqual([cell]);
  });

  it('sorts from the keyboard with Enter on a header', async () => {
    const { user } = renderApp();
    await waitForRows();
    header('Amount').focus();

    await user.keyboard('{Enter}');
    await waitFor(() => {
      expect(window.location.search).toBe('?sort=amount.asc');
    });
    expect(document.activeElement).toBe(header('Amount'));
  });
});
