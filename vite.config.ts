/// <reference types="vitest/config" />
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const fromRoot = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@client': fromRoot('./src/client'),
        '@shared': fromRoot('./src/shared'),
      },
    },
    build: {
      // License notices of the bundled dependencies, served next to the app.
      license: { fileName: 'third-party-licenses.md' },
    },
    server: {
      port: 5173,
      strictPort: true,
      // The API runs as its own process in development (`npm run dev:api`).
      proxy: { '/api': `http://localhost:${env['API_PORT'] ?? '8787'}` },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      css: false,
      restoreMocks: true,
    },
  };
});
