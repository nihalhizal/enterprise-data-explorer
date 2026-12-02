/**
 * Bundle report: what the client JavaScript is made of.
 *
 *   npm run bench:bundle
 *   npm run bench:bundle -- --out docs/benchmarks/bundle.json
 *
 * Builds the client twice into a temporary folder: once as shipped, and once
 * with every npm package in its own chunk, so each package's minified and
 * gzipped size can be read directly (not estimated from source maps).
 */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';

const { values } = parseArgs({ options: { out: { type: 'string' } } });

// Chunk names become file names, so scoped packages lose their slash.
const packageOf = (id: string) =>
  /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(id)?.[1]?.replace('/', '__') ?? null;

interface ChunkSize {
  name: string;
  minified: number;
  gzip: number;
}

async function buildInto(splitByPackage: boolean): Promise<ChunkSize[]> {
  const outDir = mkdtempSync(join(tmpdir(), 'ede-bundle-'));
  try {
    await build({
      configFile: 'vite.config.ts',
      logLevel: 'silent',
      build: {
        outDir,
        emptyOutDir: true,
        ...(splitByPackage && {
          rolldownOptions: {
            output: {
              codeSplitting: { groups: [{ name: (id: string) => packageOf(id) }] },
            },
          },
        }),
      },
    });
    const assets = join(outDir, 'assets');
    return readdirSync(assets)
      .filter((file) => file.endsWith('.js') || file.endsWith('.css'))
      .map((file) => {
        const bytes = readFileSync(join(assets, file));
        // Hashed names look like `name-AbC123.js`; keep the readable part.
        const name = file.endsWith('.css')
          ? 'styles (CSS)'
          : file
              .replace(/-[\w-]{8}\.js$/, '')
              .replace('__', '/')
              .replace(/^index$/, 'application code');
        return { name, minified: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length };
      })
      .sort((a, b) => b.gzip - a.gzip);
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
}

const kb = (bytes: number) => `${(bytes / 1024).toFixed(1)} KB`;
const total = (chunks: ChunkSize[], ext: (c: ChunkSize) => boolean) =>
  chunks
    .filter(ext)
    .reduce((sum, c) => ({ minified: sum.minified + c.minified, gzip: sum.gzip + c.gzip }), {
      minified: 0,
      gzip: 0,
    });

const shipped = await buildInto(false);
const byPackage = await buildInto(true);
const isJs = (c: ChunkSize) => c.name !== 'styles (CSS)';

const shippedJs = total(shipped, isJs);
console.log(`Shipped JavaScript: ${kb(shippedJs.minified)} minified, ${kb(shippedJs.gzip)} gzip`);
console.log(`Shipped CSS: ${kb(total(shipped, (c) => !isJs(c)).gzip)} gzip\n`);
console.log('| Package | Minified | Gzip | Share of JS (gzip) |');
console.log('| --- | ---: | ---: | ---: |');
const splitJs = total(byPackage, isJs);
for (const chunk of byPackage.filter(isJs)) {
  console.log(
    `| ${chunk.name} | ${kb(chunk.minified)} | ${kb(chunk.gzip)} | ${((chunk.gzip / splitJs.gzip) * 100).toFixed(0)}% |`,
  );
}
console.log(
  `\nSplit per package, the parts add up to ${kb(splitJs.gzip)} gzip (separately compressed chunks compress a little worse than one file).`,
);

if (values.out) {
  writeFileSync(
    values.out,
    `${JSON.stringify({ date: new Date().toISOString(), shipped, byPackage }, null, 2)}\n`,
  );
  console.log(`Wrote ${values.out}`);
}
