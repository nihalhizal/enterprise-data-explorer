import { ENUM_DOMAINS, type OrderField } from '@shared/orders';
import { MAX_TEXT_LENGTH, type Filter } from '@shared/query';
import * as Popover from '@radix-ui/react-popover';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Button } from '@client/components/ui/Button';
import { formatEnumLabel } from '@client/lib/format';
import { ORDER_COLUMNS } from '../columns';
import { buildFilter, draftFor, type DraftErrors, type FilterDraft } from './filterModel';

export interface FilterEditorProps {
  field: OrderField;
  /** The filter being edited, if the field already has one. */
  current?: Filter | undefined;
  onApply: (filter: Filter) => void;
  onCancel: () => void;
  /** Shown when the editor was reached from the column list. */
  onBack?: () => void;
}

type ErrorKey = keyof DraftErrors;

/** Form for one column's filter, rendered inside a popover. */
export function FilterEditor({ field, current, onApply, onCancel, onBack }: FilterEditorProps) {
  const [draft, setDraft] = useState<FilterDraft>(() => draftFor(field, current));
  const [errors, setErrors] = useState<DraftErrors>({});
  const formRef = useRef<HTMLFormElement>(null);
  const label = ORDER_COLUMNS[field].label;

  // Put the cursor in the first input, also when arriving here from the column list.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('input')?.focus();
  }, []);
  // After a failed submit, move focus to the first field that needs attention.
  useEffect(() => {
    if (Object.keys(errors).length > 0) {
      formRef.current?.querySelector<HTMLElement>('[data-invalid]')?.focus();
    }
  }, [errors]);

  const update = (next: FilterDraft, ...touched: ErrorKey[]) => {
    setDraft(next);
    if (touched.some((key) => errors[key] !== undefined)) {
      setErrors((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([key]) => !touched.includes(key as ErrorKey)),
        ),
      );
    }
  };

  return (
    <form
      ref={formRef}
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const result = buildFilter(draft);
        if (result.ok) onApply(result.filter);
        else setErrors(result.errors);
      }}
    >
      <Popover.Title className="text-ink text-sm font-semibold">Filter by {label}</Popover.Title>

      {draft.kind === 'text' && (
        <TextInput
          label="Contains"
          value={draft.value}
          error={errors.value}
          maxLength={MAX_TEXT_LENGTH}
          onChange={(value) => {
            update({ ...draft, value }, 'value');
          }}
        />
      )}

      {draft.kind === 'enum' && (
        <EnumInput
          label={label}
          domain={ENUM_DOMAINS[draft.field]}
          selected={draft.values}
          error={errors.values}
          onChange={(values) => {
            update({ ...draft, values }, 'values');
          }}
        />
      )}

      {draft.kind === 'number' && (
        <div className="grid grid-cols-2 gap-3">
          <TextInput
            label={draft.field === 'amount' ? 'Minimum (USD)' : 'Minimum'}
            value={draft.min}
            error={errors.min}
            inputMode="decimal"
            onChange={(min) => {
              update({ ...draft, min }, 'min');
            }}
          />
          <TextInput
            label={draft.field === 'amount' ? 'Maximum (USD)' : 'Maximum'}
            value={draft.max}
            error={errors.max}
            inputMode="decimal"
            onChange={(max) => {
              update({ ...draft, max }, 'min', 'max');
            }}
          />
        </div>
      )}

      {draft.kind === 'date' && (
        <div className="grid grid-cols-2 gap-3">
          <TextInput
            label="From"
            type="date"
            value={draft.from}
            error={errors.from}
            onChange={(from) => {
              update({ ...draft, from }, 'from');
            }}
          />
          <TextInput
            label="To"
            type="date"
            value={draft.to}
            error={errors.to}
            onChange={(to) => {
              update({ ...draft, to }, 'from', 'to');
            }}
          />
        </div>
      )}

      <div className="flex items-center gap-2">
        {onBack && (
          <Button variant="ghost" size="sm" onClick={onBack}>
            Back
          </Button>
        )}
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm">
            Apply
          </Button>
        </div>
      </div>
    </form>
  );
}

function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="text-danger text-xs">
      {children}
    </p>
  );
}

interface TextInputProps {
  label: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
  type?: 'text' | 'date';
  inputMode?: 'decimal';
  maxLength?: number;
}

function TextInput({ label, value, error, onChange, type = 'text', ...rest }: TextInputProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-ink-muted text-xs font-medium">
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        data-invalid={error ? '' : undefined}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className="border-border-strong bg-surface text-ink aria-invalid:border-danger h-9 w-full min-w-0 rounded-md border px-2.5 text-sm"
        {...rest}
      />
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}

interface EnumInputProps {
  label: string;
  domain: readonly string[];
  selected: readonly string[];
  error: string | undefined;
  onChange: (values: string[]) => void;
}

function EnumInput({ label, domain, selected, error, onChange }: EnumInputProps) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <fieldset aria-describedby={error ? errorId : undefined} className="flex flex-col gap-2">
      <legend className="sr-only">{label} values</legend>
      <div className="flex gap-1">
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => {
            onChange([...domain]);
          }}
        >
          Select all
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 px-2 text-xs"
          onClick={() => {
            onChange([]);
          }}
        >
          Select none
        </Button>
      </div>
      <ul className="flex max-h-60 flex-col gap-0.5 overflow-y-auto">
        {domain.map((value, index) => (
          <li key={value}>
            <label className="hover:bg-surface-muted text-ink flex cursor-pointer items-center gap-2 rounded px-1.5 py-1.5 text-sm">
              <input
                type="checkbox"
                checked={selected.includes(value)}
                data-invalid={error && index === 0 ? '' : undefined}
                onChange={(event) => {
                  onChange(
                    event.target.checked
                      ? [...selected, value]
                      : selected.filter((item) => item !== value),
                  );
                }}
                className="accent-accent size-4"
              />
              {formatEnumLabel(value)}
            </label>
          </li>
        ))}
      </ul>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </fieldset>
  );
}
