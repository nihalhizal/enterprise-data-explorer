import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installTestApi } from '../../../../test/testApi';
import { renderApp, table, waitForRows } from '../../../../test/renderApp';
import { DEFAULT_COLUMN_LAYOUT, serializeLayout, setPinned } from '../columnSettings/columnLayout';
import { COLUMN_LAYOUT_STORAGE_KEY } from '../columnSettings/useColumnLayout';
import { DENSITY_STORAGE_KEY } from './density';

const headerNames = () =>
  within(table())
    .getAllByRole('columnheader')
    .map((header) => header.textContent);
const columnHeader = (name: string) =>
  within(table()).getByRole('columnheader', { name: new RegExp(`^${name}`) });
const stored = () =>
  JSON.parse(localStorage.getItem(COLUMN_LAYOUT_STORAGE_KEY) ?? 'null') as unknown;

async function openPanel(user: ReturnType<typeof renderApp>['user']) {
  await user.click(screen.getByRole('button', { name: /^Display/ }));
  return screen.findByRole('dialog', { name: 'Display' });
}

beforeEach(() => {
  installTestApi();
});

afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

describe('display settings: columns', () => {
  it('hides and shows columns, and saves the choice', async () => {
    const { user } = renderApp();
    await waitForRows();
    const panel = await openPanel(user);

    await user.click(within(panel).getByRole('checkbox', { name: 'Amount' }));
    expect(headerNames()).not.toContain('Amount');
    expect(table()).toHaveAttribute('aria-colcount', '12');
    expect(within(panel).getByText('12 of 13 shown')).toBeInTheDocument();
    expect(stored()).toMatchObject({ hidden: ['amount'] });

    await user.click(within(panel).getByRole('checkbox', { name: 'Amount' }));
    expect(headerNames()).toContain('Amount');
    expect(stored()).toBeNull();
  });

  it('does not let the last visible column be hidden', async () => {
    localStorage.setItem(
      COLUMN_LAYOUT_STORAGE_KEY,
      serializeLayout({
        ...DEFAULT_COLUMN_LAYOUT,
        hidden: DEFAULT_COLUMN_LAYOUT.order.filter((field) => field !== 'customer'),
      }),
    );
    const { user } = renderApp();
    await waitForRows();
    expect(headerNames()).toEqual(['Customer']);
    const panel = await openPanel(user);
    expect(within(panel).getByRole('checkbox', { name: 'Customer' })).toBeDisabled();
  });

  it('reorders columns and keeps focus on the moved column', async () => {
    const { user } = renderApp();
    await waitForRows();
    const panel = await openPanel(user);

    await user.click(within(panel).getByRole('button', { name: 'Move Status up' }));
    expect(headerNames().slice(0, 3)).toEqual(['Order ID', 'Status', 'Customer']);
    expect(within(panel).getByRole('button', { name: 'Move Status up' })).toHaveFocus();
    expect(screen.getByText('Status moved to position 2 of 13.')).toBeInTheDocument();

    // At the top, "up" is disabled, so focus moves to "down" instead of being lost.
    await user.click(within(panel).getByRole('button', { name: 'Move Status up' }));
    expect(within(panel).getByRole('button', { name: 'Move Status up' })).toBeDisabled();
    expect(within(panel).getByRole('button', { name: 'Move Status down' })).toHaveFocus();
    expect(headerNames()[0]).toBe('Status');
  });

  it('pins columns to the left edge', async () => {
    const { user } = renderApp();
    await waitForRows();
    const panel = await openPanel(user);

    await user.click(within(panel).getByRole('button', { name: 'Pin Amount' }));
    expect(within(panel).getByRole('button', { name: 'Pin Amount' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(headerNames()[0]).toBe('Amount');
    expect(columnHeader('Amount')).toHaveStyle({ position: 'sticky', left: '0px' });
    expect(within(table()).getAllByRole('gridcell')[0]).toHaveStyle({ position: 'sticky' });

    await user.click(within(panel).getByRole('button', { name: 'Pin Customer' }));
    expect(headerNames().slice(0, 2)).toEqual(['Amount', 'Customer']);
    expect(columnHeader('Customer')).toHaveStyle({ position: 'sticky', left: '132px' });
    expect(columnHeader('Order ID')).not.toHaveStyle({ position: 'sticky' });
  });

  it('restores the saved layout on load and resets it', async () => {
    localStorage.setItem(
      COLUMN_LAYOUT_STORAGE_KEY,
      serializeLayout({
        ...setPinned(DEFAULT_COLUMN_LAYOUT, 'salesRep', true),
        widths: { id: 200 },
      }),
    );
    const { user } = renderApp();
    await waitForRows();
    expect(headerNames()[0]).toBe('Sales rep');
    expect(table().querySelector('[role=row]')).toHaveStyle({
      gridTemplateColumns: expect.stringMatching(/^190px 200px /) as string,
    });

    const panel = await openPanel(user);
    await user.click(within(panel).getByRole('button', { name: 'Reset columns' }));
    expect(headerNames()[0]).toBe('Order ID');
    expect(stored()).toBeNull();
    expect(within(panel).getByRole('button', { name: 'Reset columns' })).toHaveFocus();
  });

  it('ignores a corrupt saved layout', async () => {
    localStorage.setItem(COLUMN_LAYOUT_STORAGE_KEY, '{"version":1,"order":42}');
    renderApp();
    await waitForRows();
    expect(headerNames()[0]).toBe('Order ID');
  });

  it('resizes a column from the keyboard and announces the width', async () => {
    const { user } = renderApp();
    await waitForRows();
    const customer = within(columnHeader('Customer')).getByRole('button');
    customer.focus();

    await user.keyboard('{Alt>}{ArrowRight}{ArrowRight}{/Alt}');
    expect(stored()).toMatchObject({ widths: { customer: 262 } });
    expect(screen.getByText('Customer column width 262 pixels')).toBeInTheDocument();
    expect(customer).toHaveFocus();

    await user.keyboard('{Alt>}{ArrowLeft}{/Alt}');
    expect(stored()).toMatchObject({ widths: { customer: 246 } });
    // Plain arrows still move between cells.
    await user.keyboard('{ArrowRight}');
    expect(within(columnHeader('Status')).getByRole('button')).toHaveFocus();
  });
});

describe('display settings: density', () => {
  const rowHeight = () => within(table()).getAllByRole('row')[1]?.style.height;

  it('changes the row height and remembers the choice', async () => {
    const { user } = renderApp();
    await waitForRows();
    expect(rowHeight()).toBe('40px');

    const panel = await openPanel(user);
    expect(within(panel).getByRole('radio', { name: 'Comfortable' })).toBeChecked();
    await user.click(within(panel).getByRole('radio', { name: 'Compact' }));
    expect(rowHeight()).toBe('32px');
    expect(localStorage.getItem(DENSITY_STORAGE_KEY)).toBe('compact');

    // Arrow keys move between the options, as in any radio group.
    await user.keyboard('{ArrowRight}{ArrowRight}');
    expect(within(panel).getByRole('radio', { name: 'Spacious' })).toBeChecked();
    expect(rowHeight()).toBe('48px');

    await user.click(within(panel).getByRole('radio', { name: 'Comfortable' }));
    expect(localStorage.getItem(DENSITY_STORAGE_KEY)).toBeNull();
  });

  it('restores a saved density', async () => {
    localStorage.setItem(DENSITY_STORAGE_KEY, 'spacious');
    renderApp();
    await waitForRows();
    expect(rowHeight()).toBe('48px');
  });

  it('falls back to the default density for an unknown stored value', async () => {
    localStorage.setItem(DENSITY_STORAGE_KEY, 'huge');
    renderApp();
    await waitForRows();
    expect(rowHeight()).toBe('40px');
  });

  it('shows how many columns are hidden on the Display button', async () => {
    localStorage.setItem(
      COLUMN_LAYOUT_STORAGE_KEY,
      serializeLayout({ ...DEFAULT_COLUMN_LAYOUT, hidden: ['amount', 'quantity'] }),
    );
    renderApp();
    await waitForRows();
    expect(screen.getByRole('button', { name: /^Display/ })).toHaveAccessibleName(
      'Display, 11 of 13 columns shown',
    );
  });
});
