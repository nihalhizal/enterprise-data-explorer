import type { OrderField } from '@shared/orders';
import * as Popover from '@radix-ui/react-popover';
import { useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes } from 'react';
import { Button } from '@client/components/ui/Button';
import { ChevronDownIcon, ChevronUpIcon, PinIcon, SlidersIcon } from '@client/components/ui/icons';
import { cn } from '@client/lib/cn';
import { ORDER_COLUMNS } from '../columns';
import { DENSITIES, DENSITY_LABELS, type Density } from './density';
import {
  canHide,
  canMove,
  DEFAULT_COLUMN_LAYOUT,
  isHidden,
  isPinned,
  moveColumn,
  setHidden,
  setPinned,
  visibleColumns,
  type ColumnLayout,
  type MoveDirection,
} from '../columnSettings/columnLayout';
import type { LayoutUpdate } from '../columnSettings/useColumnLayout';

export interface DisplaySettingsProps {
  layout: ColumnLayout;
  onLayoutChange: (update: LayoutUpdate) => void;
  density: Density;
  onDensityChange: (density: Density) => void;
}

type FocusTarget = { field: OrderField; direction: MoveDirection };

const directionName = (direction: MoveDirection) => (direction === -1 ? 'up' : 'down');

/** Popover for row density and columns: show, hide, pin, reorder and reset them. */
export function DisplaySettings({
  layout,
  onLayoutChange,
  density,
  onDensityChange,
}: DisplaySettingsProps) {
  const densityName = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [announcement, setAnnouncement] = useState('');
  // A moved row's DOM node is re-inserted, which drops focus. Put it back on the
  // same button, or on the opposite one when the column reached the end.
  const pendingFocus = useRef<FocusTarget | null>(null);
  useLayoutEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    const button = (direction: MoveDirection) =>
      listRef.current?.querySelector<HTMLButtonElement>(
        `[data-move="${target.field}:${directionName(direction)}"]`,
      );
    const same = button(target.direction);
    (same && !same.disabled ? same : button(target.direction === -1 ? 1 : -1))?.focus();
  }, [layout]);

  const shown = visibleColumns(layout).length;
  const total = layout.order.length;

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button
          size="md"
          aria-label={shown < total ? `Display, ${shown} of ${total} columns shown` : undefined}
        >
          <SlidersIcon />
          Display
          {shown < total && (
            <span aria-hidden="true" className="text-ink-subtle text-xs tabular-nums">
              {shown}/{total}
            </span>
          )}
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          collisionPadding={16}
          className="border-border bg-surface z-30 flex max-h-[var(--radix-popover-content-available-height)] w-[min(21rem,calc(100vw-2rem))] flex-col gap-3 overflow-y-auto rounded-lg border p-4 shadow-lg"
        >
          <Popover.Title className="text-ink text-sm font-semibold">Display</Popover.Title>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-ink-muted mb-1.5 text-xs font-medium">Row density</legend>
            <div className="bg-surface-muted grid grid-cols-3 gap-1 rounded-md p-1">
              {DENSITIES.map((value) => (
                <label key={value} className="relative">
                  <input
                    type="radio"
                    name={densityName}
                    value={value}
                    checked={density === value}
                    onChange={() => {
                      onDensityChange(value);
                    }}
                    className="peer sr-only"
                  />
                  <span className="text-ink-muted peer-checked:bg-surface peer-checked:text-ink peer-focus-visible:outline-accent flex h-7 cursor-pointer items-center justify-center rounded text-xs font-medium peer-checked:shadow-sm peer-focus-visible:outline-2">
                    {DENSITY_LABELS[value]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="border-border flex items-baseline justify-between gap-3 border-t pt-3">
            <h3 className="text-ink-muted text-xs font-medium">Columns</h3>
            <span className="text-ink-subtle text-xs tabular-nums">
              {shown} of {total} shown
            </span>
          </div>
          <p className="text-ink-subtle text-xs">
            Pinned columns stay in view while you scroll sideways. Drag a header&apos;s edge, or
            press Alt + ← / → on a header, to change its width.
          </p>

          <ul ref={listRef} className="-mx-1.5 flex flex-col">
            {layout.order.map((field, index) => {
              const label = ORDER_COLUMNS[field].label;
              const pinned = isPinned(layout, field);
              const startsUnpinned = index > 0 && !pinned && layout.pinned.length === index;
              const move = (direction: MoveDirection) => {
                pendingFocus.current = { field, direction };
                onLayoutChange((current) => moveColumn(current, field, direction));
                setAnnouncement(`${label} moved to position ${index + direction + 1} of ${total}.`);
              };
              return (
                <li
                  key={field}
                  className={cn(
                    'flex items-center gap-1 rounded-md px-1.5',
                    startsUnpinned && 'border-border mt-1 border-t pt-1',
                  )}
                >
                  <label className="text-ink flex min-w-0 flex-1 cursor-pointer items-center gap-2 py-1.5 text-sm has-disabled:cursor-not-allowed">
                    <input
                      type="checkbox"
                      checked={!isHidden(layout, field)}
                      disabled={!canHide(layout, field)}
                      onChange={(event) => {
                        onLayoutChange((current) =>
                          setHidden(current, field, !event.target.checked),
                        );
                      }}
                      className="accent-accent size-4 shrink-0"
                    />
                    <span className="truncate">{label}</span>
                  </label>
                  <IconButton
                    label={`Pin ${label}`}
                    pressed={pinned}
                    onClick={() => {
                      onLayoutChange((current) => setPinned(current, field, !pinned));
                      setAnnouncement(
                        pinned ? `${label} unpinned.` : `${label} pinned to the left.`,
                      );
                    }}
                  >
                    <PinIcon />
                  </IconButton>
                  {([-1, 1] as const).map((direction) => (
                    <IconButton
                      key={direction}
                      label={`Move ${label} ${directionName(direction)}`}
                      data-move={`${field}:${directionName(direction)}`}
                      disabled={!canMove(layout, field, direction)}
                      onClick={() => {
                        move(direction);
                      }}
                    >
                      {direction === -1 ? <ChevronUpIcon /> : <ChevronDownIcon />}
                    </IconButton>
                  ))}
                </li>
              );
            })}
          </ul>

          <div className="flex items-center justify-between gap-3">
            <p aria-live="polite" className="sr-only">
              {announcement}
            </p>
            <Button
              size="sm"
              variant="ghost"
              className="-ml-2"
              onClick={() => {
                onLayoutChange(() => DEFAULT_COLUMN_LAYOUT);
                setAnnouncement('Columns reset to the default layout.');
              }}
            >
              Reset columns
            </Button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function IconButton({
  label,
  pressed,
  className,
  ...props
}: {
  label: string;
  pressed?: boolean;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'aria-pressed'>) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      className={cn(
        'text-ink-subtle hover:bg-surface-muted hover:text-ink flex size-8 shrink-0 items-center justify-center rounded-md disabled:pointer-events-none disabled:opacity-30',
        pressed && 'text-accent bg-accent-soft hover:bg-accent-soft hover:text-accent-strong',
        className,
      )}
      {...props}
    />
  );
}
