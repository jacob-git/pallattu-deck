import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'PallattuDeck',
      formats: ['es', 'umd'],
      fileName: (format) => (format === 'es' ? 'index.es.js' : 'index.umd.cjs'),
      cssFileName: 'pallattu-deck',
    },
    rollupOptions: {
      external: ['@pallattu/data', '@pallattu/layout', '@pallattu/charts', '@pallattu/table'],
      output: {
        globals: {
          '@pallattu/data': 'PallattuData',
          '@pallattu/layout': 'PallattuLayout',
          '@pallattu/charts': 'PallattuCharts',
          '@pallattu/table': 'PallattuTable',
        },
      },
    },
    sourcemap: true,
    emptyOutDir: true,
  },
});
