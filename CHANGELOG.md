# Changelog

All notable changes to the Pallattu Deck monorepo are documented in this file.

## [0.5.0]

### Added

- Table adds calculated columns, find in results, localized controls, and typed XLSX export.
- Table supports remote selection across all matching records, nested remote grouping, batch draft editing, and disjoint cell ranges with fill.
- Table and Charts can create linked or snapshot charts from a selected range.
- Data and Studio support prior-period comparisons and window calculations. Studio exposes more standalone chart options in the widget inspector.
- React quick starts cover editing a table, exporting a chart, and saving and reopening a Studio dashboard.

### Fixed

- Table retries failed remote group loads and keeps derived values available to selection, copy, and export.
- Charts show values on keyboard focus and wrap long legends in narrow SVG and PNG exports.
- Studio announces save outcomes and preserves focus for retry. The finished returns report uses its saved relationship to show the correct rates.
- The development toolchain uses Vitest 4.1.12 to resolve its dependency alerts.

## [0.1.0]

Initial release of the Pallattu product family: `@pallattu/data`, `@pallattu/layout`, `@pallattu/charts`, `@pallattu/table`, and `@pallattu/deck`.

### Added

- **`@pallattu/data`**: In-memory data engine with schema inference, filtering (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `notIn`, `contains`, `between`), grouping, aggregations (`sum`, `avg`, `min`, `max`, `count`, `countDistinct`), multi-key sorting, multi-series pivoting, computed fields, CSV parser, and async query adapter interface.
- **`@pallattu/layout`**: Responsive grid layout math (collision resolution, vertical compaction, breakpoints) and Pointer Events drag-and-drop / resize controller.
- **`@pallattu/charts`**: Native SVG charts (bar, stacked bar, horizontal bar, line, area, pie, donut, scatter), KPI cards, interactive series legends, trendlines, reference lines, palettes, declarative `Intl` formatting, keyboard selection, and SVG/PNG export.
- **`@pallattu/table`**: Virtualized interactive data table with sticky keyboard-sortable headers, pointer column resizing, left column pinning, column visibility picker, quick search, column filters, single-field row grouping with subtotals, row selection, data bars, threshold styling, and CSV export.
- **`@pallattu/deck`**: Embeddable dashboard builder with toolbar, global filter bar, cross-filtering, sticky Widget Settings inspector, atomic undo/redo, keyboard widget editing/move/resize and focus restoration, custom widget plugin registry, validated JSON config persistence, shareable URL hashes, and `<pallattu-deck>` Web Component with reconnection state preservation.
- **Packaging verification**: Isolated packed-tarball consumer verification (`npm run verify:packages`) for standalone table, standalone charts, and full studio consumers.
