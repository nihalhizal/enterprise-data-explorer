// The "mini" build of Zod is tree-shakable and keeps this shared code small in
// the browser bundle. It ships without error-message locales; the server loads
// English messages for its API responses (see src/server/app.ts).
import * as z from 'zod/mini';
import {
  DATE_FIELDS,
  ENUM_DOMAINS,
  ENUM_FIELDS,
  NUMBER_FIELDS,
  ORDER_FIELDS,
  TEXT_FIELDS,
  type Order,
} from './orders.ts';

export const MAX_PAGE_SIZE = 1000;
export const PAGE_SIZE_OPTIONS = [50, 100, 500, 1000] as const;
export const DEFAULT_PAGE_SIZE = 100;
export const MAX_SORT_KEYS = 3;
export const MAX_FILTERS = 20;
export const MAX_TEXT_LENGTH = 100;

const textValue = z.string().check(z.trim(), z.minLength(1), z.maxLength(MAX_TEXT_LENGTH));

export const textFilterSchema = z.object({
  type: z.literal('text'),
  field: z.enum(TEXT_FIELDS),
  /** Case-insensitive substring match. */
  value: textValue,
});

export const enumFilterSchema = z
  .object({
    type: z.literal('enum'),
    field: z.enum(ENUM_FIELDS),
    /** Row matches when its value is one of these. */
    values: z.array(z.string()).check(z.minLength(1)),
  })
  .check((ctx) => {
    const domain: readonly string[] = ENUM_DOMAINS[ctx.value.field];
    for (const value of ctx.value.values) {
      if (!domain.includes(value)) {
        ctx.issues.push({
          code: 'custom',
          input: ctx.value,
          path: ['values'],
          message: `"${value}" is not a valid ${ctx.value.field}`,
        });
      }
    }
  });

export const numberFilterSchema = z
  .object({
    type: z.literal('number'),
    field: z.enum(NUMBER_FIELDS),
    /** Inclusive bounds; at least one is required. */
    min: z.optional(z.number()),
    max: z.optional(z.number()),
  })
  .check(
    z.refine((f) => f.min !== undefined || f.max !== undefined, 'Provide min, max or both'),
    z.refine((f) => f.min === undefined || f.max === undefined || f.min <= f.max, {
      error: 'min must not be greater than max',
      path: ['min'],
    }),
  );

export const dateFilterSchema = z
  .object({
    type: z.literal('date'),
    field: z.enum(DATE_FIELDS),
    /** Inclusive `YYYY-MM-DD` bounds; at least one is required. */
    from: z.optional(z.iso.date()),
    to: z.optional(z.iso.date()),
  })
  .check(
    z.refine((f) => f.from !== undefined || f.to !== undefined, 'Provide from, to or both'),
    z.refine((f) => f.from === undefined || f.to === undefined || f.from <= f.to, {
      error: 'from must not be after to',
      path: ['from'],
    }),
  );

export const filterSchema = z.discriminatedUnion('type', [
  textFilterSchema,
  enumFilterSchema,
  numberFilterSchema,
  dateFilterSchema,
]);

export const sortKeySchema = z.object({
  field: z.enum(ORDER_FIELDS),
  direction: z.enum(['asc', 'desc']),
});

export const orderQuerySchema = z.object({
  /** Zero-based page index. */
  pageIndex: z._default(z.int().check(z.minimum(0)), 0),
  pageSize: z._default(z.int().check(z.minimum(1), z.maximum(MAX_PAGE_SIZE)), DEFAULT_PAGE_SIZE),
  /** Applied in order; later keys break ties of earlier ones. */
  sort: z._default(
    z.array(sortKeySchema).check(
      z.maxLength(MAX_SORT_KEYS),
      z.refine((keys) => new Set(keys.map((k) => k.field)).size === keys.length, {
        error: 'Each field may appear only once in sort',
      }),
    ),
    [],
  ),
  /** Case-insensitive substring match across all text columns. */
  search: z._default(z.string().check(z.trim(), z.maxLength(MAX_TEXT_LENGTH)), ''),
  /** All filters must match (logical AND). At most one filter per field. */
  filters: z._default(
    z.array(filterSchema).check(
      z.maxLength(MAX_FILTERS),
      z.refine((filters) => new Set(filters.map((f) => f.field)).size === filters.length, {
        error: 'Each field may have only one filter',
      }),
    ),
    [],
  ),
});

export type TextFilter = z.infer<typeof textFilterSchema>;
export type EnumFilter = z.infer<typeof enumFilterSchema>;
export type NumberFilter = z.infer<typeof numberFilterSchema>;
export type DateFilter = z.infer<typeof dateFilterSchema>;
export type Filter = z.infer<typeof filterSchema>;
export type SortKey = z.infer<typeof sortKeySchema>;
export type SortDirection = SortKey['direction'];
/** A fully-resolved query (defaults applied). */
export type OrderQuery = z.infer<typeof orderQuerySchema>;
/** What a caller may send; missing fields take defaults. */
export type OrderQueryInput = z.input<typeof orderQuerySchema>;

export interface OrderPage {
  rows: Order[];
  /** The page actually returned (clamped to the last page). */
  pageIndex: number;
  pageSize: number;
  pageCount: number;
  /** Rows matching search and filters. */
  totalRows: number;
  /** Rows in the whole dataset. */
  totalUnfiltered: number;
}
