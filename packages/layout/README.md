# @pallattu/layout

Zero-dependency responsive grid layout math and Pointer Events drag-and-drop / resize controller.

## Install

```bash
npm install @pallattu/layout
```

## Quick Start

```ts
import { GridInteractionController, type LayoutItem } from '@pallattu/layout';

let items: LayoutItem[] = [
  { id: 'a', x: 0, y: 0, w: 6, h: 3 },
  { id: 'b', x: 6, y: 0, w: 6, h: 3 },
];

const controller = new GridInteractionController({
  container: gridElement,
  metrics: { columns: 12, rowHeight: 72, gap: 12 },
  getItems: () => items,
  onPreview: (previewItems) => {
    // Update grid positions during drag/resize
  },
  onCommit: (nextItems) => {
    items = nextItems;
  },
});

// Clean teardown
controller.destroy();
```

## Key Exports

- `GridInteractionController`: Attaches Pointer Events drag and resize handling to elements with `[data-pd-drag-handle]` and `[data-pd-resize-handle]`, with `setEnabled`, `setMetrics`, and `destroy`.
- Pure grid math: `moveItem`, `resizeItem`, `resolveCollisions`, `compactVertical`, `findFirstAvailablePosition`, `computeResponsiveColumns`, `reflowForColumns`, `clampItem`, `collides`.
