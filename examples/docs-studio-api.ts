import type { DocPage } from './docs-types.js';

export const STUDIO_API_PAGES: DocPage[] = [
  {
    id: 'studio-api',
    title: 'Studio API (@pallattu/deck)',
    category: 'API Reference',
    summary:
      'Embeddable dashboard builder composing tables, charts, filters, KPI cards, multi-page tabs, semantic modeling, persistence, and custom widgets.',
    keywords: [
      'deck',
      'studio',
      'PallattuDeck',
      'DeckOptions',
      'web component',
      'pallattu-deck',
      'react',
      'capabilities',
      'events',
    ],
    sections: [
      {
        id: 'studio-quickstart',
        heading: 'Mounting Studio (TypeScript, React & Web Component)',
        paragraphs: [
          'Embed @pallattu/deck directly in TypeScript, via the typed <pallattu-deck> Web Component, or with @pallattu/react/deck.',
        ],
        codeTabs: [
          {
            label: 'TypeScript',
            language: 'ts',
            content: `import { PallattuDeck, createConfigFromTemplate } from '@pallattu/deck';
import '@pallattu/deck/style.css';

const config = createConfigFromTemplate('analytics-grid', {
  datasetId: 'sales',
  dimensionField: 'region',
  measureField: 'revenue',
});

const deck = new PallattuDeck({
  config,
  datasets: [{ id: 'sales', rows }],
  mode: 'edit',
  autosaveDelayMs: 600,
  onSave: async (nextConfig, meta) => {
    await saveDashboardToServer(nextConfig, meta.revision);
    return { revision: meta.revision + 1 };
  },
}).mount('#app');`,
          },
          {
            label: 'React',
            language: 'tsx',
            content: `import { useRef } from 'react';
import { PallattuDeckView } from '@pallattu/react/deck';
import type { PallattuDeck } from '@pallattu/deck';
import '@pallattu/deck/style.css';

export function AnalyticsStudio({ config, datasets }: { config: any; datasets: any[] }) {
  const deckRef = useRef<PallattuDeck | null>(null);

  return (
    <PallattuDeckView
      ref={deckRef}
      config={config}
      datasets={datasets}
      mode="edit"
      onSave={async (nextConfig) => {
        await persistConfig(nextConfig);
      }}
    />
  );
}`,
          },
          {
            label: 'Web Component',
            language: 'html',
            content: `<pallattu-deck mode="view" theme="light">
  <script type="application/json">
    {
      "version": 1,
      "title": "Executive Overview",
      "layout": { "columns": 12, "rowHeight": 72, "gap": 12 },
      "widgets": []
    }
  </script>
</pallattu-deck>`,
          },
        ],
      },
      {
        id: 'deck-core-options',
        heading: 'Core DeckOptions',
        apiRows: [
          { name: 'config', type: 'DeckConfig | string', description: 'Initial dashboard config object or validated JSON string.' },
          { name: 'mode', type: "'view' | 'edit'", description: 'Controls whether layout drag/resize, inspector authoring, and edit controls are active.' },
          { name: 'theme / themeTokens / density', type: 'DeckTheme / DeckThemeTokens / DeckDensity', description: 'Built-in light/dark, registered brand theme name, inline CSS tokens, and spacing density.' },
          { name: 'dir / locale / messages', type: "'ltr' | 'rtl' / string / DeckMessages", description: 'RTL layout support, locale formatting default, and UI label overrides.' },
          { name: 'capabilities', type: 'DeckCapabilities', description: 'UI capability flags (allowEdit, allowExport, allowShare, allowedWidgetTypes). Host still enforces authorization.' },
          { name: 'showToolbar / showFormulaBar', type: 'boolean', description: 'Shows or hides the Studio toolbar and the edit-mode Formula Bar (enabled by default when selecting data widgets).' },
          { name: 'onSave / autosaveDelayMs', type: 'callback / number', description: 'Debounced autosave and manual save handler with generation-tracked race protection and revision conflict handling.' },
        ],
      },
      {
        id: 'deck-lifecycle-methods',
        heading: 'Core Instance Methods',
        apiRows: [
          { name: 'mount(target) / destroy()', type: 'this / void', description: 'Mounts into a selector or HTMLElement, or cleans up widgets, listeners, and observers.' },
          { name: 'setMode(mode) / setTheme(theme) / setThemeTokens(tokens) / setDensity(density)', type: 'void', description: 'Updates presentation mode, active theme, custom brand tokens, or density live.' },
          { name: 'addWidget(w) / updateWidget(id, patch) / removeWidget(id)', type: 'WidgetConfig / boolean', description: 'Programmatically adds, updates, or deletes widgets on the active page.' },
          { name: 'selectWidget(id) / getSelectedWidgetId()', type: 'void / string | null', description: 'Gets or sets the active selected widget in edit mode and emits widgetSelect.' },
          { name: 'createDeckStateSync(deck, options) / createMemoryDeckSyncHub() / createBroadcastChannelDeckTransport(name)', type: 'DeckStateSyncController / DeckStateSyncTransport', description: 'Synchronizes filters, parameters, active page, widget selection, bookmarks, or full configs across multi-view or cross-tab Studio instances.' },
          { name: 'refreshWidget(id) / toggleExpandWidget(id)', type: 'void', description: 'Refreshes a widget data query or toggles fullscreen expansion.' },
          { name: 'setFilters(filters) / clearFilters() / addFilterControl(ctrl)', type: 'void', description: 'Controls global/page/widget-scoped filters and filter bar controls.' },
          { name: 'diagnose()', type: 'DeckDiagnostic[]', description: 'Runs non-destructive config health checks (missing datasets, fields, or broken references).' },
        ],
      },
    ],
  },
  {
    id: 'studio-config-persistence-api',
    title: 'Config, Pages, Saving & Templates',
    parentTitle: 'Studio API',
    category: 'API Reference',
    summary:
      'Persist validated JSON configs with race-safe SaveCoordinator revisions, manage multi-page dashboards, share URL hashes, and bootstrap from templates.',
    keywords: [
      'DeckConfig',
      'save',
      'autosave',
      'revision',
      'pages',
      'actions',
      'drill',
      'navigatePage',
      'parameterMappings',
      'resetBehavior',
      'bookmarks',
      'named views',
      'saveBookmark',
      'applyBookmark',
      'widgetStates',
      'parameters',
      'DeckParameterConfig',
      'visibleWhen',
      'conditionalPresentation',
      'sections',
      'narrowLayout',
      'pagination',
      'pageBreakBefore',
      'templates',
      'createConfigFromTemplate',
      'serializeDeckConfig',
      'parseDeckConfig',
      'validateDeckConfig',
      'diagnoseDeckConfig',
      'comments',
    ],
    sections: [
      {
        id: 'config-pages-example',
        heading: 'Pages, Persistence & Diagnostics',
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import {
  parseDeckConfig,
  serializeDeckConfig,
  diagnoseDeckConfig,
} from '@pallattu/deck';

// Validate untrusted JSON before loading
const parsed = parseDeckConfig(savedJsonString);
const issues = diagnoseDeckConfig(parsed, { datasets });

deck.loadConfig(parsed);
deck.addPage('Regional Breakdown');

// Export validated JSON (note: functions are omitted by JSON serialization)
const json = serializeDeckConfig(deck.exportConfig());`,
        },
      },
      {
        id: 'json-contract',
        heading: 'What Report JSON Preserves vs What Host Supplies on Reopen',
        table: {
          headers: ['Category', 'Preserved in Report JSON', 'Host Must Supply on Reopen'],
          rows: [
            ['Layout & Pages', 'Widgets, grid positions, pages, activePageId, titles, descriptions', 'Container element and mount() lifecycle'],
            ['Modeling & Queries', 'relationships, joins, groupBy, dateGrains, aggregations, whereField, postCalculatedFields, annotations', 'datasets[] rows or asyncSources[] query adapters'],
            ['Filters & State', 'filterControls, initial filters, scoped filter rules, comments', 'Auth/tenant scoping inside host data queries'],
            ['Extensibility & Saving', 'Custom widget type IDs and JSON-serializable widget options', 'registerWidget() plugin definitions, onSave() handler, and function formatters (dropped by JSON)'],
          ],
        },
      },
      {
        id: 'config-persistence-helpers',
        heading: 'Config Validation, Serialization & Template Helpers',
        apiRows: [
          { name: 'createDefaultConfig() / createConfigFromTemplate(id, opts)', type: 'DeckConfig', description: 'Creates a blank config or prebuilt executive-kpi / analytics-grid / workspace-ops / blank template.' },
          { name: 'parseDeckConfig(json) / serializeDeckConfig(config)', type: 'DeckConfig / string', description: 'Parses and validates JSON configs or serializes them for durable host storage.' },
          { name: 'validateDeckConfig(input) / cloneConfig(config)', type: 'ValidationResult / DeckConfig', description: 'Validates nested config structure or deep-clones in memory while preserving formatter functions.' },
          { name: 'encodeConfigToHash(config) / decodeConfigFromHash(hash)', type: 'string / DeckConfig | null', description: 'Encodes or decodes shareable URL hash fragments without embedding credentials.' },
          { name: 'diagnoseDeckConfig(config, opts?)', type: 'DeckDiagnostic[]', description: 'Audits widgets, relationships, and filters against registered dataset schemas.' },
        ],
      },
      {
        id: 'pages-saving-comments-methods',
        heading: 'Multi-Page, Save, Undo & Comments Methods',
        apiRows: [
          { name: 'exportConfig() / loadConfig(config) / applyConfigSnapshot(config)', type: 'DeckConfig / void', description: 'Reads or replaces the active dashboard config.' },
          { name: 'exportXlsx(options?) / downloadXlsx(filename?, options?) / exportDeckToXlsx(input, options?)', type: 'Uint8Array', description: 'Exports Summary/KPI metadata alongside individual typed worksheets for dashboard tables and charts into a multi-sheet .xlsx workbook.' },
          { name: 'save() / getSaveStatus()', type: 'Promise<void> / DeckSaveStatus', description: 'Triggers a save through SaveCoordinator, tracking edit generations so newer edits are never marked saved by stale responses.' },
          { name: 'addPage(title) / setActivePage(pageId) / removePage(pageId)', type: 'DeckPageConfig / void', description: 'Manages multi-page report tabs with independent layouts and page-scoped filters.' },
          { name: 'undo() / redo()', type: 'boolean', description: 'Steps through atomic edit-mode layout and widget snapshots (interactive cross-filters do not pollute undo).' },
          { name: 'getComments(widgetId?) / addComment(input) / resolveComment(id) / removeComment(id)', type: 'DeckComment[] / DeckComment / boolean', description: 'Host-persisted annotation comments anchored to individual widgets.' },
        ],
      },
      {
        id: 'dashboard-actions-drill',
        heading: 'Configurable Dashboard Actions & Drill Paths',
        paragraphs: [
          'Configure declarative actions on any chart, KPI, or table widget via DeckConfig.actions or the Studio Inspector to apply scoped filters or open another page with mapped parameters and one-click back navigation.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `actions: [
  {
    id: 'drill-quarter-orders',
    label: 'Open Order Detail',
    sourceWidgetId: 'q-revenue-chart',
    trigger: 'select',
    kind: 'navigatePage',
    targetPageId: 'order-detail',
    parameterMappings: [{ sourceField: 'quarter', targetField: 'quarter', operator: 'eq' }],
    filterScope: 'dataset',
    targetDatasetId: 'quarterly_orders',
    resetBehavior: 'restoreOrigin',
  },
]`,
        },
        apiRows: [
          { name: 'DeckActionConfig', type: 'interface', description: '{ id, label?, sourceWidgetId, trigger ("select" | "drillThrough"), kind ("navigatePage" | "filter" | "resetFilters"), targetPageId?, parameterMappings?, filterScope?, targetDatasetId?, targetWidgetIds?, resetBehavior? }.' },
          { name: 'parameterMappings', type: 'DeckActionParameterMapping[]', description: 'Maps sourceField (datum property, "$value", or "$seriesKey") to targetField with operator and optional targetDatasetId.' },
          { name: 'resetBehavior', type: "'restoreOrigin' | 'clearActionFilters' | 'keepFilters'", description: 'Controls filter state when navigateBack() returns to the origin page: restore pre-drill filters, clear only action filters, or keep current filters.' },
          { name: 'getActions() / addAction(a) / removeAction(id) / triggerAction(id, payload)', type: 'methods', description: 'Inspect, author, or programmatically fire configured widget actions.' },
          { name: 'navigateBack(overrideReset?) / resetNavigationPath() / canNavigateBack() / getNavigationStack()', type: 'methods', description: 'Walk or reset the drill navigation stack while restoring origin page and filter context.' },
        ],
      },
      {
        id: 'named-views-bookmarks',
        heading: 'Named Views & Bookmarks',
        paragraphs: [
          'Save named report views via DeckConfig.bookmarks or the Studio Views bar. By default each bookmark captures activePageId (includePage), active filters (includeFilters), and serializable component states keyed by widget ID (includeWidgetStates: ChartState viewport/hiddenSeries/selection, TableState search/sorts/column filters/visibility, or custom WidgetInstance.getState()). Reloading a saved JSON config restores the active bookmark and its widget states automatically.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `// Save current page, active filters, and component states as a named view
const view = deck.saveBookmark({
  name: 'Regional Exceptions',
  scope: { includePage: true, includeFilters: true, includeWidgetStates: true },
});

// Switch views or restore after JSON reload
deck.applyBookmark(view.id);`,
        },
        apiRows: [
          { name: 'DeckBookmarkConfig', type: 'interface', description: '{ id, name, description?, activePageId?, filters, widgetStates?, scope?: DeckBookmarkScope, createdAt?, updatedAt? }.' },
          { name: 'DeckBookmarkScope', type: 'interface', description: '{ includePage?: boolean, includeFilters?: boolean, includeWidgetStates?: boolean } (all default true).' },
          { name: 'getBookmarks() / getActiveBookmarkId() / saveBookmark(input) / applyBookmark(id) / updateBookmark(id, patch?) / removeBookmark(id)', type: 'methods', description: 'Manage, switch, update, and remove persisted report bookmarks.' },
          { name: 'WidgetInstance.getState / setState / resetState', type: 'hooks', description: 'Optional component state hooks implemented by built-in Chart and Table adapters and available to custom widgets.' },
        ],
      },
      {
        id: 'typed-parameters-conditional',
        heading: 'Typed Parameters & Conditional Presentation',
        paragraphs: [
          'Declare typed dashboard parameters (string, number, boolean, date) in DeckConfig.parameters with defaults, optional allowedValues, and min/max/step constraints. Bind parameters directly in queries ($param.<id> in groupBy/aggregations/filters, param.<id> in calculated expressions), widget titles/options ({{param.<id>}}, {{paramLabel.<id>}}, $param.<id>), widget visibility rules (visibleWhen), and conditional presentation overrides (conditionalPresentation). Values persist in DeckConfig.parameterValues and optional bookmarks.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `deck.addParameter({
  id: 'metric',
  label: 'Metric',
  type: 'string',
  defaultValue: 'revenue',
  allowedValues: [
    { value: 'revenue', label: 'Revenue' },
    { value: 'margin', label: 'Gross Margin' },
  ],
});

deck.setParameterValue('metric', 'margin');`,
        },
        apiRows: [
          { name: 'DeckParameterConfig', type: 'interface', description: '{ id, label, type ("string" | "number" | "boolean" | "date"), defaultValue, allowedValues?, min?, max?, step?, description? }.' },
          { name: 'WidgetConfig.visibleWhen', type: 'WidgetVisibilityRule', description: 'Single rule ({ parameterId, operator, value? }) or group ({ match: "and" | "or", rules }) controlling view-mode visibility.' },
          { name: 'WidgetConfig.conditionalPresentation', type: 'WidgetConditionalPresentation[]', description: 'Array of { id?, when, title?, options?, tone? } overrides evaluated against active parameter values without mutating saved config.' },
          { name: 'getParameters() / getParameterValues() / setParameterValue(id, val) / resetParameters() / addParameter(p) / removeParameter(id)', type: 'methods', description: 'Read, validate, update, reset, or author typed dashboard parameters.' },
        ],
      },
      {
        id: 'page-composition-pagination',
        heading: 'Page Composition, Narrow Layouts & Paginated Output',
        paragraphs: [
          'Group widgets into DeckConfig.sections with optional collapsible headers and pageBreakBefore boundaries. Customize single-column narrow viewports (<600px breakpoint in @pallattu/layout, or forced via setLayoutViewport("narrow")) using DeckConfig.narrowLayout without mutating saved desktop 12-column widget.position coordinates. Configure DeckConfig.pagination (pageSize, orientation, repeatHeader, repeatFooter, maxRowsPerPage) to preview multi-page sheets with repeated headers/footers and @media print page breaks.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `deck.setLayoutViewport('narrow'); // Preview custom narrow order without changing desktop positions
deck.setPrintPreview(true);       // Preview paginated sheets with repeated headers & page breaks`,
        },
        apiRows: [
          { name: 'DeckSectionConfig', type: 'interface', description: '{ id, title, description?, pageId?, order?, collapsible?, collapsed?, pageBreakBefore?, visibleWhen? }.' },
          { name: 'DeckNarrowLayoutItem', type: 'interface', description: '{ widgetId, order, h?, hidden? } specifying narrow-screen stack order and optional height/hide overrides.' },
          { name: 'DeckPaginationConfig', type: 'interface', description: '{ pageSize?: "letter" | "a4", orientation?: "portrait" | "landscape", repeatHeader?, repeatFooter?, maxRowsPerPage?, showPageNumbers? }.' },
          { name: 'getSections() / addSection() / toggleSectionCollapsed() / setNarrowLayout() / moveWidgetInNarrowLayout() / setPrintPreview() / getPaginatedPreview()', type: 'methods', description: 'Author sections, adjust narrow ordering, and inspect or toggle paginated print previews.' },
        ],
      },
      {
        id: 'explain-this-number',
        heading: 'Explain This Number, Host Detail & Saved Questions',
        paragraphs: [
          'Enable metric lineage across KPI cards, charts, and table subtotals with enableExplain: true (or per-widget options.explainable: true) and onExplainSubtotal. Calling explainWidgetMetric(widgetId, selection) or triggering explain opens an accessible drawer showing the measure formula, active filters, date range, numerator/denominator components with duplicate entry deduplication, dimension split reconciliation against distinct counts, and one-click cross-view handoff via onOpenAnalysis.',
          'For remote or pre-aggregated data, pass onExplainDetail(context, signal) on DeckOptions to supply detail records asynchronously with distinct loading, error (with retry), empty, and detail-unavailable states while keeping aggregate summaries interactive. Persist reusable analysis definitions as SavedMetricQuestion entries via saveMetricQuestion() or encodeQuestionToHash() without embedding source rows, choosing either live recalculation or a dated host snapshot label on reopen.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { explainQueryMetric, encodeQuestionToHash, reopenMetricQuestion } from '@pallattu/data';
import { PallattuDeck } from '@pallattu/deck';

const deck = new PallattuDeck({
  enableExplain: true,
  onExplainDetail: async (ctx, signal) => {
    const rows = await fetchRecordsFromHost(ctx, signal);
    return rows.length ? { status: 'ready', rows } : { status: 'empty' };
  },
  onOpenAnalysis: ({ target, question, explanation }) => {
    openTargetView(target, explanation, question);
  },
});

deck.explainWidgetMetric('explain-kpi-8pct');`,
        },
        apiRows: [
          { name: 'explainQueryMetric(engine, spec, options)', type: 'function', description: 'Computes MetricExplanation including ratio numerator/denominator lineage, duplicate entry counts, zero-denominator guards, and splitBreakdown with reconciled distinct totals.' },
          { name: 'SavedMetricQuestion / encodeQuestionToHash() / decodeQuestionFromHash() / reopenMetricQuestion()', type: 'functions', description: 'Portable question contract (title, datasetId, query, filters, freshnessMode live or snapshot) stripped of source records.' },
          { name: 'DeckOptions.enableExplain / onExplainDetail / onOpenAnalysis', type: 'options', description: 'Enables Explain drawer actions on widgets, host detail callbacks, and cross-view handoff to Table, Chart, or Studio.' },
          { name: 'deck.explainWidgetMetric() / openSavedQuestion() / saveMetricQuestion() / getSavedQuestions() / closeExplainDrawer()', type: 'methods', description: 'Programmatic control over the Studio Explain drawer and saved questions.' },
          { name: 'TableOptions.onExplainSubtotal', type: 'option', description: 'Callback fired when a visitor triggers the subtotal or group explain action in @pallattu/table.' },
        ],
      },
    ],
  },
  {
    id: 'studio-modeling-widgets-api',
    title: 'Semantic Modeling, Async Sources & Custom Widgets',
    parentTitle: 'Studio API',
    category: 'API Reference',
    summary:
      'Register in-memory or async datasets, persist dataset relationships with cardinality checks, define reusable measures and post-aggregation calculations, and plug in custom widgets.',
    keywords: [
      'datasets',
      'asyncSources',
      'relationships',
      'measures',
      'postCalculatedFields',
      'whereField',
      'WidgetDefinition',
      'registerWidget',
      'nl-authoring',
    ],
    sections: [
      {
        id: 'modeling-custom-widget-example',
        heading: 'Relationships, Conditional Measures & Custom Widgets',
        codeTabs: [
          {
            label: 'Semantic Modeling',
            language: 'ts',
            content: `deck.registerDataset({ id: 'orders', rows: orderRows });
deck.registerDataset({ id: 'returns', rows: returnRows });

// Persistable dataset relationship with cardinality validation
deck.addConfigRelationship({
  id: 'orders-returns',
  fromDataset: 'orders',
  fromField: 'orderId',
  toDataset: 'returns',
  toField: 'orderId',
  joinType: 'left',
  cardinality: 'one-to-many',
});

// Post-aggregation calculated fields and conditional distinct counts
const result = deck.query({
  datasetId: 'orders',
  joins: [{ relationshipId: 'orders-returns' }],
  groupBy: ['orderDate'],
  dateGrains: { orderDate: 'month' },
  aggregations: [
    { field: 'orderId', op: 'countDistinct', as: 'totalOrders' },
    { field: 'orderId', op: 'countDistinct', whereField: 'returnId', as: 'returnedOrders' },
  ],
  postCalculatedFields: [
    { as: 'returnRate', expression: 'returnedOrders / totalOrders' },
  ],
});`,
          },
          {
            label: 'Custom Widget Plugin',
            language: 'ts',
            content: `deck.registerWidget({
  type: 'status-banner',
  label: 'Status Banner',
  defaultSize: { w: 12, h: 2 },
  validateOptions: (opts) =>
    typeof opts?.message === 'string' && opts.message.trim().length > 0
      ? null
      : 'options.message must be a non-empty string',
  mount(ctx) {
    const el = document.createElement('div');
    el.className = 'my-status-banner';
    el.textContent = String(ctx.widget.options?.message ?? 'All systems operational');
    ctx.container.appendChild(el);
    return {
      update(nextWidget) {
        el.textContent = String(nextWidget.options?.message ?? '');
      },
      destroy() {
        el.remove();
      },
    };
  },
});`,
          },
        ],
      },
      {
        id: 'modeling-api-rows',
        heading: 'Datasets, Async Sources, Relationships & Measures',
        apiRows: [
          { name: 'registerDataset(ds) / updateDatasetRows(id, rows) / removeDataset(id)', type: 'methods', description: 'Registers, updates, or removes in-memory datasets with automatic field schema inference.' },
          { name: 'registerAsyncSource(source) / invalidateAsyncCache(id?) / refreshData(id?)', type: 'methods', description: 'Connects remote async query adapters with optional TTL caching and stale-response cancellation.' },
          { name: 'registerRelationship(rel) / addConfigRelationship(rel) / getRelationships()', type: 'methods', description: 'Registers runtime or persisted DeckConfig dataset joins with cardinality validation.' },
          { name: 'registerMeasure(measure) / getMeasures()', type: 'methods', description: 'Defines reusable semantic KPI measures shared across widgets.' },
          { name: 'query(spec, widgetId?) / queryAsync(spec, widgetId?)', type: 'QueryResult / Promise<QueryResult>', description: 'Executes filtering, joins, grouping, date grain, whereField aggregations, and postCalculatedFields.' },
        ],
      },
      {
        id: 'window-calculations',
        heading: 'Prior-Period & Window Calculations (Ordering, Partitioning & Filter Order)',
        paragraphs: [
          'QuerySpec.windowFields evaluates lag, lead, diff, pctChange, rollingAvg, rollingSum, runningSum, rank, denseRank, and shareOfTotal over aggregated rows. Execution order is deterministic: joins -> row calculations -> dateGrains -> filters -> groupBy & aggregations -> postCalculatedFields -> windowFields -> postWindowFilters -> sort -> limit/offset.',
          'Each WindowFieldSpec defines its own partitionBy and orderBy so window results stay independent of the final display sort. Missing comparison periods (such as the first 4 quarters of a YoY calculation) and zero denominators (in pctChange or shareOfTotal) always evaluate to null instead of Infinity or NaN.',
          'Use postWindowFilters when isolating a single target period for a KPI card or single-region chart so prior periods remain available during window evaluation, keeping KPI, chart, and grid values identical.',
        ],
        apiRows: [
          { name: 'windowFields', type: 'WindowFieldSpec[]', description: 'Window definitions ({ as, op, field, partitionBy?, orderBy?, offset?, frameSize? }) evaluated after grouping.' },
          { name: 'WindowOp', type: "'lag' | 'lead' | 'diff' | 'pctChange' | 'rollingAvg' | 'rollingSum' | 'runningSum' | 'rank' | 'denseRank' | 'shareOfTotal'", description: 'Supported prior-period, moving-window, ranking, and share-of-parent operators.' },
          { name: 'postWindowFilters', type: 'FilterRule[]', description: 'Filters applied after windowFields so KPIs and focused charts can slice a single period without breaking prior-period lookups.' },
        ],
      },
      {
        id: 'studio-widget-parity',
        heading: 'Built-in Studio Widget Supported Options Matrix',
        table: {
          headers: ['Widget Type', 'Supported Standalone Options (JSON-Persisted)', 'Notes'],
          rows: [
            ['chart (all 33 families)', 'chartType (bar, stackedBar, normalizedStackedBar, horizontalBar, horizontalStackedBar, horizontalNormalizedStackedBar, divergingBar, line, area, stackedArea, normalizedStackedArea, combo, pie, donut, scatter, bubble, heatmap, histogram, waterfall, boxPlot, funnel, treemap, bullet, gantt, sankey, geoMap, gauge, radar, dumbbell, calendarHeatmap, candlestick, sunburst, kpi), xField, yField, seriesField, series, curve', 'All 33 chart families supported in both standalone @pallattu/charts and Studio'],
            ['chart (analytical fields)', 'sizeField (bubble/treemap), valueField (heatmap/treemap), totalField (waterfall), bins (histogram), funnel (funnel), treemap (hierarchyFields, sizeField, colorField, colorScale), bullet (targetField, subtitleField, bands, max), gantt (startField, endField, progressField, groupField, milestoneField), divergingBar (leftSeries, rightSeries, symmetricAxis, showValueLabels), gauge (min, max, target, bands, startAngle, endAngle, showNeedle), radar (gridShape, levels, fillOpacity, showMarkers), dumbbell (startField, endField, variant, showDeltaLabels, sortBy), calendarHeatmap (dateField, valueField, weekStart, colorScale), candlestick (openField, highField, lowField, closeField, variant, hollowUp), sunburst (hierarchyFields, sizeField, showLabels, showCenterTotal), sankey (sourceField, targetField, valueField, showValues), geoMap (mode, map [world, world-countries, us-regions, us-states, custom], projection, regionField, latField, lonField, interactiveZoom, zoomOnSelect)', 'Configurable via Inspector with full cross-filtering support for Sankey nodes/links and GeoMap regions/points'],
            ['chart (exploration & style)', 'xAxis, yAxis, y2Axis, annotations, interactiveAnnotations, syncGroup, referenceLine, valueFormat, palette, colors, showLegend, showGrid, showTrendline, interactiveZoom, showNavigator, brushSelection, crosshair, sharedTooltip, downsample, renderer, canvasThreshold', 'Function formatters (formatValue, formatTooltip) remain host-side in memory; renderer supports svg, canvas, or auto; syncGroup links crosshairs and viewports across sibling widgets'],
            ['table', 'columns, searchable, columnFilters, filterPopovers, headerMenus, columnDragReorder, rowDragReorder, selectable, editable, editMode (immediate | batch | row), singleClickEdit, typeToEdit, enterNavigatesVertically, allowRowAdd, allowRowDelete, groupBy (string | string[]), groupPanel, groupDisplayType, groupIncludeFooter, groupDefaultExpanded, sideBar, statusBar, pinnedTotals, pinnedBottomRows, enableCellChangeFlash, conditionalFormats, pivotable, pagination, density, exportable, exportFilename, columns[].sparkline, detailTable', 'Custom cellRenderer, detailRenderer, valueGetter/valueParser/valueSetter, and onBeforeEditCommit remain host-side callbacks; conditionalFormats are configurable live in the Table Inspector'],
          ],
        },
      },
      {
        id: 'custom-widgets-nl-rows',
        heading: 'Custom Widgets & Natural-Language Authoring Adapter',
        apiRows: [
          { name: 'registerWidget(definition)', type: 'void', description: 'Registers a custom WidgetDefinition with mount(ctx), update(ctx), destroy(), and optional validateOptions().' },
          { name: 'WidgetDefinition.validateOptions', type: '(options) => string | null', description: 'Optional schema check returning an error string or null before mounting inside an isolated error boundary.' },
          { name: 'createNaturalLanguageAuthoringAdapter(options)', type: 'adapter', description: 'Provider-neutral preview/diff/apply adapter for host-supplied natural-language dashboard edits.' },
          { name: 'DECK_PATCH_JSON_SCHEMA / QUERY_SPEC_JSON_SCHEMA', type: 'JSON Schema', description: 'Zero-dependency JSON Schema Draft 2020-12 definitions describing safe dashboard patches and data query specs.' },
          { name: 'validateDeckPatch(patch) / previewDeckPatch(config, patch, opts?) / applyDeckPatch(target, patch, opts?)', type: 'patch protocol', description: 'Rejects prototype-pollution keys, executes dry-run config validation + schema/query checks, returns a diff summary, and applies changes atomically with undo support (also deck.previewPatch() / deck.applyPatch()).' },
          { name: 'summarizeConfigDiff(before, after)', type: 'string[]', description: 'Produces human-readable summaries of widget and layout changes before applying a proposal.' },
        ],
      },
    ],
  },
];
