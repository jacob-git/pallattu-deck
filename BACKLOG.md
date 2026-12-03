# BACKLOG.md

Prioritized roadmap, wishlist items, refactoring tasks, and fixes for **Pallattu Deck**.

Update this file as items are completed (`[x]`), reprioritized, or discovered.

The next milestone is a first real consumer integration: install the packages, supply a dataset, build and edit a dashboard, save and reload it, and cleanly unmount it. P0 items are release gates for that journey. P1 work follows, with regression coverage before broad refactors. Remote-data support is a separate milestone; describe the initial release as in-memory until that integration is complete.

---

## P0: v0.1.0 Release Readiness

- [ ] **Prove the full workflow in a packed-package consumer**
  - Build and pack all five packages, then install the tarballs in an isolated consumer without workspace links or Vite source aliases.
  - Verify public imports, TypeScript declarations, stylesheet exports, advertised ESM/UMD entry points, and foundation packages' empty runtime dependencies.
  - Provide a minimal example covering data registration and updates, widget creation/editing, save/load, events, a custom widget, and cleanup. Include Web Component mounting and reconnection.
  - Acceptance: a fresh consumer can follow the documented steps, persist and restore the supported dashboard config, and mount/unmount repeatedly without errors or duplicate listeners.
- [ ] **Define and enforce the configuration persistence contract**
  - Validate nested query specs, filters, filter controls, built-in widget options, and finite geometry values, with actionable error paths. Preserve support for custom widget options.
  - Specify supported JSON values and behavior for functions, dates, and unsupported values. Distinguish `cloneConfig()` from JSON serialization and correct the deck README's current lossless-JSON claim.
  - Define version compatibility and migration policy; reject unsupported versions clearly and add fixtures for supported config round trips and malformed input.
  - Document that shared hashes carry config, not registered datasets, and verify restoration when data is supplied separately.
- [ ] **Add browser workflow regression tests in CI**
  - Confirm any new browser tooling dependency with the maintainer first, per `AGENTS.md`.
  - Exercise add/edit/remove widget, pointer drag/resize, atomic undo/redo, cross-filtering, and save/reload, asserting resulting state rather than just page load.
  - Check lifecycle cleanup, Web Component reconnection, narrow-screen reflow, light/dark rendering, SVG label bounds, and table alignment, with no unexpected console errors.
  - Run the suite in `.github/workflows/ci.yml`; retain visual verification for behavior the suite does not cover.
- [ ] **Establish a keyboard and focus baseline for the release journey**
  - Make widget editing and move/resize possible without pointer input; retain visible focus and restore it after inspector close, widget deletion, or control rerender.
  - Verify keyboard operation of filters, sort controls, and chart selection, with meaningful accessible names. Detailed component semantics and assistive-technology checks remain under P2.
- [x] **Resolve release-blocking correctness issues**
  - Complete the P0 entries in Known Fixes & Maintenance below and add regression coverage before release.
- [ ] **Expand documentation for v0.1.0**
  - Update root `README.md` with full feature overview, screenshots/GIFs, standalone package examples, and `<pallattu-deck>` Web Component usage.
  - Expand per-package READMEs (`data`, `layout`, `charts`, `table`, `deck`) with install instructions, API summaries, and usage examples.
  - Cover CSS setup, data updates, event payloads, save failures, cleanup, custom widget lifecycle, config limitations, and supported browsers. Use the packed consumer as the executable quick start.
  - Add `CHANGELOG.md` and `CONTRIBUTING.md`.
- [ ] **Live demo deployment (GitHub Pages)**
  - Add a GitHub Actions workflow to build `npm run build:demo` and publish `dist-demo/` to GitHub Pages on pushes to `main`.
- [ ] **npm release workflow**
  - Add a tag-triggered GitHub Actions publish workflow that runs `build`, `typecheck`, `test`, and publishes packages in dependency order (`@pallattu/data`, `@pallattu/layout`, `@pallattu/charts`, `@pallattu/table`, then `@pallattu/deck`).
  - Require the consumer and browser workflow checks before publishing. Check tarball contents, bundled license files, CSS and declarations, package versions, and internal dependency versions in a dry run first.

---

## P1: Remote Data, Test Coverage & Code Health

- [ ] **Wire async data sources end-to-end in `@pallattu/deck`**
  - Expose source registration and async querying through `PallattuDeck`, `WidgetContext` (`packages/deck/src/core/types.ts`), and built-in widget adapters.
  - Define remote schema discovery, inspector dataset choices, and filter-option loading so remote sources can be used in the builder.
  - Add per-widget loading, empty, error, and retry UI states while preserving the existing synchronous in-memory path.
  - Guard against stale responses when filters, configs, or sources change and when widgets are destroyed. Define cancellation and refresh behavior.
  - Acceptance: tests cover rapid filter changes, rejected requests, empty results, source replacement, retry, and teardown during a pending request.

