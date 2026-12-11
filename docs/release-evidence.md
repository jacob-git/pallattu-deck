# Pallattu Release Evidence & Benchmark Report

Generated at: `2026-12-11T17:13:50.974Z`
Git revision: `24b3c10`
Runtime: Node `v22.23.2` on `darwin-arm64`

Repeat this verification locally with `npm run verify:bench` (or regenerate this report with `node scripts/verify-bench.mjs --write`). Include `PW_CROSS_BROWSER=1` when Firefox and WebKit Playwright binaries are installed.

## 1. Foundation Policy & Bundle Measurements

- All 8 foundation packages (`@pallattu/data`, `@pallattu/layout`, `@pallattu/transport`, `@pallattu/ingest`, `@pallattu/export`, `@pallattu/schedule`, `@pallattu/charts`, `@pallattu/table`) verified with `"dependencies": {}` (zero external runtime dependencies).
- Demo production build (`dist-demo`): max JS chunk `pallattu-deck-D0J3kq49.js` at `289.38 kB` raw (`73.15 kB` gzip), under the 500 kB Vite warning limit.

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
| `@pallattu/schedule` | 25.57 kB | 7.54 kB |
| `@pallattu/charts` | 336.32 kB | 90.29 kB |
| `@pallattu/charts/canvas` | 16.04 kB | 5.25 kB |
| `@pallattu/charts/geo-presets` | 12.58 kB | 4.21 kB |
| `@pallattu/table` | 364.75 kB | 90.25 kB |
| `@pallattu/table/xlsx` | 20.22 kB | 6.10 kB |
| `@pallattu/deck` | 379.29 kB | 85.30 kB |
| `@pallattu/deck/style.css` | 25.19 kB | 4.58 kB |
| `@pallattu/react` | 0.37 kB | 0.18 kB |
| `@pallattu/vue` | 0.37 kB | 0.18 kB |
| `@pallattu/angular` | 0.24 kB | 0.14 kB |
| `@pallattu/svelte` | 0.41 kB | 0.19 kB |

## 2. Browser Performance Benchmarks (Chromium 159.0.8154.6, 3 Measured Trials)

| Workload | Metric | Median | P95 | Result |
| --- | --- | ---: | ---: | --- |
| 100K-Point Canvas Scatter (`@pallattu/charts`) | Initial render | 83.2 ms | 100 ms | 1 canvas layer, 22 SVG axis nodes |
| 100K-Point Canvas Scatter (`@pallattu/charts`) | Pointer hit-test hover | 33.4 ms | 33.5 ms | 0 console errors |
| 100K-Point Canvas Scatter (`@pallattu/charts`) | Zoom rerender | 33.3 ms | 33.3 ms | Frame budget passed |
| 100K-Row x 8-Col Grid (`@pallattu/table`) | Initial mount | 33.4 ms | 33.4 ms | Max 29 rendered DOM rows |
| 100K-Row x 8-Col Grid (`@pallattu/table`) | 10 full-height scroll jumps | 33.3 ms | 33.4 ms | Virtualized window bounded |
| 100K-Row x 8-Col Grid (`@pallattu/table`) | Numeric descending sort | 66 ms | 66.7 ms | Passed |
| 100K-Row x 8-Col Grid (`@pallattu/table`) | Search filter | 34 ms | 34.3 ms | Passed |
| 120-Column x 2K-Row Virtual Grid | Initial mount | 33 ms | 33.2 ms | Max 16 DOM header cells |
| 120-Column x 2K-Row Virtual Grid | 5 horizontal scroll jumps | 33.3 ms | 33.4 ms | Column virtualization active |
| 6-Widget Studio Deck (2K rows) | Initial mount | 32.5 ms | 33.1 ms | 0 leaked roots over 4 remounts |
| 6-Widget Studio Deck (2K rows) | Cross-filter propagation | 33.6 ms | 34 ms | Passed |

## 3. Accessibility & Theme Contrast Verification Matrix

Checks ARIA grid roles/counts/keyboard sort and selection (`@pallattu/table`), `svg[role="img"]` title/desc and keyboard mark selection (`@pallattu/charts`), and region semantics, edit-mode keyboard Escape focus restoration, and light/dark WCAG AA contrast ratios >= 4.5:1 (`@pallattu/deck`).

| Browser | Status | Table ARIA & Keys | Charts ARIA & Keys | Studio Focus & Escape | Contrast (Light / Dark) | Console Errors |
| --- | --- | --- | --- | --- | --- | ---: |
| Chromium (159.0.8154.6) | Passed | Passed (grid/sort/select) | Passed (img/title/Enter) | Passed (Escape focus) | 17.9:1 / 14.0:1 | 0 |
