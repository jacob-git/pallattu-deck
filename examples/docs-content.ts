import { CHARTS_API_PAGES } from './docs-charts-api.js';
import { EXPORT_API_PAGES } from './docs-export-api.js';
import { EXPORT_JAVA_API_PAGES } from './docs-export-java-api.js';
import { FLOW_API_PAGES } from './docs-flow-api.js';
import { DIFF_API_PAGES } from './docs-diff-api.js';
import { FORMS_API_PAGES } from './docs-forms-api.js';
import { QUERY_API_PAGES } from './docs-query-api.js';
import { FRAMEWORK_DOC_PAGES } from './docs-frameworks.js';
import { INGEST_API_PAGES } from './docs-ingest-api.js';
import { SCHEDULE_API_PAGES } from './docs-schedule-api.js';
import { STUDIO_API_PAGES } from './docs-studio-api.js';
import { TABLE_API_PAGES } from './docs-table-api.js';
import { TRANSPORT_API_PAGES } from './docs-transport-api.js';
import type { DocPage } from './docs-types.js';

export type { DocApiRow, DocCodeTab, DocPage, DocSection } from './docs-types.js';

export const DOC_PAGES: DocPage[] = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    category: 'Documentation',
    summary:
      'Adopt @pallattu/table, @pallattu/charts, or @pallattu/deck independently with zero runtime dependencies, plus optional thin React subpath wrappers.',
    keywords: ['install', 'npm', 'setup', 'quickstart', 'web component', 'esm', 'standalone', 'react'],
    sections: [
      {
        id: 'install',
        heading: 'Install Only What You Need',
        paragraphs: [
          'Pallattu is organized into focused packages with strict one-way dependencies. Foundation packages (@pallattu/data, @pallattu/layout, @pallattu/transport, @pallattu/ingest, @pallattu/charts, @pallattu/table) and the framework wrapper packages each keep zero runtime dependencies and never force you to install unused products.',
        ],
        code: {
          label: 'Shell',
          language: 'bash',
          content: `# Standalone Data Grid (zero dependencies)
npm install @pallattu/table

# Standalone Charts & KPI Cards (zero dependencies)
npm install @pallattu/charts

# Standalone Fetch Middleware & SSE/NDJSON Streaming (zero dependencies)
npm install @pallattu/transport

# Standalone Client-Side CSV/TSV/XLSX Ingestion & Wizard UI (zero dependencies)
npm install @pallattu/ingest

# Standalone Gantt Chart & Resource Timeline Scheduler (zero dependencies)
npm install @pallattu/schedule

# Standalone Visual Node & Flow Canvas (zero dependencies)
npm install @pallattu/flow

# Standalone Visual Query & Rule Builder (zero dependencies)
npm install @pallattu/query

# Standalone Structured Diff & Approval Viewer (zero dependencies)
npm install @pallattu/diff

# Standalone Enterprise Forms & Multi-Step Wizard (zero dependencies)
npm install @pallattu/forms

# Standalone Isomorphic PPTX & PDF Export SDK (zero dependencies)
npm install @pallattu/export

# Full Embeddable Dashboard Studio (includes table, charts, data, layout)
npm install @pallattu/deck

# Optional thin React wrappers (use @pallattu/react/table, /charts, or /deck)
npm install @pallattu/react`,
        },
      },
      {
        id: 'standalone-table',
        heading: 'Quick Start: Standalone Table',
        paragraphs: [
          'Mount a virtualized, searchable, editable data table into any container element. No studio CSS or framework wrapper is required.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('grid')!, {
  rows: [
    { id: '1', account: 'Northwind', region: 'NA', arr: 142000, status: 'Active' },
    { id: '2', account: 'Contoso', region: 'EMEA', arr: 98500, status: 'Trial' },
  ],
  searchable: true,
  columnFilters: true,
  editable: true,
  pinnedTotals: true,
  density: 'comfortable',
});`,
        },
      },
      {
        id: 'standalone-charts',
        heading: 'Quick Start: Standalone Charts',
        paragraphs: [
          'Render native SVG charts with interactive tooltips, zoom/pan, downsampling, and self-contained SVG/PNG export. Import only a single family via @pallattu/charts/<family> or load all 33 families from @pallattu/charts.',
        ],
        codeTabs: [
          {
            label: 'Recommended: Single Chart (~24.1 kB gz)',
            language: 'ts',
            content: `import { createDonutChart } from '@pallattu/charts/pie';

const chart = createDonutChart(document.getElementById('chart')!, {
  xField: 'segment',
  yField: 'revenue',
  valueFormat: 'currency',
  data: [
    { segment: 'Enterprise', revenue: 420000 },
    { segment: 'Mid-Market', revenue: 260000 },
    { segment: 'Self-Serve', revenue: 145000 },
  ],
});`,
          },
          {
            label: 'All 33 Charts (@pallattu/charts)',
            language: 'ts',
            content: `import { PallattuChart } from '@pallattu/charts';

const chart = new PallattuChart(document.getElementById('chart')!, {
  type: 'bar',
  xField: 'quarter',
  yField: 'revenue',
  valueFormat: 'currency',
  interactiveZoom: true,
  data: [
    { quarter: 'Q1', revenue: 310000 },
    { quarter: 'Q2', revenue: 407000 },
    { quarter: 'Q3', revenue: 474000 },
    { quarter: 'Q4', revenue: 571000 },
  ],
});`,
          },
        ],
      },
      {
        id: 'web-component',
        heading: 'Web Component & Framework Integration (React, Vue, Svelte)',
        paragraphs: [
          'Embed the full studio in any framework via the typed <pallattu-deck> custom element (including declarative <script type="application/json"> config slots) or mount PallattuTable / PallattuChart / PallattuDeck inside a standard ref/effect hook.',
        ],
        code: {
          label: 'HTML / React / Vue / Svelte',
          language: 'html',
          content: `<!-- Declarative HTML with JSON config slot -->
<pallattu-deck mode="view" theme="light" density="comfortable">
  <script type="application/json">
    { "version": 1, "id": "d1", "title": "Revenue", "layout": { "columns": 12, "rowHeight": 72, "gap": 12 }, "widgets": [], "filters": [] }
  </script>
</pallattu-deck>

// React / Vue / Svelte thin wrapper pattern (zero extra deps):
// useEffect(() => {
//   const table = new PallattuTable(ref.current!, { rows, columns });
//   return () => table.destroy();
// }, [rows, columns]);`,
        },
      },
    ],
  },
  ...TABLE_API_PAGES,
  ...CHARTS_API_PAGES,
  ...STUDIO_API_PAGES,
  ...TRANSPORT_API_PAGES,
  ...INGEST_API_PAGES,
  ...SCHEDULE_API_PAGES,
  ...FLOW_API_PAGES,
  ...QUERY_API_PAGES,
  ...DIFF_API_PAGES,
  ...FORMS_API_PAGES,
  ...EXPORT_API_PAGES,
  ...EXPORT_JAVA_API_PAGES,
  ...FRAMEWORK_DOC_PAGES,
  {
    id: 'theming-api',
    title: 'Theming & Brand Builder',
    category: 'Customization',
    summary:
      'Customize brand colors, typography, radius, density, and chart palettes via CSS custom properties or the TypeScript theme API.',
    keywords: [
      'theme',
      'brand',
      'white-label',
      'css',
      'tokens',
      'registerTheme',
      'chartColors',
      'density',
      'dark mode',
      'high contrast',
    ],
    sections: [
      {
        id: 'theme-builder',
        heading: 'Interactive Theme Builder',
        paragraphs: [
          'Adjust brand tokens below to preview live updates across a real @pallattu/charts instance and @pallattu/table grid, then copy the generated TypeScript or CSS.',
        ],
        mountThemeBuilder: true,
      },
      {
        id: 'theme-tokens-table',
        heading: 'Shared CSS Custom Properties',
        table: {
          headers: ['Token', 'JS Key', 'Purpose'],
          rows: [
            ['--pd-font-family', 'fontFamily', 'Primary UI and SVG chart font stack'],
            ['--pd-bg', 'bg', 'Outer canvas / workspace background'],
            ['--pd-surface', 'surface', 'Card, table, and chart surface background'],
            ['--pd-surface-subtle', 'surfaceSubtle', 'Table headers, subtle pills, and hover states'],
            ['--pd-border', 'border', 'Borders, gridlines, and dividers'],
            ['--pd-text / --pd-text-muted', 'text / textMuted', 'Primary and secondary typography colors'],
            ['--pd-accent / --pd-accent-hover', 'accent / accentHover', 'Brand primary buttons, focus rings, active states'],
            ['--pd-radius', 'radius', 'Border radius for cards, controls, and inputs'],
            ['--pd-chart-1 .. --pd-chart-8', 'chartColors / colors', 'Ordered series color palette inherited by all SVG charts'],
          ],
        },
      },
    ],
  },
  {
    id: 'matrix',
    title: 'Capability & Performance Matrix',
    category: 'Reference',
    summary:
      'Transparent status of implemented capabilities across Table, Charts, Studio, and Foundations alongside measured bundle sizes and latency baselines.',
    keywords: ['matrix', 'capabilities', 'performance', 'benchmarks', 'bundle size', 'roadmap', 'status'],
    sections: [
      {
        id: 'bundle-baseline',
        heading: 'Measured Bundle Sizes (Zero-Dependency Foundations)',
        table: {
          headers: ['Package', 'Runtime Deps', 'ESM (gzip)', 'UMD (gzip)', 'CSS (gzip)'],
          rows: [
            ['@pallattu/data', '0', '6.8 kB', '6.1 kB', 'none'],
            ['@pallattu/layout', '0', '2.9 kB', '2.7 kB', 'none'],
            ['@pallattu/transport', '0', '9.1 kB', '8.0 kB', 'none'],
            ['@pallattu/ingest', '0', '22.3 kB', '20.3 kB', 'none'],
            ['@pallattu/schedule', '0', '16.3 kB', '14.9 kB', 'none'],
            ['@pallattu/flow', '0', '19.2 kB', '17.4 kB', 'none'],
            ['@pallattu/query', '0', '15.8 kB', '14.5 kB', 'none'],
            ['@pallattu/diff', '0', '10.1 kB', '9.4 kB', 'none'],
            ['@pallattu/forms', '0', '10.2 kB', '9.5 kB', 'none'],
            ['@pallattu/export/pdf', '0', '11.1 kB (+5.9 kB shared)', '10.1 kB CJS', 'none'],
            ['@pallattu/export/pptx', '0', '10.5 kB (+5.9 kB shared)', '9.5 kB CJS', 'none'],
            ['@pallattu/charts', '0', '111.4 kB (full) / 24.0 kB (/pie subpath)', '95.1 kB', 'none'],
            ['@pallattu/table', '0', '23.7 kB', '21.4 kB', 'none'],
            ['@pallattu/deck', '4 internal @pallattu/*', '33.0 kB', '29.5 kB', '2.6 kB'],
            ['@pallattu/react', '0 (optional peers)', '0.42-0.70 kB / subpath', '0.42-0.65 kB / subpath', 'none'],
          ],
        },
      },
      {
        id: 'perf-baseline',
        heading: 'Measured Browser Performance Baselines (Playwright CI)',
        table: {
          headers: ['Workload', 'Measured Result', 'Notes'],
          rows: [
            ['50,000 rows x 6 cols Table init', '~140 ms', 'Bounded to ~28 rendered DOM rows'],
            ['50,000 rows sort / filter', '60-115 ms / 25-40 ms', 'In-memory client row model'],
            ['120-column wide Table init', '4-5 ms', 'Horizontal column virtualization (~11-13 rendered headers)'],
            ['10,000-point dense line chart', '2-3 ms', 'Extrema-preserving downsampling to 500 pts (22 SVG nodes)'],
            ['Incremental telemetry (300 pts, 240 ops)', '46.4 ms vs 100.7 ms (2.17x)', 'Workload bounded-telemetry-300x120: 120 appendPoints + 120 patchLatestPoint with full polyline parity'],
            ['7-widget Studio cross-filter', '~100 ms', 'Interactive filter propagation without undo pollution'],
          ],
        },
      },
      {
        id: 'capability-matrix',
        heading: 'Product Capability Matrix (Standalone vs Studio)',
        table: {
          headers: ['Capability Area', 'Standalone Support & Live Demo', 'Built-in Studio Widget Support', 'API Reference'],
          rows: [
            ['Virtualization (50K rows + 120 cols) & pagination', 'Table: [50K Row Grid](#example/standalone-table), [120-Col Grid](#example/standalone-wide-table)', 'Built-in Table widget + responsive 12-col grid', '[Table API](#docs/table-api)'],
            ['Inline editing, pointer drag ranges, smart series fill, undo/redo, rich editors & full-row CRUD', 'Table: [Editing Lifecycle](#example/standalone-custom-table), [Rich Editors](#example/standalone-rich-editors-table), [Full-Row CRUD](#example/standalone-row-crud-table)', 'Editable Cells, Edit Mode (immediate/batch/row), Allow Row Add/Delete, and Drag Reorder Rows in Table Inspector', '[Editing API](#docs/table-editing-api)'],
            ['Set/operator filter popovers (async remote distinct), header menus, flex/locked & collapsible column groups, XLSX export', 'Table: [Filter Popovers & Menus](#example/standalone-filters-headers-table), [Derived & XLSX](#example/standalone-derived-table)', 'Column Filters, Filter Popovers & Chips, Header Menus, Multi-tier columnGroups, flex/lock options & Drag Reorder Columns in Table Inspector', '[Filtering & Export API](#docs/table-filtering-export-api)'],
            ['Workspace panels (group bar, side bar, status bar), sparklines, streaming flash & state sync', 'Table: [Panels & Sparklines](#example/standalone-workspace-table)', 'Drag-to-Group Bar, Group Display Style, Subtotal Footers, Side Bar, Status Bar, Pivot Mode, Flash, Sparklines & Formula Bar in Studio', '[Workspace API](#docs/table-workspace-api)'],
            ['Multi-level grouping, single/multi/cascading row selection, tree data, detail rows, imperative scroll/group APIs & pinned totals', 'Table: [Grouping](#example/standalone-grouped-table), [Tree & Detail](#example/standalone-tree-table)', 'Multi-level groupBy, selectable (single/multiple), groupSelectsChildren & pinnedTotals in Studio Table inspector', '[Rows API](#docs/table-rows-api)'],
            ['Live streaming transactions & 100K remote row model (with async Set Filter distinct values)', 'Table: [Live Stream](#example/standalone-stream-table), [100K Remote](#example/standalone-remote-table)', 'Async query adapters with TTL cache & refresh', '[Rows API](#docs/table-rows-api) / [Modeling API](#docs/studio-modeling-widgets-api)'],
            ['Composable HTTP transport, caching, SSE/NDJSON streaming, server pivot & aggregation adapters', '@pallattu/transport: TTL/SWR LRU cache, middleware pipeline, fetchJson, POST SSE & NDJSON streams', 'createHttpRemoteRowSource, createHttpRemotePivotSource, createHttpAsyncQueryAdapter, createHttpAggregationAdapter & connectStreamToSink', '[Transport API](#docs/transport-api) / [Caching & SWR](#docs/transport-cache-api) / [Streaming](#docs/transport-streaming-api) / [Adapters](#docs/transport-adapters-api)'],
            ['Client-side CSV/TSV/XLSX import, mapping, validation & chunked upload', '@pallattu/ingest: streaming delimited & XLSX parser, fuzzy column mapper, validation, PallattuIngest & <pallattu-ingest>', 'Zero cross-package dependencies; pair onCommit with @pallattu/transport or load validated rows into Table/Deck', '[Ingest API](#docs/ingest-api) / [Parsing](#docs/ingest-parsing-api) / [Mapping & Validation](#docs/ingest-mapping-validation-api) / [Commit & UI](#docs/ingest-commit-ui-api)'],
            ['Gantt chart, resource timeline, CPM critical path & dependency cascading', '@pallattu/schedule: UTC scales, lane packing, conflicts, CPM, PallattuSchedule & <pallattu-schedule>', 'Zero dependencies and zero cross-package imports; virtualized rows, pointer drag/resize, keyboard editing & undo/redo', '[Schedule API](#docs/schedule-api) / [Scales & Layout](#docs/schedule-scale-layout-api) / [CPM & Dependencies](#docs/schedule-dependencies-api) / [UI & Web Component](#docs/schedule-ui-wc-api)'],
            ['Visual node & flow graph canvas, diagram shapes, auto-layout & declarative DSL', '@pallattu/flow: 9 node shapes, 26 SVG icon badges (FlowNodeIcon), UML class & ER entity cards, subtitles, 11 edge markers, sequence lifelines/frames, swimlanes, git branch commit graphs, timeline roadmaps, user journey maps, C4 boundaries & elements, Cloud/K8s topologies, packet bit-field headers, BPMN 2.0 event rings & gateways, requirement traceability, 2x2 quadrant matrices, UML use-case views, fullscreen & minimap controls, orthogonal/Bezier routing, PallattuFlow & <pallattu-flow> (plus optional @pallattu/flow/dsl and @pallattu/flow/markdown)', 'Zero dependencies and zero cross-package imports; two-way text & JSON editing plus fenced Markdown embedding across flowcharts, states, ER schemas, class diagrams, architectures, mindmaps, sequence diagrams, swimlanes, org charts, git branch graphs, timelines, user journeys, C4 diagrams, Cloud/K8s topologies, packet headers, BPMN 2.0 processes, requirement diagrams, quadrant priority matrices, and UML use-case views', '[Flow API](#docs/flow-api) / [Shapes & Edge Markers](#docs/flow-shapes-edges-api) / [Auto-Layout & Routing](#docs/flow-layout-routing-api) / [Flow DSL](#docs/flow-dsl-api) / [Sequence, Swimlanes & Fullscreen](#docs/flow-sequence-swimlane-api) / [Git Branch Graph](#docs/flow-gitgraph-api) / [Timeline Roadmap](#docs/flow-timeline-api) / [User Journey Map](#docs/flow-journey-api) / [C4 Architecture](#docs/flow-c4-api) / [Cloud & K8s Deploy](#docs/flow-deploy-api) / [Packet Bit-Field](#docs/flow-packet-api) / [BPMN 2.0 Process](#docs/flow-bpmn-api) / [Requirement & Block](#docs/flow-req-api) / [Quadrant Matrix](#docs/flow-quadrant-api) / [UML Use-Case](#docs/flow-usecase-api) / [Markdown Embedding](#docs/flow-markdown-api) / [UI & Web Component](#docs/flow-ui-wc-api)'],
            ['Visual query & filter rule builder, parameterized SQL & Table/Data adapters', '@pallattu/query: nested AND/OR/NOT builder, async options, compact chips, parameterized SQL & REST/URL compilers, PallattuQuery & <pallattu-query>', 'Zero dependencies and zero cross-package imports; bridge directly via toDataFilterRules() & toTableColumnFilters()', '[Query API](#docs/query-api) / [Compilers & Adapters](#docs/query-compilers-adapters-api)'],
            ['Structured diff & approval viewer for text, JSON, and keyed datasets', '@pallattu/diff: Myers line diff, recursive JSON path diff, keyed table cell deltas, PallattuDiff & <pallattu-diff>', 'Zero dependencies and zero cross-package imports; side-by-side & unified modes, keyboard jumping, per-change Accept/Reject & undo/redo', '[Diff API](#docs/diff-api)'],
            ['Schema-driven forms, multi-step wizards, conditional rules & draft persistence', '@pallattu/forms: conditional visibility/disabled rules, repeatable field arrays, localized number/currency formatting, async validation, PallattuForm & <pallattu-form>', 'Zero dependencies and zero cross-package imports; focusable error summaries, autosave draft serialization, and WCAG 2.2 AA contrast', '[Forms API](#docs/forms-api)'],
            ['Isomorphic PPTX & PDF generation, native SVG vectors and structured/corporate templates', '@pallattu/export: ECMA-376 .pptx + fillPptxTemplate() (/pptx), ISO 32000 .pdf (/pdf), native PDF & DrawingML SVG vector rendering, renderExportTemplate(), PallattuExport & <pallattu-export>', 'Zero dependencies and zero cross-package imports; bridge Deck snapshots via buildExportDocumentFromDeckSnapshot()', '[Export API](#docs/export-api) / [PPTX, PDF & Templates](#docs/export-pptx-pdf-api) / [Deck Adapter & UI](#docs/export-ui-deck-api) / [Java / JVM Companion](#docs/export-java-api)'],
            ['33 SVG chart families + per-family tree-shakeable subpaths + geo maps', 'Charts: [Explorer](#example/standalone-explorer), [Horizontal Stacked](#example/standalone-horizontal-stacked), [Diverging Bar](#example/standalone-diverging-bar), [Gauge](#example/standalone-gauge), [Radar](#example/standalone-radar), [Dumbbell & Range Bar](#example/standalone-dumbbell), [Calendar Heatmap](#example/standalone-calendar-heatmap), [Candlestick & OHLC](#example/standalone-candlestick), [Sunburst Hierarchy](#example/standalone-sunburst), [Stacked & 100% Area](#example/standalone-stacked-area), [Conversion Funnel](#example/standalone-funnel), [Product Treemap](#example/standalone-treemap), [Regional Bullet](#example/standalone-bullet), [Gantt Timeline](#example/standalone-gantt), [Sankey Flow](#example/standalone-sankey), [Geographic Map](#example/standalone-geo-map), [Series Styling & Labels](#example/standalone-series-styling), [Small Multiples](#example/standalone-small-multiples), [Intervals & Error Bars](#example/standalone-intervals), [Bubble](#example/standalone-bubble), [Normalized (+/-)](#example/standalone-normalized), [Waterfall](#example/standalone-waterfall)', 'Built-in Studio Chart widget supports all 33 families plus cross-filtering on Sankey nodes/links & GeoMap regions/points', '[Charts API](#docs/charts-api) / [Modular Subpaths](#docs/charts-modular-api) / [Studio Parity](#docs/studio-modeling-widgets-api)'],
            ['Zoom/pan, navigator, brush, crosshair, downsampling, chart-grid sync', 'Charts: [Explorer & Sync](#example/standalone-explorer), [Point Selection & Lasso](#example/standalone-point-selection), [Incremental Updates](#example/standalone-incremental), [10K Downsample](#example/standalone-dense)', 'Cross-filtering & drill-through built into Studio widgets', '[Interactivity API](#docs/charts-interactivity-api)'],
            ['Semantic joins, distinct conditional counts, post-agg expressions, annotations', 'Data engine (@pallattu/data)', 'Studio Returns Report (Finished & Blank templates in Studio)', '[Modeling API](#docs/studio-modeling-widgets-api)'],
            ['Multi-page reports, configurable drill paths, and back navigation', 'Studio: [Quarterly Drill Path](#studio/quarterly-drill), [Multi-Page Analytics](#studio/analytics-grid)', 'DeckConfig.actions + Inspector action authoring + restoreOrigin/clearActionFilters/keepFilters back bar', '[Config, Pages & Actions](#docs/studio-config-persistence-api)'],
            ['Named views and bookmarks with reload persistence', 'Table: [Named Views](#example/standalone-custom-table), Studio: [Named Views & Bookmarks](#studio/named-views)', 'DeckConfig.bookmarks + Views bar capturing page, filters, and Chart/Table widgetStates across reload', '[Named Views & Bookmarks](#docs/studio-config-persistence-api)'],
            ['Typed parameters and conditional presentation', 'Studio: [Parameters & Conditional Views](#studio/parameters)', 'DeckConfig.parameters + expression/option bindings ($param.*, param.*), visibleWhen, and conditionalPresentation with JSON persistence', '[Typed Parameters](#docs/studio-config-persistence-api)'],
            ['Page composition, narrow layouts, and paginated print preview', 'Studio: [Page Composition & Print](#studio/page-composition)', 'DeckConfig.sections, DeckConfig.narrowLayout, DeckConfig.pagination + Page Break Preview & @media print output', '[Page Composition & Pagination](#docs/studio-config-persistence-api)'],
            ['Explain this number across KPI, chart, and grid subtotals', 'Studio: [Explain This Number (8% Returns)](#studio/explain-number)', 'explainQueryMetric, onExplainSubtotal, onExplainDetail (loading/error/empty/unavailable), product split reconciliation, and live/snapshot SavedMetricQuestion hashes', '[Explain This Number](#docs/studio-config-persistence-api)'],
            ['Persistence, conflict handling, custom widget plugins & error isolation', 'JSON state via getState()/setState()', 'Studio Save Simulation (Slow/Conflict) & Custom Widget buttons', '[Config & Saving API](#docs/studio-config-persistence-api)'],
            ['Independent React, Vue, Angular, Svelte adapters & Web Components', '@pallattu/react, @pallattu/vue, @pallattu/angular, @pallattu/svelte subpaths (./table, ./charts, ./ingest, ./schedule, ./flow, ./query, ./diff, ./forms) + <pallattu-table>, <pallattu-chart>, <pallattu-ingest>, <pallattu-schedule>, <pallattu-flow>, <pallattu-query>, <pallattu-diff> & <pallattu-form>', '<pallattu-deck> Web Component + @pallattu/react/deck, @pallattu/vue/deck, @pallattu/angular/deck, @pallattu/svelte/deck', '[Getting Started](#docs/getting-started)'],
            ['Custom themes, brand palettes, density, i18n & RTL', 'All products: [Theme Builder](#docs/theming-api)', 'Full Studio theme, density, i18n, and RTL support', '[Theming API](#docs/theming-api)'],
          ],
        },
      },
    ],
  },
  {
    id: 'security-csp',
    title: 'Security, CSP & Diagnostics',
    category: 'Operations',
    summary:
      'Host security boundaries, strict Content Security Policy (CSP) guidance, CSV formula escaping, and actionable config diagnostics.',
    keywords: [
      'security',
      'csp',
      'diagnostics',
      'diagnoseDeckConfig',
      'xss',
      'csv',
      'escapeFormulas',
      'capabilities',
      'ssr',
      'i18n',
      'rtl',
    ],
    sections: [
      {
        id: 'host-boundaries',
        heading: 'Host Ownership & Capability Flags',
        paragraphs: [
          'Pallattu runs entirely client-side with zero telemetry or background network calls. Your host application owns authentication, authorization, credentials, data fetching, and durable storage.',
          'DeckCapabilities flags (allowEdit, allowExport, allowShare, allowedWidgetTypes) control UI affordances only and are not a security boundary. Always enforce permissions on your backend APIs and never embed credentials in DeckConfig JSON or shareable URL hashes.',
        ],
      },
      {
        id: 'csp-exports',
        heading: 'CSP Compatibility & Safe Exports',
        paragraphs: [
          'No eval(), new Function(), or dynamic script injection is used anywhere in @pallattu/data, @pallattu/layout, @pallattu/transport, @pallattu/ingest, @pallattu/export, @pallattu/schedule, @pallattu/flow, @pallattu/query, @pallattu/diff, @pallattu/forms, @pallattu/charts, @pallattu/table, or @pallattu/deck. Calculated expressions use a safe recursive-descent parser with cycle detection.',
          'When exporting CSV from @pallattu/table, enable escapeFormulas: true to neutralize spreadsheet formula prefixes (=, +, -, @). Custom cell renderers, detail renderers, and custom widgets are host-supplied code and should use textContent or sanitize untrusted HTML.',
        ],
      },
      {
        id: 'diagnostics-api',
        heading: 'Actionable Config Diagnostics',
        paragraphs: [
          'Use diagnoseDeckConfig() or deck.diagnose() in authoring UIs and CI pipelines to catch missing datasets, misspelled field names, unknown pages, unregistered themes, and overlapping widgets before users see broken views.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { diagnoseDeckConfig } from '@pallattu/deck';

const issues = deck.diagnose();
// Each item has { severity, code, path, message, suggestion }
for (const issue of issues) {
  console.warn(\`[\${issue.code}] \${issue.message} -> \${issue.suggestion}\`);
}`,
        },
      },
      {
        id: 'i18n-rtl',
        heading: 'i18n Dictionaries, RTL & SSR',
        paragraphs: [
          'All foundation and studio packages (including @pallattu/transport, @pallattu/ingest, @pallattu/schedule, @pallattu/flow, @pallattu/query, @pallattu/diff, and @pallattu/forms) are verified SSR-safe for Node/Next.js/Nuxt imports (no top-level window or document access). Pass dir: "rtl" and messages: { ... } to PallattuTable, PallattuChart, PallattuIngest, PallattuSchedule, PallattuFlow, PallattuQuery, PallattuDiff, PallattuForm, or PallattuDeck to localize UI copy and switch layout direction.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `const table = new PallattuTable(el, {
  rows,
  dir: 'rtl',
  locale: 'ar-EG',
  messages: {
    searchPlaceholder: 'ابحث في الصفوف...',
    exportCsv: 'تصدير CSV',
    noMatchingRows: 'لا توجد صفوف مطابقة',
  },
});`,
        },
      },
    ],
  },
];
