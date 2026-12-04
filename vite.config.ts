import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  resolve: {
    alias: {
      '@pallattu/data': resolve(__dirname, 'packages/data/src/index.ts'),
      '@pallattu/layout': resolve(__dirname, 'packages/layout/src/index.ts'),
      '@pallattu/charts': resolve(__dirname, 'packages/charts/src/index.ts'),
      '@pallattu/table': resolve(__dirname, 'packages/table/src/index.ts'),
      '@pallattu/deck': resolve(__dirname, 'packages/deck/src/index.ts'),
      '@pallattu/react/table': resolve(__dirname, 'packages/react/src/table.ts'),
      '@pallattu/react/charts': resolve(__dirname, 'packages/react/src/charts.ts'),
      '@pallattu/react/deck': resolve(__dirname, 'packages/react/src/deck.ts'),
      '@pallattu/react': resolve(__dirname, 'packages/react/src/index.ts'),
    },
  },
});
