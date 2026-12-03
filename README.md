# Pallattu Deck

Pallattu Deck is an open-source, zero-runtime-dependency TypeScript toolkit for embedding interactive, user-editable dashboards into web applications.

All runtime features (grid layout, drag-and-drop, charts, data tables, filtering, grouping, and aggregations) are built from scratch using native browser APIs.

## Planned Features

- Drag-and-drop dashboard builder with responsive grid layout
- Interactive native SVG charts and KPI cards
- Virtualized interactive data tables
- In-memory filtering, grouping, aggregations, and cross-filtering
- Extensible widget plugin API (`registerWidget`)
- Versioned JSON configuration export and import (`exportConfig` / `loadConfig`)

## Quick Start

```ts
import { PallattuDeck, createDefaultConfig } from 'pallattu-deck';
import 'pallattu-deck/style.css';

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
npm run typecheck  # Run TypeScript strict type checks
npm test           # Run unit tests with Vitest
npm run build      # Build ESM/UMD bundles and .d.ts declarations
```

## License

MIT
