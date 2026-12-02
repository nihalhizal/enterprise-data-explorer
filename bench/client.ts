/**
 * Client benchmark: runs the production build in headless Chromium.
 *
 *   npm run bench:client
 *   npm run bench:client -- --out docs/benchmarks/client.json
 *
 * Starts the production server (expects `npm run build` to have run), then
 * measures, as the median of several runs:
 * - time from navigation to the first page of data being rendered,
 * - DOM size of a 1,000-row page (virtualized),
 * - time from a click (sort, next page) to the new data on screen: request,
 *   response and render, measured inside the page,
 * - frame times and long tasks while scrolling through 1,000 rows,
 * once at full speed and once with 4× CPU throttling.
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { arch, cpus, platform, release, totalmem } from 'node:os';
import { parseArgs } from 'node:util';
import { chromium, type Page } from '@playwright/test';

const { values } = parseArgs({
  options: {
    runs: { type: 'string', default: '5' },
    port: { type: 'string', default: '4180' },
    out: { type: 'string' },
  },
});
const RUNS = Number(values.runs);
const BASE_URL = `http://localhost:${values.port}`;
const SCROLL_STEPS = 120;

const median = (samples: number[]) => {
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? (sorted[mid] as number)
    : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
};
const percentile = (samples: number[], p: number) => {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)] as number;
};

async function startServer() {
  const server = spawn(
    process.execPath,
    ['src/server/node.ts', '--static', 'dist', '--port', values.port],
    { stdio: 'ignore' },
  );
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      if ((await fetch(`${BASE_URL}/api/health`)).ok) return server;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  server.kill();
  throw new Error('The production server did not start. Did you run `npm run build`?');
}

const dataReady = (page: Page) =>
  page.waitForFunction(() => {
    const grid = document.querySelector('[role=grid]');
    return grid?.getAttribute('aria-busy') === 'false' && grid.querySelector('[role=gridcell]');
  });

/** Starts collecting long tasks (> 50 ms main-thread work) in the page. */
const observeLongTasks = (page: Page) =>
  page.evaluate(() => {
    const store = window as unknown as { __longTasks: number[] };
    store.__longTasks = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) store.__longTasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
const takeLongTasks = (page: Page) =>
  page.evaluate(() => {
    const store = window as unknown as { __longTasks: number[] };
    const tasks = store.__longTasks;
    store.__longTasks = [];
    return tasks;
  });

/**
 * Records, inside the page, when the grid first shows loaded data. Runs before
 * the app's own scripts, so polling from the test runner adds no delay.
 */
function recordDataReady() {
  const ready = () => {
    const grid = document.querySelector('[role=grid]');
    return grid?.getAttribute('aria-busy') === 'false' && grid.querySelector('[role=gridcell]');
  };
  new MutationObserver((_, observer) => {
    if (ready()) {
      (window as unknown as { __dataAt: number }).__dataAt = performance.now();
      observer.disconnect();
    }
  }).observe(document, { subtree: true, childList: true, attributes: true });
}

/**
 * Time from the user's click to the grid showing different, loaded data, up to
 * the next frame. Both ends are taken inside the page.
 */
async function timeClick(page: Page, click: () => Promise<void>) {
  await page.evaluate(() => {
    const store = window as unknown as { __clickResult: Promise<number> };
    store.__clickResult = new Promise<number>((resolve) => {
      let clickedAt = 0;
      document.addEventListener(
        'click',
        () => {
          clickedAt = performance.now();
        },
        { capture: true, once: true },
      );
      const grid = document.querySelector('[role=grid]') as HTMLElement;
      const before = grid.querySelector('[role=gridcell]')?.textContent;
      new MutationObserver((_, observer) => {
        const cell = grid.querySelector('[role=gridcell]');
        if (
          clickedAt > 0 &&
          grid.getAttribute('aria-busy') === 'false' &&
          cell &&
          cell.textContent !== before
        ) {
          observer.disconnect();
          requestAnimationFrame(() => {
            resolve(performance.now() - clickedAt);
          });
        }
      }).observe(grid, { subtree: true, childList: true, characterData: true, attributes: true });
    });
  });
  await click();
  return page.evaluate(
    () => (window as unknown as { __clickResult: Promise<number> }).__clickResult,
  );
}

const firstContentfulPaint = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        new PerformanceObserver((list) => {
          const entry = list.getEntriesByName('first-contentful-paint')[0];
          if (entry) resolve(entry.startTime);
        }).observe({ type: 'paint', buffered: true });
      }),
  );

