import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  build: {
    lib: {
      entry: {
        xlsx: resolve(__dirname, 'src/xlsx.ts'),
      },
      formats: ['es', 'cjs'],
      fileName: (format, entryName) =>
        format === 'es' ? `${entryName}.es.js` : `${entryName}.cjs`,
    },
    sourcemap: true,
    emptyOutDir: false,
  },
});
