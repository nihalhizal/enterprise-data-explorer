/**
 * Domain model for the synthetic "Kestrel Freight" order dataset.
 * Kestrel Freight is a fictional company; every record is generated.
 */

export const ORDER_STATUSES = [
  'pending',
  'processing',
  'in_transit',
  'delivered',
  'delayed',
  'cancelled',
  'returned',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_PRIORITIES = ['low', 'normal', 'high', 'critical'] as const;
export type OrderPriority = (typeof ORDER_PRIORITIES)[number];

export const REGIONS = [
  'North America',
  'Latin America',
  'Europe',
  'Middle East',
  'Africa',
  'Asia Pacific',
] as const;
export type Region = (typeof REGIONS)[number];

export const PRODUCT_CATEGORIES = [
  'Electronics',
  'Apparel',
  'Industrial Machinery',
  'Medical Supplies',
  'Food & Beverage',
  'Automotive Parts',
  'Furniture',
  'Chemicals',
] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

/** A calendar date in `YYYY-MM-DD` form (UTC). Sorts lexicographically. */
export type IsoDate = string;

export interface Order {
  /** Unique, zero-padded identifier, e.g. `KF-0000042`. */
  id: string;
  customer: string;
  region: Region;
  country: string;
  status: OrderStatus;
  priority: OrderPriority;
  category: ProductCategory;
  /** Order value in US dollars, rounded to cents. */
  amount: number;
  quantity: number;
  createdAt: IsoDate;
  /** `createdAt + slaDays`. */
  dueAt: IsoDate;
  slaDays: number;
  salesRep: string;
}

export type OrderField = keyof Order;

export const TEXT_FIELDS = ['id', 'customer', 'country', 'salesRep'] as const;
export const ENUM_FIELDS = ['region', 'status', 'priority', 'category'] as const;
export const NUMBER_FIELDS = ['amount', 'quantity', 'slaDays'] as const;
export const DATE_FIELDS = ['createdAt', 'dueAt'] as const;

export type TextField = (typeof TEXT_FIELDS)[number];
export type EnumField = (typeof ENUM_FIELDS)[number];
export type NumberField = (typeof NUMBER_FIELDS)[number];
export type DateField = (typeof DATE_FIELDS)[number];

export const ORDER_FIELDS = [
  ...TEXT_FIELDS,
  ...ENUM_FIELDS,
  ...NUMBER_FIELDS,
  ...DATE_FIELDS,
] as const satisfies readonly OrderField[];

/** Allowed values of every enum-typed column. */
export const ENUM_DOMAINS = {
  region: REGIONS,
  status: ORDER_STATUSES,
  priority: ORDER_PRIORITIES,
  category: PRODUCT_CATEGORIES,
} as const satisfies { [F in EnumField]: readonly Order[F][] };

/** Fields matched by the global search box. */
export const SEARCHABLE_FIELDS = TEXT_FIELDS;
