# @pallattu/deck

Embeddable, user-editable TypeScript dashboard builder composing `@pallattu/data`, `@pallattu/layout`, `@pallattu/charts`, and `@pallattu/table` with zero third-party runtime dependencies.

## Install

```bash
npm install @pallattu/deck
```

## React Quick Start

In an existing React app, install both packages and import the Studio stylesheet once.

```bash
npm install @pallattu/deck @pallattu/react
```

Render `OrdersStudio` in your app. It starts with a revenue KPI in Edit mode and saves the report configuration in the current browser.

```tsx
import { useEffect, useRef, useState } from 'react';
import { PallattuDeckView } from '@pallattu/react/deck';
import { createDefaultConfig, parseDeckConfig, serializeDeckConfig } from '@pallattu/deck';
import type { DeckConfig, PallattuDeck } from '@pallattu/deck';
import '@pallattu/deck/style.css';

const datasets = [{
  id: 'orders',
  name: 'Orders',
  rows: [{ amount: 120 }, { amount: 185 }],
}];

const starterConfig = createDefaultConfig({
  id: 'orders-react',
  title: 'Orders',
  widgets: [{
    id: 'order-revenue',
    type: 'kpi',
    title: 'Order Revenue',
    position: { x: 0, y: 0, w: 4, h: 2 },
    query: {
      datasetId: 'orders',
      aggregations: [{ field: 'amount', op: 'sum', as: 'revenue' }],
    },
    options: { yField: 'revenue', valueFormat: 'currency' },
  }],
});

const storageKey = 'pallattu.react.orders';

export function OrdersStudio() {
  const deckRef = useRef<PallattuDeck | null>(null);
  const [config, setConfig] = useState<DeckConfig | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      setConfig(saved ? parseDeckConfig(saved) : starterConfig);
    } catch {
      setConfig(starterConfig);
    }
  }, []);

  if (!config) return <p>Loading report…</p>;

  return (
    <PallattuDeckView
      ref={deckRef}
      config={config}
      datasets={datasets}
      mode="edit"
      style={{ minHeight: 480 }}
      onSave={report => localStorage.setItem(storageKey, serializeDeckConfig(report))}
    />
  );
}
```

