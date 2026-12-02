import type { ReactNode } from 'react';

interface AppShellProps {
  children: ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    // On large screens the app is exactly one viewport tall and the grid takes the
    // height that is left, so pagination stays in view. Smaller screens scroll.
    <div className="flex min-h-dvh flex-col lg:h-dvh">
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
      <main
        id="main-content"
        tabIndex={-1}
        className="flex flex-1 flex-col focus:outline-none lg:min-h-0"
      >
        <div className="mx-auto flex w-full max-w-screen-2xl flex-1 flex-col px-4 py-6 sm:px-6 lg:min-h-0">
          {children}
        </div>
      </main>
    </div>
  );
}
