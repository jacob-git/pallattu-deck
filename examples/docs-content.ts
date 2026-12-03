export interface DocApiRow {
  name: string;
  type: string;
  description: string;
}

export interface DocSection {
  id: string;
  heading: string;
  paragraphs?: string[];
  code?: {
    label: string;
    language: string;
    content: string;
  };
  table?: {
    headers: string[];
    rows: string[][];
  };
  apiRows?: DocApiRow[];
  mountThemeBuilder?: boolean;
}

export interface DocPage {
  id: string;
  title: string;
  category: string;
  summary: string;
  keywords: string[];
  sections: DocSection[];
}

export const DOC_PAGES: DocPage[] = [
  {
    id: 'getting-started',
    title: 'Getting Started',
    category: 'Documentation',
    summary:
      'Adopt @pallattu/table, @pallattu/charts, or @pallattu/deck independently with zero runtime dependencies.',
    keywords: ['install', 'npm', 'setup', 'quickstart', 'web component', 'esm', 'standalone'],
    sections: [
      {
        id: 'install',
        heading: 'Install Only What You Need',
        paragraphs: [
          'Pallattu is organized as five focused packages with strict one-way dependencies. Foundation packages (@pallattu/data, @pallattu/layout, @pallattu/charts, and @pallattu/table) each have zero runtime dependencies and never import studio code.',
        ],
        code: {
          label: 'Shell',
          language: 'bash',
          content: `# Standalone Data Grid (zero dependencies)
npm install @pallattu/table

# Standalone Charts & KPI Cards (zero dependencies)
npm install @pallattu/charts

# Full Embeddable Dashboard Studio (includes table, charts, data, layout)
npm install @pallattu/deck`,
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
          'Render native SVG charts with interactive tooltips, zoom/pan, downsampling, and self-contained SVG/PNG export.',
        ],
        code: {
          label: 'TypeScript',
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
  {
    id: 'table-api',
    title: 'Table API (@pallattu/table)',
    category: 'API Reference',
    summary:
      'Virtualized data grid with inline editing, undo/redo, multi-level grouping, tree data, detail rows, remote row model, and CSV/print export.',
    keywords: [
      'table',
      'grid',
      'virtualization',
      'editing',
      'undo',
      'grouping',
      'treeData',
      'remoteRowSource',
      'pagination',
      'csv',
      'density',
    ],
    sections: [
      {
        id: 'table-options',
        heading: 'Core TableOptions',
        apiRows: [
          { name: 'rows', type: 'TableRow[]', description: 'Row records to display.' },
          {
            name: 'columns',
            type: 'TableColumn[]',
            description: 'Column definitions (key, label, width, pinned, editor, aggFunc, renderer).',
          },
          {
            name: 'editable',
            type: 'boolean',
            description: 'Enables inline editors, TSV copy/paste, fill-down, and Ctrl/Cmd+Z undo.',
          },
          {
            name: 'mutateRows',
            type: 'boolean',
            description: 'Default false (copy-on-write). Set true to mutate row objects in place.',
          },
          {
            name: 'groupBy',
            type: 'string | string[]',
            description: 'Single or multi-level row grouping with collapsible headers and aggregates.',
          },
          {
            name: 'treeData',
            type: '{ idField?: string; parentField: string }',
            description: 'Renders parent-child hierarchy with expand/collapse chevrons.',
          },
          {
            name: 'detailRenderer',
            type: '(row, rowKey) => HTMLElement | { element, destroy }',
            description: 'Expandable master/detail panel per row with automatic lifecycle cleanup.',
          },
          {
            name: 'pinnedTotals',
            type: 'boolean',
            description: 'Sticky footer row computing column aggregations across filtered rows.',
          },
          {
            name: 'remoteRowSource',
            type: 'TableRemoteRowSource',
            description: 'Block-based async data loader with LRU cache, AbortController, and retry.',
          },
          {
            name: 'theme / density',
            type: 'TableThemeTokens / TableDensity',
            description: 'Programmatic --pd-* tokens and compact (30px), comfortable (36px), or spacious (44px) rows.',
          },
        ],
      },
      {
        id: 'table-methods',
        heading: 'Instance Methods',
        apiRows: [
          { name: 'update(nextOptions)', type: 'void', description: 'Updates options, rows, theme, or density in place.' },
          { name: 'applyTransaction(tx)', type: '{ added, updated, removed }', description: 'Applies incremental add/update/remove row changes.' },
          { name: 'undo() / redo()', type: 'boolean', description: 'Steps through the edit history stack.' },
          { name: 'exportCsv(filename?, opts?)', type: 'string', description: 'Exports filtered, selected, or all rows with optional formula escaping.' },
          { name: 'getState() / setState(patch)', type: 'TableState', description: 'Reads or restores sorts, filters, column order, widths, pins, and visibility.' },
          { name: 'destroy()', type: 'void', description: 'Disconnects observers, cleans up detail/cell renderers, and removes DOM.' },
        ],
      },
    ],
  },
  {
    id: 'charts-api',
    title: 'Charts API (@pallattu/charts)',
    category: 'API Reference',
    summary:
      '16 native SVG chart families with zoom/pan, range navigator, brush selection, downsampling, annotations, and self-contained SVG/PNG export.',
    keywords: [
      'charts',
      'svg',
      'bar',
      'line',
      'area',
      'combo',
      'pie',
      'donut',
      'scatter',
      'histogram',
      'bubble',
      'heatmap',
      'waterfall',
      'boxPlot',
      'kpi',
      'downsample',
      'exportSvg',
      'navigator',
    ],
    sections: [
      {
        id: 'chart-types',
        heading: 'Supported Chart Types (16 Families)',
        paragraphs: [
          'Core: bar, stackedBar, normalizedStackedBar, horizontalBar, line, area, combo, pie, donut, scatter, kpi. Analytical: histogram, bubble, heatmap, waterfall, boxPlot.',
        ],
      },
      {
        id: 'chart-options',
        heading: 'Key ChartOptions',
        apiRows: [
          { name: 'type', type: 'ChartType', description: 'One of the 16 built-in chart families.' },
          { name: 'data', type: 'ChartDatum[]', description: 'Input data array.' },
          { name: 'xField / yField / series', type: 'string / ChartSeries[]', description: 'Field mappings and multi-series configuration (supports dual yAxis).' },
          { name: 'interactiveZoom / showNavigator', type: 'boolean', description: 'Wheel/keyboard zoom, pan, reset button, and overview range navigator.' },
          { name: 'brushSelection / crosshair / sharedTooltip', type: 'boolean', description: 'Drag-to-brush range selection, vertical crosshair, and multi-series tooltips.' },
          { name: 'downsample', type: 'boolean | ChartDownsampleOptions', description: 'Extrema-preserving minmax or LTTB reduction for dense datasets (auto above 2,000 points).' },
          { name: 'annotations', type: 'ChartAnnotation[]', description: 'Reference lines, shaded bands, and point callouts.' },
          { name: 'theme / colors', type: 'ChartThemeOverrides / string[]', description: 'Per-chart --pd-* overrides and custom series palette (or inherit --pd-chart-1..8).' },
        ],
      },
      {
        id: 'chart-methods',
        heading: 'Instance Methods & Helpers',
        apiRows: [
          { name: 'update(nextOptions)', type: 'void', description: 'Re-renders chart with new data, type, or theme.' },
          { name: 'exportSvg(opts?) / downloadSvg()', type: 'string | null', description: 'Produces a standalone SVG with resolved CSS variables, fonts, legend, and annotations.' },
          { name: 'exportPngDataUrl(opts?)', type: 'Promise<string | null>', description: 'Rasterizes the self-contained SVG to a PNG data URL.' },
          { name: 'getState() / setState(patch)', type: 'ChartState', description: 'Reads or restores viewport zoom, selected category/range, and hidden series.' },
          { name: 'createChartTableSyncAdapter()', type: 'adapter', description: 'Synchronizes chart clicks and brush ranges with @pallattu/table filters.' },
        ],
      },
    ],
  },
  {
    id: 'studio-api',
    title: 'Studio API (@pallattu/deck)',
    category: 'API Reference',
    summary:
      'Embeddable dashboard builder with drag/resize layout, multi-page tabs, semantic modeling, scoped filters, persistence, and custom widgets.',
    keywords: [
      'deck',
      'studio',
      'dashboard',
      'pages',
      'templates',
      'capabilities',
      'autosave',
      'relationships',
      'measures',
      'calculated fields',
      'custom widget',
    ],
    sections: [
      {
        id: 'deck-options',
        heading: 'Core DeckOptions',
        apiRows: [
          { name: 'config', type: 'DeckConfig | string', description: 'Initial dashboard config object or validated JSON string.' },
          { name: 'mode', type: "'view' | 'edit'", description: 'Controls whether layout editing and the inspector are active.' },
          { name: 'theme / themeTokens / density', type: 'DeckTheme / DeckThemeTokens / DeckDensity', description: 'Built-in light/dark, registered brand theme name, inline tokens, and spacing density.' },
          { name: 'datasets / asyncSources', type: 'DatasetDefinition[] / AsyncDatasetDefinition[]', description: 'In-memory datasets and async remote adapters with optional TTL caching.' },
          { name: 'relationships / measures', type: 'DatasetRelationship[] / MeasureDefinition[]', description: 'Semantic joins with cardinality checks and reusable KPI measures.' },
          { name: 'capabilities', type: 'DeckCapabilities', description: 'UI flags (allowEdit, allowExport, allowShare, allowedWidgetTypes).' },
          { name: 'autosaveDelayMs / onSave', type: 'number / callback', description: 'Debounced autosave with revision tracking and conflict detection.' },
          { name: 'widgets', type: 'WidgetDefinition[]', description: 'Custom widget plugins with optional validateOptions() and error-boundary isolation.' },
        ],
      },
      {
        id: 'deck-pages',
        heading: 'Multi-Page & Template Helpers',
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { PallattuDeck, createConfigFromTemplate } from '@pallattu/deck';

const config = createConfigFromTemplate('analytics-grid', {
  datasetId: 'sales',
  dimensionField: 'region',
  measureField: 'revenue',
});

const deck = new PallattuDeck({ config, datasets: [{ id: 'sales', rows }] }).mount('#app');
deck.addPage('Executive Summary');
deck.setDensity('compact');`,
        },
      },
    ],
  },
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
            ['@pallattu/charts', '0', '23.5 kB', '20.5 kB', 'none'],
            ['@pallattu/table', '0', '23.6 kB', '21.3 kB', 'none'],
            ['@pallattu/deck', '4 internal @pallattu/*', '24.6 kB', '22.1 kB', '2.4 kB'],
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
            ['7-widget Studio cross-filter', '~100 ms', 'Interactive filter propagation without undo pollution'],
          ],
        },
      },
      {
        id: 'capability-matrix',
        heading: 'Product Capability Matrix',
        table: {
          headers: ['Capability Area', 'Table', 'Charts', 'Studio'],
          rows: [
            ['Standalone adoption & zero external runtime deps', 'Implemented', 'Implemented', 'Composes foundations'],
            ['Virtualization (rows + wide columns) & pagination', 'Implemented', 'Downsampling (10K+)', 'Responsive 12-col grid'],
            ['Inline editing, undo/redo, clipboard, async rollback', 'Implemented', 'N/A', 'Atomic layout undo/redo'],
            ['Multi-level grouping, tree data, detail rows, totals', 'Implemented', '16 chart families', 'Semantic model & joins'],
            ['Remote async data, AbortController, cache, retry', 'Implemented', 'Via host/studio', 'Async TTL cache'],
            ['Custom themes, brand palettes, density presets', 'Implemented', 'Implemented', 'Implemented'],
            ['Exports (CSV, SVG, PNG, print layout)', 'CSV + Print', 'SVG + PNG', 'JSON + Hash + Print CSS'],
            ['Framework adapters (React/Vue/Angular/Svelte)', 'Planned (F2)', 'Planned (F2)', 'Web Component now; adapters F2'],
            ['SSR import safety (Node/Next.js/Nuxt)', 'Verified', 'Verified', 'Verified'],
            ['i18n message dictionaries & RTL (dir="rtl")', 'Implemented', 'Implemented', 'Implemented'],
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
          'No eval(), new Function(), or dynamic script injection is used anywhere in @pallattu/data, @pallattu/layout, @pallattu/charts, @pallattu/table, or @pallattu/deck. Calculated expressions use a safe recursive-descent parser with cycle detection.',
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
          'All five packages are verified SSR-safe for Node/Next.js/Nuxt imports (no top-level window or document access). Pass dir: "rtl" and messages: { ... } to PallattuTable, PallattuChart, or PallattuDeck to localize UI copy and switch layout direction.',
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
