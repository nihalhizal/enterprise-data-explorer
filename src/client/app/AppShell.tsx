import type { ReactNode } from 'react';

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="bg-ink sr-only rounded px-3 py-2 text-white focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50"
      >
        Skip to main content
      </a>
      <header className="border-border bg-surface border-b">
        <div className="mx-auto flex max-w-screen-2xl items-center gap-3 px-4 py-3 sm:px-6">
          <img src="/favicon.svg" alt="" width={28} height={28} />
          <div className="min-w-0">
            <p className="text-ink truncate text-base font-semibold">Enterprise Data Explorer</p>
            <p className="text-ink-subtle truncate text-xs">
              Kestrel Freight · synthetic order records
            </p>
          </div>
        </div>
      </header>
      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        <div className="mx-auto max-w-screen-2xl px-4 py-6 sm:px-6">{children}</div>
      </main>
    </div>
  );
}
