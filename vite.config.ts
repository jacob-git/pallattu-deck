import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'PallattuDeck',
      formats: ['es', 'umd'],
      fileName: (format) =>
        format === 'es' ? 'pallattu-deck.es.js' : 'pallattu-deck.umd.cjs',
      cssFileName: 'pallattu-deck',
    },
    sourcemap: true,
    emptyOutDir: true,
  },
});
