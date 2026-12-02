import type { ReactNode } from 'react';
import { Button } from '@client/components/ui/Button';
import { AlertIcon, SearchOffIcon } from '@client/components/ui/icons';
import { describeError } from './describeError';

function Panel({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="border-border bg-surface flex min-h-72 flex-col items-center justify-center gap-3 rounded-lg border px-6 py-12 text-center">
      <div className="bg-surface-muted text-ink-muted rounded-full p-3 [&_svg]:size-6">{icon}</div>
      {children}
    </div>
  );
}

export function ErrorPanel({
  error,
  onRetry,
  isRetrying,
}: {
  error: unknown;
  onRetry: () => void;
  isRetrying: boolean;
}) {
  const { title, detail } = describeError(error);
  return (
    <div role="alert">
      <Panel icon={<AlertIcon className="text-danger" />}>
        <h2 className="text-ink text-base font-semibold">{title}</h2>
        <p className="text-ink-muted max-w-md text-sm">{detail}</p>
        <Button variant="primary" onClick={onRetry} disabled={isRetrying}>
          {isRetrying ? 'Retrying…' : 'Try again'}
        </Button>
      </Panel>
    </div>
  );
}

export function EmptyPanel({ onReset }: { onReset: () => void }) {
  return (
    <Panel icon={<SearchOffIcon />}>
      <h2 className="text-ink text-base font-semibold">No orders match this view</h2>
      <p className="text-ink-muted max-w-md text-sm">
        Try removing a filter or searching for something less specific.
      </p>
      <Button onClick={onReset}>Clear search and filters</Button>
    </Panel>
  );
}
