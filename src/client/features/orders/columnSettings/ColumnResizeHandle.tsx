import { useRef, type PointerEvent } from 'react';
import { clampWidth } from './columnLayout';

export interface ColumnResizeHandleProps {
  width: number;
  /** Live width while dragging. */
  onResize: (width: number) => void;
  /** Final width when the pointer is released. */
  onResizeEnd: (width: number) => void;
  /** Double-click restores the default width. */
  onReset: () => void;
}

/**
 * Drag handle on a column header's edge, for mouse, pen and touch. Keyboard
 * users resize with Alt + ← / → on the header instead, so the handle itself
 * stays out of the tab order and the accessibility tree.
 */
export function ColumnResizeHandle({
  width,
  onResize,
  onResizeEnd,
  onReset,
}: ColumnResizeHandleProps) {
  const drag = useRef<{ startX: number; startWidth: number; width: number } | null>(null);

  const widthAt = (event: PointerEvent) =>
    drag.current
      ? clampWidth(drag.current.startWidth + event.clientX - drag.current.startX)
      : width;

  return (
    <div
      aria-hidden="true"
      data-resize-handle=""
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { startX: event.clientX, startWidth: width, width };
      }}
      onPointerMove={(event) => {
        if (!drag.current) return;
        const next = widthAt(event);
        if (next !== drag.current.width) {
          drag.current.width = next;
          onResize(next);
        }
      }}
      onPointerUp={(event) => {
        if (!drag.current) return;
        const next = widthAt(event);
        drag.current = null;
        onResizeEnd(next);
      }}
      onPointerCancel={() => {
        if (!drag.current) return;
        const last = drag.current.width;
        drag.current = null;
        onResizeEnd(last);
      }}
      onDoubleClick={onReset}
      className="group/handle absolute top-0 right-0 z-[2] flex h-full w-3 cursor-col-resize touch-none justify-end select-none"
    >
      <div className="bg-border-strong group-hover/handle:bg-accent my-2.5 w-px group-active/handle:w-0.5" />
    </div>
  );
}
