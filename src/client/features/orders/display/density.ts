import { createPersistentStore } from '@client/lib/persistentStore';

export const DENSITIES = ['compact', 'comfortable', 'spacious'] as const;
export type Density = (typeof DENSITIES)[number];
export const DEFAULT_DENSITY: Density = 'comfortable';

/** Row height in pixels for each density. */
export const ROW_HEIGHTS: Record<Density, number> = {
  compact: 32,
  comfortable: 40,
  spacious: 48,
};

export const DENSITY_LABELS: Record<Density, string> = {
  compact: 'Compact',
  comfortable: 'Comfortable',
  spacious: 'Spacious',
};

export const DENSITY_STORAGE_KEY = 'enterprise-data-explorer:orders:density';

const isDensity = (value: string | null): value is Density =>
  (DENSITIES as readonly (string | null)[]).includes(value);

export const useDensity = createPersistentStore<Density>({
  key: DENSITY_STORAGE_KEY,
  parse: (raw) => (isDensity(raw) ? raw : DEFAULT_DENSITY),
  serialize: (density) => (density === DEFAULT_DENSITY ? null : density),
});
