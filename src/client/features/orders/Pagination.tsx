import { PAGE_SIZE_OPTIONS } from '@shared/query';
import { useId, useState } from 'react';
import { Button } from '@client/components/ui/Button';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from '@client/components/ui/icons';
import { formatInteger } from '@client/lib/format';

export interface PaginationProps {
  pageIndex: number;
  pageCount: number;
  pageSize: number;
  totalRows: number;
  onPageChange: (pageIndex: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

export function Pagination({
  pageIndex,
  pageCount,
  pageSize,
  totalRows,
  onPageChange,
  onPageSizeChange,
}: PaginationProps) {
  const pageSizeId = useId();
  const firstRow = totalRows === 0 ? 0 : pageIndex * pageSize + 1;
  const lastRow = Math.min((pageIndex + 1) * pageSize, totalRows);
  const isFirst = pageIndex === 0;
  const isLast = pageIndex >= pageCount - 1;

  return (
    <nav
      aria-label="Pagination"
      className="text-ink-muted flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-sm"
    >
      <div className="flex items-center gap-2">
        <label htmlFor={pageSizeId}>Rows per page</label>
        <select
          id={pageSizeId}
          value={pageSize}
          onChange={(event) => {
            onPageSizeChange(Number(event.target.value));
          }}
          className="border-border-strong bg-surface text-ink h-9 rounded-md border px-2"
        >
          {/* A size set through the URL stays selectable even if it is not a preset. */}
          {[...new Set([...PAGE_SIZE_OPTIONS, pageSize])]
            .sort((a, b) => a - b)
            .map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
        </select>
      </div>

      <p className="tabular-nums">
        {formatInteger(firstRow)}–{formatInteger(lastRow)} of {formatInteger(totalRows)}
      </p>

      <div className="flex items-center gap-1">
        <Button
          variant="ghost"
          size="icon"
          aria-label="First page"
          disabled={isFirst}
          onClick={() => {
            onPageChange(0);
          }}
        >
          <ChevronsLeftIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Previous page"
          disabled={isFirst}
          onClick={() => {
            onPageChange(pageIndex - 1);
          }}
        >
          <ChevronLeftIcon />
        </Button>
        {/* Keyed by page so the field resets when the page changes elsewhere. */}
        <PageJump
          key={pageIndex}
          pageIndex={pageIndex}
          pageCount={pageCount}
          onPageChange={onPageChange}
        />
        <Button
          variant="ghost"
          size="icon"
          aria-label="Next page"
          disabled={isLast}
          onClick={() => {
            onPageChange(pageIndex + 1);
          }}
        >
          <ChevronRightIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Last page"
          disabled={isLast}
          onClick={() => {
            onPageChange(pageCount - 1);
          }}
        >
          <ChevronsRightIcon />
        </Button>
      </div>
    </nav>
  );
}

function PageJump({
  pageIndex,
  pageCount,
  onPageChange,
}: Pick<PaginationProps, 'pageIndex' | 'pageCount' | 'onPageChange'>) {
  const inputId = useId();
  const [draft, setDraft] = useState(String(pageIndex + 1));

  const commit = () => {
    const page = Number(draft);
    if (!Number.isInteger(page)) {
      setDraft(String(pageIndex + 1));
      return;
    }
    const clamped = Math.min(Math.max(page, 1), pageCount);
    setDraft(String(clamped));
    if (clamped - 1 !== pageIndex) onPageChange(clamped - 1);
  };

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
      className="flex items-center gap-1.5 px-1"
    >
      <label htmlFor={inputId} className="sr-only">
        Page number
      </label>
      <span aria-hidden="true">Page</span>
      <input
        id={inputId}
        inputMode="numeric"
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onBlur={commit}
        className="border-border-strong bg-surface text-ink h-9 w-16 rounded-md border px-2 text-center tabular-nums"
      />
      <span className="whitespace-nowrap tabular-nums">of {formatInteger(pageCount)}</span>
    </form>
  );
}
