# Changelog

All notable changes to the Pallattu Deck monorepo are documented in this file.

## [0.1.0] - Unreleased

Initial release of the Pallattu product family: `@pallattu/data`, `@pallattu/layout`, `@pallattu/charts`, `@pallattu/table`, and `@pallattu/deck`.

### Added

- **`@pallattu/data`**: In-memory data engine with schema inference, filtering (`eq`, `neq`, `gt`, `gte`, `lt`, `lte`, `in`, `notIn`, `contains`, `between`), grouping, aggregations (`sum`, `avg`, `min`, `max`, `count`, `countDistinct`), multi-key sorting, multi-series pivoting, computed fields, CSV parser, and async query adapter interface.
- **`@pallattu/layout`**: Responsive grid layout math (collision resolution, vertical compaction, breakpoints) and Pointer Events drag-and-drop / resize controller.
- **`@pallattu/charts`**: Native SVG charts (bar, stacked bar, horizontal bar, line, area, pie, donut, scatter), KPI cards, interactive series legends, trendlines, reference lines, palettes, declarative `Intl` formatting, keyboard selection, and SVG/PNG export.
- **`@pallattu/table`**: Virtualized interactive data table with sticky keyboard-sortable headers, pointer column resizing, left column pinning, column visibility picker, quick search, column filters, single-field row grouping with subtotals, row selection, data bars, threshold styling, and CSV export.
- **`@pallattu/deck`**: Embeddable dashboard builder with toolbar, global filter bar, cross-filtering, sticky Widget Settings inspector, atomic undo/redo, keyboard widget editing/move/resize and focus restoration, custom widget plugin registry, validated JSON config persistence, shareable URL hashes, and `<pallattu-deck>` Web Component with reconnection state preservation.
- **Packaging verification**: Isolated packed-tarball consumer verification (`npm run verify:packages`) for standalone table, standalone charts, and full studio consumers.
