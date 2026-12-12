import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@pallattu/flow/markdown': resolve(__dirname, '../../packages/flow/src/markdown.ts'),
      '@pallattu/flow/dsl': resolve(__dirname, '../../packages/flow/src/dsl.ts'),
      '@pallattu/flow': resolve(__dirname, '../../packages/flow/src/index.ts'),
    },
  },
  build: {
    outDir: resolve(__dirname, 'dist'),
    lib: {
      entry: resolve(__dirname, 'src/extension.ts'),
      formats: ['cjs'],
      fileName: () => 'extension.cjs',
    },
    rollupOptions: {
      external: ['vscode'],
    },
    sourcemap: true,
    emptyOutDir: true,
  },
});
