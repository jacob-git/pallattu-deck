# AGENTS.md

Architectural decisions, package boundaries, and engineering workflow for **Pallattu Deck** (`jacob-git/pallattu-deck`).

## Project Goal

Pallattu Deck is an open-source, zero-runtime-dependency TypeScript toolkit for embedding interactive, user-editable dashboards into web applications. Core capabilities include a drag-and-drop dashboard builder, interactive charts and KPI cards, a virtualized data table, in-memory filtering/grouping/aggregations, custom widget plugins, and JSON config save/load.

## Dependency Policy

- **No third-party runtime components:** Never introduce third-party grid, drag-and-drop, charting, data table, or UI component libraries. Every runtime feature must be built from scratch using native browser APIs (DOM, Pointer Events, ResizeObserver, SVG, CSS Grid).
- **Zero runtime dependencies on foundation packages:** `@pallattu/data`, `@pallattu/layout`, `@pallattu/charts`, and `@pallattu/table` must each keep `"dependencies": {}`.
- **Dev tooling:** Currently limited to `typescript`, `vite`, and `vitest` at the workspace root. Confirm with the maintainer before adding any new external dependency (runtime or dev).

## Monorepo Architecture & Package Boundaries

The repository uses native **npm workspaces** (`packages/*`) with strict one-way dependencies so consumers can adopt any package standalone or use the full dashboard builder:

```text
packages/
├── data/     # @pallattu/data: schema inference, filtering, grouping, aggregations, sorting, pivoting, computed fields, CSV, async adapter
├── layout/   # @pallattu/layout: grid math (collision, compaction, responsive breakpoints) & Pointer Events drag/resize
├── charts/   # @pallattu/charts: native SVG charts (bar, stacked/horizontal bar, line, area, pie, donut, scatter) & KPI cards
├── table/    # @pallattu/table: virtualized data table, multi-sort, column resize/pinning, search, filters, grouping, selection, CSV export
└── deck/     # @pallattu/deck: dashboard controller, store, config schema, widget adapters, builder UI, Web Component
```

- **Strict isolation rule:** `data`, `layout`, `charts`, and `table` must never import from `@pallattu/deck`.
- **Build order:** Run root `npm run build` before `npm run typecheck` so foundation package `.d.ts` files are up to date. The typecheck script checks packages in dependency order but does not generate declarations.

## Key Technical Decisions

- **TypeScript:** Strict mode (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`) configured in `tsconfig.base.json`. Each package builds ESM + UMD bundles via Vite and emits `.d.ts` declarations via `tsc --emitDeclarationOnly`.
- **Styling & Theming:** Deck classes use `pd-*`; standalone chart and table classes use `pc-*` and `pt-*`. Shared theme tokens use `--pd-*` CSS custom properties supporting `data-theme="light"` and `data-theme="dark"`. Preserve standalone styling and verify both themes.
- **Config Cloning:** `cloneConfig()` in `packages/deck/src/core/config.ts` uses a recursive deep-clone helper that preserves function references (such as custom formatters) instead of `structuredClone()`, which throws `DataCloneError` on functions.
- **Config Persistence:** In-memory cloning and JSON persistence have different guarantees. JSON drops functions and converts dates to strings. Do not describe arbitrary configs as lossless JSON. Define and test supported serialized values, validate nested config input, and document compatibility or migration behavior when the config schema changes.
- **Undo/Redo vs. Filters:** Widget and layout edits record atomic snapshots in `DeckStore` (including `updateWidgetPositions()` for drag/resize reflows). Interactive cross-filter clicks do not push onto the edit-mode undo stack.
- **Chart SVG Margins:** Cartesian charts dynamically size `margin.left` based on formatted Y-axis tick labels. Verify label bounds with currency, large values, and narrow containers when changing chart geometry.
- **Table Column Sizing:** The final column uses `flex: 1 0 auto` so tables fill their container cleanly without trailing empty space.

## Engineering Expectations & Quality Standards

- **Testing:** Add meaningful automated coverage for new behavior and bug fixes. Use pure logic tests for data and math, DOM/component tests for rendering and events, and real-browser checks for pointer interactions, layout, focus, and resizing. DOM and browser test infrastructure is planned in `BACKLOG.md`; do not assume it already exists or add dependencies without the approval required above. Record manual verification and any coverage gap until that infrastructure is available. Documentation-only edits do not need new tests.
- **Modularity:** Keep source files focused and cohesive. Treat ~500 lines as a review signal, not a mandatory split. Extract modules around clear responsibilities, with behavior coverage in place before broad refactors.
- **Accessibility (a11y):** Prefer semantic HTML and add appropriate accessible names, states, and keyboard navigation alongside pointer interactions. Use `role="grid"` only with the corresponding focus and keyboard behavior. Include chart text alternatives, visible focus, and focus restoration when panels close or controls rerender.
- **Lifecycle:** Updates, destroy, and Web Component reconnection must have explicit state semantics. Release event listeners, observers, and pending work on teardown; verify repeated mount/update/destroy cycles and preserve dashboard edits across temporary element disconnection.
- **Async & Edge Cases:** Any async data or I/O path must handle loading, empty, and error states cleanly, and guard against stale or out-of-order responses when filters, configs, or sources change. Pending work must not update destroyed widgets. Keep the existing synchronous in-memory API usable when adding async support.
- **Package Integration:** Verify public exports, declarations, CSS, and cross-package dependencies from packed packages in a consumer outside workspace source aliases before release. Keep foundation packages free of runtime dependencies.
- **Documentation & Backlog:** Keep `README.md` and per-package READMEs in sync when public APIs or user-facing features change. Track planned work, wishlist items, and known fixes in `BACKLOG.md`, updating status as items are completed or discovered.

## Writing Preferences

- Use natural, concise language in replies, UI copy, comments, and documentation. Avoid inflated claims and formulaic phrasing.
- Do not use em dashes. Use periods, commas, colons, or parentheses instead.
- Get the maintainer's explicit confirmation before including references, citations, or links to third-party articles in authored content.

## Commands

```bash
npm run dev        # Start the Vite interactive playground
npm run build      # Build all 5 packages in dependency order
npm run build:demo # Build the static playground bundle into dist-demo/
npm run typecheck  # Type-check all 5 packages
npm test           # Run Vitest unit tests across packages/*/tests
```

## Verification Before Committing

1. Run `npm run build && npm run typecheck && npm test` and confirm zero errors or warnings.
2. Whenever UI, chart, table, layout, or playground code changes, run a **visual validation** against `npm run dev` in a browser (checking 0 console errors, SVG label bounds, table alignment, cross-filtering, edit mode, and light/dark mode contrast) before committing and pushing.
3. Update `BACKLOG.md` and relevant `README.md` files if the change completes a tracked item or alters public behavior.
4. Keep commit messages, docs, and comments concise and plain.

For documentation-only changes, check the diff and verify referenced commands and paths; the build and browser checks above apply when executable code, dependencies, build configuration, or UI behavior changes. Report which checks ran and any checks that remain outstanding.
