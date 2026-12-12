import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    lib: {
      entry: {
        dsl: resolve(__dirname, 'src/dsl.ts'),
        markdown: resolve(__dirname, 'src/markdown.ts'),
      },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) =>
        format === 'es' ? `${entryName}.es.js` : `${entryName}.cjs`,
    },
    sourcemap: true,
    emptyOutDir: false,
  },
});
