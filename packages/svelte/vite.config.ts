import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        table: resolve(__dirname, 'src/table.ts'),
        charts: resolve(__dirname, 'src/charts.ts'),
        ingest: resolve(__dirname, 'src/ingest.ts'),
        export: resolve(__dirname, 'src/export.ts'),
        schedule: resolve(__dirname, 'src/schedule.ts'),
        flow: resolve(__dirname, 'src/flow.ts'),
        query: resolve(__dirname, 'src/query.ts'),
        diff: resolve(__dirname, 'src/diff.ts'),
        forms: resolve(__dirname, 'src/forms.ts'),
        deck: resolve(__dirname, 'src/deck.ts'),
      },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) => (format === 'es' ? `${entryName}.es.js` : `${entryName}.cjs`),
    },
    rollupOptions: {
      external: [
        '@pallattu/charts',
        '@pallattu/table',
        '@pallattu/ingest',
        '@pallattu/export',
        '@pallattu/schedule',
        '@pallattu/flow',
        '@pallattu/query',
        '@pallattu/diff',
        '@pallattu/forms',
        '@pallattu/deck',
      ],
    },
    sourcemap: true,
    emptyOutDir: true,
  },
});
