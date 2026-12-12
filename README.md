# Pallattu Deck

Embed user-editable dashboards, a virtualized pivot and editing data grid, and 33 native SVG charts in any web app with zero third-party runtime dependencies.

**MIT License | v1.4.0 | Zero Runtime Dependencies on Foundations | Strict TypeScript | React, Vue, Angular, Svelte & Web Components**

[Live Playground & Theme Builder](https://deck.pallattu.dev) | [StackBlitz Starters](#try-in-stackblitz) | [Common Recipes](docs/recipes.md) | [Architecture & Benchmarks](https://jacobpallattu.com/article/pallattu-deck)

![Pallattu Studio interactive dashboard demo](docs/assets/studio-demo.gif)

All runtime features are built from scratch on native browser APIs (DOM, Pointer Events, ResizeObserver, SVG, CSS Grid, Custom Elements) with zero third-party runtime dependencies. Every foundation package is independently installable and usable without studio CSS or globals.

The standalone Table includes pinned records, manual row ordering, column fitting, custom sort order, nested cross-column filters, calculated columns, interactive pivot mode, typed `.xlsx` export, and host-persisted named views. See the [Table guide](packages/table/README.md#cross-column-filters-and-named-views).

## Why Pallattu?

- **Adopt one piece or the full studio:** Install `@pallattu/table`, `@pallattu/charts`, or `@pallattu/deck` independently. Foundation packages keep `"dependencies": {}` and never force a framework or studio bundle.
- **Measured bundle sizes (ESM gzip, [release evidence](docs/release-evidence.md)):** `@pallattu/data` `11.90 kB`, `@pallattu/layout` `2.85 kB`, `@pallattu/transport` `9.53 kB`, `@pallattu/ingest` `21.76 kB`, `@pallattu/export` `7.67 kB` root (`pdf` `20.39 kB`, `pptx` `25.21 kB`, shared `zip` `11.68 kB`), `@pallattu/schedule` `17.82 kB`, `@pallattu/flow` `49.29 kB` (`dsl` `2.38 kB` + `30.65 kB` shared parser, `markdown` `40.47 kB` + `30.65 kB` shared parser), `@pallattu/query` `17.38 kB`, `@pallattu/diff` `12.28 kB`, `@pallattu/forms` `12.12 kB`, `@pallattu/table` `103.88 kB` (`@pallattu/table/xlsx` `6.19 kB`), `@pallattu/charts` `140.44 kB` full 33-chart bundle with shared chunks (or `24.09 kB` for single-family `@pallattu/charts/pie` + chunks), `@pallattu/deck` `89.22 kB` (+ `4.58 kB` CSS), and thin React/Vue/Angular/Svelte entry points under `0.28 kB`.
- **Measured browser performance (`npm run verify:bench`):** 100K-point canvas scatter renders in `66.5 ms` median (`33.4 ms` pointer hover, `33.4 ms` zoom), 100K-row x 8-col Table mounts in `33.2 ms` median (bounded to `29` DOM rows, `33.3 ms` across 10 scroll jumps, `66.7 ms` numeric sort, `32.9 ms` search filter), 120-column x 2K-row grid mounts in `33.4 ms` (`16` rendered headers), and 6-widget Studio decks propagate cross-filters in `33.2 ms` with `0` leaked roots across remounts. See [docs/release-evidence.md](docs/release-evidence.md).
- **Host-owned data and strict CSP safety:** Runs 100% client-side with zero telemetry or `eval`/`new Function()`. JSON config serialization validates schema and separates layout from tenant data and credentials.
- **Keyboard and accessibility baseline:** Verified ARIA grid semantics, keyboard focus restoration, accessible SVG summaries, and light/dark theme contrast across Chromium, Firefox, and WebKit.

## Packages

| Package | Purpose | Runtime Dependencies |
| --- | --- | --- |
| `@pallattu/table` | Standalone virtualized interactive data table (row/column virtualization, pointer drag cell range & smart series fill, single/multi/`isRowSelectable`/group-cascading row selection, proportional `flex` & locked columns, multi-tier collapsible header groups, Set & operator filter popovers with async remote distinct values, header menus, cell/batch/full-row editing & CRUD, pivot mode, drag-to-group panel, dockable side bar, status bar, inline sparklines, streaming transactions & flash, imperative scroll/group APIs, remote row model, CSV/XLSX/Print export) | None (`{}`) |
| `@pallattu/charts` | Standalone native SVG charts (33 chart families with both full bundle and modular per-family subpath imports like `@pallattu/charts/pie`, `@pallattu/charts/cartesian`, `@pallattu/charts/core`: zoom/pan, range navigator, downsampling, annotations, SVG/PNG export) | None (`{}`) |
| `@pallattu/deck` | Embeddable dashboard studio composing tables, charts, multi-page reports, templates, semantic joins, scoped cross-filters, custom themes, diagnostics, comments, NL authoring adapter, async sources, and `<pallattu-deck>` Web Component | `@pallattu/*` workspace packages only |
| `@pallattu/react` | Optional thin React wrappers (`PallattuTableView`, `PallattuChartView`, `PallattuIngestView`, `PallattuScheduleView`, `PallattuFlowView`, `PallattuQueryView`, `PallattuDiffView`, `PallattuFormView`, `PallattuDeckView`) with forwarded instance refs, Strict Mode cleanup, and SSR support | `@pallattu/*` + `react >= 18` peer |
| `@pallattu/vue` | Optional thin Vue 3 wrappers (`PallattuTableView`, `PallattuChartView`, `PallattuIngestView`, `PallattuScheduleView`, `PallattuFlowView`, `PallattuQueryView`, `PallattuDiffView`, `PallattuFormView`, `PallattuDeckView`) with independent subpath imports, instance access, and SSR support | `@pallattu/*` + `vue >= 3.3` peer |
| `@pallattu/angular` | Optional thin standalone Angular wrappers (`PallattuTableComponent`, `PallattuChartComponent`, `PallattuIngestComponent`, `PallattuScheduleComponent`, `PallattuFlowComponent`, `PallattuQueryComponent`, `PallattuDiffComponent`, `PallattuFormComponent`, `PallattuDeckComponent`) with `NgZone.runOutsideAngular` isolation and independent subpath imports | `@pallattu/*` + `@angular/core >= 17` peer |
| `@pallattu/svelte` | Optional zero-dependency Svelte actions (`pallattuTable`, `pallattuChart`, `pallattuIngest`, `pallattuExport`, `pallattuSchedule`, `pallattuFlow`, `pallattuQuery`, `pallattuDiff`, `pallattuForm`, `pallattuDeck`) compatible with Svelte 4, Svelte 5, and SvelteKit SSR | `@pallattu/*` + `svelte >= 4` peer |
| `@pallattu/data` | Standalone data engine (schema inference, filtering, grouping, aggregations, sorting, pivoting, calculated expressions, relationships, measures, CSV parser, async adapter) | None (`{}`) |
| `@pallattu/layout` | Standalone responsive grid layout math (collision resolution, vertical compaction, breakpoints) and Pointer Events drag/resize controller | None (`{}`) |
| `@pallattu/transport` | Standalone composable `fetch` middleware (TTL/SWR response caching with LRU eviction, deduplication, concurrency limits, retries with `Retry-After`, timeouts), `POST` SSE and NDJSON streaming readers, and structural adapters for remote Table, async Deck, and live Charts | None (`{}`) |
| `@pallattu/ingest` | Standalone client-side CSV, TSV, and native XLSX ingestion engine (streaming parser, ZIP/OpenXML reader, column auto-mapper & presets, locale-aware validation, failed-row CSV export, chunked upload, `PallattuIngest` wizard UI, and `<pallattu-ingest>`) | None (`{}`) |
| `@pallattu/export` | Standalone isomorphic PPTX (ECMA-376, with native editable `<c:chart>` charts and `.xlsx` backing data) and PDF (ISO 32000, with vector charts and optional TrueType Unicode font subsetting) export SDK with `/pptx` and `/pdf` subpaths, print-ready HTML composer, structural `@pallattu/deck` snapshot adapter, `PallattuExport` UI, and `<pallattu-export>` Web Component | None (`{}`) |
| `@pallattu/schedule` | Standalone interactive Gantt chart and resource timeline scheduler (UTC time scales, lane packing, conflict detection, CPM critical path, dependency cascading, virtualized rows, pointer drag/resize, keyboard editing, undo/redo, `PallattuSchedule`, and `<pallattu-schedule>`) | None (`{}`) |
| `@pallattu/flow` | Standalone visual node and pipeline flow canvas (9 diagram shapes including UML class & ER entity cards, 26 native `FlowNodeIcon` badges, subtitles, edge line/marker semantics, sequence diagrams with lifelines/activations/frames/notes, swimlane process bands, org charts, git branch commit graphs, timeline roadmaps, user journey maps, C4 boundaries & elements, Cloud/K8s deployment topologies, protocol packet bit-field headers, BPMN 2.0 event rings & gateways, hardware/requirement traceability cards, 2x2 quadrant priority matrices, UML use-case views, fullscreen and minimap controls, group-aware DAG auto-layout, orthogonal/Bezier port routing, alignment guides, port snap, marquee select, undo/redo, standalone SVG export, `PallattuFlow`, `<pallattu-flow>`, optional `@pallattu/flow/dsl` across 19 diagram syntaxes, and optional `@pallattu/flow/markdown` fenced code-block renderer & `remark`/`markdown-it` plugins) | None (`{}`) |
| `@pallattu/query` | Standalone visual query and filter rule builder (typed AST validation, in-memory evaluator, parameterized SQL & REST/URL compilers, async option loading, compact rule chips, zero-import Table/Data adapters, `PallattuQuery`, and `<pallattu-query>`) | None (`{}`) |
| `@pallattu/diff` | Standalone structured diff and approval viewer (Myers text diff, nested JSON path diff, keyed tabular cell deltas, selective patch merge, side-by-side & unified modes, keyboard navigation, undo/redo, `PallattuDiff`, and `<pallattu-diff>`) | None (`{}`) |
| `@pallattu/forms` | Standalone schema-driven enterprise form and multi-step wizard toolkit (conditional visibility/disabled rules, repeatable field arrays, locale-aware numeric/currency formatting, sync/async & cross-field validation, focusable error summary, draft serialization, `PallattuForm`, and `<pallattu-form>`) | None (`{}`) |

For Java 17+ / Spring Boot backends, see the zero-dependency companion [`pallattu-export-java` (`v0.1.0`)](https://github.com/jacob-git/pallattu-export-java) ([Javadocs](https://jacob-git.github.io/pallattu-export-java/)) sharing the `ExportDocument` v1 schema.

## Try in StackBlitz

Open a runnable starter directly in the browser without cloning the repo:

- [Vanilla TypeScript Studio (`@pallattu/deck`, `@pallattu/export`, `@pallattu/transport`)](https://stackblitz.com/github/jacob-git/pallattu-deck/tree/main/starters/vanilla-ts)
- [React Table + Charts + Ingest + Export (`@pallattu/react`)](https://stackblitz.com/github/jacob-git/pallattu-deck/tree/main/starters/react)
- [Next.js App Router + Tailwind (`@pallattu/react`, `@pallattu/ingest`, `@pallattu/export`, `@pallattu/transport`)](https://stackblitz.com/github/jacob-git/pallattu-deck/tree/main/starters/nextjs-tailwind)
- [Vue 3 Table + Charts + Ingest + Export (`@pallattu/vue`)](https://stackblitz.com/github/jacob-git/pallattu-deck/tree/main/starters/vue)
- [Angular Standalone Table + Charts + Ingest + Export (`@pallattu/angular`)](https://stackblitz.com/github/jacob-git/pallattu-deck/tree/main/starters/angular)
- [Svelte 5 Table + Charts + Ingest + Export (`@pallattu/svelte`)](https://stackblitz.com/github/jacob-git/pallattu-deck/tree/main/starters/svelte)

## Common Recipes

Copy-pasteable examples verified against `v1.4.0` TypeScript APIs in [docs/recipes.md](docs/recipes.md):

- [Editable admin table with validation, optimistic rollback, and `.xlsx` export (React)](docs/recipes.md#1-editable-admin-table-with-validation-optimistic-rollback-and-xlsx-export-react)
- [User-customizable SaaS dashboards saved as JSON to your backend](docs/recipes.md#2-user-customizable-saas-dashboards-saved-as-json-to-your-backend)
- [100K-row server-side filtered, sorted, and grouped remote table](docs/recipes.md#3-100k-row-server-side-filtered-sorted-and-grouped-remote-table)
- [Interactive pivot table with saved views and linked range chart](docs/recipes.md#4-interactive-pivot-table-with-saved-views-and-linked-range-chart)
- [Resilient remote Table, async Deck queries, and live SSE telemetry with `@pallattu/transport`](docs/recipes.md#5-resilient-remote-table-async-deck-queries-and-live-sse-telemetry-with-pallattutransport)
- [Client-side CSV/XLSX import wizard with schema validation, failed-row export, and chunked upload using `@pallattu/ingest`](docs/recipes.md#6-client-side-csvxlsx-import-wizard-with-schema-validation-failed-row-export-and-chunked-upload-using-pallattuingest)
- [Instant PPTX, PDF, and Print HTML export (plus Dashboard adapter) using `@pallattu/export`](docs/recipes.md#7-instant-pptx-pdf-and-print-html-export-using-pallattuexport)
- [Filter Popovers, Header Menus & Rich Cell Editors with Value Parsers](docs/recipes.md#10-filter-popovers-header-menus--rich-cell-editors-with-value-parsers)
- [Full-Row Edit, Inline CRUD, Workspace Panels, Sparklines & Streaming](docs/recipes.md#11-full-row-edit-inline-crud-workspace-panels-sparklines--streaming)
- [US States / ISO-2 Maps, Native Vector PDF/PPTX, Server Pivot Transport & Live Multi-View Sync](docs/recipes.md#12-us-states--iso-2-maps-native-vector-pdfpptx-server-pivot-transport--live-multi-view-sync)
- [Svelte 5 Actions with Table, Charts, Ingest, Export, and Studio (`@pallattu/svelte`)](docs/recipes.md#13-svelte-5-actions-with-table-charts-ingest-export-and-studio-pallattusvelte)
- [Interactive Gantt & Resource Timeline (`@pallattu/schedule`)](docs/recipes.md#14-interactive-gantt--resource-timeline-pallattuschedule)
- [Visual Pipeline & Node Flow Canvas (`@pallattu/flow`)](docs/recipes.md#15-visual-pipeline--node-flow-canvas-pallattuflow)
- [Visual Query Builder, Parameterized SQL & Table Sync (`@pallattu/query`)](docs/recipes.md#16-visual-query-builder-parameterized-sql--table-sync-pallattuquery)
- [Import Change Review & Structured Approval Diffs (`@pallattu/diff`)](docs/recipes.md#17-import-change-review--structured-approval-diffs-pallattudiff)
- [Multi-Step Onboarding Wizard & Draft Persistence (`@pallattu/forms`)](docs/recipes.md#18-multi-step-onboarding-wizard--draft-persistence-pallattuforms)
- [Enterprise Grid Ergonomics, Collapsible Header Groups & Async Remote Set Filters (`@pallattu/table`)](docs/recipes.md#19-enterprise-grid-ergonomics-collapsible-header-groups--async-remote-set-filters-pallattutable)
- [Single-Chart Subpath Bundle (`@pallattu/charts/pie` + `PallattuChartCore`)](docs/recipes.md#20-single-chart-subpath-bundle-pallattuchartspie--pallattuchartcore)
- [Declarative Flow DSL, Diagram Shapes & ER Schemas (`@pallattu/flow/dsl`)](docs/recipes.md#21-declarative-flow-dsl-diagram-shapes--er-schemas-pallattuflowdsl)
- [Embedding Diagrams in Markdown (`@pallattu/flow/markdown`)](docs/recipes.md#33-embedding-diagrams-in-markdown-pallattuflowmarkdown)

## React Quick Start

In an existing React 18 or newer app, install `@pallattu/react` and the product you want to embed. Each product has its own React import.

| Product | Install | Import | Working example |
| --- | --- | --- | --- |
| Table | `npm install @pallattu/table @pallattu/react` | `PallattuTableView` from `@pallattu/react/table` | [Editable orders table](packages/table/README.md#react-quick-start) |
| Charts | `npm install @pallattu/charts @pallattu/react` | `BarChartView` from `@pallattu/react/charts/cartesian` (or `PallattuChartView` from `@pallattu/react/charts`) | [Revenue chart with SVG export](packages/charts/README.md#react-quick-start) |
| Ingest | `npm install @pallattu/ingest @pallattu/react` | `PallattuIngestView` from `@pallattu/react/ingest` | [Import wizard (`PallattuIngestView`)](packages/react/README.md#ingest-only-react-app) |
| Studio | `npm install @pallattu/deck @pallattu/react` | `PallattuDeckView` from `@pallattu/react/deck` | [Dashboard with save and reopen](packages/deck/README.md#react-quick-start) |

Render the wrapper as JSX. Give Table and Charts a container height, and import `@pallattu/deck/style.css` once when using Studio. The wrappers create and clean up the product instances. See the [React adapter guide](packages/react/README.md) for props, refs, and server rendering.

## Quick Start: Studio (`@pallattu/deck`)

```bash
npm install @pallattu/deck
```

Add `<div id="app"></div>` to the page before mounting Studio.

```ts
import {
  PallattuDeck,
  createDefaultConfig,
  parseDeckConfig,
  serializeDeckConfig,
} from '@pallattu/deck';
import '@pallattu/deck/style.css';

const deck = new PallattuDeck({
  config: createDefaultConfig({
    id: 'operations-overview',
    title: 'Operations Overview',
    widgets: [
      {
        id: 'kpi-revenue',
        type: 'kpi',
        title: 'Total Revenue',
        position: { x: 0, y: 0, w: 4, h: 2 },
        query: {
          datasetId: 'sales',
          aggregations: [{ field: 'revenue', op: 'sum', as: 'totalRevenue' }],
        },
        options: { yField: 'totalRevenue', valueFormat: 'currency' },
      },
      {
        id: 'chart-region',
        type: 'chart',
        title: 'Revenue by Region',
        position: { x: 4, y: 0, w: 8, h: 4 },
        query: {
          datasetId: 'sales',
          groupBy: ['region'],
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
        },
        options: { chartType: 'bar', xField: 'region', yField: 'revenue', valueFormat: 'currency' },
      },
    ],
  }),
  datasets: [
    {
      id: 'sales',
      rows: [
        { region: 'North', revenue: 42000 },
        { region: 'South', revenue: 28500 },
      ],
    },
  ],
  onSave: async (config) => {
    const json = serializeDeckConfig(config);
    localStorage.setItem('my-dashboard', json);
  },
});

deck.mount('#app');

// Live dataset update
deck.updateDatasetRows('sales', [
  { region: 'North', revenue: 58000 },
  { region: 'South', revenue: 31000 },
]);

// Restore persisted config
const saved = localStorage.getItem('my-dashboard');
if (saved) {
  deck.loadConfig(parseDeckConfig(saved));
}
```

Call `deck.destroy()` when removing the dashboard from the page.

## Standalone Usage

### Table Only (`@pallattu/table`)

![Standalone Pallattu Table preview](docs/assets/table-preview.png)

```bash
npm install @pallattu/table
```

Add `<div id="table" style="height: 320px"></div>` to the page.

```ts
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.querySelector('#table')!, {
  rows: [
    { id: 'ORD-101', region: 'North', revenue: 42000 },
    { id: 'ORD-102', region: 'South', revenue: 28500 },
  ],
  searchable: true,
  columnFilters: true,
  selectable: true,
  columns: [
    { key: 'id', label: 'Order ID', width: 110, pinned: 'left' },
    { key: 'region', label: 'Region', width: 110 },
    { key: 'revenue', label: 'Revenue', width: 130, align: 'right', valueFormat: 'currency', dataBar: true },
  ],
});
```

Call `table.destroy()` when removing the table from the page.

### Charts Only (`@pallattu/charts`)

![Standalone Pallattu Charts preview](docs/assets/charts-preview.png)

```bash
npm install @pallattu/charts
```

Add `<div id="chart" style="height: 320px"></div>` to the page.

```ts
// Import a single chart family from @pallattu/charts/<family>, or PallattuChart from '@pallattu/charts' for all 33 families.
import { createBarChart } from '@pallattu/charts/cartesian';

const chart = createBarChart(document.querySelector('#chart')!, {
  xField: 'region',
  yField: 'revenue',
  valueFormat: 'currency',
  data: [
    { region: 'North', revenue: 42000 },
    { region: 'South', revenue: 28500 },
  ],
  onSelect: (event) => {
    console.log('Selected:', event.field, event.value);
  },
});
```

Call `chart.destroy()` when removing the chart from the page. See [`packages/charts/README.md`](packages/charts/README.md#modular-per-chart-imports-tree-shaking) for all 22 modular subpaths (core, 18 chart families, facets, canvas, and geo presets).

### Web Component (`<pallattu-deck>`)

```ts
import { createDefaultConfig, registerPallattuDeckElement } from '@pallattu/deck';
import '@pallattu/deck/style.css';

registerPallattuDeckElement();

const el = document.createElement('pallattu-deck');
el.setAttribute('mode', 'view');
el.datasets = [{ id: 'sales', rows: [{ region: 'North', revenue: 42000 }] }];
el.config = createDefaultConfig({ title: 'Embedded View' });
document.body.appendChild(el);
```

## Supported Browsers

Modern evergreen browsers supporting ES2022, CSS Grid, CSS Custom Properties, Pointer Events, ResizeObserver, SVG, and Custom Elements (Chromium, Firefox, and Safari).

## Custom Theming & Density

All packages share the same `--pd-*` CSS custom properties (`--pd-font-family`, `--pd-bg`, `--pd-surface`, `--pd-surface-subtle`, `--pd-border`, `--pd-text`, `--pd-text-muted`, `--pd-accent`, `--pd-accent-hover`, `--pd-accent-text`, `--pd-radius`, `--pd-shadow`, and `--pd-chart-1` through `--pd-chart-8`), and also support programmatic theme tokens and density presets (`'compact' | 'comfortable' | 'spacious'`):

```ts
import { PallattuDeck, registerTheme } from '@pallattu/deck';

registerTheme({
  name: 'acme-brand',
  base: 'light',
  density: 'compact',
  tokens: {
    fontFamily: 'Inter, system-ui, sans-serif',
    accent: '#059669',
    radius: '10px',
    chartColors: ['#059669', '#0d9488', '#0284c7', '#d97706'],
  },
});

const deck = new PallattuDeck({ theme: 'acme-brand' }).mount('#app');
// Or override inline tokens at runtime:
deck.setThemeTokens({ accent: '#c2410c' });
deck.setDensity('spacious');
```

Standalone `@pallattu/table` accepts `theme` (`TableThemeTokens`) and `density`, and standalone `@pallattu/charts` accepts `theme` (`ChartThemeOverrides`, including `colors`) and inherits `--pd-chart-1..8` from its host container.

## Development & Verification

```bash
npm install
npm run dev             # Start the local Vite interactive playground
npm run build           # Build ESM/UMD bundles and .d.ts declarations in dependency order
npm run build:demo      # Build static demo bundle into dist-demo/
npm run typecheck       # Run strict TypeScript checks across all packages
npm test                # Run Vitest unit tests across packages/*/tests
npm run verify:packages # Pack tarballs and verify isolated standalone and framework consumers
npm run verify:starters # Verify standalone starter manifests and strict TypeScript checks
npm run verify:bench    # Run Playwright latency benchmarks, bundle audit, and WCAG checks
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for development workflow and [BACKLOG.md](BACKLOG.md) for the roadmap.

## License

Pallattu Deck is licensed under the [MIT License](LICENSE). See [CITATION.cff](CITATION.cff) if you would like to cite this project.
