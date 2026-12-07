import { defineConfig } from 'vitest/config';
import swc from 'unplugin-swc';
import path from 'node:path';

const pkg = (p: string) => path.resolve(__dirname, p);

export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  resolve: {
    alias: {
      '@hamdam/contracts': pkg('packages/contracts/src'),
      '@hamdam/config': pkg('packages/config/src'),
      '@hamdam/logger': pkg('packages/logger/src'),
      '@hamdam/db': pkg('packages/db/src'),
      '@hamdam/queue': pkg('packages/queue/src'),
      '@hamdam/core': pkg('packages/core/src'),
      '@hamdam/integrations': pkg('packages/integrations/src'),
      '@hamdam/render': pkg('services/render/src'),
    },
  },
  test: {
    include: ['**/src/**/*.test.ts', '**/test/**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    setupFiles: ['./test/setup-env.ts'],
  },
});
