# Pallattu Release Evidence & Benchmark Report

Generated at: `2026-12-12T01:01:22.768Z`
Git revision: `60b8701`
Runtime: Node `v22.23.2` on `darwin-arm64`

Repeat this verification locally with `npm run verify:bench` (or regenerate this report with `node scripts/verify-bench.mjs --write`). Include `PW_CROSS_BROWSER=1` when Firefox and WebKit Playwright binaries are installed.

## 1. Foundation Policy & Bundle Measurements

- All 12 foundation packages (`@pallattu/data`, `@pallattu/layout`, `@pallattu/transport`, `@pallattu/ingest`, `@pallattu/export`, `@pallattu/schedule`, `@pallattu/flow`, `@pallattu/query`, `@pallattu/diff`, `@pallattu/forms`, `@pallattu/charts`, `@pallattu/table`) verified with `"dependencies": {}` (zero external runtime dependencies).
- Demo production build (`dist-demo`): max JS chunk `pallattu-table-BBwlt-YO.js` at `314.78 kB` raw (`87.79 kB` gzip), under the 500 kB Vite warning limit.

| Artifact | Raw Size | Gzip Size |
| --- | ---: | ---: |
| `@pallattu/data` | 45.00 kB | 11.90 kB |
| `@pallattu/layout` | 9.15 kB | 2.85 kB |
| `@pallattu/transport` | 34.85 kB | 9.53 kB |
| `@pallattu/ingest` | 81.37 kB | 21.76 kB |
| `@pallattu/export (root)` | 27.99 kB | 7.67 kB |
| `@pallattu/export/pdf` | 69.11 kB | 20.39 kB |
| `@pallattu/export/pptx` | 99.19 kB | 25.21 kB |
| `@pallattu/export (shared zip chunk)` | 38.74 kB | 11.68 kB |
| `@pallattu/schedule` | 68.07 kB | 17.82 kB |
| `@pallattu/flow` | 80.03 kB | 21.05 kB |
| `@pallattu/query` | 66.75 kB | 16.35 kB |
| `@pallattu/diff` | 49.67 kB | 12.28 kB |
| `@pallattu/forms` | 48.45 kB | 12.12 kB |
| `@pallattu/charts (root + chunks)` | 442.56 kB | 140.44 kB |
| `@pallattu/charts/core (+ chunks)` | 84.61 kB | 24.18 kB |
| `@pallattu/charts/pie (+ chunks)` | 84.12 kB | 24.09 kB |
| `@pallattu/charts/kpi (+ chunks)` | 82.86 kB | 23.54 kB |
| `@pallattu/charts/cartesian (+ chunks)` | 154.88 kB | 45.01 kB |
| `@pallattu/charts/horizontal-bar (+ chunks)` | 93.89 kB | 26.89 kB |
| `@pallattu/charts/scatter (+ chunks)` | 97.57 kB | 28.64 kB |
| `@pallattu/charts/analytical (+ chunks)` | 103.63 kB | 29.37 kB |
| `@pallattu/charts/funnel (+ chunks)` | 95.00 kB | 27.81 kB |
| `@pallattu/charts/treemap (+ chunks)` | 104.06 kB | 30.94 kB |
| `@pallattu/charts/bullet (+ chunks)` | 102.76 kB | 29.67 kB |
| `@pallattu/charts/gantt (+ chunks)` | 97.83 kB | 28.56 kB |
| `@pallattu/charts/sankey (+ chunks)` | 93.51 kB | 26.87 kB |
| `@pallattu/charts/geo (+ chunks)` | 114.93 kB | 34.11 kB |
| `@pallattu/charts/gauge (+ chunks)` | 92.14 kB | 26.71 kB |
| `@pallattu/charts/radar (+ chunks)` | 94.57 kB | 27.60 kB |
| `@pallattu/charts/dumbbell (+ chunks)` | 91.32 kB | 26.02 kB |
| `@pallattu/charts/calendar (+ chunks)` | 101.05 kB | 30.01 kB |
| `@pallattu/charts/candlestick (+ chunks)` | 90.54 kB | 25.99 kB |
| `@pallattu/charts/sunburst (+ chunks)` | 102.40 kB | 30.60 kB |
| `@pallattu/charts/facets (+ chunks)` | 84.53 kB | 25.03 kB |
| `@pallattu/charts/canvas (+ chunks)` | 68.59 kB | 21.02 kB |
| `@pallattu/charts/geo-presets (+ chunks)` | 12.58 kB | 4.21 kB |
| `@pallattu/table` | 413.81 kB | 102.29 kB |
| `@pallattu/table/xlsx` | 20.57 kB | 6.19 kB |
| `@pallattu/deck` | 403.87 kB | 89.22 kB |
| `@pallattu/deck/style.css` | 25.19 kB | 4.58 kB |
| `@pallattu/react` | 0.77 kB | 0.27 kB |
| `@pallattu/vue` | 0.77 kB | 0.27 kB |
| `@pallattu/angular` | 0.50 kB | 0.19 kB |
| `@pallattu/svelte` | 0.77 kB | 0.28 kB |

