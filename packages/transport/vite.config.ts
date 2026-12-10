import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'PallattuTransport',
      formats: ['es', 'umd'],
      fileName: (format) => (format === 'es' ? 'index.es.js' : 'index.umd.cjs'),
    },
    sourcemap: true,
    emptyOutDir: true,
  },
});
