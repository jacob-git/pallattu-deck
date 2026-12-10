import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { exportNodeDevPlugin } from './examples/vite-export-node-plugin.js';

export default defineConfig({
  plugins: [exportNodeDevPlugin()],
  resolve: {
    alias: {
      '@pallattu/data': resolve(__dirname, 'packages/data/src/index.ts'),
      '@pallattu/layout': resolve(__dirname, 'packages/layout/src/index.ts'),
      '@pallattu/transport': resolve(__dirname, 'packages/transport/src/index.ts'),
      '@pallattu/ingest': resolve(__dirname, 'packages/ingest/src/index.ts'),
      '@pallattu/export/pptx': resolve(__dirname, 'packages/export/src/pptx.ts'),
      '@pallattu/export/pdf': resolve(__dirname, 'packages/export/src/pdf.ts'),
      '@pallattu/export/node': resolve(__dirname, 'packages/export/src/node.ts'),
      '@pallattu/export': resolve(__dirname, 'packages/export/src/index.ts'),
      '@pallattu/charts': resolve(__dirname, 'packages/charts/src/index.ts'),
      '@pallattu/table': resolve(__dirname, 'packages/table/src/index.ts'),
      '@pallattu/deck': resolve(__dirname, 'packages/deck/src/index.ts'),
      '@pallattu/react/table': resolve(__dirname, 'packages/react/src/table.ts'),
      '@pallattu/react/charts': resolve(__dirname, 'packages/react/src/charts.ts'),
      '@pallattu/react/deck': resolve(__dirname, 'packages/react/src/deck.ts'),
      '@pallattu/react': resolve(__dirname, 'packages/react/src/index.ts'),
      '@pallattu/vue/table': resolve(__dirname, 'packages/vue/src/table.ts'),
      '@pallattu/vue/charts': resolve(__dirname, 'packages/vue/src/charts.ts'),
      '@pallattu/vue/deck': resolve(__dirname, 'packages/vue/src/deck.ts'),
      '@pallattu/vue': resolve(__dirname, 'packages/vue/src/index.ts'),
      '@pallattu/angular/table': resolve(__dirname, 'packages/angular/dist/table.js'),
      '@pallattu/angular/charts': resolve(__dirname, 'packages/angular/dist/charts.js'),
      '@pallattu/angular/deck': resolve(__dirname, 'packages/angular/dist/deck.js'),
      '@pallattu/angular': resolve(__dirname, 'packages/angular/dist/index.js'),
    },
  },
});
