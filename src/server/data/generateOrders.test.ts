// @vitest-environment node
import { ENUM_DOMAINS, ENUM_FIELDS, type Order } from '../../shared/orders.ts';
import { describe, expect, it } from 'vitest';
import { DATASET_REFERENCE_DATE, generateOrders } from './generateOrders.ts';

const DAY_MS = 86_400_000;
const orders = generateOrders({ count: 5_000 });

describe('generateOrders', () => {
  it('is deterministic for a given seed', () => {
    expect(generateOrders({ count: 200 })).toEqual(orders.slice(0, 200));
  });

  it('differs for another seed', () => {
    expect(generateOrders({ count: 50, seed: 99 })).not.toEqual(orders.slice(0, 50));
  });

  it('returns exactly the requested number of rows, including zero', () => {
    expect(orders).toHaveLength(5_000);
    expect(generateOrders({ count: 0 })).toEqual([]);
  });

  it('rejects invalid counts', () => {
    expect(() => generateOrders({ count: -1 })).toThrow(RangeError);
    expect(() => generateOrders({ count: 1.5 })).toThrow(RangeError);
  });

  it('assigns unique, sequential, zero-padded ids', () => {
    expect(orders[0]?.id).toBe('KF-0000001');
    expect(orders[4_999]?.id).toBe('KF-0005000');
    expect(new Set(orders.map((o) => o.id)).size).toBe(orders.length);
  });

  it('only uses values from each enum domain', () => {
    for (const field of ENUM_FIELDS) {
      const domain: readonly string[] = ENUM_DOMAINS[field];
      for (const order of orders) expect(domain).toContain(order[field]);
    }
  });

  it('keeps numeric and date fields consistent', () => {
    for (const order of orders) {
      expect(order.amount).toBeGreaterThan(0);
      expect(Math.round(order.amount * 100)).toBeCloseTo(order.amount * 100, 6);
      expect(Number.isInteger(order.quantity)).toBe(true);
      expect(order.quantity).toBeGreaterThan(0);
      expect(order.createdAt <= DATASET_REFERENCE_DATE).toBe(true);
      expect(daysBetween(order.createdAt, order.dueAt)).toBe(order.slaDays);
    }
  });

  it('only marks very recent orders as pending', () => {
    const pending = orders.filter((o) => o.status === 'pending');
    expect(pending.length).toBeGreaterThan(0);
    for (const order of pending) {
      expect(daysBetween(order.createdAt, DATASET_REFERENCE_DATE)).toBeLessThanOrEqual(1);
    }
  });

  it('keeps each customer in a single region and country', () => {
    const homes = new Map<string, string>();
    for (const order of orders) {
      const home = `${order.region}/${order.country}`;
      expect(homes.get(order.customer) ?? home).toBe(home);
      homes.set(order.customer, home);
    }
  });

  it('produces a realistic spread of values', () => {
    const distinct = (field: keyof Order) => new Set(orders.map((o) => o[field])).size;
    expect(distinct('customer')).toBeGreaterThan(500);
    expect(distinct('salesRep')).toBe(60);
    expect(distinct('status')).toBe(7);
  });
});

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}
