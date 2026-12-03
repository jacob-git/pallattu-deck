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
├── data/     # @pallattu/data: schema inference, filtering, grouping, aggregations, sorting
├── layout/   # @pallattu/layout: grid math (collision, compaction) & Pointer Events drag/resize
├── charts/   # @pallattu/charts: native SVG charts (bar, line, area, pie, donut) & KPI cards
├── table/    # @pallattu/table: virtualized data table, sorting, column resize, search, CSV export
└── deck/     # @pallattu/deck: dashboard controller, store, config schema, widget adapters, builder UI
```

- **Strict isolation rule:** `data`, `layout`, `charts`, and `table` must never import from `@pallattu/deck`.
- **Build order:** Build foundation packages before `@pallattu/deck` so `.d.ts` files are up to date (handled by root `npm run build` and `npm run typecheck`).

## Key Technical Decisions

- **TypeScript:** Strict mode (`strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`) configured in `tsconfig.base.json`. Each package builds ESM + UMD bundles via Vite and emits `.d.ts` declarations via `tsc --emitDeclarationOnly`.
- **Styling & Theming:** Scoped `pd-*` CSS classes with `--pd-*` CSS custom properties supporting `data-theme="light"` and `data-theme="dark"`.
- **Config Cloning:** `cloneConfig()` in `packages/deck/src/core/config.ts` uses a recursive deep-clone helper that preserves function references (such as custom formatters) instead of `structuredClone()`, which throws `DataCloneError` on functions.
- **Undo/Redo vs. Filters:** Widget and layout edits record atomic snapshots in `DeckStore` (including `updateWidgetPositions()` for drag/resize reflows). Interactive cross-filter clicks do not push onto the edit-mode undo stack.
- **Chart SVG Margins:** Cartesian charts dynamically size `margin.left` based on the longest formatted Y-axis tick label so currency and large numbers never clip.
- **Table Column Sizing:** The final column uses `flex: 1 0 auto` so tables fill their container cleanly without trailing empty space.

## Commands

```bash
npm run dev        # Start the Vite interactive playground
npm run build      # Build all 5 packages in dependency order
npm run typecheck  # Type-check all 5 packages
npm test           # Run Vitest unit tests across packages/*/tests
```

## Verification Before Committing

1. Run `npm run build && npm run typecheck && npm test` and confirm zero errors or warnings.
2. Whenever UI, chart, table, layout, or playground code changes, run a **visual validation** against `npm run dev` in a browser (checking 0 console errors, SVG label bounds, table alignment, cross-filtering, edit mode, and light/dark mode contrast) before committing and pushing.
3. Keep commit messages, docs, and comments concise and plain.
