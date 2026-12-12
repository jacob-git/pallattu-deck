# AGENTS.md

Architectural decisions, package boundaries, and engineering workflow for **Pallattu Deck** (`jacob-git/pallattu-deck`).

## Project Goal

Pallattu is an open-source TypeScript product family for embedding data exploration and user-editable analytics into web applications. Tables, charts, and the dashboard studio must each be useful as independent products and work together through documented APIs. The studio is currently delivered by `@pallattu/deck`; this product direction does not rename existing packages.

- **Table:** A standalone interactive data grid for exploring and, as the product develops, editing application data.
- **Charts:** A standalone visualization toolkit with its own configuration, interactions, themes, and exports.
- **Studio:** An embeddable dashboard and report builder composing tables, charts, filters, KPI cards, and custom widgets.
- **Foundations:** Independently usable data-processing, layout, and transport packages supporting the product family.

Keep the foundation packages free of runtime dependencies and implement runtime features with native browser APIs. Each product needs its own installation guide, examples, stable public API, accessibility coverage, performance measurements, and release acceptance checks. `BACKLOG.md` distinguishes existing capabilities from planned work.

## Dependency Policy

- **No third-party runtime components:** Never introduce third-party grid, drag-and-drop, charting, data table, or UI component libraries. Every runtime feature must be built from scratch using native browser APIs (DOM, Pointer Events, ResizeObserver, SVG, CSS Grid).
- **Zero runtime dependencies on foundation packages:** `@pallattu/data`, `@pallattu/layout`, `@pallattu/transport`, `@pallattu/ingest`, `@pallattu/charts`, and `@pallattu/table` must each keep `"dependencies": {}`.
- **Dev tooling:** Limited to `typescript`, `vite`, `vitest`, `@playwright/test`, React (`react`, `react-dom`, `@types/react`), Vue (`vue`), and Angular (`@angular/core`, `@angular/compiler`, `@angular/compiler-cli`, `rxjs`, `zone.js`) testing/build dev dependencies at the workspace root. Confirm with the maintainer before adding any new external dependency (runtime or dev).

## Monorepo Architecture & Package Boundaries

The repository uses native **npm workspaces** (`packages/*`) with strict one-way dependencies so consumers can adopt any package standalone or use the full dashboard builder:

```text
packages/
├── data/      # @pallattu/data: schema inference, filtering, grouping, aggregations, sorting, pivoting, computed fields, CSV, async adapter
├── layout/    # @pallattu/layout: grid math (collision, compaction, responsive breakpoints) & Pointer Events drag/resize
├── transport/ # @pallattu/transport: composable fetch middleware, SSE/NDJSON streaming, and remote data transport helpers
├── ingest/    # @pallattu/ingest: client-side streaming CSV/TSV/XLSX ingestion, schema mapping, validation, and chunked upload
├── charts/    # @pallattu/charts: native SVG charts (33 chart families) & KPI cards
├── table/     # @pallattu/table: virtualized data table, editing, grouping, tree/detail rows, remote row model, CSV export
├── deck/      # @pallattu/deck: dashboard controller, store, save coordinator, config schema, widget adapters, builder UI, Web Component
├── react/     # @pallattu/react: optional thin React wrappers (peerDependency: react >= 18)
├── vue/       # @pallattu/vue: optional thin Vue 3 wrappers (peerDependency: vue >= 3.3)
└── angular/   # @pallattu/angular: optional thin standalone Angular wrappers (peerDependency: @angular/core >= 17)
```

- **Strict isolation rule:** `data`, `layout`, `transport`, `ingest`, `charts`, and `table` must never import from `@pallattu/deck`, and `transport` and `ingest` must remain free of imports from all sibling `@pallattu/*` packages.
- **Independent adoption:** Standalone tables and charts must not require studio CSS, initialization, services, or a full-suite bundle. Compose cross-product behavior in `deck` or an explicit integration layer. Coordinate compatible data/event contracts without adding runtime imports between foundation packages; any proposed dependency or new shared package requires an architectural review.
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

