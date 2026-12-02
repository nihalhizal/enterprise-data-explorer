import type { Order, OrderField, OrderPriority } from '@shared/orders';
import {
  columnOrderingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createColumnHelper,
  rowSortingFeature,
  tableFeatures,
} from '@tanstack/react-table';
import type { ReactNode } from 'react';
import { StatusBadge } from './StatusBadge';
import { formatCurrency, formatDate, formatEnumLabel, formatInteger } from '@client/lib/format';

export const orderTableFeatures = tableFeatures({
  rowSortingFeature,
  columnOrderingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
});

export interface OrderColumnConfig {
  label: string;
  /** Initial width in pixels. */
  width: number;
  align: 'start' | 'end';
  render: (order: Order) => ReactNode;
}

const PRIORITY_STYLES: Record<OrderPriority, string> = {
  low: 'text-ink-subtle',
  normal: 'text-ink-muted',
  high: 'text-amber-800 font-medium',
  critical: 'text-rose-700 font-semibold',
};

/** Display metadata for every column, keyed by field, in default order. */
export const ORDER_COLUMNS = {
  id: {
    label: 'Order ID',
    width: 124,
    align: 'start',
    render: (o) => <span className="font-mono text-[0.8125rem]">{o.id}</span>,
  },
  customer: { label: 'Customer', width: 230, align: 'start', render: (o) => o.customer },
  status: {
    label: 'Status',
    width: 124,
    align: 'start',
    render: (o) => <StatusBadge status={o.status} />,
  },
  priority: {
    label: 'Priority',
    width: 116,
    align: 'start',
    render: (o) => (
      <span className={PRIORITY_STYLES[o.priority]}>{formatEnumLabel(o.priority)}</span>
    ),
  },
  amount: {
    label: 'Amount',
    width: 132,
    align: 'end',
    render: (o) => formatCurrency(o.amount),
  },
  quantity: {
    label: 'Qty',
    width: 84,
    align: 'end',
    render: (o) => formatInteger(o.quantity),
  },
  category: { label: 'Category', width: 170, align: 'start', render: (o) => o.category },
  region: { label: 'Region', width: 140, align: 'start', render: (o) => o.region },
  country: { label: 'Country', width: 160, align: 'start', render: (o) => o.country },
  createdAt: {
    label: 'Created',
    width: 124,
    align: 'start',
    render: (o) => formatDate(o.createdAt),
  },
  dueAt: { label: 'Due', width: 124, align: 'start', render: (o) => formatDate(o.dueAt) },
  slaDays: {
    label: 'SLA (days)',
    width: 104,
    align: 'end',
    render: (o) => formatInteger(o.slaDays),
  },
  salesRep: { label: 'Sales rep', width: 190, align: 'start', render: (o) => o.salesRep },
} as const satisfies Record<OrderField, OrderColumnConfig>;

export const DEFAULT_COLUMN_ORDER = Object.keys(ORDER_COLUMNS) as OrderField[];

const helper = createColumnHelper<typeof orderTableFeatures, Order>();

/** Module-level and therefore stable, as TanStack Table requires. */
export const orderColumns = helper.columns(
  DEFAULT_COLUMN_ORDER.map((field) => {
    const config: OrderColumnConfig = ORDER_COLUMNS[field];
    return helper.accessor(field, {
      id: field,
      header: config.label,
      size: config.width,
      cell: (info) => config.render(info.row.original),
    });
  }),
);
