import { ORDER_FIELDS, type OrderField } from '@shared/orders';
import { MAX_SORT_KEYS, type SortKey } from '@shared/query';
import type { SortingState } from '@tanstack/react-table';

const isOrderField = (id: string): id is OrderField =>
  (ORDER_FIELDS as readonly string[]).includes(id);

export function toSortingState(sort: readonly SortKey[]): SortingState {
  return sort.map(({ field, direction }) => ({ id: field, desc: direction === 'desc' }));
}

export function fromSortingState(sorting: SortingState): SortKey[] {
  return sorting
    .filter((entry) => isOrderField(entry.id))
    .slice(0, MAX_SORT_KEYS)
    .map((entry) => ({
      field: entry.id as OrderField,
      direction: entry.desc ? 'desc' : 'asc',
    }));
}