Add or edit a widget, click **Save**, then reload to reopen the report. The host supplies the rows again on mount. The wrapper reads `config`, `datasets`, and `onSave` when it mounts. Use `deckRef.current?.updateDatasetRows('orders', nextRows)` to refresh the data or `deckRef.current?.loadConfig(nextConfig)` to open another report in the mounted Studio. See the [React adapter guide](https://github.com/jacob-git/pallattu-deck/blob/main/packages/react/README.md#props-and-lifecycle) for live props and server rendering.

## Mount and save a report

Add a container for Studio.

```html
<div id="studio" style="min-height: 480px"></div>
```

Import the stylesheet once in your application entry point. Supply datasets and a save callback from the host.

```ts
import { PallattuDeck, createDefaultConfig, serializeDeckConfig } from '@pallattu/deck';
import '@pallattu/deck/style.css';

const datasets = [
  {
    id: 'orders',
    name: 'Orders',
    rows: [
      { orderId: 'O-1', orderDate: '2026-01-05', amount: 120 },
      { orderId: 'O-2', orderDate: '2026-02-03', amount: 185 },
    ],
  },
];

const storageKey = 'orders.report';
const deck = new PallattuDeck({
  config: localStorage.getItem(storageKey) ?? createDefaultConfig({ title: 'Orders' }),
  datasets,
  mode: 'edit',
  onSave: config => localStorage.setItem(storageKey, serializeDeckConfig(config)),
}).mount(document.querySelector<HTMLElement>('#studio')!);
```

Add widgets in Edit mode and use **Save** in the toolbar. Reload the page to reopen the saved configuration. The host supplies the datasets again on every mount. This example stores configuration in the current browser. Replace the save callback and config loader with the host's storage for reports shared across sessions or users.

## Features

- Drag-and-drop and keyboard-accessible responsive grid layout (`Enter` to edit, Arrow keys to move, `Shift+Arrow` to resize, `Delete` to remove) with atomic Undo/Redo
- Built-in Chart (all 23 families including Sankey & GeoMap with US states / ISO-2 country presets, pan/zoom, and interactive cross-filtering), KPI, Data Table (with `calculatedColumns`), and Text widgets plus `registerWidget()` for custom plugins
- Global Filter Bar, edit-mode Formula Bar (`showFormulaBar`, live expression validation + field/function pills for row calculated fields, post-agg measures, and table formula columns), typed dashboard parameters (with expression bindings, `visibleWhen`, and `conditionalPresentation`), page composition (`sections`, `narrowLayout`, and `pagination` print preview), interactive cross-filtering, configurable dashboard actions / page drill paths, multi-view state sync (`createDeckStateSync`), and named views & bookmarks (persisting active page, filters, parameters, and widget component states across reloads)
- Sticky Widget Settings inspector drawer in Edit mode with focus restoration
- Validated JSON configuration export and import (`exportConfig`, `exportConfigJSON`, `loadConfig`), deterministic patch validation & dry-run preview (`DECK_PATCH_JSON_SCHEMA`, `validateDeckPatch`, `previewDeckPatch`, `applyDeckPatch`), plus multi-sheet dashboard workbook export (`exportXlsx`, `downloadXlsx`, `exportDeckToXlsx`)
- Shareable URL hash helpers (`encodeConfigToHash` / `decodeConfigFromHash`) and `<pallattu-deck>` Web Component

## Events, Save Handling & Lifecycle

Subscribe to dashboard events with `deck.on(event, handler)` (returns an unsubscribe function):

| Event | Payload | Description |
| --- | --- | --- |
| `change` | `{ config: DeckConfig }` | Fired when widgets, layout, filters, or theme change |
| `modeChange` | `{ mode: 'view' \| 'edit' }` | Fired when switching between view and edit mode |
| `widgetAdd` | `{ widget: WidgetConfig }` | Fired when a widget is added |
| `widgetUpdate` | `{ widget: WidgetConfig }` | Fired when a widget is updated |
| `widgetRemove` | `{ widgetId: string }` | Fired when a widget is removed |
| `widgetSelect` | `{ widgetId: string \| null }` | Fired when widget selection changes in edit mode |
| `filterChange` | `{ filters: FilterRule[] }` | Fired when global or cross-filters change |
| `parameterChange` | `{ parameterId?: string; values: Record<string, DeckParameterValue> }` | Fired when typed dashboard parameter values or definitions change |
| `layoutViewportChange` | `{ viewport: DeckLayoutViewport; printPreview: boolean }` | Fired when narrow/desktop preview or paginated print preview toggles |
| `save` | `{ config: DeckConfig }` | Fired after `onSave` resolves |

- **Data updates:** Register datasets via `new PallattuDeck({ datasets })` or `deck.registerDataset(def)`, and push live updates with `deck.updateDatasetRows(id, rows)`.
- **Save failures:** `deck.save()` awaits your `onSave(config)` callback. If `onSave` rejects, `deck.save()` rejects without emitting `save` so the host app can surface an error and retry. Studio announces successful saves and errors. A failed toolbar save keeps focus on **Save** so the user can retry.
- **Cleanup:** Call `deck.destroy()` when unmounting to disconnect `ResizeObserver`, remove pointer/DOM listeners, and destroy mounted widget instances.

## Custom Widget Plugins

```ts
deck.registerWidget({
  type: 'status-banner',
  label: 'Status Banner',
  defaultSize: { w: 4, h: 2 },
  mount(ctx) {
    const el = document.createElement('div');
    el.textContent = String(ctx.widget.options?.message ?? 'OK');
    ctx.container.appendChild(el);
    return {
      update(nextWidget) {
        el.textContent = String(nextWidget.options?.message ?? 'OK');
      },
      destroy() {
        el.remove();
      },
    };
  },
});
```

## Configuration Persistence Contract

In-memory config cloning and JSON persistence have different guarantees:

- **`cloneConfig()` (in-memory):** Deep-clones objects, arrays, and `Date` instances while preserving function references (such as custom `formatValue` or `compute` callbacks).
- **`serializeDeckConfig()` / `parseDeckConfig()` (JSON persistence):** Persists JSON-compatible values (strings, finite numbers, booleans, `null`, plain objects, and arrays). Functions are omitted by JSON serialization (use declarative `valueFormat` presets and declarative `computedFields` operators `add`, `sub`, `mul`, `div` for persistent configs). `Date` instances serialize to ISO 8601 strings. Invalid configs and non-finite numbers (`NaN`, `Infinity`) are rejected with path-specific validation errors.
- **Schema versioning and migrations:** `DECK_CONFIG_VERSION` is currently `1`. Missing, non-integer, or unsupported versions are rejected clearly by `validateDeckConfig()` and `parseDeckConfig()`. Future breaking schema versions will increment `DECK_CONFIG_VERSION` and document explicit migration paths.
- **Shareable URL hashes:** `encodeConfigToHash()` and `decodeConfigFromHash()` carry only the serialized `DeckConfig` (layout, widgets, queries, filters, and theme), not registered datasets or credentials. Supply datasets separately via `new PallattuDeck({ config, datasets })` or `deck.registerDataset(...)` when restoring from a shared hash.

## Web Component (`<pallattu-deck>`)

Call `registerPallattuDeckElement()` once to register `<pallattu-deck>`. Set `.datasets` and `.config` properties in JS, and use `mode`, `theme`, and `show-toolbar` attributes. Disconnecting and reconnecting `<pallattu-deck>` preserves live edits, theme, and mode.

## Remounting and saving

Calling `mount()` again on the same instance moves the dashboard to the new container while retaining its configuration, save revision, pending saves, and autosave schedule. `destroy()` removes the UI, cancels scheduled autosaves, and prevents pending save responses from updating the instance. It cannot cancel storage operations already started by the host.

The same instance can be mounted again after `destroy()`. Its configuration, revision, and unsaved edits are retained, and saving resumes. Call `mount()` before calling `save()` on a destroyed instance.

## Explain This Number & Saved Questions

Pass `enableExplain: true` on `DeckOptions` (or `options.explainable: true` per widget) to expose `?` Explain triggers on KPI, chart, and table widgets as well as subtotal actions via `TableOptions.onExplainSubtotal`. Optionally configure `onExplainDetail(context, signal)` for async host-supplied detail records (handling loading, error + retry, empty, and unavailable states while keeping aggregate numbers interactive) and `onOpenAnalysis` to open a carried-over `Table`, `Chart`, or `Studio` view. Persist questions via `saveMetricQuestion()` or share row-free hashes with `encodeQuestionToHash()` / `openSavedQuestion()`.

