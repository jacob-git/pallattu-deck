# @pallattu/deck

Embeddable, user-editable TypeScript dashboard builder composing `@pallattu/data`, `@pallattu/layout`, `@pallattu/charts`, and `@pallattu/table` with zero third-party runtime dependencies.

## Install

```bash
npm install @pallattu/deck
```

Import the studio stylesheet once in your application entry point:

```ts
import { PallattuDeck, createDefaultConfig } from '@pallattu/deck';
import '@pallattu/deck/style.css';
```

## Features

- Drag-and-drop and keyboard-accessible responsive grid layout (`Enter` to edit, Arrow keys to move, `Shift+Arrow` to resize, `Delete` to remove) with atomic Undo/Redo
- Built-in Chart, KPI, Data Table, and Text widgets plus `registerWidget()` for custom plugins
- Global Filter Bar and interactive cross-filtering across widgets
- Sticky Widget Settings inspector drawer in Edit mode with focus restoration
- Validated JSON configuration export and import (`exportConfig`, `exportConfigJSON`, `loadConfig`)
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
| `save` | `{ config: DeckConfig }` | Fired after `onSave` resolves |

- **Data updates:** Register datasets via `new PallattuDeck({ datasets })` or `deck.registerDataset(def)`, and push live updates with `deck.updateDatasetRows(id, rows)`.
- **Save failures:** `deck.save()` awaits your `onSave(config)` callback. If `onSave` rejects, `deck.save()` rejects without emitting `save` so the host app can surface an error and retry.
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
