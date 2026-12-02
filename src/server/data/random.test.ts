// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createRandom, randomInt, weightedPicker } from './random.ts';

describe('createRandom', () => {
  it('produces the same sequence for the same seed', () => {
    const a = createRandom(7);
    const b = createRandom(7);
    const seqA = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(seqA);
  });

  it('produces a different sequence for a different seed', () => {
    const a = Array.from({ length: 5 }, createRandom(1));
    const b = Array.from({ length: 5 }, createRandom(2));
    expect(a).not.toEqual(b);
  });

  it('stays within [0, 1)', () => {
    const random = createRandom(123);
    for (let i = 0; i < 10_000; i++) {
      const value = random();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe('randomInt', () => {
  it('covers both inclusive bounds and nothing outside them', () => {
    const random = createRandom(9);
    const seen = new Set<number>();
    for (let i = 0; i < 2_000; i++) seen.add(randomInt(random, 3, 6));
    expect([...seen].sort()).toEqual([3, 4, 5, 6]);
  });
});

describe('weightedPicker', () => {
  it('never returns zero-weight keys and roughly follows the weights', () => {
    const pickKey = weightedPicker(createRandom(5), { a: 3, b: 1, never: 0 });
    const counts = { a: 0, b: 0, never: 0 };
    for (let i = 0; i < 20_000; i++) counts[pickKey()]++;
    expect(counts.never).toBe(0);
    expect(counts.a / counts.b).toBeGreaterThan(2.7);
    expect(counts.a / counts.b).toBeLessThan(3.3);
  });
});
