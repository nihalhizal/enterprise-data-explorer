/**
 * Server benchmark: dataset generation, index build and query latency.
 *
 *   npm run bench:server                  # 100k and 1M rows
 *   npm run bench:server -- --rows 100000 # one size
 *   npm run bench:server -- --out docs/benchmarks/server.json
 *
 * Every query runs a few warm-up iterations, then is timed repeatedly; the
 * report gives the median and 95th percentile. "Engine" is the query engine
 * alone; "HTTP" goes through the Hono app in-process (URL parsing, Zod
 * validation, JSON serialization), without a network.
 */
import { writeFileSync } from 'node:fs';
import { arch, cpus, platform, release, totalmem } from 'node:os';
import { parseArgs } from 'node:util';
import { createApp } from '../src/server/app.ts';
import { DEFAULT_SEED, generateOrders } from '../src/server/data/generateOrders.ts';
import { createOrderStore, type OrderStore } from '../src/server/query/orderStore.ts';
import { parseOrderSearchParams } from '../src/shared/searchParams.ts';

const QUERIES: { name: string; search: string }[] = [
  { name: 'First page, default order', search: '' },
  { name: 'Sort by amount (desc)', search: 'sort=amount.desc' },
  { name: 'Sort by customer (text)', search: 'sort=customer.asc' },
  { name: 'Two-key sort', search: 'sort=status.asc,amount.desc' },
  { name: 'Global search "berg"', search: 'q=berg' },
  { name: 'Status filter + sort by due date', search: 'status=delayed&sort=dueAt.asc' },
  {
    name: 'Amount and date ranges',
    search: 'amount=1000..5000&createdAt=2026-01-01..2026-06-30',
  },
  {
    name: 'Search + 2 filters + 2-key sort',
    search: 'q=an&region=Europe,Asia%20Pacific&priority=high,critical&sort=amount.desc,id.asc',
  },
  { name: 'Last page, 1,000 rows, sorted', search: 'sort=amount.asc&pageSize=1000&page=999999' },
];

const { values } = parseArgs({
  options: {
    rows: { type: 'string', multiple: true },
    iterations: { type: 'string', default: '40' },
    out: { type: 'string' },
  },
});
const sizes = (values.rows ?? ['100000', '1000000']).map(Number);
const iterations = Number(values.iterations);
const WARMUP = 5;

const gc = (globalThis as { gc?: () => void }).gc;
const heapMb = () => {
  gc?.();
  return process.memoryUsage().heapUsed / 1024 / 1024;
};

function percentile(sorted: number[], p: number): number {
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)] ?? Number.NaN;
}

async function time(run: () => unknown): Promise<{ median: number; p95: number }> {
  for (let i = 0; i < WARMUP; i++) await run();
  const samples: number[] = [];
  for (let i = 0; i < iterations; i++) {
    const start = performance.now();
    await run();
    samples.push(performance.now() - start);
  }
  samples.sort((a, b) => a - b);
  return { median: percentile(samples, 50), p95: percentile(samples, 95) };
}

function engineQuery(store: OrderStore, search: string) {
  const parsed = parseOrderSearchParams(new URLSearchParams(search));
  if (!parsed.success) throw new Error(`Invalid benchmark query: ${search}`);
  return () => store.query(parsed.query);
}

const fmt = (ms: number) => (ms < 10 ? ms.toFixed(2) : ms.toFixed(1));

const machine = {
  cpu: cpus()[0]?.model ?? 'unknown',
  cores: cpus().length,
  memoryGb: Math.round(totalmem() / 1024 ** 3),
  os: `${platform()} ${release()} (${arch()})`,
  node: process.version,
};
console.log(
  `Machine: ${machine.cpu}, ${machine.cores} cores, ${machine.memoryGb} GB, ${machine.os}, Node ${machine.node}`,
);
if (!gc) console.log('Note: run with --expose-gc for stable heap numbers.');

const results = [];
for (const rows of sizes) {
  const heapBefore = heapMb();
  const generateStart = performance.now();
  const orders = generateOrders({ count: rows, seed: DEFAULT_SEED });
  const generateMs = performance.now() - generateStart;
  const heapAfterRows = heapMb();

  const indexStart = performance.now();
  const store = createOrderStore(orders);
  store.warm();
  const indexMs = performance.now() - indexStart;
  const heapAfterIndex = heapMb();

  const app = createApp({ store, onUnexpectedError: () => undefined });
  const queries = [];
  for (const { name, search } of QUERIES) {
    const run = engineQuery(store, search);
    const result = run();
    const engine = await time(run);
    const http = await time(async () => {
      const response = await app.request(`/api/orders?${search}`);
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${search}`);
      await response.text();
    });
    queries.push({ name, search, matches: result.totalRows, engine, http });
  }

  const entry = {
    rows,
    generateMs,
    indexMs,
    heapMb: { rows: heapAfterRows - heapBefore, indexes: heapAfterIndex - heapAfterRows },
    queries,
  };
  results.push(entry);

  console.log(`\n## ${rows.toLocaleString('en-US')} rows`);
  console.log(
    `Generate ${fmt(generateMs)} ms · build indexes ${fmt(indexMs)} ms · heap: rows ${entry.heapMb.rows.toFixed(0)} MB, indexes ${entry.heapMb.indexes.toFixed(0)} MB\n`,
  );
  console.log('| Query | Matches | Engine median | Engine p95 | HTTP median | HTTP p95 |');
  console.log('| --- | ---: | ---: | ---: | ---: | ---: |');
  for (const q of queries) {
    console.log(
      `| ${q.name} | ${q.matches.toLocaleString('en-US')} | ${fmt(q.engine.median)} ms | ${fmt(q.engine.p95)} ms | ${fmt(q.http.median)} ms | ${fmt(q.http.p95)} ms |`,
    );
  }
}

if (values.out) {
  writeFileSync(
    values.out,
    `${JSON.stringify({ date: new Date().toISOString(), machine, iterations, warmup: WARMUP, results }, null, 2)}\n`,
  );
  console.log(`\nWrote ${values.out}`);
}