- [ ] **Add DOM and UI component test coverage**
  - Set up a DOM test environment for Vitest (confirm any new dev dependency with the maintainer first, per `AGENTS.md`).
  - Add tests for `PallattuChart` rendering, tooltips, legends, trendlines, reference lines, and SVG export (`packages/charts`).
  - Add tests for `PallattuTable` virtualization, multi-sort, column filters, pinning, grouping, selection, and CSV export (`packages/table`).
  - Add tests for `GridInteractionController` pointer drag/resize and responsive reflow (`packages/layout`).
  - Add tests for `PallattuDeck` lifecycle, cross-filtering, inspector edits, filter bar, undo/redo, and `<pallattu-deck>` Web Component (`packages/deck`).
- [ ] **Measure performance and lifecycle behavior**
  - Establish reproducible baselines for table scrolling/sorting/filtering at 50K rows and dashboard filtering with multiple widgets, including dataset shape and browser/device details.
  - Check bounded rendered row counts and listener/observer cleanup over repeated mount/update/destroy cycles. Set budgets from measurements before optimizing.
- [ ] **Split `packages/charts/src/chart.ts` (1,300+ lines)**
  - Break into focused internal modules: cartesian renderer (bar/stacked/horizontal/line/area), pie/donut renderer, scatter renderer, KPI renderer, legend/tooltip helper, and SVG/PNG export helper.
- [ ] **Split `packages/table/src/table.ts` (1,000+ lines)**
  - Break into focused internal modules: header/column controls, column filter row, row grouping/subtotals, virtualized body renderer, selection/keyboard navigation, and cell formatting/data bars.

---

## P2: Accessibility (a11y) & Keyboard Support

These items extend the P0 keyboard baseline with complete component semantics and assistive-technology validation.

- [ ] **Table accessibility (`@pallattu/table`)**
  - Choose table or grid semantics to match the interaction model; if using `role="grid"`, implement its focus/navigation behavior. Expose sort state, total row/column counts, and correct row indices for virtualized rows.
  - Verify full keyboard navigation across rows, sort headers, checkboxes, and group toggles.
- [ ] **Chart accessibility (`@pallattu/charts`)**
  - Add `role="img"`, `<title>`, and `<desc>` elements to chart SVGs.
  - Add keyboard focus and Enter/Space selection for interactive bars, slices, and legend items.
- [ ] **Layout keyboard editing (`@pallattu/layout` & `@pallattu/deck`)**
  - Extend P0 keyboard move/resize with instructions, position announcements, cancellation, and assistive-technology verification.
- [ ] **Accessibility validation across themes and sizes**
  - Verify focus order, screen-reader output, text/non-text contrast, zoom, and narrow layouts. Provide useful chart summaries and test focus retention after updates.

---

## P3: Builder UX & Ecosystem Wishlist

- [ ] **Edit-mode UI for global filter controls and computed fields**
  - Allow adding, editing, and removing `filterControls` and `computedFields` directly in the dashboard UI instead of only through code or JSON.
- [ ] **Widget-level convenience actions**
  - Duplicate widget, fullscreen/expand modal view, manual refresh (for async sources), and inline title editing.
- [ ] **Web Component & framework ergonomics**
  - Add TypeScript JSX / custom element typings for `<pallattu-deck>`.
  - Support declarative JSON config via attribute or `<script type="application/json">` slot.
  - Add usage guides (or optional thin wrapper examples) for React, Vue, and Svelte.
- [ ] **Multi-page / tabbed dashboards**
  - Support multiple pages/tabs within a single `DeckConfig` with shared or per-page filters.
- [ ] **Dashboard templates & full-dashboard export**
  - Provide starter dashboard templates and print / PDF-friendly dashboard export styling.

---

## Known Fixes & Maintenance

The following issues were identified by source review. Add executable reproductions as part of each fix; they have not yet been browser-regression tested.

- [x] **P0: Preserve Web Component edits across reconnection** (`packages/deck/src/web-component.ts`)
  - `disconnectedCallback()` snapshots the current config and mode before destroying the deck so detach/reattach preserves dashboard edits, theme, and mode. Covered by `packages/deck/tests/web-component.test.ts` (browser reconnection test remains under CI browser regression tests).
- [x] **P0: Keep horizontal-bar colors consistent with legends** (`packages/charts/src/chart.ts`)
  - Horizontal bars now resolve colors from `seriesColorMap` (keyed by original series index) so hiding the first series preserves remaining legend colors. Verified by `packages/charts/tests/series-state.test.ts` and browser visual validation.
- [x] **P0: Reconcile hidden series after chart updates** (`packages/charts/src/chart.ts`)
  - `update()` and chart renderers reconcile `hiddenSeries` via `packages/charts/src/series-state.ts`, pruning obsolete keys and ensuring at least one current series stays visible. Covered by `packages/charts/tests/series-state.test.ts`.
- [ ] **P1: Define live Web Component attribute behavior** (`packages/deck/src/web-component.ts`)
  - `show-toolbar` is observed but ignored by `attributeChangedCallback()`, and removed attributes are ignored. Define and test post-mount updates and removal defaults; either support live toolbar changes or document it as initialization-only and stop observing it.
