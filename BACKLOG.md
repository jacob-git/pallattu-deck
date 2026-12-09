# BACKLOG.md

Prioritized roadmap, wishlist items, refactoring tasks, and fixes for **Pallattu Deck**.

Update this file as items are completed (`[x]`), reprioritized, or discovered.

The goal is a product family: independently adoptable tables, charts, and an embeddable dashboard studio, supported by standalone data and layout packages. The studio remains `@pallattu/deck`; no package rename is planned here.

The next milestone proves three consumer journeys: a standalone table, a standalone chart, and a studio that composes both. P0 items are gates for the initial release. P1 work follows, with regression coverage before broad refactors. Remote-data support is a subsequent milestone; describe the initial release as in-memory until that integration is complete. The product tracks below describe longer-term scope and do not make every advanced feature a v0.1.0 requirement.

---

## P0: v0.1.0 Release Readiness

- [x] **Prove the full workflow in a packed-package consumer**
  - Build and pack all five packages, then install the tarballs in an isolated consumer without workspace links or Vite source aliases (`npm run verify:packages` / `scripts/verify-packed-consumer.mjs`, also wired into `.github/workflows/ci.yml`).
  - Verify public imports, TypeScript declarations, stylesheet exports, advertised ESM/UMD entry points, and foundation packages' empty runtime dependencies.
  - Run separate table-only and charts-only consumer examples without studio imports, CSS, globals, or initialization. Verify usable default controls, themes, accessibility, and teardown for each.
  - Provide a minimal example covering data registration and updates, widget creation/editing, save/load, events, a custom widget, and cleanup. Include Web Component mounting and reconnection.
  - Acceptance: verified in isolated Node + browser consumers (`--serve`). Initial v0.1.0 baselines: `@pallattu/data` 13.13 kB (4.11 kB gzip), `@pallattu/layout` 9.15 kB (2.85 kB gzip), `@pallattu/charts` 32.63 kB (8.29 kB gzip, 1.8 ms init), `@pallattu/table` 28.77 kB (6.84 kB gzip, 8.5 ms init for 1K rows), `@pallattu/deck` 60.91 kB (14.18 kB gzip) + 7.53 kB CSS (2.01 kB gzip, 2.8 ms init).
- [x] **Define and enforce the configuration persistence contract**
  - Validate nested query specs, filters, filter controls, built-in widget options, and finite geometry values, with actionable error paths. Preserve support for custom widget options.
  - Specify supported JSON values and behavior for functions, dates, and unsupported values. Distinguish `cloneConfig()` from JSON serialization and correct the deck README's current lossless-JSON claim.
  - Define version compatibility and migration policy; reject unsupported versions clearly and add fixtures for supported config round trips and malformed input.
  - Document that shared hashes carry config, not registered datasets, and verify restoration when data is supplied separately.
- [x] **Add browser workflow regression tests in CI**
  - Confirmed `@playwright/test` dev dependency with the maintainer, added `playwright.config.ts` and `tests/e2e/workflows.spec.ts` (`npm run test:e2e`).
  - Exercises add/edit/remove widget, pointer drag/resize, atomic undo/redo, cross-filtering, save/reload, lifecycle cleanup, Web Component reconnection, narrow-screen reflow, light/dark rendering, SVG label bounds, table alignment, and isolated packed-package consumers with 0 console errors.
  - Wired into `.github/workflows/ci.yml` and `.github/workflows/release.yml`.
- [x] **Establish a keyboard and focus baseline for the release journey**
  - Make widget editing and move/resize possible without pointer input; retain visible focus and restore it after inspector close, widget deletion, or control rerender.
  - Verify keyboard operation of filters, sort controls, and chart selection, with meaningful accessible names. Detailed component semantics and assistive-technology checks remain under P2.
- [x] **Resolve release-blocking correctness issues**
  - Complete the P0 entries in Known Fixes & Maintenance below and add regression coverage before release.
- [x] **Expand documentation for v0.1.0**
  - Update root `README.md` with full feature overview, standalone package examples, and `<pallattu-deck>` Web Component usage.
  - Expand per-package READMEs (`data`, `layout`, `charts`, `table`, `deck`) with install instructions, API summaries, and usage examples.
  - Cover CSS setup, data updates, event payloads, save failures, cleanup, custom widget lifecycle, config limitations, and supported browsers. Use the packed consumer as the executable quick start.
  - Add `CHANGELOG.md` and `CONTRIBUTING.md`.
- [x] **Live demo deployment (GitHub Pages)**
  - Add a GitHub Actions workflow (`.github/workflows/pages.yml`) to build `npm run build:demo` and publish `dist-demo/` to GitHub Pages on pushes to `main`.
- [x] **npm release workflow**
  - Add a tag-triggered GitHub Actions publish workflow (`.github/workflows/release.yml`) that runs `build`, `typecheck`, `test`, `verify:packages`, checks tag/package version alignment, runs dry-run publish checks, and publishes packages in dependency order (`@pallattu/data`, `@pallattu/layout`, `@pallattu/charts`, `@pallattu/table`, then `@pallattu/deck`).
  - Note: wire the browser workflow regression check into `.github/workflows/release.yml` as soon as the CI browser regression suite is added.

---

## P1: Remote Data, Test Coverage & Code Health

- [x] **Wire async data sources end-to-end in `@pallattu/deck`**
  - Expose source registration (`registerAsyncSource`, `asyncSources`), `queryAsync`, `isAsyncDataset`, and `refreshData` through `PallattuDeck`, `WidgetContext` (`packages/deck/src/core/types.ts`), and built-in widget adapters (`packages/deck/src/widgets/builtins.ts` + `packages/deck/src/widgets/async-loader.ts`).
  - Added remote schema discovery, inspector dataset choices (`listAllDatasets`), and async filter-option loading via `getDistinctValues`.
  - Added per-widget loading, empty, error, and retry UI states while preserving the existing synchronous in-memory path.
  - Guarded against stale responses and teardown races with sequence tracking + `AbortController` cancellation.
  - Acceptance: covered in `packages/deck/tests/async-sources.test.ts` (rapid filter changes, rejected requests, empty results, source replacement, retry, and teardown during a pending request).

- [x] **Add DOM and UI component test coverage**
  - Uses approved `@playwright/test` in real Chromium (`tests/e2e/components.spec.ts` + `tests/e2e/workflows.spec.ts`) without adding an extra simulated DOM dependency.
  - Covers `PallattuChart` (stacked/horizontal/scatter+trendline/donut/line/area/pie, tooltips, legends, reference lines, SVG export), `PallattuTable` (50K-row virtualization, multi-sort, search, column filters, grouping, selection), `GridInteractionController` (pointer drag/resize and responsive reflow), and `PallattuDeck` (filter bar controls, inspector edits, cross-filtering, undo/redo, and `<pallattu-deck>` Web Component).
- [x] **Measure performance and lifecycle behavior**
  - Reproducible Playwright benchmark & lifecycle hygiene suite added in `tests/e2e/perf-lifecycle.spec.ts` (runs in CI via `npm run test:e2e`).
  - Baseline (headless Chromium, macOS arm64, 1440x900, 50,000 rows x 6 cols): init 58 ms, 5 virtualized scroll jumps 62 ms (max 28 rendered DOM rows), 50K numeric sort 32 ms, 50K quick search 14 ms, 7-widget dashboard cross-filter 106 ms.
  - Verified 4 consecutive mount/update/destroy cycles leak 0 DOM nodes and 0 duplicate event listeners.
- [x] **Split `packages/charts/src/chart.ts` (1,300+ lines)**
  - Extracted into focused internal modules: `svg-helpers.ts`, `render-cartesian.ts`, `render-horizontal-bar.ts`, `render-scatter.ts`, `render-pie.ts` (including KPI), and `series-state.ts`, bringing `chart.ts` down to ~260 lines with full unit + Playwright coverage.
- [x] **Split `packages/table/src/table.ts` (1,000+ lines)**
  - Extracted into focused internal modules: `row-model.ts` (sorting, filtering, grouping/subtotals, data-bar maxima, pinning math), `render-header.ts` (sticky sortable headers, resize handles, column filter row), and `render-body.ts` (virtualized viewport, group/data rows, selection, data bars, thresholds), bringing `table.ts` down to ~420 lines.

---

## P2: Accessibility (a11y) & Keyboard Support

These items extend the P0 keyboard baseline with complete component semantics and assistive-technology validation.

- [x] **Table accessibility (`@pallattu/table`)**
  - Implemented `role="grid"`, `role="rowgroup"`, `role="row"`, `role="columnheader"`, `role="gridcell"`, `aria-rowcount`, `aria-colcount`, `aria-rowindex`, `aria-colindex`, `aria-sort`, `aria-selected`, and `aria-expanded` on collapsible groups.
  - Added `Home`/`End` navigation and `Enter`/`Space` group expand/collapse alongside `ArrowUp`/`ArrowDown` and `Space` row selection.
