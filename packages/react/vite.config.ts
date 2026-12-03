import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'PallattuReact',
      formats: ['es', 'umd'],
      fileName: (format) => (format === 'es' ? 'index.es.js' : 'index.umd.cjs'),
    },
    rollupOptions: {
      external: ['react', '@pallattu/charts', '@pallattu/table', '@pallattu/deck'],
      output: {
        globals: {
          react: 'React',
          '@pallattu/charts': 'PallattuCharts',
          '@pallattu/table': 'PallattuTable',
          '@pallattu/deck': 'PallattuDeck',
        },
      },
    },
    sourcemap: true,
    emptyOutDir: true,
  },
});
