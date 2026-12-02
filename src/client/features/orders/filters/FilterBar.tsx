import type { OrderField } from '@shared/orders';
import type { Filter } from '@shared/query';
import * as Popover from '@radix-ui/react-popover';
import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Button } from '@client/components/ui/Button';
import { FilterIcon, XIcon } from '@client/components/ui/icons';
import { DEFAULT_COLUMN_ORDER, ORDER_COLUMNS } from '../columns';
import { FilterEditor } from './FilterEditor';
import { describeFilter, filterKindOf, removeFilter, upsertFilter } from './filterModel';

export interface FilterBarProps {
  filters: readonly Filter[];
  onFiltersChange: (filters: Filter[]) => void;
  /** Receives focus when a chip (or all of them) is removed. */
  addFilterRef: RefObject<HTMLButtonElement | null>;
}

/** The "Add filter" button and popover. */
export function AddFilterButton({ filters, onFiltersChange, addFilterRef }: FilterBarProps) {
  return (
    <AddFilter
      triggerRef={addFilterRef}
      filters={filters}
      onApply={(filter) => {
        onFiltersChange(upsertFilter(filters, filter));
      }}
    />
  );
}

/** One chip per active filter, plus "Clear all". Renders nothing without filters. */
export function FilterChips({ filters, onFiltersChange, addFilterRef }: FilterBarProps) {
  if (filters.length === 0) return null;
  // Removing a chip destroys the focused button; send focus somewhere
  // predictable instead of letting it fall back to <body>.
  const focusAddButton = () => {
    addFilterRef.current?.focus();
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ul aria-label="Active filters" className="contents">
        {filters.map((filter) => (
          <FilterChip
            key={filter.field}
            filter={filter}
            onApply={(next) => {
              onFiltersChange(upsertFilter(filters, next));
            }}
            onRemove={() => {
              onFiltersChange(removeFilter(filters, filter.field));
              focusAddButton();
            }}
          />
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          onFiltersChange([]);
          focusAddButton();
        }}
        className="text-accent hover:text-accent-strong rounded px-1 text-sm font-medium hover:underline"
      >
        Clear all
      </button>
    </div>
  );
}

function PopoverPanel({ children }: { children: ReactNode }) {
  return (
    <Popover.Portal>
      <Popover.Content
        align="start"
        sideOffset={6}
        collisionPadding={16}
        className="border-border bg-surface z-30 max-h-[var(--radix-popover-content-available-height)] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-lg border p-4 shadow-lg"
      >
        {children}
      </Popover.Content>
    </Popover.Portal>
  );
}

const KIND_HINTS = { text: 'Text', enum: 'List', number: 'Range', date: 'Dates' } as const;

function AddFilter({
  filters,
  onApply,
  triggerRef,
}: {
  filters: readonly Filter[];
  onApply: (filter: Filter) => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState<OrderField | null>(null);
  // The column the user came back from, so "Back" returns focus to it.
  const [returnField, setReturnField] = useState<OrderField | null>(null);

  const close = () => {
    setOpen(false);
    setField(null);
    setReturnField(null);
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setOpen(true);
        else close();
      }}
    >
      <Popover.Trigger asChild>
        <Button ref={triggerRef} size="md">
          <FilterIcon />
          Add filter
        </Button>
      </Popover.Trigger>
      <PopoverPanel>
        {field ? (
          <FilterEditor
            key={field}
            field={field}
            current={filters.find((filter) => filter.field === field)}
            onApply={(filter) => {
              onApply(filter);
              close();
            }}
            onCancel={close}
            onBack={() => {
              setReturnField(field);
              setField(null);
            }}
          />
        ) : (
          <ColumnList
            activeFields={new Set(filters.map((filter) => filter.field))}
            focusField={returnField}
            onSelect={setField}
          />
        )}
      </PopoverPanel>
    </Popover.Root>
  );
}

function ColumnList({
  activeFields,
  focusField,
  onSelect,
}: {
  activeFields: ReadonlySet<OrderField>;
  focusField: OrderField | null;
  onSelect: (field: OrderField) => void;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (focusField) {
      listRef.current?.querySelector<HTMLElement>(`[data-field="${focusField}"]`)?.focus();
    }
  }, [focusField]);

  return (
    <div className="flex flex-col gap-2">
      <Popover.Title className="text-ink text-sm font-semibold">Filter by column</Popover.Title>
      <ul ref={listRef} className="-mx-2 flex flex-col">
        {DEFAULT_COLUMN_ORDER.map((field) => (
          <li key={field}>
            <button
              type="button"
              data-field={field}
              onClick={() => {
                onSelect(field);
              }}
              className="hover:bg-surface-muted text-ink flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-sm"
            >
              <span>{ORDER_COLUMNS[field].label}</span>
              <span className="text-ink-subtle text-xs">
                {activeFields.has(field) ? 'Active' : KIND_HINTS[filterKindOf(field)]}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FilterChip({
  filter,
  onApply,
  onRemove,
}: {
  filter: Filter;
  onApply: (filter: Filter) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { column, value } = describeFilter(filter);
  const name = `${column}: ${value}`;

  return (
    <li className="border-accent/30 bg-accent-soft text-ink flex h-8 max-w-full items-center rounded-full border text-sm">
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <button
            type="button"
            aria-label={`Edit filter ${name}`}
            className="hover:bg-accent/10 flex h-full min-w-0 items-center gap-1 rounded-l-full pr-1 pl-3"
          >
            <span className="font-medium">{column}:</span>
            <span className="truncate">{value}</span>
          </button>
        </Popover.Trigger>
        <PopoverPanel>
          <FilterEditor
            field={filter.field}
            current={filter}
            onApply={(next) => {
              onApply(next);
              setOpen(false);
            }}
            onCancel={() => {
              setOpen(false);
            }}
          />
        </PopoverPanel>
      </Popover.Root>
      <button
        type="button"
        aria-label={`Remove filter ${name}`}
        onClick={onRemove}
        className="text-ink-muted hover:text-ink hover:bg-accent/10 flex h-full items-center rounded-r-full pr-2.5 pl-1.5"
      >
        <XIcon className="size-3.5" />
      </button>
    </li>
  );
}
