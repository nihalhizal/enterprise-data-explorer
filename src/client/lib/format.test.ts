import { describe, expect, it } from 'vitest';
import { formatCurrency, formatDate, formatEnumLabel, formatInteger } from './format';

describe('format', () => {
  it('formats currency with cents', () => {
    expect(formatCurrency(1234.5)).toBe('$1,234.50');
  });

  it('formats integers with grouping', () => {
    expect(formatInteger(100000)).toBe('100,000');
  });

  it('formats calendar dates without shifting the day in any time zone', () => {
    expect(formatDate('2026-01-01')).toBe('Jan 1, 2026');
    expect(formatDate('2025-12-31')).toBe('Dec 31, 2025');
  });

  it('turns enum values into labels', () => {
    expect(formatEnumLabel('in_transit')).toBe('In transit');
    expect(formatEnumLabel('critical')).toBe('Critical');
  });
});
