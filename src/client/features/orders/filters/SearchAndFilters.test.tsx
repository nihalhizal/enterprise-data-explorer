import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatInteger } from '@client/lib/format';
import { installTestApi, type TestApi } from '../../../../test/testApi';
import { bodyRows, renderApp, waitForRows } from '../../../../test/renderApp';

const searchBox = () => screen.getByRole('searchbox', { name: 'Search orders' });
const countStatus = () => screen.getByText(/of 1,500 orders$/);
const addFilterButton = () => screen.getByRole('button', { name: 'Add filter' });
const columnOption = async (name: string) =>
  within(await screen.findByRole('dialog', { name: 'Filter by column' })).getByRole('button', {
    name: new RegExp(`^${name}`),
  });

let api: TestApi;

beforeEach(() => {
  api = installTestApi();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('global search', () => {
  it('applies the search after typing pauses, adding one history entry', async () => {
    const { user } = renderApp();
    await waitForRows();
    const historyLength = window.history.length;
    const term = 'berg';
    const expected = api.orders.filter((o) =>
      [o.id, o.customer, o.country, o.salesRep].some((v) => v.toLowerCase().includes(term)),
    ).length;

    await user.type(searchBox(), 'be');
    await waitFor(() => {
      expect(window.location.search).toBe('?q=be');
    });
    await user.type(searchBox(), 'rg');
    await waitFor(() => {
      expect(window.location.search).toBe('?q=berg');
    });
    // Refining a search replaces the entry instead of stacking one per pause.
    expect(window.history.length).toBe(historyLength + 1);
    await waitFor(() => {
      expect(countStatus()).toHaveTextContent(`${formatInteger(expected)} of 1,500 orders`);
    });
  });

  it('clears with Escape and with the clear button', async () => {
    const { user } = renderApp('/?q=berg');
    await waitForRows();
    expect(searchBox()).toHaveValue('berg');

    await user.click(searchBox());
    await user.keyboard('{Escape}');
    expect(searchBox()).toHaveValue('');
    await waitFor(() => {
      expect(window.location.search).toBe('');
    });

    await user.type(searchBox(), 'x{Enter}');
    expect(window.location.search).toBe('?q=x');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(window.location.search).toBe('');
    expect(searchBox()).toHaveFocus();
  });

  it('follows the URL when the user goes back', async () => {
    const { user } = renderApp();
    await waitForRows();
    await user.type(searchBox(), 'berg{Enter}');
    expect(window.location.search).toBe('?q=berg');

    act(() => {
      window.history.back();
    });
    await waitFor(() => {
      expect(searchBox()).toHaveValue('');
    });
  });

  it('focuses the search box with "/" unless the user is typing elsewhere', async () => {
    const { user } = renderApp();
    await waitForRows();
    await user.keyboard('/');
    expect(searchBox()).toHaveFocus();
    expect(searchBox()).toHaveValue('');

    await user.click(screen.getByLabelText('Page number'));
    await user.keyboard('/');
    expect(searchBox()).not.toHaveFocus();
  });
});

describe('column filters', () => {
  it('adds a list filter from the popover and shows it as a chip', async () => {
    const { user } = renderApp();
    await waitForRows();

    await user.click(addFilterButton());
    await user.click(await columnOption('Status'));
    const editor = screen.getByRole('dialog', { name: 'Filter by Status' });
    expect(within(editor).getByRole('checkbox', { name: 'Pending' })).toHaveFocus();
    await user.click(within(editor).getByRole('checkbox', { name: 'Delayed' }));
    await user.click(within(editor).getByRole('button', { name: 'Apply' }));

    expect(window.location.search).toBe('?status=delayed');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(addFilterButton()).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Edit filter Status: Delayed' })).toBeVisible();

    const delayed = api.orders.filter((o) => o.status === 'delayed').length;
    await waitFor(() => {
      expect(countStatus()).toHaveTextContent(`${formatInteger(delayed)} of 1,500 orders`);
    });
    for (const row of bodyRows()) {
      expect(within(row).getAllByRole('gridcell')[2]).toHaveTextContent('Delayed');
    }
  });

  it('explains invalid input and keeps the URL unchanged', async () => {
    const { user } = renderApp();
    await waitForRows();

    await user.click(addFilterButton());
    await user.click(await columnOption('Amount'));
    const min = screen.getByLabelText('Minimum (USD)');
    expect(min).toHaveFocus();
    await user.type(min, '500');
    await user.type(screen.getByLabelText('Maximum (USD)'), '100{Enter}');

    expect(min).toHaveAccessibleDescription('The minimum must not be greater than the maximum.');
    expect(min).toHaveAttribute('aria-invalid', 'true');
    expect(min).toHaveFocus();
    expect(window.location.search).toBe('');

    // Going back keeps the popover open on the column list, focused on the column.
    await user.click(screen.getByRole('button', { name: 'Back' }));
    expect(await columnOption('Amount')).toHaveFocus();
  });

  it('edits, removes and clears filters from their chips', async () => {
    const { user } = renderApp('/?status=delayed&region=Europe');
    await waitForRows();

    await user.click(screen.getByRole('button', { name: 'Edit filter Status: Delayed' }));
    const editor = await screen.findByRole('dialog', { name: 'Filter by Status' });
    expect(within(editor).getByRole('checkbox', { name: 'Delayed' })).toBeChecked();
    await user.click(within(editor).getByRole('checkbox', { name: 'Pending' }));
    await user.click(within(editor).getByRole('button', { name: 'Apply' }));
    expect(window.location.search).toBe('?status=pending,delayed&region=Europe');

    await user.click(screen.getByRole('button', { name: 'Remove filter Region: Europe' }));
    expect(window.location.search).toBe('?status=pending,delayed');
    expect(addFilterButton()).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(window.location.search).toBe('');
    expect(screen.queryByRole('list', { name: 'Active filters' })).not.toBeInTheDocument();
    expect(addFilterButton()).toHaveFocus();
  });

  it('resets to the first page when a filter changes', async () => {
    const { user } = renderApp('/?page=3');
    await waitForRows();
    await user.click(addFilterButton());
    await user.click(await columnOption('Customer'));
    await user.type(screen.getByLabelText('Contains'), 'and{Enter}');
    expect(window.location.search).toBe('?customer=and');
  });
});
