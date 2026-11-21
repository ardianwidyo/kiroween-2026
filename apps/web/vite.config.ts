import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig({
  plugins: [react() as never],
  server: {
    proxy: {
      '/api': 'http://localhost:8000',
      // The public feeds of a published pipe; /p/{id} itself is the share page (the SPA).
      '^/p/[a-z2-7]{12}\\.(json|rss)$': 'http://localhost:8000',
    },
    fs: {
      allow: ['..', path.resolve(__dirname, '../../packages/pipe-schema')],
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/property/**/*.test.ts', 'tests/contract/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/pipe/pipe.generated.ts', 'src/main.tsx', 'src/**/*.test.{ts,tsx}', 'src/test/**', 'tests/e2e/**'],
      thresholds: {
        lines: 80,
      },
    },
  },
});
