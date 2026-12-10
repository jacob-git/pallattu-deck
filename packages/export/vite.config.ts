import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    lib: {
      entry: {
        index: resolve(__dirname, 'src/index.ts'),
        pptx: resolve(__dirname, 'src/pptx.ts'),
        pdf: resolve(__dirname, 'src/pdf.ts'),
        node: resolve(__dirname, 'src/node.ts'),
      },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) => (format === 'es' ? `${entryName}.es.js` : `${entryName}.cjs`),
    },
    rollupOptions: {
      external: [/^node:/, 'playwright', 'playwright-core', '@playwright/test'],
    },
    sourcemap: true,
    emptyOutDir: true,
  },
});
