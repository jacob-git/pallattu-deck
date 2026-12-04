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

Current base: fixed-height row virtualization, sorting, search, column filtering, left pinning, single-field grouping, row selection, formatting, and CSV export. The current public API does not yet provide editing, remote row models, or comprehensive state restoration.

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
  - **Charts:** Have a second team install only charts, plot its own series, explore values by keyboard, and export a chart for a report. Compare the exported result with what the team saw on screen.
  - **Studio:** Have an analyst attempt the returns report below in an embedded studio. Record each step requiring code, a workaround, or an explanation. Repeat the task after addressing blockers.
  - Finish with one short report per pilot. Link reproducible defects to issues, identify where the guides fell short, and rank feature requests by the tasks they blocked.

- [ ] **Build the returns report entirely in Studio.** Expose existing relationships, calculated expressions, and chart annotations through the authoring UI. Let the analyst choose join keys, preview the joined rows, define a measure, and see which field or relationship caused an invalid result.
  - Start with orders and returns linked by order ID. Group by order month and calculate the percentage of distinct orders with at least one return. Include a month with no returns and an order with two return records so duplicated rows cannot silently inflate the rate.
  - Acceptance requires an analyst to start from a blank report, build the monthly chart, label a spike, save, and reopen it without editing JSON. With the same host datasets registered, the restored report must reproduce the expected monthly values, axes, and annotation. Add a browser regression using a fixture with hand-checked totals.

- [ ] **Provide independent React installs for Table, Charts, and Studio.** Today the React adapter installs all three. Choose a distribution approach that preserves existing imports and document a minimal install and runnable example for each product.
  - Verify each option in a fresh application with packed packages. Inspect the installed dependency tree and production bundle. A table-only or charts-only app must work without Studio, its stylesheet, or the other visualization package. Exercise prop updates, refs, and unmount in the browser.

- [ ] **Validate demand for interactive table pivoting.** Ask the Table pilot to summarize revenue by region and month, swap the two dimensions, and change the aggregation without changing application code. Record how often users need this task before committing to implementation.
  - If prioritized, build controls for row dimensions, column dimensions, and values. Verify totals against a known dataset after filtering, changing the aggregation, and restoring the saved view. Keep the table usable on its own.

- [ ] **Verify chart readability, keyboard exploration, and export fidelity.** Use representative pilot data with long labels, large values, and dense series. Check narrow and wide layouts in both themes. Verify that a keyboard user can identify a series and value, and that SVG and PNG exports retain readable labels, colors, legend, and annotations. Use these results to prioritize chart work before expanding the chart catalog.

- [ ] **Run critical journeys across browsers and with a screen reader.** Enable the existing Firefox and WebKit Playwright projects in CI alongside Chromium. Cover table edit and rollback, chart selection and export, and studio save and reopen. Have a screen-reader user complete those tasks. Record the browser and assistive technology, where focus moves, which values and save states are announced, and any step that prevents completion.
- [ ] **Controller modularization**: Continue extracting focused helpers from `packages/table/src/table.ts` and `packages/deck/src/core/deck.ts` as those areas evolve (started with `SaveCoordinator`).

---

## Known Fixes & Maintenance

GitHub Issues hold detailed reproductions, discussion, and acceptance criteria. Keep this list concise and close entries when the linked fix and regression tests are verified. Priorities in the review list indicate bug severity, separate from the roadmap milestone priorities above.

### Open Review Fixes

None currently open.

### Completed Fixes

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
