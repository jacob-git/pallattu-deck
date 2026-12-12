import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        table: resolve(__dirname, 'src/table.ts'),
        charts: resolve(__dirname, 'src/charts.ts'),
        'charts/core': resolve(__dirname, 'src/charts/core.ts'),
        'charts/pie': resolve(__dirname, 'src/charts/pie.ts'),
        'charts/kpi': resolve(__dirname, 'src/charts/kpi.ts'),
        'charts/cartesian': resolve(__dirname, 'src/charts/cartesian.ts'),
        'charts/horizontal-bar': resolve(__dirname, 'src/charts/horizontal-bar.ts'),
        'charts/scatter': resolve(__dirname, 'src/charts/scatter.ts'),
        'charts/analytical': resolve(__dirname, 'src/charts/analytical.ts'),
        'charts/funnel': resolve(__dirname, 'src/charts/funnel.ts'),
        'charts/treemap': resolve(__dirname, 'src/charts/treemap.ts'),
        'charts/bullet': resolve(__dirname, 'src/charts/bullet.ts'),
        'charts/gantt': resolve(__dirname, 'src/charts/gantt.ts'),
        'charts/sankey': resolve(__dirname, 'src/charts/sankey.ts'),
        'charts/geo': resolve(__dirname, 'src/charts/geo.ts'),
        'charts/gauge': resolve(__dirname, 'src/charts/gauge.ts'),
        'charts/radar': resolve(__dirname, 'src/charts/radar.ts'),
        'charts/dumbbell': resolve(__dirname, 'src/charts/dumbbell.ts'),
        'charts/calendar': resolve(__dirname, 'src/charts/calendar.ts'),
        'charts/candlestick': resolve(__dirname, 'src/charts/candlestick.ts'),
        'charts/sunburst': resolve(__dirname, 'src/charts/sunburst.ts'),
        ingest: resolve(__dirname, 'src/ingest.ts'),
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
      external: ['react', /^@pallattu\/charts(\/.*)?$/, '@pallattu/table', '@pallattu/ingest', '@pallattu/schedule', '@pallattu/flow', '@pallattu/query', '@pallattu/diff', '@pallattu/forms', '@pallattu/deck'],
    },
    sourcemap: true,
    emptyOutDir: true,
  },
});
