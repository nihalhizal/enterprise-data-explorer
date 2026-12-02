import type { OrderStatus } from '@shared/orders';
import { cn } from '@client/lib/cn';
import { formatEnumLabel } from '@client/lib/format';

const STATUS_STYLES: Record<OrderStatus, string> = {
  pending: 'bg-slate-100 text-slate-700 ring-slate-300',
  processing: 'bg-sky-50 text-sky-800 ring-sky-200',
  in_transit: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  delivered: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  delayed: 'bg-amber-50 text-amber-800 ring-amber-200',
  cancelled: 'bg-rose-50 text-rose-800 ring-rose-200',
  returned: 'bg-violet-50 text-violet-800 ring-violet-200',
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        STATUS_STYLES[status],
      )}
    >
      {formatEnumLabel(status)}
    </span>
  );
}