- [x] **Chart accessibility (`@pallattu/charts`)**
  - Added `role="img"`, `<title>`, `<desc>`, and descriptive `aria-label` summaries to all chart SVGs (`bar`, `stackedBar`, `horizontalBar`, `line`, `area`, `scatter`, `pie`, `donut`).
  - Interactive bars, slices, points, and legend items support keyboard focus and `Enter`/`Space` activation.
- [x] **Layout keyboard editing (`@pallattu/layout` & `@pallattu/deck`)**
  - Added `aria-live="polite"` status announcements for keyboard move, resize, delete, and inspector close, plus `Escape` cancellation with focus restoration to the widget card.
- [x] **Accessibility validation across themes and sizes**
  - Added Playwright accessibility regression suite in `tests/e2e/a11y.spec.ts` verifying ARIA grid/sort/group semantics, SVG `<title>`/`<desc>` summaries, `aria-live` announcements, `Escape` focus restoration, and keyboard activation (screen-reader AT spot checks remain manual).

---

## P3: Additional Builder UX & Ecosystem Work

These items are expanded and sequenced in the product tracks below. Framework adapters and visual configuration become core product work after the initial release; they are not optional polish for the mature suite.

- [x] **Edit-mode UI for global filter controls and computed fields**
  - Implemented in S1 (`packages/deck/src/ui/filter-bar.ts` and `packages/deck/src/ui/inspector.ts`).
- [x] **Widget-level convenience actions**
  - Implemented: duplicate widget (`duplicateWidget()` + header action), fullscreen/expand modal view (`toggleExpandWidget()` + Escape close + resize), manual async refresh (`refreshWidget()` + header button for async datasets), and inline title editing (double-click title in edit mode).
- [x] **Web Component & framework ergonomics**
  - Implemented: `HTMLElementTagNameMap` + `PallattuDeckElementAttributes` typings, declarative `config` attribute and `<script type="application/json">` slot support, live `density`/`theme`/`mode`/`show-toolbar` attributes, and React/Vue/Svelte integration guide in the Docs Portal.
- [x] **Multi-page / tabbed dashboards**
  - Implemented in S3 (`pages`, `activePageId`, `addPage`/`removePage`/`setActivePage` in `packages/deck`).
- [x] **Dashboard templates & full-dashboard export**
  - Implemented in S3 (`DASHBOARD_TEMPLATES`, `createConfigFromTemplate`, and `@media print` dashboard export CSS).

---

## Product Tracks Beyond the Initial Release

Use these tracks to scope separate milestones with tests, documentation, and measurable acceptance criteria. They extend P0/P1 rather than replace them. Accessibility, compatibility, and performance apply to every milestone.

### Table: Application Data Grid

The standalone Table supports row and column virtualization, editable cells with validation and undo/redo, local grouping and totals, remote block loading, and public APIs for saving and restoring table state. It also supports CSV and XLSX export and exposes selected ranges for chart creation.

- [x] **T1: Public state and column controls**
  - Added typed `TableState`, `TableColumnFilter` (`text`, `number`, `date`, `set`, composable `and`/`or`), `TablePinPosition` (`'left' | 'right' | false`), controlled (`state`) and uncontrolled (`initialState`) state APIs (`getState`, `setState`, `setSorts`, `setSearchQuery`, `setColumnFilter`, `setColumnOrder`, `moveColumn`, `setColumnWidth`, `setColumnVisibility`, `setColumnPin`, `setSelectedRowKeys`, `setFocusedRowKey`), and typed state/sort/filter/column callbacks.
  - Added column reordering (API + Columns menu), right pinning, grouped header bands (`col.group`), `minWidth`/`maxWidth` sizing policies, and stable row-ID focus/selection retention across sort, filter, and `setRows()`.
  - Acceptance: verified in `packages/table/tests/row-model.test.ts` and `tests/e2e/table-t1.spec.ts` (packed table-only consumer restoring JSON state and retaining selection/focus on row `R3` across sort, filter, and row updates).
- [x] **T2: Editable cells and extensibility**
  - Added cell renderer (`col.cellRenderer`) and editor (`col.editor`) contracts with lifecycle `destroy()` cleanup, built-in `text`, `number`, `date`, `boolean`, and `select` editors (`packages/table/src/cell-editors.ts`), per-column `validate()`, commit (`Enter`/blur), cancel (`Escape`), and keyboard navigation (`Arrow*`, `F2`/`Enter`, `Ctrl/Cmd+Z`/`Y`/`C`/`V`).
  - Added host-controlled `onBeforeEditCommit` (sync/async) with automatic rollback and retry (`retryLastFailedEdit()` + inline Retry banner), `onCellEdit`, `onEditError`, explicit `mutateRows` ownership (defaults to copy-on-write `false`), and a dedicated `EditHistoryStack` (`packages/table/src/edit-engine.ts`) independent from studio layout history.
  - Added cell/range selection (`setCellRange`, `Shift+click`, `Shift+Arrow`), TSV clipboard copy/paste (`copySelectionToTsv`, `pasteTsv`) with validation, `fillDown()`, and live numeric selection summaries.
  - Acceptance: verified in `packages/table/tests/edit-engine.test.ts` and `tests/e2e/table-t2.spec.ts` (edit, paste with validation, cancel, undo/redo, fill, failed save rollback + retry, custom renderer cleanup, and intact row identity/offscreen rows in a table-only consumer).
- [x] **T3: Large and changing datasets**
  - Added horizontal column virtualization (`computeColumnWindow` in `packages/table/src/remote-row-model.ts`, wired into `render-header.ts` and `render-body.ts`), incremental row transactions (`applyTransaction`), and client-side pagination (`pagination`, `setPage`, `setPageSize`, `getPaginationInfo`).
  - Added independent remote row-source contract (`TableRemoteRowSource`, `RemoteRowModel`) with block loading, server-side sort/filter/search forwarding, LRU cache eviction (`maxCachedBlocks`), `AbortController` cancellation, error/retry UI (`refreshRemote`, `retryRemote`), and selection across unloaded rows.
  - Acceptance: verified in `packages/table/tests/t3-scale.test.ts` and `tests/e2e/table-t3.spec.ts` (120-column wide table benchmark keeping <20 rendered headers, incremental transactions, pagination, and 5,000-row remote source with LRU eviction, failure/retry, and unloaded-row selection).
- [x] **T4: Advanced analysis and presentation**
  - Added multi-level grouping (`groupBy: string | string[]`), configurable column `aggFunc` (`sum`, `avg`, `min`, `max`, `count`) for subtotals and sticky pinned totals footers (`pinnedTotals`), tree-data parent/child hierarchies (`treeData`), and expandable master/detail rows (`detailRenderer` with `destroy()` cleanup).
  - Added right-click cell context menus (`getContextMenuItems` + built-in filter/copy/detail actions), extended CSV export policies (`scope: 'filtered' | 'selected' | 'all'` and spreadsheet formula-injection neutralization via `escapeFormulas`), and print-ready HTML export (`buildPrintHtml`).
  - Acceptance: verified in `packages/table/tests/t4-analysis.test.ts` and `tests/e2e/table-t4.spec.ts` (multi-level grouping, tree collapse/expand, detail row cleanup, pinned totals, context menu filtering, selected/all CSV formula escaping, and print HTML).

#### Standalone analysis milestone