## 2. Browser Performance Benchmarks (Chromium 159.0.8154.6, 3 Measured Trials)

| Workload | Metric | Median | P95 | Result |
| --- | --- | ---: | ---: | --- |
| 100K-Point Canvas Scatter (`@pallattu/charts`) | Initial render | 66.6 ms | 83.2 ms | 1 canvas layer, 22 SVG axis nodes |
| 100K-Point Canvas Scatter (`@pallattu/charts`) | Pointer hit-test hover | 33.3 ms | 34.4 ms | 0 console errors |
| 100K-Point Canvas Scatter (`@pallattu/charts`) | Zoom rerender | 33.3 ms | 33.4 ms | Frame budget passed |
| 100K-Row x 8-Col Grid (`@pallattu/table`) | Initial mount | 33.1 ms | 33.2 ms | Max 29 rendered DOM rows |
| 100K-Row x 8-Col Grid (`@pallattu/table`) | 10 full-height scroll jumps | 33.3 ms | 33.4 ms | Virtualized window bounded |
| 100K-Row x 8-Col Grid (`@pallattu/table`) | Numeric descending sort | 66.7 ms | 66.7 ms | Passed |
| 100K-Row x 8-Col Grid (`@pallattu/table`) | Search filter | 33.4 ms | 33.8 ms | Passed |
| 120-Column x 2K-Row Virtual Grid | Initial mount | 33.1 ms | 33.2 ms | Max 16 DOM header cells |
| 120-Column x 2K-Row Virtual Grid | 5 horizontal scroll jumps | 33.3 ms | 33.3 ms | Column virtualization active |
| 6-Widget Studio Deck (2K rows) | Initial mount | 33 ms | 33.7 ms | 0 leaked roots over 4 remounts |
| 6-Widget Studio Deck (2K rows) | Cross-filter propagation | 33.3 ms | 33.4 ms | Passed |

## 3. Accessibility & Theme Contrast Verification Matrix

Checks ARIA grid roles/counts/keyboard sort and selection (`@pallattu/table`), `svg[role="img"]` title/desc and keyboard mark selection (`@pallattu/charts`), and region semantics, edit-mode keyboard Escape focus restoration, and light/dark WCAG AA contrast ratios >= 4.5:1 (`@pallattu/deck`).

| Browser | Status | Table ARIA & Keys | Charts ARIA & Keys | Studio Focus & Escape | Contrast (Light / Dark) | Console Errors |
| --- | --- | --- | --- | --- | --- | ---: |
| Chromium (159.0.8154.6) | Passed | Passed (grid/sort/select) | Passed (img/title/Enter) | Passed (Escape focus) | 17.9:1 / 14.0:1 | 0 |
