// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { DEFAULT_SEED } from './data/generateOrders.ts';
import { DEFAULT_DATASET_ROWS, loadDataset, readDatasetConfig } from './dataset.ts';

describe('readDatasetConfig', () => {
  it('uses defaults when nothing is set', () => {
    expect(readDatasetConfig({})).toEqual({ rows: DEFAULT_DATASET_ROWS, seed: DEFAULT_SEED });
  });

  it('reads values, allowing digit separators', () => {
    expect(readDatasetConfig({ DATASET_ROWS: '1_000_000', DATASET_SEED: '42' })).toEqual({
      rows: 1_000_000,
      seed: 42,
    });
  });

  it.each(['abc', '-1', '1.5', '2000001'])('rejects DATASET_ROWS=%s', (value) => {
    expect(() => readDatasetConfig({ DATASET_ROWS: value })).toThrow(/DATASET_ROWS/);
  });
});

describe('loadDataset', () => {
  it('builds a warmed store of the requested size', () => {
    const { store, timings } = loadDataset({ rows: 300, seed: 1 });
    expect(store.size).toBe(300);
    expect(timings.generateMs).toBeGreaterThanOrEqual(0);
    expect(timings.indexMs).toBeGreaterThanOrEqual(0);
  });
});
