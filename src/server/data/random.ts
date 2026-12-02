/** Small, fast, seedable PRNG (mulberry32). Returns floats in [0, 1). */
export type Random = () => number;

export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [min, max] (inclusive). */
export function randomInt(random: Random, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

export function pick<T>(random: Random, items: readonly T[]): T {
  const item = items[Math.floor(random() * items.length)];
  if (item === undefined) throw new Error('pick() called with an empty list');
  return item;
}

/** Standard normal sample (Box–Muller). */
export function randomNormal(random: Random): number {
  const u = 1 - random(); // (0, 1]
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * Returns a sampler that picks keys with probability proportional to weight.
 * Precomputes cumulative weights so each draw is O(k) with tiny k.
 */
export function weightedPicker<K extends string>(
  random: Random,
  weights: Readonly<Record<K, number>>,
): () => K {
  const keys = Object.keys(weights) as K[];
  const cumulative: number[] = [];
  let total = 0;
  for (const key of keys) {
    total += weights[key];
    cumulative.push(total);
  }
  return () => {
    const target = random() * total;
    for (let i = 0; i < keys.length; i++) {
      if (target < (cumulative[i] ?? 0)) return keys[i] as K;
    }
    return keys[keys.length - 1] as K;
  };
}
