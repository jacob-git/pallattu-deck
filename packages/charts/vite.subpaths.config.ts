import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        'geo-presets': resolve(__dirname, 'src/geo-presets.ts'),
        canvas: resolve(__dirname, 'src/canvas.ts'),
        core: resolve(__dirname, 'src/entries/core.ts'),
        pie: resolve(__dirname, 'src/entries/pie.ts'),
        kpi: resolve(__dirname, 'src/entries/kpi.ts'),
        cartesian: resolve(__dirname, 'src/entries/cartesian.ts'),
        'horizontal-bar': resolve(__dirname, 'src/entries/horizontal-bar.ts'),
        scatter: resolve(__dirname, 'src/entries/scatter.ts'),
        analytical: resolve(__dirname, 'src/entries/analytical.ts'),
        funnel: resolve(__dirname, 'src/entries/funnel.ts'),
        treemap: resolve(__dirname, 'src/entries/treemap.ts'),
        bullet: resolve(__dirname, 'src/entries/bullet.ts'),
        gantt: resolve(__dirname, 'src/entries/gantt.ts'),
        sankey: resolve(__dirname, 'src/entries/sankey.ts'),
        geo: resolve(__dirname, 'src/entries/geo.ts'),
        gauge: resolve(__dirname, 'src/entries/gauge.ts'),
        radar: resolve(__dirname, 'src/entries/radar.ts'),
        dumbbell: resolve(__dirname, 'src/entries/dumbbell.ts'),
        calendar: resolve(__dirname, 'src/entries/calendar.ts'),
        candlestick: resolve(__dirname, 'src/entries/candlestick.ts'),
        sunburst: resolve(__dirname, 'src/entries/sunburst.ts'),
        facets: resolve(__dirname, 'src/entries/facets.ts'),
      },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) =>
        format === 'es' ? `${entryName}.es.js` : `${entryName}.cjs`,
    },
    sourcemap: true,
    emptyOutDir: false,
  },
});
