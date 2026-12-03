# @pallattu/deck

Embeddable, user-editable TypeScript dashboard builder composing `@pallattu/data`, `@pallattu/layout`, `@pallattu/charts`, and `@pallattu/table` with zero third-party runtime dependencies.

## Features

- Drag-and-drop and resizable responsive grid layout with Undo/Redo
- Built-in Chart, KPI, Data Table, and Text widgets plus `registerWidget()` for custom plugins
- Global Filter Bar and interactive cross-filtering across widgets
- Sticky Widget Settings inspector drawer in Edit mode
- Validated JSON configuration export and import (`exportConfig`, `exportConfigJSON`, `loadConfig`)
- Shareable URL hash helpers (`encodeConfigToHash` / `decodeConfigFromHash`) and `<pallattu-deck>` Web Component

## Configuration Persistence Contract

In-memory config cloning and JSON persistence have different guarantees:

- **`cloneConfig()` (in-memory):** Deep-clones objects, arrays, and `Date` instances while preserving function references (such as custom `formatValue` or `compute` callbacks).
- **`serializeDeckConfig()` / `parseDeckConfig()` (JSON persistence):** Persists JSON-compatible values (strings, finite numbers, booleans, `null`, plain objects, and arrays). Functions are omitted by JSON serialization (use declarative `valueFormat` presets and declarative `computedFields` operators `add`, `sub`, `mul`, `div` for persistent configs). `Date` instances serialize to ISO 8601 strings. Invalid configs and non-finite numbers (`NaN`, `Infinity`) are rejected with path-specific validation errors.
- **Schema versioning and migrations:** `DECK_CONFIG_VERSION` is currently `1`. Missing, non-integer, or unsupported versions are rejected clearly by `validateDeckConfig()` and `parseDeckConfig()`. Future breaking schema versions will increment `DECK_CONFIG_VERSION` and document explicit migration paths.
- **Shareable URL hashes:** `encodeConfigToHash()` and `decodeConfigFromHash()` carry only the serialized `DeckConfig` (layout, widgets, queries, filters, and theme), not registered datasets or credentials. Supply datasets separately via `new PallattuDeck({ config, datasets })` or `deck.registerDataset(...)` when restoring from a shared hash.
