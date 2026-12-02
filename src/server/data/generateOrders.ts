import { base, en, Faker } from '@faker-js/faker';
import type {
  Order,
  OrderPriority,
  OrderStatus,
  ProductCategory,
  Region,
} from '../../shared/orders.ts';
import {
  createRandom,
  pick,
  randomInt,
  randomNormal,
  weightedPicker,
  type Random,
} from './random.ts';

export const DEFAULT_SEED = 20_261_201;

/** Fixed "today" for the dataset, so output never depends on the wall clock. */
export const DATASET_REFERENCE_DATE = '2026-11-30';
const DATASET_START_DATE = '2024-01-01';

const CUSTOMER_POOL_SIZE = 4_000;
const REPS_PER_REGION = 10;
const DAY_MS = 86_400_000;

const COUNTRIES_BY_REGION: Record<Region, readonly string[]> = {
  'North America': ['United States', 'Canada', 'Mexico'],
  'Latin America': ['Brazil', 'Argentina', 'Chile', 'Colombia', 'Peru'],
  Europe: [
    'Germany',
    'France',
    'United Kingdom',
    'Netherlands',
    'Spain',
    'Italy',
    'Poland',
    'Sweden',
    'Türkiye',
  ],
  'Middle East': ['United Arab Emirates', 'Saudi Arabia', 'Qatar', 'Israel', 'Jordan'],
  Africa: ['South Africa', 'Nigeria', 'Kenya', 'Egypt', 'Morocco'],
  'Asia Pacific': ['Japan', 'Singapore', 'Australia', 'India', 'South Korea', 'Vietnam'],
};

const REGION_WEIGHTS: Record<Region, number> = {
  'North America': 30,
  Europe: 28,
  'Asia Pacific': 22,
  'Latin America': 9,
  'Middle East': 6,
  Africa: 5,
};

const PRIORITY_WEIGHTS: Record<OrderPriority, number> = {
  low: 20,
  normal: 55,
  high: 18,
  critical: 7,
};

const CATEGORY_WEIGHTS: Record<ProductCategory, number> = {
  Electronics: 18,
  Apparel: 16,
  'Industrial Machinery': 7,
  'Medical Supplies': 10,
  'Food & Beverage': 17,
  'Automotive Parts': 13,
  Furniture: 9,
  Chemicals: 10,
};

/** Typical unit price (USD) and quantity range per category. */
const CATEGORY_PROFILE: Record<ProductCategory, { unitPrice: number; qty: [number, number] }> = {
  Electronics: { unitPrice: 240, qty: [1, 120] },
  Apparel: { unitPrice: 28, qty: [20, 900] },
  'Industrial Machinery': { unitPrice: 9_500, qty: [1, 6] },
  'Medical Supplies': { unitPrice: 65, qty: [10, 600] },
  'Food & Beverage': { unitPrice: 12, qty: [50, 2_400] },
  'Automotive Parts': { unitPrice: 140, qty: [4, 300] },
  Furniture: { unitPrice: 420, qty: [1, 60] },
  Chemicals: { unitPrice: 310, qty: [1, 80] },
};

const SLA_BASE_DAYS: Record<OrderPriority, number> = { critical: 2, high: 4, normal: 7, low: 14 };

type StatusWeights = Partial<Record<OrderStatus, number>>;

// `satisfies` keeps each object's exact keys, so pickers return precise statuses.
const STATUS_WEIGHTS_NEW = { pending: 60, processing: 40 } satisfies StatusWeights;
const STATUS_WEIGHTS_OPEN = {
  processing: 20,
  in_transit: 70,
  delayed: 5,
  cancelled: 5,
} satisfies StatusWeights;
const STATUS_WEIGHTS_CLOSED = {
  delivered: 82,
  delayed: 6,
  cancelled: 5,
  returned: 7,
} satisfies StatusWeights;

interface Customer {
  name: string;
  region: Region;
  country: string;
}

export interface GenerateOrdersOptions {
  count: number;
  seed?: number;
}

/**
 * Generates a deterministic, synthetic order dataset: the same `count` and
 * `seed` always produce identical rows. Faker is used only to build small
 * name pools; per-row randomness uses a fast seeded PRNG so that generating
 * hundreds of thousands of rows stays cheap.
 */
