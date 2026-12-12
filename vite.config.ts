import { defineConfig } from 'vite';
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
      '@pallattu/flow/dsl': resolve(__dirname, 'packages/flow/src/dsl.ts'),
      '@pallattu/flow/markdown': resolve(__dirname, 'packages/flow/src/markdown.ts'),
      '@pallattu/flow': resolve(__dirname, 'packages/flow/src/index.ts'),
      '@pallattu/query': resolve(__dirname, 'packages/query/src/index.ts'),
      '@pallattu/diff': resolve(__dirname, 'packages/diff/src/index.ts'),
      '@pallattu/forms': resolve(__dirname, 'packages/forms/src/index.ts'),
      '@pallattu/charts/core': resolve(__dirname, 'packages/charts/src/entries/core.ts'),
      '@pallattu/charts/pie': resolve(__dirname, 'packages/charts/src/entries/pie.ts'),
      '@pallattu/charts/kpi': resolve(__dirname, 'packages/charts/src/entries/kpi.ts'),
      '@pallattu/charts/cartesian': resolve(__dirname, 'packages/charts/src/entries/cartesian.ts'),
      '@pallattu/charts/horizontal-bar': resolve(__dirname, 'packages/charts/src/entries/horizontal-bar.ts'),
      '@pallattu/charts/scatter': resolve(__dirname, 'packages/charts/src/entries/scatter.ts'),
      '@pallattu/charts/analytical': resolve(__dirname, 'packages/charts/src/entries/analytical.ts'),
      '@pallattu/charts/funnel': resolve(__dirname, 'packages/charts/src/entries/funnel.ts'),
      '@pallattu/charts/treemap': resolve(__dirname, 'packages/charts/src/entries/treemap.ts'),
      '@pallattu/charts/bullet': resolve(__dirname, 'packages/charts/src/entries/bullet.ts'),
      '@pallattu/charts/gantt': resolve(__dirname, 'packages/charts/src/entries/gantt.ts'),
      '@pallattu/charts/sankey': resolve(__dirname, 'packages/charts/src/entries/sankey.ts'),
      '@pallattu/charts/geo': resolve(__dirname, 'packages/charts/src/entries/geo.ts'),
      '@pallattu/charts/gauge': resolve(__dirname, 'packages/charts/src/entries/gauge.ts'),
      '@pallattu/charts/radar': resolve(__dirname, 'packages/charts/src/entries/radar.ts'),
      '@pallattu/charts/dumbbell': resolve(__dirname, 'packages/charts/src/entries/dumbbell.ts'),
      '@pallattu/charts/calendar': resolve(__dirname, 'packages/charts/src/entries/calendar.ts'),
      '@pallattu/charts/candlestick': resolve(__dirname, 'packages/charts/src/entries/candlestick.ts'),
      '@pallattu/charts/sunburst': resolve(__dirname, 'packages/charts/src/entries/sunburst.ts'),
      '@pallattu/charts/facets': resolve(__dirname, 'packages/charts/src/entries/facets.ts'),
      '@pallattu/charts/geo-presets': resolve(__dirname, 'packages/charts/src/geo-presets.ts'),
      '@pallattu/charts/canvas': resolve(__dirname, 'packages/charts/src/canvas.ts'),
      '@pallattu/charts': resolve(__dirname, 'packages/charts/src/index.ts'),
      '@pallattu/table/xlsx': resolve(__dirname, 'packages/table/src/xlsx.ts'),
      '@pallattu/table': resolve(__dirname, 'packages/table/src/index.ts'),
      '@pallattu/deck': resolve(__dirname, 'packages/deck/src/index.ts'),
      '@pallattu/react/table': resolve(__dirname, 'packages/react/src/table.ts'),
      '@pallattu/react/charts/core': resolve(__dirname, 'packages/react/src/charts/core.ts'),
      '@pallattu/react/charts/pie': resolve(__dirname, 'packages/react/src/charts/pie.ts'),
      '@pallattu/react/charts/kpi': resolve(__dirname, 'packages/react/src/charts/kpi.ts'),
      '@pallattu/react/charts/cartesian': resolve(__dirname, 'packages/react/src/charts/cartesian.ts'),
      '@pallattu/react/charts/horizontal-bar': resolve(__dirname, 'packages/react/src/charts/horizontal-bar.ts'),
      '@pallattu/react/charts/scatter': resolve(__dirname, 'packages/react/src/charts/scatter.ts'),
      '@pallattu/react/charts/analytical': resolve(__dirname, 'packages/react/src/charts/analytical.ts'),
      '@pallattu/react/charts/funnel': resolve(__dirname, 'packages/react/src/charts/funnel.ts'),
      '@pallattu/react/charts/treemap': resolve(__dirname, 'packages/react/src/charts/treemap.ts'),
      '@pallattu/react/charts/bullet': resolve(__dirname, 'packages/react/src/charts/bullet.ts'),
      '@pallattu/react/charts/gantt': resolve(__dirname, 'packages/react/src/charts/gantt.ts'),
      '@pallattu/react/charts/sankey': resolve(__dirname, 'packages/react/src/charts/sankey.ts'),
      '@pallattu/react/charts/geo': resolve(__dirname, 'packages/react/src/charts/geo.ts'),
      '@pallattu/react/charts/gauge': resolve(__dirname, 'packages/react/src/charts/gauge.ts'),
      '@pallattu/react/charts/radar': resolve(__dirname, 'packages/react/src/charts/radar.ts'),
      '@pallattu/react/charts/dumbbell': resolve(__dirname, 'packages/react/src/charts/dumbbell.ts'),
      '@pallattu/react/charts/calendar': resolve(__dirname, 'packages/react/src/charts/calendar.ts'),
      '@pallattu/react/charts/candlestick': resolve(__dirname, 'packages/react/src/charts/candlestick.ts'),
      '@pallattu/react/charts/sunburst': resolve(__dirname, 'packages/react/src/charts/sunburst.ts'),
      '@pallattu/react/charts': resolve(__dirname, 'packages/react/src/charts.ts'),
      '@pallattu/react/schedule': resolve(__dirname, 'packages/react/src/schedule.ts'),
      '@pallattu/react/flow': resolve(__dirname, 'packages/react/src/flow.ts'),
      '@pallattu/react/query': resolve(__dirname, 'packages/react/src/query.ts'),
      '@pallattu/react/diff': resolve(__dirname, 'packages/react/src/diff.ts'),
      '@pallattu/react/forms': resolve(__dirname, 'packages/react/src/forms.ts'),
      '@pallattu/react/deck': resolve(__dirname, 'packages/react/src/deck.ts'),
      '@pallattu/react': resolve(__dirname, 'packages/react/src/index.ts'),
      '@pallattu/vue/table': resolve(__dirname, 'packages/vue/src/table.ts'),
      '@pallattu/vue/charts': resolve(__dirname, 'packages/vue/src/charts.ts'),
      '@pallattu/vue/schedule': resolve(__dirname, 'packages/vue/src/schedule.ts'),
      '@pallattu/vue/flow': resolve(__dirname, 'packages/vue/src/flow.ts'),
      '@pallattu/vue/query': resolve(__dirname, 'packages/vue/src/query.ts'),
      '@pallattu/vue/diff': resolve(__dirname, 'packages/vue/src/diff.ts'),
      '@pallattu/vue/forms': resolve(__dirname, 'packages/vue/src/forms.ts'),
      '@pallattu/vue/deck': resolve(__dirname, 'packages/vue/src/deck.ts'),
      '@pallattu/vue': resolve(__dirname, 'packages/vue/src/index.ts'),
      '@pallattu/angular/table': resolve(__dirname, 'packages/angular/dist/table.js'),
      '@pallattu/angular/charts': resolve(__dirname, 'packages/angular/dist/charts.js'),
      '@pallattu/angular/schedule': resolve(__dirname, 'packages/angular/dist/schedule.js'),
      '@pallattu/angular/flow': resolve(__dirname, 'packages/angular/dist/flow.js'),
      '@pallattu/angular/query': resolve(__dirname, 'packages/angular/dist/query.js'),
      '@pallattu/angular/diff': resolve(__dirname, 'packages/angular/dist/diff.js'),
      '@pallattu/angular/forms': resolve(__dirname, 'packages/angular/dist/forms.js'),
      '@pallattu/angular/deck': resolve(__dirname, 'packages/angular/dist/deck.js'),
      '@pallattu/angular': resolve(__dirname, 'packages/angular/dist/index.js'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/packages/table/')) return 'pallattu-table';
          if (id.includes('/packages/charts/')) return 'pallattu-charts';
          if (id.includes('/packages/deck/')) return 'pallattu-deck';
          if (id.includes('/packages/export/')) return 'pallattu-export';
          if (id.includes('/packages/ingest/')) return 'pallattu-ingest';
          if (id.includes('/packages/schedule/')) return 'pallattu-schedule';
          if (id.includes('/packages/flow/')) return 'pallattu-flow';
          if (id.includes('/packages/query/')) return 'pallattu-query';
          if (id.includes('/packages/diff/')) return 'pallattu-diff';
          if (id.includes('/packages/forms/')) return 'pallattu-forms';
          if (
            id.includes('/packages/data/') ||
            id.includes('/packages/layout/') ||
            id.includes('/packages/transport/')
          ) {
            return 'pallattu-foundations';
          }
          if (id.includes('/examples/docs-')) return 'docs-content';
          return undefined;
        },
      },
    },
  },
});
