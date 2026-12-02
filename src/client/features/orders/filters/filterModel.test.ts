import type { Filter } from '@shared/query';
import { describe, expect, it } from 'vitest';
import {
  buildFilter,
  describeFilter,
  draftFor,
  filterKindOf,
  removeFilter,
  upsertFilter,
} from './filterModel';

describe('filterKindOf', () => {
  it('maps every field type to its editor', () => {
    expect(filterKindOf('customer')).toBe('text');
    expect(filterKindOf('status')).toBe('enum');
    expect(filterKindOf('amount')).toBe('number');
    expect(filterKindOf('dueAt')).toBe('date');
  });
});

describe('draftFor', () => {
  it('starts empty for a new filter', () => {
    expect(draftFor('amount')).toEqual({ kind: 'number', field: 'amount', min: '', max: '' });
    expect(draftFor('status')).toEqual({ kind: 'enum', field: 'status', values: [] });
  });

  it('prefills from the current filter', () => {
    expect(draftFor('amount', { type: 'number', field: 'amount', min: 10 })).toEqual({
      kind: 'number',
      field: 'amount',
      min: '10',
      max: '',
    });
    expect(draftFor('createdAt', { type: 'date', field: 'createdAt', from: '2026-01-01' })).toEqual(
      { kind: 'date', field: 'createdAt', from: '2026-01-01', to: '' },
    );
  });
});

describe('buildFilter', () => {
  it('trims text and rejects empty text', () => {
    expect(buildFilter({ kind: 'text', field: 'country', value: '  ger ' })).toEqual({
      ok: true,
      filter: { type: 'text', field: 'country', value: 'ger' },
    });
    expect(buildFilter({ kind: 'text', field: 'country', value: '   ' })).toEqual({
      ok: false,
      errors: { value: 'Enter some text to match.' },
    });
  });

  it('orders enum values by their domain, not by click order', () => {
    expect(buildFilter({ kind: 'enum', field: 'status', values: ['delayed', 'pending'] })).toEqual({
      ok: true,
      filter: { type: 'enum', field: 'status', values: ['pending', 'delayed'] },
    });
    expect(buildFilter({ kind: 'enum', field: 'status', values: [] })).toEqual({
      ok: false,
      errors: { values: 'Select at least one value.' },
    });
  });

  it('accepts open-ended number ranges and rejects bad ones', () => {
    expect(buildFilter({ kind: 'number', field: 'amount', min: '', max: '250.5' })).toEqual({
      ok: true,
      filter: { type: 'number', field: 'amount', max: 250.5 },
    });
    expect(buildFilter({ kind: 'number', field: 'amount', min: 'abc', max: '1e' })).toEqual({
      ok: false,
      errors: { min: 'Enter a number.', max: 'Enter a number.' },
    });
    expect(buildFilter({ kind: 'number', field: 'amount', min: '', max: ' ' })).toEqual({
      ok: false,
      errors: { min: 'Enter a minimum, a maximum or both.' },
    });
    expect(buildFilter({ kind: 'number', field: 'amount', min: '9', max: '1' })).toEqual({
      ok: false,
      errors: { min: 'The minimum must not be greater than the maximum.' },
    });
  });

  it('validates date ranges', () => {
    expect(buildFilter({ kind: 'date', field: 'dueAt', from: '2026-03-01', to: '' })).toEqual({
      ok: true,
      filter: { type: 'date', field: 'dueAt', from: '2026-03-01' },
    });
    expect(buildFilter({ kind: 'date', field: 'dueAt', from: '', to: '' })).toEqual({
      ok: false,
      errors: { from: 'Choose a start date, an end date or both.' },
    });
    expect(
      buildFilter({ kind: 'date', field: 'dueAt', from: '2026-03-02', to: '2026-03-01' }),
    ).toEqual({ ok: false, errors: { from: 'The start date must not be after the end date.' } });
  });

  it('falls back to the shared schema for values the friendly checks miss', () => {
    expect(buildFilter({ kind: 'date', field: 'dueAt', from: '2026-13-45', to: '' })).toEqual({
      ok: false,
      errors: { from: 'This value is not valid.' },
    });
  });
});

describe('upsertFilter / removeFilter', () => {
  const status: Filter = { type: 'enum', field: 'status', values: ['delayed'] };
  const amount: Filter = { type: 'number', field: 'amount', min: 100 };

  it('appends new filters and replaces existing ones in place', () => {
    const replaced: Filter = { type: 'enum', field: 'status', values: ['pending'] };
    expect(upsertFilter([status], amount)).toEqual([status, amount]);
    expect(upsertFilter([status, amount], replaced)).toEqual([replaced, amount]);
  });

  it('removes a filter by field', () => {
    expect(removeFilter([status, amount], 'status')).toEqual([amount]);
  });
});

describe('describeFilter', () => {
  it('summarizes each filter type for a chip', () => {
    expect(describeFilter({ type: 'text', field: 'customer', value: 'berg' })).toEqual({
      column: 'Customer',
      value: 'contains “berg”',
    });
    expect(
      describeFilter({
        type: 'enum',
        field: 'status',
        values: ['pending', 'in_transit', 'delayed'],
      }),
    ).toEqual({ column: 'Status', value: 'Pending, In transit +1 more' });
    expect(describeFilter({ type: 'number', field: 'amount', min: 5000, max: 9000.5 })).toEqual({
      column: 'Amount',
      value: '$5,000 – $9,000.50',
    });
    expect(describeFilter({ type: 'number', field: 'quantity', min: 3, max: 3 }).value).toBe('= 3');
    expect(describeFilter({ type: 'number', field: 'slaDays', max: 7 }).value).toBe('≤ 7');
    expect(describeFilter({ type: 'date', field: 'dueAt', from: '2026-03-01' }).value).toBe(
      'from Mar 1, 2026',
    );
    expect(
      describeFilter({ type: 'date', field: 'dueAt', from: '2026-03-01', to: '2026-03-01' }).value,
    ).toBe('on Mar 1, 2026');
  });
});