- [ ] **Build a revenue analysis from a plain grid.** If the pivot pilot confirms demand, use the field panel tracked under [product extensions](#product-extensions-and-their-example-requirements) to group by region, pivot by quarter, and compare revenue and margin. Swap dimensions, apply a cross-column filter, save a named view, and reopen it after reload. Check subtotals and grand totals against hand-calculated values before and after filtering. Publish the demo in the Table gallery and run the journey in a table-only consumer. Complete it by keyboard and record a screen-reader check of field assignments, filter changes, totals, and view restoration.
- [x] **Build filters across columns.** Added nested All/Any conditions to standalone Table, table state, selection descriptors, and remote block requests. The browser regression in `tests/e2e/table-analysis.spec.ts` compares matching IDs for local and remote exceptions queries.
- [x] **Manage named table views.** The Renderers & Validation demo uses host-owned storage to create, rename, open, and reset independent table views. The keyboard regression in `tests/e2e/table-analysis.spec.ts` reopens two saved views after reload. Pivot configuration remains part of the open pivot milestone.

#### Operational grid workflows

Prioritize remote selection and draft editing for applications that use Table to manage records.

- [x] **Select all matching remote records.** Added query-based `TableSelectionDescriptor` (`mode: 'explicit' | 'allMatching'`, `includedRowKeys`, `excludedRowKeys`, `query`, `totalMatchingRows`, `selectedCount`), `selectAllMatching()`, `clearSelection()`, `isRowSelected()`, `getSelectedCount()`, `getSelectionDescriptor()`, and `onSelectionDescriptorChange` in `@pallattu/table`. Header Select-All in remote mode selects all matching records without fetching unloaded rows, shows selected/excluded counts, preserves selection on sort changes, and resets `allMatching` to empty `explicit` on filter/search changes. Wired Bulk Action Payload demo in `#standalone-remote-table`, documented in `examples/docs-table-api.ts`, and verified over 48,000 filtered remote rows with 3 exclusions in `tests/e2e/table-remote-selection.spec.ts`.
- [x] **Review and save edits across rows.** Added `editMode: 'batch'`, `TableDraftCellChange`, `TableBatchSaveResult`, `onSaveDrafts`, `onDraftsChange`, `getDraftChanges()`, `hasDraftChanges()`, `saveDrafts()`, `discardDrafts()`, per-cell draft/error indicators, and an accessible review bar (`data-pt-draft-bar`) with Save Changes, Retry Failed, and Discard All. Supports partial host acceptance (persisting accepted rows while keeping rejected rows editable for correction and retry without resubmitting successful rows), documented in `examples/docs-table-api.ts`, and verified in `tests/e2e/table-batch-drafts.spec.ts`.
- [x] **Select separate cell ranges and fill across columns.** Added multi-range cell selection (`TableCellRange`, `addCellRange`, `setCellRanges`, `getCellRanges`, `Ctrl/Cmd+Click`) with set-union overlap deduplication (overlaps counted once), row-major display-order TSV copy, and chart range input. Added `fillRight()`, `Ctrl/Cmd+D` (fillDown), `Ctrl/Cmd+R` (fillRight), and an active-cell pointer fill handle (`data-pt-fill-handle`), respecting `validate()` and read-only cells. Documented in `examples/docs-table-api.ts` and verified in `tests/e2e/table-multirange-fill.spec.ts`.
- [x] **Expand remote groups at multiple levels.** Region, account, and invoice browsing supports parent-relative paging, keyboard expansion, and retry with sibling state preserved. Browser coverage in `tests/e2e/table-multilevel-remote-groups.spec.ts` includes scrolling past expanded invoices to another account page and a late invoice response after the search changes.

#### Additional grid capabilities

- [x] **Fit columns and customize sort order.** The Columns menu fits formatted text or available viewport width. Viewport fitting reserves pinned widths and respects column limits. The Renderers & Validation demo sorts Priority in business order. The Table guide documents remote measurement and sorting, and `tests/e2e/table-column-sizing.spec.ts` exercises both menu actions and keyboard sorting.
- [x] **Pin records and reorder rows.** The local grid shows pinned reference records above the scrolling rows. Pointer and keyboard controls move matching rows while preserving filtered-out slots. Active sorts suspend manual moves. Table state stores order and pins by row key. Verified scrolling, filtering, both input methods, and state restore in `tests/e2e/table-row-actions.spec.ts`.
- [x] **Find a cell within results.** Added `findable` option with a find bar (`data-pt-find-input`), `setFindQuery()`, `findNext()`, `findPrevious()`, and `getFindState()`. Matches are computed on formatted cell text across the current filtered rows and visible columns, highlighted, and the active match is focused and scrolled into view. Enter and Shift+Enter move between matches and wrap, Escape clears, and the position (`2 of 10` or `No matches`) is announced through a polite live region. For remote sources only loaded rows are searched. Verified in `tests/e2e/table-find.spec.ts`.
- [x] **Create calculated columns in the grid.** The Derived Margin & Aggregates demo lets users enter and correct `profit / revenue` and shows a blank for zero revenue. Local sorting, filtering, CSV export, and named-view restoration are covered in `tests/e2e/table-calculated-columns.spec.ts`.
- [x] **Localize all built-in grid text.** `TableMessages` covers controls, pagination, status and error text, accessibility labels, and the analysis dialogs. `tests/e2e/table-localization.spec.ts` verifies Arabic loading, retry, editing, find announcements, pagination, and right-to-left keyboard navigation.

### Charts: Standalone Visualization Toolkit

Current base: common SVG chart types, KPI cards, series legends, palettes, formatting, selection callbacks, trendlines/reference lines, and SVG/PNG export. The current options expose limited axis and interaction configuration.

- [x] **C1: Axis, series, and data semantics**
  - Added explicit `category`, `linear`, `time`, and `log` axes (`AxisConfig` with `title`, `min`, `max`, `ticks`, `timeZone`, `valueFormat`, `format`), X-axis label collision skipping, and secondary right Y-axis (`y2Axis` + `series.yAxis: 'right'`).
  - Added `combo` (mixed bar/line/area) and `normalizedStackedBar` (including mixed-sign stacks), plus null-gap segmentation (`connectNulls`) distinguishing `null`/`NaN` from `0`.
  - Added persistent series color identity across `update()` calls, `caption` accessible titles, `formatTooltip` customization, and `theme` token overrides.
  - Acceptance: verified in `packages/charts/tests/scales.test.ts` and `tests/e2e/charts-c1.spec.ts` (charts-only packed consumer covering irregular time intervals, null gaps, log scale, dual-axis combo, mixed-sign normalized stacks, and persistent colors).
- [x] **C2: Data exploration and state**
  - Added zoom/pan (`interactiveZoom`, wheel, drag pan, keyboard `+`/`-`/`ArrowLeft`/`ArrowRight`/`0`/`Escape`), Reset zoom control, range navigator strip (`showNavigator` with pointer/touch/keyboard handles in `packages/charts/src/navigator.ts`), brush range selection (`brushSelection`), crosshairs (`crosshair`), shared multi-series tooltips (`sharedTooltip`), SVG annotations (`line`, `band`, `point`), and drill-through events (`onDrillThrough` via double-click or `Shift+Enter`).
  - Added public `ChartState` (`viewport`, `selectedCategory`, `selectedRange`, `hiddenSeries`) with controlled (`state`) and uncontrolled (`initialState`) updates, `getState`/`setState`/`setViewport`/`zoomIn`/`zoomOut`/`pan`/`resetZoom`/`setSelectedCategory`/`clearSelection`, and `createChartTableSyncAdapter()` (`packages/charts/src/exploration.ts`) for standalone chart/table coordination without cross-package imports.
  - Acceptance: verified in `packages/charts/tests/exploration.test.ts` and `tests/e2e/charts-c2.spec.ts` (packed charts-only consumer covering annotations, navigator, crosshair + shared tooltip, keyboard zoom/pan, drill-through, sync adapter, JSON state restore, and reset zoom).
- [x] **C3: Rendering scale and export quality**
  - Added extrema-preserving min-max (`downsampleMinMax`) and LTTB (`downsampleLttb`) downsampling (`packages/charts/src/downsample.ts`), auto-activated on dense (>2,000 pt) line/area series with `getRenderMeta()` and a visible disclosure badge, plus bounded SVG node counts by omitting dense per-point circle markers above 120 points.
  - Upgraded `exportSvg()`, `exportPngDataUrl()`, `downloadSvg()`, and `downloadPng()` (`packages/charts/src/export-svg.ts`) to resolve CSS custom properties (`--pd-*`), embed theme backgrounds, font families, annotations, and legends into self-contained SVG and high-DPI PNG exports.
  - Added optional `animate` transitions that automatically disable under `prefers-reduced-motion: reduce`.
  - Acceptance: verified in `packages/charts/tests/downsample.test.ts` and `tests/e2e/charts-c3.spec.ts` (10K-point dense benchmark, spike/valley preservation, self-contained dark-theme SVG/PNG export with legend and annotation, and reduced-motion check).
- [x] **C4: Broader chart families driven by use cases**
  - Added `histogram`, `bubble`, `heatmap`, `waterfall`, and `boxPlot` analytical chart families (`packages/charts/src/stats.ts`, `packages/charts/src/render-analytical.ts`) with Tukey quartile/outlier statistics, cumulative waterfall connectors and total bars, size-scaled bubbles, matrix heatmaps, tooltips, keyboard selection, and accessible SVG `<title>`/`<desc>` summaries.
  - Acceptance: verified in `packages/charts/tests/stats.test.ts` and `tests/e2e/charts-c4.spec.ts` (packed charts-only consumer verifying all 5 families).

### Studio: Self-Service Dashboard and Report Builder

Current base: widget creation, inspector, layout editing, undo/redo, filters, cross-filtering, custom widgets, JSON state, and Web Component embedding. Rich data modeling, full visual configuration, and durable report workflows remain planned.

- [x] **S1: Visual authoring from a blank dashboard**
  - Expanded Inspector (`packages/deck/src/ui/inspector.ts`) with multi-series `Series / Split By` (`seriesField`), `normalizedStackedBar` and `combo` chart types, non-numeric aggregation compatibility hints, table column visibility + feature toggles, declarative `Computed Fields` add/remove controls, and `Duplicate Widget` (`deck.duplicateWidget()`).
  - Expanded Filter Bar (`packages/deck/src/ui/filter-bar.ts`) in Edit Mode with `+ Add Filter` visual control builder and per-filter remove buttons (`deck.addFilterControl()` / `deck.removeFilterControl()`).
  - Acceptance: verified in `tests/e2e/studio-s1.spec.ts` (end user builds a KPI, multi-series chart with computed field, duplicate, table, and shared filter from a blank dashboard, then saves and reopens without editing JSON).
- [x] **S2: Data modeling and cross-widget exploration**
  - Added safe recursive-descent calculated expressions (`parseSafeExpression`, `validateCalculatedFields`, `applyCalculatedFields` in `packages/data/src/modeling.ts`) with dependency/cycle detection, null propagation, and built-in functions (`abs`, `round`, `min`, `max`, `coalesce`, `ifnull`) without `eval`.
  - Added UTC date grains (`year`, `quarter`, `month`, `week`, `day` via `truncateDateToGrain` / `QuerySpec.dateGrains`), reusable measures (`registerMeasure`, `MeasureDefinition`), and explicit dataset relationships (`registerRelationship`, `joinDatasets`) with cardinality enforcement preventing many-to-one and one-to-one fan-out total duplication.
  - Added scoped filters (`global`, `dataset`, `widget` with `targetDatasetId`/`targetWidgetIds`), visible filter provenance chips + `Clear all` reset in `packages/deck/src/ui/filter-bar.ts`, `deck.drillDown()` + `onDrillThrough` event wiring, and async TTL query caching (`cacheTtlMs`) with `invalidateAsyncCache()` / `refreshData()`.
  - Acceptance: verified in `packages/data/tests/modeling.test.ts` and `tests/e2e/studio-s2.spec.ts` (joined many-to-one query with calculated field, date grain, and measure, fan-out error guard, widget-scoped filter isolation, drill-down provenance + Clear all reset, and async TTL cache invalidation).
- [x] **S3: Report lifecycle and embedding**
  - Added multi-page / tabbed dashboards (`pages`, `activePageId`, `addPage`, `removePage`, `setActivePage`, `getActivePageId`, accessible tablist bar) and starter templates (`DASHBOARD_TEMPLATES`, `createConfigFromTemplate` in `packages/deck/src/core/templates.ts`).
  - Added dirty/saving/saved/error/conflict save status (`getSaveStatus`, toolbar status badge), debounced `autosaveDelayMs`, revision IDs, and host conflict signaling via `onSave(config, { revision })`.
  - Added `DeckCapabilities` UI affordance flags (`allowEdit`, `allowExport`, `allowShare`, `allowedWidgetTypes`), `@media print` dashboard layout CSS (`packages/deck/src/styles/pallattu-deck.css`), and versioned custom widget `validateOptions` + error-boundary isolation in `packages/deck/src/core/deck.ts`.
  - Acceptance: verified in `tests/e2e/studio-s3.spec.ts` (multi-page tabs, starter templates, autosave revision increments, save conflict handling, capability enforcement, and custom widget option validation + crash isolation).
- [x] **S4: Optional advanced workflows**
  - Implemented: widget comments/annotations (`DeckComment`, `addComment`, `resolveComment`, `removeComment`, `getComments` with JSON persistence and undo) and provider-neutral natural-language authoring adapter (`createNaturalLanguageAuthoringAdapter` with schema/diagnostics validation, diff preview, and atomic undo; zero core network calls).

### Product-Family Engineering and Adoption

- [x] **F1: Independent product contracts and distribution**
  - Published `v0.1.0` and `v0.2.0` to npm (`@pallattu/data`, `@pallattu/layout`, `@pallattu/charts`, `@pallattu/table`, `@pallattu/deck`) with Sigstore provenance and GitHub Releases.
  - Added unified Docs Portal, per-product API references, runnable examples, quick search, and Capability & Performance Matrix on GitHub Pages.
  - Verified bundle sizes, standalone styles, and zero studio dependencies in isolated packed-package consumers (`npm run verify:packages`).
- [x] **F2: Framework and design-system integration**
  - Implemented optional `@pallattu/react` adapter package (`PallattuTableView`, `PallattuChartView`, `PallattuDeckView`, 0.86 kB gzip, `react` as peer dependency outside core, SSR verified via `renderToString`).
  - Implemented SSR import safety tests (`ssr-safety.test.ts`), custom theme tokens & `registerTheme()`, density presets, Interactive Theme Builder, i18n `messages` dictionaries, and RTL (`dir="rtl"`) support across Table, Charts, and Studio.
- [x] **F3: Performance, accessibility, and operational quality**
  - Implemented `diagnoseDeckConfig()` / `deck.diagnose()` static & semantic diagnostics, `SECURITY.md`, issue/PR templates, Security/CSP documentation page, and extended 24-widget + 50-batch streaming benchmarks (`tests/e2e/scale-streaming-f3.spec.ts`) with reduced-motion verification.

### Milestone Order and Success Measures

1. **Independent foundations:** Complete P0 and prove table-only, charts-only, and studio consumers, including a measured performance baseline and configuration round trips.
2. **Standalone product depth:** Deliver T1/T2, C1, S1, and initial framework integration. Establish the remote-source contracts from P1/T3 before promising large-data support.
3. **Scale and exploration:** Deliver T3, C2/C3, S2, and the cross-product accessibility/localization work, with reproducible load and lifecycle tests.
4. **Advanced workflows:** Deliver T4, prioritized C4 families, and S3. Consider S4 only after concrete user demand and host-integration requirements are understood.

Potential strengths to validate are low integration cost, small independently usable bundles, consistent state/theming across products, accessible visual authoring, and host-owned data. Measure installation-to-first-result effort, transferred bundle size, interaction latency, memory, keyboard task completion, and state restoration on named workloads. Do not claim superiority or production capacity without supporting measurements.

---

### Next Milestone: Adoption Reliability & Deeper Authoring

- [x] **P1 / Studio: Fix studio save races** (`packages/deck/src/core/save-coordinator.ts`, `packages/deck/tests/save-coordinator.test.ts`): Extracted `SaveCoordinator` with config generation tracking and out-of-order response reconciliation so newer edits while a save is pending remain `dirty` and overlapping saves never move `revision` backward.
- [x] **P1 / React: Fix forwarded instance refs** (`packages/react/src/index.ts`, `tests/e2e/react-consumer.spec.ts`): Fixed `PallattuTableView`, `PallattuChartView`, and `PallattuDeckView` so forwarded object and callback refs receive the live instance after mount and reset to `null` on unmount under React Strict Mode.
- [x] **Real React consumer coverage & 6-package verification** (`tests/e2e/react-consumer.spec.ts`, `scripts/verify-packed-consumer.mjs`): Verified React mount, refs, prop updates, callbacks, Strict Mode cleanup, and packed tarball verification for all 6 packages including `@pallattu/react`.
- [x] **Studio visual authoring depth** (`packages/deck/src/ui/inspector.ts`, `packages/deck/src/widgets/builtins.ts`): Added visual controls for chart Y-axis titles, X-axis scale types, multi-level table grouping (`groupBy: string[]`), pinned totals footer, and inline editable table toggle.

#### Pilot preparation and product work

- [x] **Land the studio remount and React ref fixes before distributing the pilot build.** Verified 88 unit tests, 39 Chromium tests, and packed-consumer checks for all six packages (`v0.3.2` line); both fixes are listed under [Completed Fixes](#completed-fixes) and landed on `main`.
- [ ] **Run three independent adoption pilots.** Give each participant the public installation guide and a representative dataset. Record the browser, framework, time to first useful result, steps that needed maintainer help, and any incorrect results or lost work.
  - **Table:** Have a host team install only the table, connect its own rows, edit a record, handle a rejected save, and restore a saved table view. Ask which analysis task still requires developer help.
    - **Internal dry run:** Installed the local `@pallattu/table` 0.4.0 tarball from the working tree at `96a85f1` in a clean vanilla TypeScript consumer. Chromium 159 on macOS showed all six sample orders and the expected initial total of 640 in 102 ms from navigation. A rejected edit restored 80, Retry saved 95, and the reopened North view retained both accepted edits and its total of 375. The install guide's update and CSV examples needed correction and were rechecked against the packed declarations.
    - **Pivot finding:** Nested row grouping reproduced the totals of 315 for January and 350 for February. Reversing dimensions and switching from sums to averages required changes to the host's grouping and column options. The grid has no built-in field controls for that workflow. Independent participants still need to confirm how often they need it.
  - **Charts:** Have a second team install only charts, plot its own series, explore values by keyboard, and export a chart for a report. Compare the exported result with what the team saw on screen.
    - **Internal dry run:** Installed only the local Charts 0.4.0 tarball in a clean vanilla TypeScript consumer on macOS Chromium 159. The first verified mark was available 36 ms after navigation. Tab and Enter selected January enterprise revenue of $2,650,000 and kept focus on the mark. At 320 and 720 px in both themes, the rebuilt SVG and PNG kept the legend, colors, and target annotation. A 10,000-point line rendered 500 points with downsampling disclosed. Fixed the quick-start update example and the narrow-export legend clipping found during the dry run.
  - **Studio:** Have an analyst attempt the returns report below in an embedded studio. Record each step requiring code, a workaround, or an explanation. Repeat the task after addressing blockers.
    - **Internal dry run:** Mounted the packed Studio build with its four foundation packages in a clean vanilla TypeScript consumer on macOS Chromium 159. Host code registered the datasets and supplied storage. The inspector created the relationship, distinct counts, calculated rate, and annotation. The automated run first verified the query 248 ms after navigation. Saving and reloading restored January 50%, February 0%, and March 75% and the chart annotation. Fixed the finished template's join and added mount and save instructions to the install guide.
  - Use the [Table](packages/table/README.md), [Charts](packages/charts/README.md), and [Studio](packages/deck/README.md) installation guides at the revision under test. Run `npm run verify:packages` after building that revision to check the isolated installs before the sessions.
  - Use the [returns fixture](examples/returns-report-fixture.ts) for Studio. The expected rates are January 50%, February 0%, and March 75%. For Table and Charts, use the teams' representative rows or series and record expected values before the session so incorrect results can be identified.
  - Record each session's revision, browser, framework, dataset, elapsed time to the first verified result, steps that required help, and any incorrect result or lost work. For the Table pivot decision, record how often the participant needs to rearrange dimensions or change aggregations without a developer.
  - Finish with one short report per pilot. Link reproducible defects to issues, identify where the guides fell short, and rank feature requests by the tasks they blocked.

- [x] **Build the returns report entirely in Studio.** Exposed dataset relationships (`config.relationships`, join key/cardinality UI, live joined rows preview), date grains, conditional distinct counts (`whereField`), post-aggregation calculated expressions (`postCalculatedFields` with inline unknown-field error diagnostics), and chart annotations in `packages/deck/src/ui/inspector-modeling.ts`. Verified end-to-end from a blank report with hand-checked monthly totals (including a 0-return month and a 2-return order) in `tests/e2e/studio-returns-report.spec.ts`.

- [x] **Provide independent React installs for Table, Charts, and Studio.** Split `@pallattu/react` into `@pallattu/react/table`, `@pallattu/react/charts`, and `@pallattu/react/deck` subpath entry points (preserving root `@pallattu/react` imports) with `dependencies: {}` and optional `peerDependencies`. Documented minimal installs in `packages/react/README.md` and verified isolated table-only, charts-only, and studio packed consumers in `scripts/verify-packed-consumer.mjs`.

- [ ] **Validate demand for interactive table pivoting.** Ask the Table pilot to summarize revenue by region and month, swap the two dimensions, and change the aggregation without changing application code. Record how often users need this task before committing to implementation.
  - If prioritized, build controls for row dimensions, column dimensions, and values. Verify totals against a known dataset after filtering, changing the aggregation, and restoring the saved view. Keep the table usable on its own.

- [ ] **Verify chart readability, keyboard exploration, and export fidelity.** Use representative pilot data with long labels, large values, and dense series. Check narrow and wide layouts in both themes. Verify that a keyboard user can identify a series and value, and that SVG and PNG exports retain readable labels, colors, legend, and annotations. Use these results to prioritize chart work before expanding the chart catalog.

- [ ] **Verify critical journeys against the WCAG 2.2 AA release target.** CI already runs selected journeys in Firefox and WebKit alongside the Chromium suite. Check which steps have accessibility assertions, including table edit and rollback, chart exploration and export, and Studio save and reopen. Have a screen-reader user complete each task. Record the revision, browser and assistive technology versions, focus movement, announced values and errors, and pass or fail for each task. Link defects and record retest results before closing this item.
  - **Table:** [Keyboard rollback and retry](tests/e2e/table-localization.spec.ts) checks the named editor, alert, restored value, accepted retry, and focus return to the grid. In a screen-reader session, confirm the current row and cell are spoken and the user can find the alert and retry action.
  - **Charts:** [Keyboard exploration and export](tests/e2e/charts-c3.spec.ts) checks the mark's accessible name, visible value on focus, Escape dismissal without moving focus, Enter selection, and the host's SVG download button. In a screen-reader session, confirm the chart summary, the mark's category, series and value, and access to the export control.
  - **Studio:** [Save and reopen](tests/e2e/studio-returns-report.spec.ts) checks failure and success messages in the live region, focus remaining on Save, and correct monthly rates after reopening. In a screen-reader session, confirm that both save outcomes are spoken and the reopened title, rates, and annotation are discoverable.
  - Local browser work used the working tree at `96a85f1` on macOS 27.0 with Chromium 159 and WebKit 27.2. The tested tooltip and Studio and Table error messages had contrast ratios of at least 13.78:1 in both themes. Firefox 159 failed to start with a temporary profile on the local host. CI retains the Firefox run. Participant sessions and screen-reader results remain open.
- [ ] **Controller modularization**: Continue extracting focused helpers from `packages/table/src/table.ts` and `packages/deck/src/core/deck.ts` as those areas evolve (started with `SaveCoordinator`).

---

## Front-end feature, demo, and documentation coverage

This inventory covers the v0.4.0 product APIs and the current playground source, including the API pages being edited locally. The index already offers Studio templates, ten standalone chart cards, seven grid cards, and a layout playground. The portal includes product API references, install guides, theming, diagnostics, and performance baselines. A reference snippet or automated fixture still needs a discoverable live example to count as a gallery demo.

### Existing features to demonstrate or document

- [x] **Make the returns report a Studio example.** Added `examples/returns-report-fixture.ts` (reusing the exact `orders` + `returns` fixture), Finished and Blank Studio templates, walkthrough banner with hand-checked duplicate-return and zero-return totals, Save & Reopen JSON action, and Modeling API link.
- [x] **Make the grid editing lifecycle visible.** Upgraded `#standalone-custom-table` with `cellRenderer`, `validate`, controllable Instant / Delayed / Reject & Rollback save simulation, Undo/Redo, Save/Restore View state persistence, and Editing API link.
- [x] **Complete the remote grid demonstration.** Upgraded `#standalone-remote-table` to apply global `sorts`, `searchQuery`, and `columnFilters` (via `matchesColumnFilter`) across 100,000 deterministic rows before slicing blocks, displaying incoming request payloads and total dataset matches.
- [x] **Demonstrate coordinated chart and grid exploration.** Wired `createChartTableSyncAdapter()` and `brushSelection` into `#standalone-explorer` with a linked `@pallattu/table` (`#standalone-explorer-table`) and Clear Sync action.
- [x] **Map every supported chart type to a runnable example.** Added dedicated `#standalone-bubble` (`sizeField`) and mixed-sign `#standalone-normalized` (`normalizedStackedBar`) gallery cards and cross-referenced all 16 chart types with required fields and live demo links in `examples/docs-charts-api.ts`.
- [x] **Demonstrate Studio persistence and extensibility.** Added Instant / Slow / Conflict save simulation, runnable `status-banner` custom widget (`mount` + `validateOptions`), invalid-options error isolation button, and JSON preservation vs host-supplied reopen contract in `examples/docs-studio-api.ts`.
- [x] **Make installation snippets match the live examples.** Updated `examples/demo-code.ts` to use `@pallattu/react/table`, `@pallattu/react/charts`, and `@pallattu/react/deck` subpath imports with minimal install commands and fixed `cellRenderer`/`validate` properties.
- [x] **Make coverage discoverable and verifiable.** Linked every capability in the Capability Matrix (`examples/docs-content.ts`) to its API page and runnable `#example/...` demo, distinguishing standalone vs Studio widget support, with end-to-end verification in `tests/e2e/docs-portal.spec.ts`.

### Product extensions and their example requirements

The first implementation candidates are Studio widget parity, grid pivoting (subject to the pilot decision above), and shared time comparisons. The remaining rows are candidates for prioritization. Each row includes an example and the documentation needed when it ships.

| Product | Feature to track | Runnable example and documentation acceptance |
| --- | --- | --- |
| Studio | [x] Standalone widget option parity | Exposed `histogram`, `bubble`, `heatmap`, `waterfall`, and `boxPlot` in Studio chart picker and config validation while keeping KPI as its own widget; wired `sizeField`, `valueField`, `totalField`, `bins`, `interactiveZoom`, `showNavigator`, `brushSelection`, `crosshair`, `sharedTooltip`, and `downsample` in `builtins.ts` and `inspector.ts`. Published supported-options matrix in `examples/docs-studio-api.ts` and verified standalone parity + JSON save/reopen in `tests/e2e/studio-widget-parity.spec.ts`. |
| Table | [ ] Pivot mode, if pilot demand is confirmed | Use the existing pivot pilot above. Put region on rows, quarter on columns, and two measures in values. Swap dimensions, filter, and restore the view. Show expected subtotals and grand totals and explain the difference from the data package's series pivot helper. |
| Studio and Data | [x] Prior-period and window calculations | Implemented `applyWindowFields()` (`packages/data/src/windows.ts`), `QuerySpec.windowFields` (`lag`, `lead`, `diff`, `pctChange`, `rollingAvg`, `rollingSum`, `runningSum`, `rank`, `denseRank`, `shareOfTotal`), and `postWindowFilters` with null handling for missing periods and zero denominators. Wired validation in `@pallattu/deck`, added the **Quarterly YoY & Windows** Studio template (`examples/windows-report-fixture.ts`), documented ordering/partitioning/filter semantics in `examples/docs-studio-api.ts`, and verified KPI/chart/grid consistency + JSON reopen in `packages/data/tests/windows.test.ts` and `tests/e2e/studio-windows.spec.ts`. |
| Table | [x] Derived columns and richer aggregates | Added `TableColumn.valueGetter` (`getTableCellValue`) used consistently across rendering, sorting, filtering, data bars, aggregation, CSV, and print HTML; added `'countDistinct'` and custom `TableCustomAggFunc` (`(rows, column, values) => number | null`) in `packages/table/src/row-model.ts`. Added live `#standalone-derived-table` showcase comparing weighted margin vs row-average margin and distinct accounts, documented in `examples/docs-table-api.ts`, and verified in `packages/table/tests/derived-aggregates.test.ts` and `tests/e2e/table-derived-aggregates.spec.ts`. |
| Table | [x] Remote grouping and aggregate requests | Extended `TableRemoteBlockRequest`/`TableRemoteBlockResult` with `groupKeys`, `groupPath`, `measures`, `pivot`, `groups`, and `aggregates`; added lazy group-child caching, `AbortController` cancellation, and unloaded-row grand totals in `RemoteRowModel` and `PallattuTable`. Added live remote region-grouping toggle in `#standalone-remote-table`, documented in `examples/docs-table-api.ts`, and verified in `packages/table/tests/remote-grouping.test.ts` and `tests/e2e/table-remote-grouping.spec.ts`. |
| Table | [x] Automatic row height and cell spanning | Added `packages/table/src/row-heights.ts` (`buildRowHeightLayout`, `estimateWrappedRowHeight`, O(log N) prefix-sum binary search with zero-overhead O(1) fixed-height fast path), `autoRowHeight`, `getRowHeight`, `detailRowHeight`, `wrapText`, `colSpan` (clamped at pinned boundaries), and `rowSpan` (clamped at group/detail boundaries). Added live `#standalone-spanning-table` demo, documented pinning/keyboard/virtualization interactions in `examples/docs-table-api.ts`, and verified in `packages/table/tests/row-heights-spanning.test.ts` and `tests/e2e/table-row-height-spanning.spec.ts`. |
| Table | [x] Typed spreadsheet export | Implemented zero-dependency OpenXML `.xlsx` generator (`packages/table/src/xlsx.ts`, `toXlsx`, `PallattuTable.exportXlsx`, `downloadXlsx`) with typed Excel dates (`yyyy-mm-dd`), currency (`$#,##0.00`), percent (`0.0%`), grouped header `<mergeCells>`, formula neutralization, and bold totals row. Added **Export XLSX** button to `#standalone-derived-table`, documented XLSX vs CSV vs Print comparison in `examples/docs-table-api.ts`, and verified in `packages/table/tests/xlsx.test.ts` and `tests/e2e/table-derived-aggregates.spec.ts`. |
| Table and Charts | [x] Create a chart from a selected range | Added `PallattuTable.getSelectedRangeData()` (`TableRangeData`) in `@pallattu/table` and `buildChartOptionsFromTableRange()` / `createRangeChartAdapter()` (`snapshot` vs `linked` modes) in `@pallattu/charts` with zero cross-package imports. Added live `#standalone-range-chart-table` showcase, documented selection semantics and snapshot vs linked modes in `examples/docs-table-api.ts` and `examples/docs-charts-api.ts`, and verified in `packages/charts/tests/range-chart.test.ts` and `tests/e2e/table-range-chart.spec.ts`. |
| Charts | [x] Per-series styling and selective labels | Added `lineStyle` (`solid`, `dashed`, `dotted`), `strokeDasharray`, `strokeWidth`, `areaOpacity`, `opacity`, `marker` (`circle`, `square`, `diamond`, `triangle`, `cross`, `none`, `hollow`), and selective `dataLabels` (`none`, `all`, `last`, `first`, `firstAndLast`, `minMax`, `selected`, or explicit index/category arrays) with `position` (`auto`, `top`, `bottom`, `right`, `center`) and collision-aware `layoutDataLabels()` (vertical nudging, leader lines, and suppression) across `render-cartesian.ts`, `render-scatter.ts`, legends, and self-contained SVG/PNG exports (`packages/charts/src/series-style.ts`). Wired Studio option validation and pass-through in `@pallattu/deck`, added `#standalone-series-styling` Actuals vs Forecast demo, documented in `examples/docs-charts-api.ts` and `packages/charts/README.md`, and verified in `packages/charts/tests/series-style.test.ts` and `tests/e2e/charts-series-styling.spec.ts`. |
| Charts | [x] Small multiples with shared scales (high priority, chart layout) | Added `ChartFacetConfig` (`field`, `values`, `columns`, `yScale`, `xScale`, `gap`, `formatTitle`, `emptyMessage`) in `@pallattu/charts` (`packages/charts/src/facets.ts`, `facet-panel-renderer.ts`, `render-facets.ts`) with shared vs independent X/Y domains, empty-panel handling, one shared interactive legend, synchronized crosshairs, comparison tooltip, zoom/pan, keyboard selection (`facetField`, `facetValue`), and unified SVG/PNG export. Wired Studio validation and per-facet pivoting in `@pallattu/deck`, added `#standalone-small-multiples` regional demo, documented shared vs independent domains and empty panels in `examples/docs-charts-api.ts` and `packages/charts/README.md`, and verified in `packages/charts/tests/facets.test.ts` and `tests/e2e/charts-small-multiples.spec.ts`. |
| Charts | [x] Interval series and error bars (high priority for analytical reporting) | Added `SeriesIntervalConfig` (`lowerField`, `upperField`, `style`: `'band' | 'errorBar' | 'both'`, `color`, `opacity`, `strokeWidth`, `capWidth`, `connectNulls`, `label`) in `@pallattu/charts` (`packages/charts/src/intervals.ts`) wired into `render-cartesian.ts`, `facet-panel-renderer.ts`, `facets.ts`, and `render-scatter.ts` with automatic Y/Y2 domain expansion, missing-bound segmentation, swapped-bound normalization, legend toggling, tooltip and ARIA range reporting, and self-contained SVG/PNG export. Added `series[].interval` config validation in `@pallattu/deck`, live `#standalone-intervals` forecast band + measured error-bar demo, documented missing bounds and fixed annotation differences in `examples/docs-charts-api.ts` and `packages/charts/README.md`, and verified in `packages/charts/tests/intervals.test.ts` and `tests/e2e/charts-intervals.spec.ts`. |
| Charts | [x] Noncontiguous point selection | Added `pointSelection` (`click`, `lasso`, `both`, `keyField`), `onPointSelectionChange`, `getSelectedPoints()`, `setSelectedPointKeys()`, `toggleSelectedPoint()`, `ChartState.selectedPointKeys`, and keyboard `Arrow`/`Home`/`End` + `Space` additive toggling with focus preservation and polite live-region announcements in `@pallattu/charts` (`packages/charts/src/point-selection.ts`, `point-selection-ui.ts`, `chart.ts`, `render-scatter.ts`, `render-analytical.ts`, `render-cartesian.ts`). Wired Studio validation and pass-through in `@pallattu/deck`, added `#standalone-point-selection` scatter cluster/outlier inspector demo, documented event payloads, clearing, and keyboard controls in `examples/docs-charts-api.ts` and `packages/charts/README.md`, and verified in `packages/charts/tests/point-selection.test.ts` and `tests/e2e/charts-point-selection.spec.ts`. |
| Charts | [x] Incremental series updates | Added `appendPoints()`, `patchLatestPoint()`, `getData()`, and `streaming` (`maxPoints`, `viewportPolicy`: `'follow' | 'freeze'`, `keyField`) in `@pallattu/charts` (`packages/charts/src/incremental.ts`, `incremental-svg.ts`, `chart.ts`, `render-cartesian.ts`) with in-place SVG polyline/area/tick patching, automatic full-render fallback on Y-domain changes, zoom follow/freeze preservation, and sliding-eviction selection reconciliation. Wired Studio validation and pass-through in `@pallattu/deck`, added `#standalone-incremental` telemetry showcase, documented zoom/selection semantics in `examples/docs-charts-api.ts` and `packages/charts/README.md`, and verified `bounded-telemetry-300x120` in headless Chromium (46.4 ms incremental vs 100.7 ms full `update()`, 2.17x speedup across 240 ops with exact polyline parity) in `packages/charts/tests/incremental.test.ts` and `tests/e2e/charts-incremental.spec.ts`. |
| Charts | [x] Funnel (first new chart) | Added `'funnel'` chart type (`ChartFunnelOptions`, `ChartSelectEvent.records`, `ChartDrillThroughEvent.records`), zero-DOM `computeFunnelStages()` / `formatFunnelPercent()` (`packages/charts/src/funnel.ts`), and SVG renderer `renderFunnelChart()` (`packages/charts/src/render-funnel.ts`) supporting ordered stages from `Signup` through `Payment`, overall & step conversion, drop-off, trapezoid connectors, zero-count stage safety (`N/A` without dividing by zero), pre-aggregated or raw record extraction, and SVG/PNG exports. Wired Studio chart picker, inspector controls (`stageOrder`, connectors, conversion), config validation, and JSON save/reopen in `@pallattu/deck`, added `#standalone-funnel` showcase, documented in `examples/docs-charts-api.ts` and `packages/charts/README.md`, and verified in `packages/charts/tests/funnel.test.ts` and `tests/e2e/charts-funnel.spec.ts`. |
| Charts | [x] Treemap (high priority) | Added `'treemap'` chart type (`ChartTreemapOptions`, `TreemapColorScale`), zero-DOM `buildTreemapHierarchy()`, `squarifyRects()`, `computeTreemapLayout()`, `resolveTreemapColor()`, and WCAG text contrast helpers (`packages/charts/src/treemap.ts`), and native SVG renderer `renderTreemapChart()` (`packages/charts/src/render-treemap.ts`) encoding hierarchy groups with reconciled parent totals, area sizes, continuous diverging/sequential color gradients, inline gradient legends, keyboard selection, and SVG/PNG exports. Wired Studio chart picker, hierarchy/size/color/scale inspector controls, config validation, and JSON save/reopen in `@pallattu/deck`, added `#standalone-treemap` portfolio showcase, documented in `examples/docs-charts-api.ts` and `packages/charts/README.md`, and verified in `packages/charts/tests/treemap.test.ts` and `tests/e2e/charts-treemap.spec.ts`. |
| Charts | [x] Stacked area and 100% stacked area (high priority) | Implemented `stackedArea` and `normalizedStackedArea` with shared `computeStackedAreaSeries` cumulative band/share math, `0%` zero-total month baseline and dashed `data-pc-zero-total-month` guide, shared-tooltip reconciliation, Studio Inspector and config validation support, `#standalone-stacked-area` playground demo, unit tests, and Playwright E2E coverage across packed `@pallattu/charts` and `@pallattu/deck` consumers. |
| Charts | [x] Bullet chart (medium priority) | Added `'bullet'` chart type (`ChartBulletOptions`, `BulletBandSpec`), zero-DOM `computeBulletLayout()` (`packages/charts/src/bullet.ts`), and SVG renderer `renderBulletChart()` (`packages/charts/src/render-bullet.ts`) comparing compact regional rows against vertical target markers and labeled performance bands on a shared scale, highlighting above/below-target regions, signed variance metrics, keyboard/click selection, and SVG/PNG exports. Wired Studio chart picker, inspector controls (`targetField`, `subtitleField`, scale max, band legend, variance labels), config validation, and JSON save/reopen in `@pallattu/deck`, added `#standalone-bullet` showcase, updated docs (`21` chart families), and verified in `packages/charts/tests/bullet.test.ts` and `tests/e2e/charts-bullet.spec.ts`. |
| Charts | [ ] Geographic maps (validate demand) | Ask pilots whether they need point locations or region-level rates. Choose a point map for coordinates or a filled map for region identifiers. Demonstrate missing coordinates or unmatched geographic keys and document the required input. |
| Charts | [ ] Sankey diagram (validate demand) | Use a branching flow from acquisition channel to plan to renewal or churn. Map source, destination, and weight; verify link widths against known flows. Prioritize only when pilot users need to follow branching paths beyond an ordered funnel. |
| Studio | [x] Configurable dashboard actions and drill paths | Added declarative `DeckActionConfig` (`select` / `drillThrough`, `navigatePage` / `filter` / `resetFilters`, `parameterMappings`, `filterScope`, `resetBehavior`), zero-DOM action helpers (`packages/deck/src/core/actions.ts`), runtime execution & navigation stack (`navigateBack()`, `resetNavigationPath()`, `triggerAction()`), `.pd-drill-bar` back navigation UI, Studio Inspector authoring section (`Actions & Drill Paths`), config validation & store undo support, `#studio/quarterly-drill` playground demo, API docs, unit tests (`packages/deck/tests/actions.test.ts`, `config.test.ts`), and packed-consumer E2E tests (`tests/e2e/studio-actions-drill.spec.ts`). |
| Studio | [x] Named views and bookmarks | Added `DeckBookmarkConfig` and `DeckBookmarkScope` (`includePage`, `includeFilters`, `includeWidgetStates`), zero-DOM snapshot helpers (`packages/deck/src/core/bookmarks.ts`), `WidgetInstance` state hooks (`getState`, `setState`, `resetState`) on Chart and Table adapters, `.pd-bookmark-bar` Views switcher and inline `+ Save View` form, config validation & store separation of view switching from edit-mode undo, JSON reload restoration of active bookmark and component states, `#studio/named-views` demo (`National Overview` and `Regional Exceptions`), API docs, unit tests (`packages/deck/tests/bookmarks.test.ts`, `config.test.ts`), and packed-consumer E2E coverage (`tests/e2e/studio-bookmarks.spec.ts`). |
| Studio | [x] Typed parameters and conditional presentation | Added `DeckParameterConfig` (`string`, `number`, `boolean`, `date` with defaults, `allowedValues`, and `min`/`max`/`step`), `WidgetVisibilityRule` (`visibleWhen`), and `WidgetConditionalPresentation` (`conditionalPresentation` with `title`/`options`/`tone` overrides) in `@pallattu/deck` (`packages/deck/src/core/parameters.ts`, `ui/parameter-bar.ts`, `ui/inspector.ts`). Supports `$param.<id>` query/option bindings, `{{param.<id>}}` / `{{paramLabel.<id>}}` templates, `param.<id>` calculated expression bindings, edit-mode `Hidden in view mode` badges, and JSON/bookmark persistence; added `#studio/parameters` demo, API docs, unit tests (`packages/deck/tests/parameters.test.ts`, `config.test.ts`), and packed-consumer E2E coverage (`tests/e2e/studio-parameters.spec.ts`). |
| Studio | [ ] Page composition and paginated output | Group widgets into sections, customize a narrow-screen arrangement, and preview page breaks and repeated headers. Document how saved layouts and print output relate to the existing responsive grid. |
| Table and Charts | [ ] Standalone Web Components (`<pallattu-table>` and `<pallattu-chart>`) | Ship zero-dependency Custom Elements alongside `<pallattu-deck>` with property/attribute bindings, typed `HTMLElementTagNameMap` declarations, custom events, and reconnect state preservation. Verify mount, update, events, and detach/reattach in an isolated packed consumer and document declarative usage across frameworks and server-rendered pages. |
| Framework Adapters | [ ] Vue 3 adapter (`@pallattu/vue`) | Ship optional thin Vue 3+ wrappers (`PallattuTableView`, `PallattuChartView`, `PallattuDeckView`) with independent subpath entry points (`@pallattu/vue/table`, `@pallattu/vue/charts`, `@pallattu/vue/deck`), optional peer dependencies, instance refs, SSR safety, packed-consumer verification, and install snippets. |
| Framework Adapters | [ ] Angular adapter (`@pallattu/angular`) | Ship optional thin standalone Angular (17+/18+) wrappers with secondary entry points (`@pallattu/angular/table`, `@pallattu/angular/charts`, `@pallattu/angular/deck`), typed inputs/outputs, `NgZone.runOutsideAngular` isolation for pointer/scroll/chart work, packed-consumer verification, and install snippets. Confirm required Angular dev dependencies before implementation. |

**Chart delivery order.** First expose the five existing chart renderers in Studio, then deliver funnel, followed by treemap and the stacked area variants. Ship each new type with a standalone API, Studio field mappings, a linked runnable gallery example, and documentation. Verify that the same fixture can be configured, explored, exported, and reopened from saved Studio configuration.

For an end-to-end acceptance example, combine the first three candidates into a quarterly sales page. Pivot by region, switch from revenue to year-over-year growth, select a weak quarter to inspect its orders, then reopen the view and verify its filters and hand-checked totals.

### Explain this number across Table, Charts, and Studio

Start with the returns report. A visitor should be able to click an 8% return rate, see the eight returned orders and the 100 eligible orders, and understand why an order with two return entries counted once. Use the existing returns-report demo, chart-from-range, dashboard action, and bookmark tasks above as parts of this workflow.

- [ ] **Trace a metric to its inputs.** Add an “Explain this number” action to a KPI, chart point, and grid subtotal. Show the measure definition, aggregation, dataset, grouping, date range, and active filters for the selected value. For a ratio, let the visitor inspect the numerator and denominator separately. Test duplicate return entries, a zero-return month, and a zero denominator.
- [ ] **Support host-provided detail.** For remote or pre-aggregated results, define an optional host callback that receives the metric and its selection context. Show loading, error, empty, and detail-unavailable states distinctly. Verify the displayed aggregate remains usable when the host cannot supply records.
- [ ] **Carry an analysis between views.** Open the same selection as a table, chart, or Studio report with its measure, filters, and grouping intact. Let the visitor split by product and reconcile the total using distinct order counts rather than averaging product percentages. Cover this round trip with a browser test and preserve standalone installs.
- [ ] **Save and share the question.** Persist its title, dataset reference, calculation, filters, and breakdown. On reopen, label whether the result was recalculated from current data or refers to a dated snapshot supplied by the host. Test both after the source data changes. Keep source records out of shareable URLs.
- [ ] **Demonstrate and validate the workflow.** Put the clickable 8% example on the product homepage, with the explanation reachable in one click. As part of the adoption pilots, invite five teams to trace a metric their own customers question. Record whether they can reconcile it, where they need help, and whether they choose the workflow for a second metric or report.

---

## Known Fixes & Maintenance

GitHub Issues hold detailed reproductions, discussion, and acceptance criteria. Keep this list concise and close entries when the linked fix and regression tests are verified. Priorities in the review list indicate bug severity, separate from the roadmap milestone priorities above.

### Open Review Fixes

- None.

### Completed Fixes

- [x] **Development tooling:** Upgrade Vitest and `@vitest/mocker` to 4.1.12 and remove `tinypool` from the npm lockfile. The full `npm audit` reported zero vulnerabilities. [Dependabot alerts](https://github.com/jacob-git/pallattu-deck/security/dependabot)
- [x] **Charts:** Show the focused mark's category, series, and value in a tooltip. Escape dismisses the tooltip and leaves focus on the mark. Covered in `tests/e2e/charts-c3.spec.ts`.
- [x] **Studio:** Announce save outcomes and keep the toolbar usable after a rejected save. The keyboard regression in `tests/e2e/studio-returns-report.spec.ts` rejects a save, retries, and reopens the report. Studio save errors and Table rollback messages use the theme text color.
- [x] **Charts:** Keep long legend labels in narrow SVG and PNG exports. Reproduced at 320 px with two long series labels in both themes. Exported legends wrap into additional rows and expand the exported image height. Covered in `tests/e2e/charts-c3.spec.ts`.
- [x] **Studio demo:** Apply the saved relationship in the finished returns template. The audit table showed 0% for every month because the queries used an obsolete join field. Both queries now use `joinRelationshipIds`. Covered before and after JSON reopen in `tests/e2e/studio-returns-report.spec.ts`.

- [x] **P1 / Table:** [#7: Expanded remote groups stop after the first child block](https://github.com/jacob-git/pallattu-deck/issues/7) (paged group child blocks in `RemoteRowModel`, visible-range child block loading on both initial expansion and scroll, and zero-placeholder handling for empty groups; covered in `packages/table/tests/remote-grouping.test.ts` and `tests/e2e/table-issue-regressions-7-13.spec.ts`).
- [x] **P1 / Table:** [#8: XLSX exports label non-dollar currencies as dollars](https://github.com/jacob-git/pallattu-deck/issues/8) (dynamic per-column currency `numFmts`/`cellXfs` in `packages/table/src/xlsx.ts` for USD, EUR, GBP, JPY, INR, and ISO-code fallback across data and totals rows; covered in `packages/table/tests/xlsx.test.ts` and `tests/e2e/table-issue-regressions-7-13.spec.ts`).
- [x] **P1 / Table:** [#9: Control characters in cell text produce invalid XLSX worksheets](https://github.com/jacob-git/pallattu-deck/issues/9) (XML 1.0 illegal control-character stripping in `escapeXml()` and `sanitizeSheetName()`; covered in `packages/table/tests/xlsx.test.ts` and `tests/e2e/table-issue-regressions-7-13.spec.ts` with browser `DOMParser` validation).
- [x] **P2 / Table:** [#10: Retry clears a remote group error without reloading its children](https://github.com/jacob-git/pallattu-deck/issues/10) (tracked failed group child block requests in `RemoteRowModel.retryFailed()` so Retry reissues only failed child blocks while preserving cached sibling groups; covered in `packages/table/tests/remote-grouping.test.ts` and `tests/e2e/table-issue-regressions-7-13.spec.ts`).
- [x] **P2 / Table:** [#11: Keyboard navigation scrolls to the wrong offset with variable row heights](https://github.com/jacob-git/pallattu-deck/issues/11) (`ensureRowVisible()` now uses `rowLayout.getOffset()` and `rowLayout.getHeight()`; covered in `tests/e2e/table-issue-regressions-7-13.spec.ts`).
- [x] **P2 / Table:** [#12: Scrolling a merged cell's anchor out of view exposes covered cells](https://github.com/jacob-git/pallattu-deck/issues/12) (viewport pre-scan in `packages/table/src/render-body.ts` carries scrolled-above `rowSpan` anchors across remaining covered rows, keeps covered cells hidden, and routes selection/copy/editing/context-menu actions to the anchor row; covered in `tests/e2e/table-issue-regressions-7-13.spec.ts`).
- [x] **P2 / Table:** [#13: Clipboard and selection summaries omit derived column values](https://github.com/jacob-git/pallattu-deck/issues/13) (`getSelectionSummary()` and `copySelectionToTsv()` resolve derived `valueGetter` columns via `getTableCellValue()`, and `findDataRowByKey()` resolves loaded remote rows as well as local rows; covered in `tests/e2e/table-issue-regressions-7-13.spec.ts`).


- [x] **P1 / Studio: Preserve saving across remounts**: Moving a mounted deck preserves pending saves and autosave. Explicit destroy cancels scheduled work and invalidates pending completions; mounting again restores saving with the retained revision and dirty state. Covered by `tests/e2e/studio-remount.spec.ts` and `packages/deck/tests/save-coordinator.test.ts`.
- [x] **P2 / React: Detach replaced refs**: All three wrappers clear the previous object or callback ref on replacement, retain the same instance, and clean up the current ref on unmount. React callback cleanup functions are supported. Covered by `tests/e2e/react-consumer.spec.ts` under Strict Mode.

- [x] **P1 / Table:** [#1: Edits target the wrong record after sorting rows without IDs](https://github.com/jacob-git/pallattu-deck/issues/1) (fixed in `f23f734`; covered in `packages/table/tests/row-model.test.ts` and `tests/e2e/issue-regressions.spec.ts`).
- [x] **P1 / Table:** [#2: A rejected save rolls back later successful edits](https://github.com/jacob-git/pallattu-deck/issues/2) (per-cell accepted/pending commit tracker and undo reconciliation; covered in `tests/e2e/issue-regressions.spec.ts` across both rejection orders, accept-second/reject-first + undo, and both `mutateRows` modes).
- [x] **P1 / Studio:** [#3: Stale async responses overwrite a newer local dataset](https://github.com/jacob-git/pallattu-deck/issues/3) (fixed in `f23f734`; covered in `packages/deck/tests/async-sources.test.ts` and `tests/e2e/issue-regressions.spec.ts`).
- [x] **P2 / Studio, Table:** [#4: Column visibility changes discard retained column settings](https://github.com/jacob-git/pallattu-deck/issues/4) (fixed in `f23f734`; covered in `tests/e2e/issue-regressions.spec.ts`).
- [x] **P2 / Studio, Charts:** [#5: Changing the X field removes split-series grouping](https://github.com/jacob-git/pallattu-deck/issues/5) (fixed in `f23f734`; covered in `tests/e2e/issue-regressions.spec.ts`).
- [x] **P2 / Charts:** [#6: Numeric and time-axis bars use category spacing](https://github.com/jacob-git/pallattu-deck/issues/6) (fixed in `f23f734`; covered in `tests/e2e/issue-regressions.spec.ts`).

- [x] **P0: Preserve Web Component edits across reconnection** (`packages/deck/src/web-component.ts`)
  - `disconnectedCallback()` snapshots the current config and mode before destroying the deck so detach/reattach preserves dashboard edits, theme, and mode. Covered by `packages/deck/tests/web-component.test.ts` (browser reconnection test remains under CI browser regression tests).
- [x] **P0: Keep horizontal-bar colors consistent with legends** (`packages/charts/src/chart.ts`)
  - Horizontal bars now resolve colors from `seriesColorMap` (keyed by original series index) so hiding the first series preserves remaining legend colors. Verified by `packages/charts/tests/series-state.test.ts` and browser visual validation.
- [x] **P0: Reconcile hidden series after chart updates** (`packages/charts/src/chart.ts`)
  - `update()` and chart renderers reconcile `hiddenSeries` via `packages/charts/src/series-state.ts`, pruning obsolete keys and ensuring at least one current series stays visible. Covered by `packages/charts/tests/series-state.test.ts`.
- [x] **P1: Define live Web Component attribute behavior** (`packages/deck/src/web-component.ts`)
  - Added `setShowToolbar()`/`getShowToolbar()` on `PallattuDeck` and live `attributeChangedCallback()` support for `mode`, `theme`, and `show-toolbar` including removal defaults (`view`, `light`, `true`). Covered by `packages/deck/tests/web-component.test.ts`.
