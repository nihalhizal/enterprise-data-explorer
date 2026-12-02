import { AppShell } from './AppShell';

export function App() {
  return (
    <AppShell>
      <h1 className="text-ink text-xl font-semibold">Orders</h1>
      <p className="text-ink-muted mt-1 text-sm">
        Search, filter and sort fictional shipment orders. All data is synthetic.
      </p>
    </AppShell>
  );
}