- **Sync Before Starting:** Before starting any local work, pull the latest changes from `main` (for example `git pull origin main`) so all edits begin from the current upstream state. If uncommitted local changes are present, inspect them before pulling.
- **Testing:** Add meaningful automated coverage for new behavior and bug fixes. Use Vitest (`npm test`) for pure logic and Playwright (`npm run test:e2e`, `tests/e2e/`) for DOM/component behavior, pointer interactions, layout, focus, and resizing. The browser suite runs in CI and includes isolated packed-package consumers. Reuse the existing infrastructure; new dependencies still require the approval described above. Record manual verification and any remaining coverage gaps. Documentation-only edits do not need new tests.
- **Modularity:** Keep source files focused and cohesive by responsibility, and ensure behavior coverage is in place before broad refactors.
- **Lifecycle:** Updates, destroy, and Web Component reconnection must have explicit state semantics. Release event listeners, observers, and pending work on teardown; verify repeated mount/update/destroy cycles and preserve dashboard edits across temporary element disconnection.
- **Async & Edge Cases:** Any async data or I/O path must handle loading, empty, and error states cleanly, and guard against stale or out-of-order responses when filters, configs, or sources change. Pending work must not update destroyed widgets. Keep the existing synchronous in-memory API usable when adding async support.
- **Package Integration:** Verify public exports, declarations, CSS, and cross-package dependencies from packed packages in a consumer outside workspace source aliases before release. Keep foundation packages free of runtime dependencies.
- **Product Contracts:** Treat public options, events, state formats, extension hooks, and lifecycle behavior as compatibility commitments. Document breaking changes and migration paths. Add framework integrations as optional adapters without making the core depend on a framework.
- **Host Integration:** The host application owns authentication, authorization, credentials, data fetching, and durable storage. Studio capability flags control UI behavior; they are not a security boundary. Keep data transmission and optional remote services explicit, and keep credentials out of serialized configs and shareable URLs.
- **Performance Claims:** Measure bundle size, initialization, interaction latency, rendering, and memory on documented workloads and devices. Treat targets as targets until verified; a large demo dataset alone does not establish production capacity.
- **Documentation & Backlog Parity:** Keep documentation in sync across every product surface whenever a new package, public API, or user-facing capability is added or changed:
  1. **Per-package README:** Update `packages/<pkg>/README.md` with installation steps, quick-start code verified against current declarations, key public exports, and host/security boundaries.
  2. **Root README & Recipes:** Update `README.md` (Packages table, measured bundle sizes, and recipe/guide links) and add a copy-pasteable TypeScript/framework recipe to `docs/recipes.md` for new integration workflows.
  3. **Unified Docs Portal (`examples/` & `index.html`):** Add or update the product's API reference module (`examples/docs-*.ts`), wire it into `DOC_PAGES`, Getting Started, Capability Matrix, and Security/SSR sections in `examples/docs-content.ts`, expose flat sidebar links (including flat `Frameworks` links for `React`, `Vue`, `Angular`, and `Web Component` on UI products with adapters, via `examples/docs-frameworks.ts`) and hero/CTA cards in `index.html`, and wire product navigation, install-pill commands, and Quick Search indexing in `examples/main.ts`.
     - **One page and menu entry per example:** Never combine multiple distinct examples, diagram types, or workflows into a single `.demo-card` behind preset or tab switcher buttons. Give each distinct example its own `.demo-card` (unique `#standalone-*` container ID), its own flat sidebar menu entry (`data-tab-jump` + `data-scroll-target`), and its own Quick Search entry in `examples/main.ts` so `example-focus-mode` displays one focused page per example.
     - **Separate API documentation pages by topic:** Keep each distinct API capability area on its own `DocPage` in `examples/docs-*.ts` with a dedicated flat sidebar entry under `Documentation` in `index.html`, rather than combining unrelated APIs onto a single reference page.
  4. **Backlog & Verification:** Update `BACKLOG.md` as items are completed or discovered, then verify docs portal changes with `npm run build:demo` and `tests/e2e/docs-portal.spec.ts` (including Quick Search navigation and 0 console errors).
- **Bug Tracking:** Use one GitHub issue per distinct bug, with severity, affected product, reproduction steps, expected/actual behavior, affected code, and regression-test acceptance criteria. Keep `BACKLOG.md` as the roadmap with short links to open issues. Link fixes and tests from the closing PR; retain completed milestones with follow-up issue links unless their acceptance criteria were never met.

## Code Hygiene & Best Practices

