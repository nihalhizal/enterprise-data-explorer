/**
 * Writes a Vercel deployment in the Build Output API format (v3):
 *
 *   .vercel/output/static/              the built frontend (from `dist/`)
 *   .vercel/output/functions/api.func/  the API as one bundled Node.js function
 *   .vercel/output/config.json          routing, caching and security headers
 *
 *   npm run build:vercel
 *
 * Expects `npm run build` to have produced `dist/` (the npm script runs it first).
 * Producing the output ourselves keeps the deployment independent of framework
 * detection, and lets the bundled function be started and tested locally.
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';
import { IMMUTABLE_ASSET_CACHE, SECURITY_HEADERS } from '../src/server/securityHeaders.ts';

const OUTPUT = resolve('.vercel/output');
const FUNCTION_DIR = resolve(OUTPUT, 'functions/api.func');

if (!existsSync('dist/index.html')) {
  throw new Error('No dist/index.html. Run "npm run build" first.');
}

rmSync(OUTPUT, { recursive: true, force: true });
mkdirSync(OUTPUT, { recursive: true });
cpSync('dist', resolve(OUTPUT, 'static'), { recursive: true });

// Bundle the API with all of its dependencies into a single ES module, so the
// function needs no node_modules at runtime.
await build({
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  ssr: { noExternal: true, target: 'node' },
  build: {
    ssr: 'src/server/vercel.ts',
    outDir: FUNCTION_DIR,
    emptyOutDir: true,
    target: 'node22',
    minify: true,
    license: { fileName: 'third-party-licenses.md' },
    rolldownOptions: { output: { format: 'esm', entryFileNames: 'index.mjs' } },
  },
});

writeFileSync(
  resolve(FUNCTION_DIR, '.vc-config.json'),
  `${JSON.stringify(
    {
      runtime: 'nodejs24.x',
      handler: 'index.mjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
      maxDuration: 10,
    },
    null,
    2,
  )}\n`,
);

const config = {
  version: 3,
  routes: [
    { src: '^/assets/(.*)$', headers: { 'Cache-Control': IMMUTABLE_ASSET_CACHE }, continue: true },
    { src: '^/(.*)$', headers: SECURITY_HEADERS, continue: true },
    { handle: 'filesystem' },
    // Every API path goes to the function, which answers unknown ones with a JSON 404.
    { src: '^/api(?:/.*)?$', dest: '/api' },
    // Single-page app: any other path renders the app.
    { src: '^/(.*)$', dest: '/index.html' },
  ],
};
writeFileSync(resolve(OUTPUT, 'config.json'), `${JSON.stringify(config, null, 2)}\n`);

console.log(`Wrote ${OUTPUT}`);
