# Pallattu Deck

Pallattu Deck is an open-source, zero-runtime-dependency TypeScript monorepo for embedding interactive dashboards, charts, and data tables into web applications.

All runtime features (grid layout, drag-and-drop, charts, data tables, filtering, grouping, and aggregations) are built from scratch using native browser APIs. Every core subsystem is published as an independent package so you can use a single module on its own or compose the full dashboard studio.

## Packages

- `@pallattu/data`: Standalone in-memory data engine (schema inference, filtering, grouping, aggregations).
- `@pallattu/layout`: Standalone responsive drag-and-drop and resizable grid layout engine.
- `@pallattu/charts`: Standalone interactive native SVG charting library.
- `@pallattu/table`: Standalone virtualized interactive data table.
- `@pallattu/deck`: Full embeddable dashboard builder composing the packages above with save/load JSON config and custom widget plugins.

## Quick Start

```ts
import { PallattuDeck, createDefaultConfig } from '@pallattu/deck';
import '@pallattu/deck/style.css';

const deck = new PallattuDeck({
  config: createDefaultConfig({
    title: 'Operations Overview',
    widgets: [
      {
        id: 'intro',
        type: 'text',
        title: 'Summary',
        position: { x: 0, y: 0, w: 6, h: 2 },
        options: { content: 'Embedded dashboard powered by Pallattu Deck.' },
      },
    ],
  }),
});

deck.mount('#app');
```

## Development

```bash
npm install
npm run dev        # Start the local Vite playground
npm run typecheck  # Run strict TypeScript checks across all packages
npm test           # Run Vitest unit tests across all packages
npm run build      # Build ESM/UMD bundles and .d.ts declarations for all packages
```

## License

MIT