- **Module Cohesion:** Organize code into focused modules by responsibility rather than hitting an arbitrary line count. Avoid piling unrelated features into large controllers (such as `table.ts`, `deck.ts`, `chart.ts`, or `inspector.ts`), and do not split cohesive files or compress readable formatting just to satisfy a line limit.
- **Function Clarity:** Keep functions focused on a single responsibility. Prefer early returns, small named helpers, and shallow nesting over long multi-branch blocks.
- **Pure Logic vs. DOM:** Separate pure data, math, layout, and state-transition logic (zero DOM dependencies, unit-tested in Vitest) from DOM/SVG rendering and controller orchestration.
- **Acyclic Internal Modules:** Avoid circular runtime imports between controllers and extracted helpers. Use `import type` for type-only references and always include `.js` extensions on relative TypeScript imports.
- **Live State in Callbacks:** Never capture mutable controller fields by value inside long-lived event listeners or async callbacks passed to extracted UI modules. Pass getter callbacks (for example `() => this.options`) so handlers always read current state.
- **Focus and Rerender Safety:** Capture and restore focus whenever DOM subtrees are rebuilt, and avoid rerendering unrelated interactive panels (such as the Studio Inspector) during layout or resize-only reflows.
- **Type Safety and Error Handling:** Respect strict TypeScript settings without resorting to `any` or unchecked casts. Avoid silent `catch` blocks; surface failures through documented callbacks, error states, or announcements.
- **Clean Diffs:** Keep edits scoped to the task. Remove dead code, unused imports, and debug `console.log` calls before finishing, and preserve public exports and `package.json` dependencies during internal refactors.

## Accessibility requirements

WCAG 2.2 Level AA is the release target for all Pallattu user interfaces, including standalone packages, Studio, the React and Web Component entry points, documentation, and demos. Apply the relevant Level A and AA criteria to each changed workflow. For custom widgets, renderers, and themes, document which labels, interactions, and contrast choices the host supplies.

- **Table.** Use native controls and expose grid roles only with the corresponding keyboard behavior. Verify that a user can identify the current row, column, value, and sort or selection state. Keep focus visible when virtualized rows move or unmount. Test editing, validation, and recovery by keyboard.
- **Charts.** Give each chart an accessible name and summary, and make the values and series available as text. Provide keyboard access to selection and exploration, including information otherwise shown on hover. Use labels, shapes, or patterns when color conveys meaning.
- **Studio and Layout.** Provide keyboard controls and a single-pointer alternative to dragging for moving and resizing widgets. Label filters and inspector controls, restore focus when panels close or rerender, and announce meaningful changes such as a failed save or a completed move.
- **Visual checks.** Verify text and control contrast in both supplied themes, visible and unobscured focus, usable pointer targets, and access to controls at increased text size and narrow widths. Where the data needs two-dimensional scrolling, check that surrounding controls still reflow.
- **Change review.** For a changed interaction, exercise the complete task by keyboard and add or update a Playwright regression for its outcome, focus, and accessible names or states. Recheck affected announcements and reading order with a screen reader when they change. Record the workflow, environment, results, and any gaps in the PR.
- **Release review.** Run the accessibility regression suite and verify critical tasks in standalone Table, standalone Charts, and Studio with a screen reader. Record the release revision, browser and assistive technology versions, task outcomes, and linked defects in the release evidence. Resolve accessibility regressions before releasing the affected workflow. Scope any public conformance claim to pages and complete workflows that have been evaluated against all applicable criteria.

## Writing Preferences

- Use natural, concise language in replies, UI copy, comments, and documentation. Avoid inflated claims and formulaic phrasing.
- Do not use em dashes. Use periods, commas, colons, or parentheses instead.
- Get the maintainer's explicit confirmation before including references, citations, or links to third-party articles in authored content.
- Keep competitor company and product names, comparison links, and competitive marketing claims out of repository content, including documentation, source comments, tests, examples, generated assets, and commit messages. Describe requirements in Pallattu's own terms. External comparisons belong only in private discussion when requested.

## Commands

```bash
npm run dev        # Start the Vite interactive playground
npm run build      # Build all 8 packages in dependency order
npm run build:demo # Build the static playground bundle into dist-demo/
npm run typecheck       # Type-check all 8 packages
npm test                # Run Vitest unit tests across packages/*/tests
npm run verify:packages # Pack tarballs and verify isolated table, charts, and studio consumers
npm run test:e2e        # Run Playwright browser workflow regression tests
```

## Verification Before Committing

1. Run `npm run build && npm run typecheck && npm test` and confirm zero errors or warnings.
2. Whenever UI, chart, table, layout, or playground code changes, run a **visual validation** against `npm run dev` in a browser (checking 0 console errors, SVG label bounds, table alignment, cross-filtering, edit mode, and light/dark mode contrast) before committing and pushing.
3. Update `BACKLOG.md` and relevant `README.md` files if the change completes a tracked item or alters public behavior.
4. Keep commit messages, docs, and comments concise and plain.

For documentation-only changes, check the diff and verify referenced commands and paths; the build and browser checks above apply when executable code, dependencies, build configuration, or UI behavior changes. Report which checks ran and any checks that remain outstanding.