export function generateOrders({ count, seed = DEFAULT_SEED }: GenerateOrdersOptions): Order[] {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError(`count must be a non-negative integer, got ${count}`);
  }

  const random = createRandom(seed);
  const faker = new Faker({ locale: [en, base], seed });

  const pickRegion = weightedPicker(random, REGION_WEIGHTS);
  const pickPriority = weightedPicker(random, PRIORITY_WEIGHTS);
  const pickCategory = weightedPicker(random, CATEGORY_WEIGHTS);
  const pickNewStatus = weightedPicker(random, STATUS_WEIGHTS_NEW);
  const pickOpenStatus = weightedPicker(random, STATUS_WEIGHTS_OPEN);
  const pickClosedStatus = weightedPicker(random, STATUS_WEIGHTS_CLOSED);

  const customers = buildCustomers(faker, random, pickRegion);
  const repsByRegion = buildSalesReps(faker);

  const startDay = toEpochDay(DATASET_START_DATE);
  const referenceDay = toEpochDay(DATASET_REFERENCE_DATE);
  const dateCache = new Map<number, string>();
  const isoDate = (epochDay: number) => {
    let value = dateCache.get(epochDay);
    if (value === undefined) {
      value = new Date(epochDay * DAY_MS).toISOString().slice(0, 10);
      dateCache.set(epochDay, value);
    }
    return value;
  };

  const orders: Order[] = new Array<Order>(count);
  for (let i = 0; i < count; i++) {
    const customer = pick(random, customers);
    const category = pickCategory();
    const priority = pickPriority();
    const profile = CATEGORY_PROFILE[category];

    const quantity = randomInt(random, profile.qty[0], profile.qty[1]);
    const unitPrice = profile.unitPrice * Math.exp(randomNormal(random) * 0.35);
    const amount = Math.max(1, Math.round(unitPrice * quantity * 100) / 100);

    const createdDay = randomInt(random, startDay, referenceDay);
    const jitter = priority === 'critical' ? randomInt(random, 0, 1) : randomInt(random, 0, 3);
    const slaDays = SLA_BASE_DAYS[priority] + jitter;
    const ageDays = referenceDay - createdDay;
    const status =
      ageDays <= 1 ? pickNewStatus() : ageDays < slaDays ? pickOpenStatus() : pickClosedStatus();

    orders[i] = {
      id: `KF-${String(i + 1).padStart(7, '0')}`,
      customer: customer.name,
      region: customer.region,
      country: customer.country,
      status,
      priority,
      category,
      amount,
      quantity,
      createdAt: isoDate(createdDay),
      dueAt: isoDate(createdDay + slaDays),
      slaDays,
      salesRep: pick(random, repsByRegion[customer.region]),
    };
  }
  return orders;
}

function buildCustomers(faker: Faker, random: Random, pickRegion: () => Region): Customer[] {
  const names = new Set<string>();
  // Bounded loop: faker can repeat names, so allow a generous number of attempts.
  for (
    let attempt = 0;
    names.size < CUSTOMER_POOL_SIZE && attempt < CUSTOMER_POOL_SIZE * 5;
    attempt++
  ) {
    names.add(faker.company.name());
  }
  return [...names].map((name) => {
    const region = pickRegion();
    return { name, region, country: pick(random, COUNTRIES_BY_REGION[region]) };
  });
}

function buildSalesReps(faker: Faker): Record<Region, string[]> {
  const used = new Set<string>();
  const byRegion = {} as Record<Region, string[]>;
  for (const region of Object.keys(COUNTRIES_BY_REGION) as Region[]) {
    const reps: string[] = [];
    while (reps.length < REPS_PER_REGION) {
      const name = faker.person.fullName();
      if (!used.has(name)) {
        used.add(name);
        reps.push(name);
      }
    }
    byRegion[region] = reps;
  }
  return byRegion;
}

function toEpochDay(isoDate: string): number {
  return Math.floor(Date.parse(`${isoDate}T00:00:00Z`) / DAY_MS);
}
