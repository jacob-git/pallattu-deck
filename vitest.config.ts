import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@pallattu/data': resolve(__dirname, 'packages/data/src/index.ts'),
      '@pallattu/layout': resolve(__dirname, 'packages/layout/src/index.ts'),
      '@pallattu/transport': resolve(__dirname, 'packages/transport/src/index.ts'),
      '@pallattu/ingest': resolve(__dirname, 'packages/ingest/src/index.ts'),
      '@pallattu/export/pptx': resolve(__dirname, 'packages/export/src/pptx.ts'),
      '@pallattu/export/pdf': resolve(__dirname, 'packages/export/src/pdf.ts'),
      '@pallattu/export': resolve(__dirname, 'packages/export/src/index.ts'),
      '@pallattu/schedule': resolve(__dirname, 'packages/schedule/src/index.ts'),
      '@pallattu/flow': resolve(__dirname, 'packages/flow/src/index.ts'),
      '@pallattu/query': resolve(__dirname, 'packages/query/src/index.ts'),
      '@pallattu/diff': resolve(__dirname, 'packages/diff/src/index.ts'),
      '@pallattu/forms': resolve(__dirname, 'packages/forms/src/index.ts'),
      '@pallattu/charts': resolve(__dirname, 'packages/charts/src/index.ts'),
      '@pallattu/table': resolve(__dirname, 'packages/table/src/index.ts'),
      '@pallattu/deck': resolve(__dirname, 'packages/deck/src/index.ts'),
      '@pallattu/svelte': resolve(__dirname, 'packages/svelte/src/index.ts'),
    },
  },
  test: {
    include: ['packages/*/tests/**/*.test.ts'],
  },
});
