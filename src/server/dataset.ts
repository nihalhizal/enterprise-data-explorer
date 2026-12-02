import { DEFAULT_SEED, generateOrders } from './data/generateOrders.ts';
import { createOrderStore, type OrderStore } from './query/orderStore.ts';

export const DEFAULT_DATASET_ROWS = 100_000;
export const MAX_DATASET_ROWS = 2_000_000;

export interface DatasetConfig {
  rows: number;
  seed: number;
}

/**
 * Reads `DATASET_ROWS` and `DATASET_SEED` from the environment.
 * Invalid values fail fast at startup instead of producing a surprising dataset.
 */
export function readDatasetConfig(
  env: Record<string, string | undefined> = process.env,
): DatasetConfig {
  return {
    rows: readInteger(env, 'DATASET_ROWS', DEFAULT_DATASET_ROWS, 0, MAX_DATASET_ROWS),
    seed: readInteger(env, 'DATASET_SEED', DEFAULT_SEED, 0, 2 ** 32 - 1),
  };
}

function readInteger(
  env: Record<string, string | undefined>,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[name]?.trim().replaceAll('_', '');
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}, got "${env[name]}"`);
  }
  return value;
}

export interface LoadedDataset {
  store: OrderStore;
  config: DatasetConfig;
  timings: { generateMs: number; indexMs: number };
}

/** Generates the dataset and pre-builds all indexes. */
export function loadDataset(config: DatasetConfig): LoadedDataset {
  const generateStart = performance.now();
  const rows = generateOrders({ count: config.rows, seed: config.seed });
  const indexStart = performance.now();
  const store = createOrderStore(rows);
  store.warm();
  const end = performance.now();
  return {
    store,
    config,
    timings: { generateMs: indexStart - generateStart, indexMs: end - indexStart },
  };
}
