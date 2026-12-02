import { MAX_TEXT_LENGTH } from '@shared/query';
import { useEffect, useId, useRef, useState } from 'react';
import { SearchIcon, XIcon } from '@client/components/ui/icons';

export const SEARCH_DEBOUNCE_MS = 300;

export interface SearchBoxProps {
  /** The search currently applied (from the URL). */
  value: string;
  /**
   * Applies a new search. `replace` is true while refining an existing
   * search, so typing does not fill the browser history with entries.
   */
  onSearch: (search: string, options: { replace: boolean }) => void;
}

const isEditable = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

export function SearchBox({ value, onSearch }: SearchBoxProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(value);
  // The last value this box sent. Lets us tell our own URL updates apart from
  // outside ones (back button, "clear filters"), which must replace the draft.
  const [submitted, setSubmitted] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    if (value !== submitted) {
      setDraft(value);
      setSubmitted(value);
    }
  }

  const submit = (next: string) => {
    const trimmed = next.trim();
    setSubmitted(trimmed);
    if (trimmed !== value) onSearch(trimmed, { replace: value !== '' && trimmed !== '' });
  };

  // Debounce: apply the search once typing pauses.
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  });
  useEffect(() => {
    if (draft.trim() === submitted) return;
    const timer = setTimeout(() => {
      submitRef.current(draft);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [draft, submitted]);

  // "/" focuses the search box from anywhere on the page, like many data tools.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditable(event.target)) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <form
      role="search"
      className="relative w-full sm:max-w-sm"
      onSubmit={(event) => {
        event.preventDefault();
        submit(draft);
      }}
    >
      <label htmlFor={inputId} className="sr-only">
        Search orders
      </label>
      <SearchIcon className="text-ink-subtle pointer-events-none absolute top-1/2 left-3 -translate-y-1/2" />
      <input
        ref={inputRef}
        id={inputId}
        type="search"
        value={draft}
        maxLength={MAX_TEXT_LENGTH}
        placeholder="Search id, customer, country, rep…"
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && draft !== '') {
            event.preventDefault();
            setDraft('');
            submit('');
          }
        }}
        className="border-border-strong bg-surface text-ink placeholder:text-ink-subtle h-9 w-full rounded-md border pr-16 pl-9 text-sm [&::-webkit-search-cancel-button]:hidden"
      />
      <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
        {draft !== '' ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setDraft('');
              submit('');
              inputRef.current?.focus();
            }}
            className="text-ink-subtle hover:text-ink hover:bg-surface-muted rounded p-1"
          >
            <XIcon />
          </button>
        ) : (
          <kbd
            aria-hidden="true"
            className="border-border text-ink-subtle hidden rounded border px-1.5 font-sans text-xs sm:inline"
          >
            /
          </kbd>
        )}
      </div>
    </form>
  );
}