async function scenario(name: string, cpuThrottle: number) {
  const browser = await chromium.launch();
  const samples = {
    timeToData: [] as number[],
    fcp: [] as number[],
    sort: [] as number[],
    nextPage: [] as number[],
    domNodes: [] as number[],
    gridNodes: [] as number[],
    renderedRows: [] as number[],
    frameP95: [] as number[],
    frameMax: [] as number[],
    longTasks: [] as number[],
    longTaskMs: [] as number[],
  };

  for (let run = 0; run < RUNS; run++) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.addInitScript(recordDataReady);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuThrottle });

    // 1. Cold load of the default view (no HTTP cache: new context).
    await page.goto(`${BASE_URL}/?sort=id.asc`);
    await dataReady(page);
    samples.timeToData.push(
      await page.evaluate(() => (window as unknown as { __dataAt: number }).__dataAt),
    );
    samples.fcp.push(await firstContentfulPaint(page));

    // 2. Sort and page change: request + render.
    samples.sort.push(
      await timeClick(page, () => page.getByRole('button', { name: /^Amount/ }).click()),
    );
    samples.nextPage.push(
      await timeClick(page, () => page.getByRole('button', { name: 'Next page' }).click()),
    );

    // 3. A 1,000-row page: DOM size and scrolling.
    await page.goto(`${BASE_URL}/?sort=id.asc&pageSize=1000`);
    await dataReady(page);
    const dom = await page.evaluate(() => ({
      all: document.querySelectorAll('*').length,
      grid: document.querySelectorAll('[role=grid] *').length,
      rows: document.querySelectorAll('[role=grid] [role=rowgroup] + [role=rowgroup] [role=row]')
        .length,
    }));
    samples.domNodes.push(dom.all);
    samples.gridNodes.push(dom.grid);
    samples.renderedRows.push(dom.rows);

    await observeLongTasks(page);
    const frames = await page.evaluate(async (steps) => {
      const grid = document.querySelector('[role=grid]') as HTMLElement;
      const max = grid.scrollHeight - grid.clientHeight;
      const durations: number[] = [];
      let last = performance.now();
      for (let step = 1; step <= steps; step++) {
        grid.scrollTop = (max * step) / steps;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const now = performance.now();
        durations.push(now - last);
        last = now;
      }
      return durations;
    }, SCROLL_STEPS);
    const longTasks = await takeLongTasks(page);
    samples.frameP95.push(percentile(frames, 95));
    samples.frameMax.push(Math.max(...frames));
    samples.longTasks.push(longTasks.length);
    samples.longTaskMs.push(longTasks.reduce((sum, d) => sum + d, 0));

    await context.close();
  }
  await browser.close();

  const result = Object.fromEntries(
    Object.entries(samples).map(([key, list]) => [key, median(list)]),
  ) as Record<keyof typeof samples, number>;
  return { name, cpuThrottle, runs: RUNS, result };
}

const machine = {
  cpu: cpus()[0]?.model ?? 'unknown',
  cores: cpus().length,
  memoryGb: Math.round(totalmem() / 1024 ** 3),
  os: `${platform()} ${release()} (${arch()})`,
  node: process.version,
  browser: '',
};

const server = await startServer();
try {
  const browser = await chromium.launch();
  machine.browser = `Chromium ${browser.version()} (headless)`;
  await browser.close();
  console.log(
    `Machine: ${machine.cpu}, ${machine.cores} cores, ${machine.memoryGb} GB, ${machine.os}, ${machine.browser}`,
  );

  const scenarios = [
    await scenario('Desktop, no throttling', 1),
    await scenario('4× CPU throttling', 4),
  ];
  const fmt = (ms: number) => `${ms.toFixed(0)} ms`;
  console.log(`\nMedian of ${RUNS} runs, 1280×800 viewport, 100,000-row dataset\n`);
  console.log(`| Metric | ${scenarios.map((s) => s.name).join(' | ')} |`);
  console.log(`| --- | ${scenarios.map(() => '---:').join(' | ')} |`);
  const row = (label: string, pick: (r: (typeof scenarios)[number]['result']) => string) => {
    console.log(`| ${label} | ${scenarios.map((s) => pick(s.result)).join(' | ')} |`);
  };
  row('First contentful paint', (r) => fmt(r.fcp));
  row('Navigation → first page of data rendered', (r) => fmt(r.timeToData));
  row('Click sort → new data on screen', (r) => fmt(r.sort));
  row('Click next page → new data on screen', (r) => fmt(r.nextPage));
  row('1,000-row page: rows in the DOM', (r) => String(r.renderedRows));
  row('1,000-row page: elements in the grid', (r) => String(r.gridNodes));
  row('1,000-row page: elements in the document', (r) => String(r.domNodes));
  row(`Scroll through 1,000 rows (${SCROLL_STEPS} frames): p95 frame`, (r) => fmt(r.frameP95));
  row('Scroll: slowest frame', (r) => fmt(r.frameMax));
  row('Scroll: long tasks (> 50 ms)', (r) => `${r.longTasks} (${fmt(r.longTaskMs)})`);

  if (values.out) {
    writeFileSync(
      values.out,
      `${JSON.stringify({ date: new Date().toISOString(), machine, scenarios }, null, 2)}\n`,
    );
    console.log(`\nWrote ${values.out}`);
  }
} finally {
  server.kill();
}
