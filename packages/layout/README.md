# @pallattu/layout

Zero-dependency responsive grid layout math and Pointer Events drag-and-drop / resize controller.

## Install

```bash
npm install @pallattu/layout
```

## Quick Start

Place a tile and its handles inside a CSS grid. The controller reads the tile ID from `data-layout-id`. Keep the form outside the grid so users can move and resize the tile with a keyboard or a single pointer.

```html
<style>
  #layout-grid {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    grid-auto-rows: 72px;
    gap: 12px;
  }
  #layout-grid [data-layout-id] { padding: 8px; border: 1px solid currentColor; }
  [data-pd-drag-handle], [data-pd-resize-handle] { touch-action: none; }
  [data-pd-drag-handle] { cursor: grab; }
  [data-pd-resize-handle] { cursor: nwse-resize; }
  .pd-layout-placeholder { border: 2px dashed currentColor; pointer-events: none; }
</style>

<div id="layout-grid">
  <section data-layout-id="sales">
    <div data-pd-drag-handle>Sales</div>
    <div data-pd-resize-handle>Resize sales panel</div>
  </section>
</div>

<form id="layout-controls" aria-label="Sales panel layout">
  <label>Column <input name="column" type="number" min="1" max="12" required></label>
  <label>Row <input name="row" type="number" min="1" required></label>
  <label>Width <input name="width" type="number" min="1" max="12" required></label>
  <label>Height <input name="height" type="number" min="1" required></label>
  <button type="submit">Apply layout</button>
</form>
<p id="layout-status" role="status"></p>
```

Match the controller's metrics to the CSS grid. The example uses zero-based coordinates in layout state and displays one-based row and column numbers in the form.

```ts
import { clampItem, GridInteractionController, type LayoutItem } from '@pallattu/layout';

const grid = document.querySelector<HTMLElement>('#layout-grid')!;
const tile = grid.querySelector<HTMLElement>('[data-layout-id="sales"]')!;
const form = document.querySelector<HTMLFormElement>('#layout-controls')!;
const status = document.querySelector<HTMLElement>('#layout-status')!;
const column = form.querySelector<HTMLInputElement>('[name="column"]')!;
const row = form.querySelector<HTMLInputElement>('[name="row"]')!;
const width = form.querySelector<HTMLInputElement>('[name="width"]')!;
const height = form.querySelector<HTMLInputElement>('[name="height"]')!;
const metrics = { columns: 12, rowHeight: 72, gap: 12 };

let item: LayoutItem = { id: 'sales', x: 0, y: 0, w: 6, h: 3 };

function render(next: LayoutItem) {
  item = next;
  tile.style.gridColumn = `${item.x + 1} / span ${item.w}`;
  tile.style.gridRow = `${item.y + 1} / span ${item.h}`;
  column.value = String(item.x + 1);
  row.value = String(item.y + 1);
  width.value = String(item.w);
  height.value = String(item.h);
  status.textContent = `Sales panel at column ${column.value}, row ${row.value}. Width ${width.value}, height ${height.value}.`;
}

function applyLayout(event: SubmitEvent) {
  event.preventDefault();
  render(clampItem({
    ...item,
    x: column.valueAsNumber - 1,
    y: row.valueAsNumber - 1,
    w: width.valueAsNumber,
    h: height.valueAsNumber,
  }, metrics.columns));
}

render(item);
form.addEventListener('submit', applyLayout);

const controller = new GridInteractionController({
  container: grid,
  metrics,
  getItems: () => [item],
  onCommit: (_items, activeItem) => render(activeItem),
});
```

When removing the grid, call `controller.destroy()` and `form.removeEventListener('submit', applyLayout)`.

## Use with React

Store positions in React state and apply layout helpers from event handlers. This example moves a panel one column at a time.

```tsx
import { useState } from 'react';
import { moveItem, type LayoutItem } from '@pallattu/layout';

const initialLayout: LayoutItem[] = [{ id: 'sales', x: 0, y: 0, w: 6, h: 3 }];

export function SalesLayout() {
  const [items, setItems] = useState(initialLayout);
  const sales = items[0]!;

  function moveRight() {
    setItems(current => {
      const item = current[0]!;
      return moveItem(current, item.id, item.x + 1, item.y, 12);
    });
  }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, minmax(0, 1fr))' }}>
      <section style={{ gridColumn: `${sales.x + 1} / span ${sales.w}` }}>
        <p role="status">Sales panel, column {sales.x + 1}</p>
        <button type="button" onClick={moveRight} disabled={sales.x + sales.w >= 12}>
          Move right
        </button>
      </section>
    </div>
  );
}
```

For pointer drag and resize in React, render the same tile IDs and handles as in the standalone example, then attach the controller to a container ref in `useEffect`. Supply the current layout through `getItems`, commit changes to React state in `onCommit`, and destroy the controller in the effect cleanup. Keep keyboard and single-pointer controls available for the same moves and resizes.

## Key Exports

- `GridInteractionController`: Attaches Pointer Events drag and resize handling to elements with `[data-pd-drag-handle]` and `[data-pd-resize-handle]`, with `setEnabled`, `setMetrics`, and `destroy`.
- Pure grid math: `moveItem`, `resizeItem`, `resolveCollisions`, `compactVertical`, `findFirstAvailablePosition`, `computeResponsiveColumns`, `reflowForColumns`, `clampItem`, `collides`.
