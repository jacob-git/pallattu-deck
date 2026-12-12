import {
  PallattuChart,
  createChartTableSyncAdapter,
  createRangeChartAdapter,
  type ChartOptions,
  type ChartType,
  type DataLabelMode,
  type DataLabelPosition,
  type RangeChartAdapter,
  type RangeChartBindingMode,
  type SeriesCurveType,
  type SeriesMarkerShape,
} from '@pallattu/charts';
import { parseCsv } from '@pallattu/data';
import {
  PallattuDeck,
  applyThemeTokensToElement,
  buildChartOptionsFromExplanation,
  buildDeckConfigFromExplanation,
  buildTableOptionsFromExplanation,
  createConfigFromTemplate,
  createDefaultConfig,
  decodeConfigFromHash,
  encodeConfigToHash,
  registerPallattuDeckElement,
  registerTheme,
  type DashboardTemplateId,
  type DeckOpenAnalysisEvent,
  type DeckThemeTokens,
} from '@pallattu/deck';
import { GridInteractionController, type LayoutItem } from '@pallattu/layout';
import { PallattuTable, mountTableAnalysisControls, matchesColumnFilter, type TableColumn, type TableState } from '@pallattu/table';
import { DOC_PAGES } from './docs-content.js';
import { DocsController, initQuickSearch, type SearchEntry } from './docs-ui.js';
import { attachDemoCodeDrawers } from './demo-code.js';
import { initNavDropdowns } from './nav-menus.js';

let transportDemoPromise: Promise<void> | null = null;
function loadTransportDemo(): Promise<void> {
  if (!transportDemoPromise) {
    transportDemoPromise = import('./transport-demo.js').then((m) => m.initStandaloneTransport());
  }
  return transportDemoPromise;
}

let ingestDemoPromise: Promise<void> | null = null;
function loadIngestDemo(): Promise<void> {
  if (!ingestDemoPromise) {
    ingestDemoPromise = import('./ingest-demo.js').then((m) => m.initStandaloneIngest());
  }
  return ingestDemoPromise;
}

let scheduleDemoPromise: Promise<void> | null = null;
function loadScheduleDemo(): Promise<void> {
  if (!scheduleDemoPromise) {
    scheduleDemoPromise = import('./schedule-demo.js').then((m) => m.initStandaloneSchedule());
  }
  return scheduleDemoPromise;
}

let flowDemoPromise: Promise<void> | null = null;
function loadFlowDemo(): Promise<void> {
  if (!flowDemoPromise) {
    flowDemoPromise = import('./flow-demo.js').then((m) => m.initStandaloneFlow());
  }
  return flowDemoPromise;
}

let queryDemoPromise: Promise<void> | null = null;
function loadQueryDemo(): Promise<void> {
  if (!queryDemoPromise) {
    queryDemoPromise = import('./query-demo.js').then((m) => m.initStandaloneQuery());
  }
  return queryDemoPromise;
}

let diffDemoPromise: Promise<void> | null = null;
function loadDiffDemo(): Promise<void> {
  if (!diffDemoPromise) {
    diffDemoPromise = import('./diff-demo.js').then((m) => m.initStandaloneDiff());
  }
  return diffDemoPromise;
}

let formsDemoPromise: Promise<void> | null = null;
function loadFormsDemo(): Promise<void> {
  if (!formsDemoPromise) {
    formsDemoPromise = import('./forms-demo.js').then((m) => m.initStandaloneForms());
  }
  return formsDemoPromise;
}

let exportDemoPromise: Promise<void> | null = null;
function loadExportDemo(): Promise<void> {
  if (!exportDemoPromise) {
    exportDemoPromise = import('./export-demo.js').then((m) => m.initStandaloneExport());
  }
  return exportDemoPromise;
}

let tableWorkspacePromise: Promise<void> | null = null;
function loadTableWorkspaceDemos(): Promise<void> {
  if (!tableWorkspacePromise) {
    tableWorkspacePromise = import('./table-workspace-demos.js').then((m) => m.mountTableWorkspaceDemos());
  }
  return tableWorkspacePromise;
}

let advancedChartPromise: Promise<void> | null = null;
function loadAdvancedChartDemos(): Promise<void> {
  if (!advancedChartPromise) {
    advancedChartPromise = import('./charts-advanced-demos.js').then((m) => m.mountAdvancedChartDemos());
  }
  return advancedChartPromise;
}
import {
  EXPLAIN_ORDERS,
  EXPLAIN_RETURNS,
  makeExplainNumberDemoConfig,
} from './returns-explain-fixture.js';
import {
  RETURNS_DEMO_ORDERS,
  RETURNS_DEMO_RETURNS,
  makeBlankReturnsReportConfig,
  makeFinishedReturnsReportConfig,
} from './returns-report-fixture.js';
import { QUARTERLY_WINDOW_ROWS, makeQuarterlyWindowsConfig } from './windows-report-fixture.js';

registerPallattuDeckElement();

const STORAGE_KEY = 'pallattu-deck-demo-v5';

const toastEl = document.getElementById('demo-toast');
let toastTimer: ReturnType<typeof setTimeout> | null = null;
function showToast(message: string): void {
  if (!toastEl) return;
  toastEl.textContent = message;
  toastEl.style.display = 'block';
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.style.display = 'none';
  }, 2400);
}

type SiteProduct = 'studio' | 'table' | 'charts' | 'transport' | 'ingest' | 'schedule' | 'flow' | 'query' | 'diff' | 'forms' | 'export' | 'layout';

const PRODUCT_INSTALL_COMMANDS: Record<SiteProduct, string> = {
  studio: 'npm i @pallattu/deck',
  table: 'npm i @pallattu/table',
  charts: 'npm i @pallattu/charts',
  transport: 'npm i @pallattu/transport',
  ingest: 'npm i @pallattu/ingest',
  schedule: 'npm i @pallattu/schedule',
  flow: 'npm i @pallattu/flow',
  query: 'npm i @pallattu/query',
  diff: 'npm i @pallattu/diff',
  forms: 'npm i @pallattu/forms',
  export: 'npm i @pallattu/export',
  layout: 'npm i @pallattu/layout',
};

const PRODUCT_LABELS: Record<SiteProduct, string> = {
  studio: 'Deck',
  table: 'Table',
  charts: 'Charts',
  transport: 'Transport',
  ingest: 'Ingest',
  schedule: 'Schedule',
  flow: 'Flow',
  query: 'Query',
  diff: 'Diff',
  forms: 'Forms',
  export: 'Export',
  layout: 'Foundations',
};

let activeProduct: SiteProduct = 'studio';
let activeInstallCommand = PRODUCT_INSTALL_COMMANDS.studio;

function getProductForDoc(docId: string): SiteProduct | null {
  if (docId.startsWith('table-')) return 'table';
  if (docId.startsWith('charts-')) return 'charts';
  if (docId.startsWith('studio-')) return 'studio';
  if (docId.startsWith('transport-')) return 'transport';
  if (docId.startsWith('ingest-')) return 'ingest';
  if (docId.startsWith('schedule-')) return 'schedule';
  if (docId.startsWith('flow-')) return 'flow';
  if (docId.startsWith('query-')) return 'query';
  if (docId.startsWith('diff-')) return 'diff';
  if (docId.startsWith('forms-')) return 'forms';
  if (docId.startsWith('export-')) return 'export';
  return null;
}

// Copy install pill
document.getElementById('btn-copy-install')?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(activeInstallCommand);
  } catch {
    // Ignore clipboard restrictions in non-HTTPS contexts
  }
  const status = document.getElementById('copy-install-status');
  if (status) {
    status.textContent = 'Copied!';
    setTimeout(() => {
      status.textContent = 'Copy';
    }, 1500);
  }
});

const salesRows = [
  { id: 'ORD-101', month: 'Jan', orderDate: '2026-01-08', region: 'North', category: 'Platform', revenue: 42000, units: 14, rep: 'A. Patel' },
  { id: 'ORD-102', month: 'Jan', orderDate: '2026-01-16', region: 'South', category: 'Analytics', revenue: 28500, units: 9, rep: 'M. Chen' },
  { id: 'ORD-103', month: 'Jan', orderDate: '2026-01-24', region: 'West', category: 'Services', revenue: 19200, units: 6, rep: 'R. Alvarez' },
  { id: 'ORD-104', month: 'Feb', orderDate: '2026-02-05', region: 'North', category: 'Analytics', revenue: 36400, units: 12, rep: 'A. Patel' },
  { id: 'ORD-105', month: 'Feb', orderDate: '2026-02-14', region: 'East', category: 'Platform', revenue: 51000, units: 17, rep: 'J. Kim' },
  { id: 'ORD-106', month: 'Feb', orderDate: '2026-02-22', region: 'West', category: 'Platform', revenue: 33800, units: 11, rep: 'R. Alvarez' },
  { id: 'ORD-107', month: 'Mar', orderDate: '2026-03-04', region: 'South', category: 'Services', revenue: 22400, units: 8, rep: 'M. Chen' },
  { id: 'ORD-108', month: 'Mar', orderDate: '2026-03-15', region: 'North', category: 'Platform', revenue: 58900, units: 19, rep: 'A. Patel' },
  { id: 'ORD-109', month: 'Mar', orderDate: '2026-03-26', region: 'East', category: 'Analytics', revenue: 41200, units: 13, rep: 'J. Kim' },
  { id: 'ORD-110', month: 'Apr', orderDate: '2026-04-06', region: 'West', category: 'Analytics', revenue: 46500, units: 15, rep: 'R. Alvarez' },
  { id: 'ORD-111', month: 'Apr', orderDate: '2026-04-17', region: 'South', category: 'Platform', revenue: 39800, units: 13, rep: 'M. Chen' },
  { id: 'ORD-112', month: 'Apr', orderDate: '2026-04-27', region: 'East', category: 'Services', revenue: 27600, units: 10, rep: 'J. Kim' },
  { id: 'ORD-113', month: 'May', orderDate: '2026-05-03', region: 'North', category: 'Services', revenue: 31000, units: 11, rep: 'A. Patel' },
  { id: 'ORD-114', month: 'May', orderDate: '2026-05-14', region: 'West', category: 'Platform', revenue: 62400, units: 21, rep: 'R. Alvarez' },
  { id: 'ORD-115', month: 'May', orderDate: '2026-05-25', region: 'East', category: 'Platform', revenue: 54700, units: 18, rep: 'J. Kim' },
  { id: 'ORD-116', month: 'Jun', orderDate: '2026-06-05', region: 'South', category: 'Analytics', revenue: 48200, units: 16, rep: 'M. Chen' },
  { id: 'ORD-117', month: 'Jun', orderDate: '2026-06-14', region: 'North', category: 'Platform', revenue: 67500, units: 22, rep: 'A. Patel' },
  { id: 'ORD-118', month: 'Jun', orderDate: '2026-06-23', region: 'West', category: 'Services', revenue: 29400, units: 9, rep: 'R. Alvarez' },
];

function makeDefaultDemoConfig() {
  return createDefaultConfig({
    id: 'sales-analytics-v4',
    title: 'Sales Analytics Overview',
    filterControls: [
      { id: 'filter-region', datasetId: 'sales', field: 'region', label: 'Region', kind: 'multiSelect' },
      { id: 'filter-category', datasetId: 'sales', field: 'category', label: 'Category', kind: 'select' },
      { id: 'filter-revenue', datasetId: 'sales', field: 'revenue', label: 'Revenue', kind: 'range' },
      { id: 'filter-date', datasetId: 'sales', field: 'orderDate', label: 'Date', kind: 'dateRange' },
    ],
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
        options: {
          yField: 'totalRevenue',
          kpiLabel: 'Across active selection',
          valueFormat: 'currency',
        },
      },
      {
        id: 'kpi-units',
        type: 'kpi',
        title: 'Units Sold',
        position: { x: 4, y: 0, w: 4, h: 2 },
        query: {
          datasetId: 'sales',
          aggregations: [{ field: 'units', op: 'sum', as: 'totalUnits' }],
        },
        options: {
          yField: 'totalUnits',
          kpiLabel: 'Total licenses & packages',
          valueFormat: 'number',
        },
      },
      {
        id: 'kpi-orders',
        type: 'kpi',
        title: 'Orders',
        position: { x: 8, y: 0, w: 4, h: 2 },
        query: {
          datasetId: 'sales',
          aggregations: [{ field: '*', op: 'count', as: 'orderCount' }],
        },
        options: {
          yField: 'orderCount',
          kpiLabel: 'Click any bar or slice to cross-filter',
          valueFormat: 'number',
        },
      },
      {
        id: 'chart-region',
        type: 'chart',
        title: 'Revenue by Region',
        position: { x: 0, y: 2, w: 6, h: 4 },
        query: {
          datasetId: 'sales',
          groupBy: ['region'],
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
          sort: [{ field: 'revenue', direction: 'desc' }],
        },
        options: {
          chartType: 'bar',
          xField: 'region',
          yField: 'revenue',
          valueFormat: 'currency',
        },
      },
      {
        id: 'chart-monthly-stacked',
        type: 'chart',
        title: 'Monthly Revenue by Category',
        position: { x: 6, y: 2, w: 6, h: 4 },
        query: {
          datasetId: 'sales',
          groupBy: ['month', 'category'],
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
        },
        options: {
          chartType: 'stackedBar',
          xField: 'month',
          seriesField: 'category',
          yField: 'revenue',
          valueFormat: 'currency',
          referenceLine: { value: 120000, label: 'Target $120K' },
        },
      },
      {
        id: 'chart-category',
        type: 'chart',
        title: 'Revenue by Category',
        position: { x: 0, y: 6, w: 4, h: 4 },
        query: {
          datasetId: 'sales',
          groupBy: ['category'],
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
          sort: [{ field: 'revenue', direction: 'desc' }],
        },
        options: {
          chartType: 'donut',
          xField: 'category',
          yField: 'revenue',
          valueFormat: 'currency',
        },
      },
      {
        id: 'table-orders',
        type: 'table',
        title: 'Order Explorer',
        position: { x: 4, y: 6, w: 8, h: 4 },
        query: {
          datasetId: 'sales',
          computedFields: [
            { as: 'unitPrice', op: 'div', left: 'revenue', right: 'units', label: 'Unit Price' },
          ],
          sort: [{ field: 'revenue', direction: 'desc' }],
        },
        options: {
          selectable: true,
          columnFilters: true,
          columns: [
            { key: 'id', label: 'Order ID', width: 100, pinned: 'left' },
            { key: 'orderDate', label: 'Date', width: 100 },
            { key: 'region', label: 'Region', width: 90 },
            { key: 'category', label: 'Category', width: 100 },
            { key: 'rep', label: 'Rep', width: 100 },
            { key: 'units', label: 'Units', width: 70, align: 'right', valueFormat: 'number' },
            {
              key: 'unitPrice',
              label: 'Unit Price',
              width: 95,
              align: 'right',
              valueFormat: 'currency',
              thresholds: [
                { gte: 3100, color: '#059669' },
                { lte: 2900, color: '#dc2626' },
              ],
            },
            {
              key: 'revenue',
              label: 'Revenue',
              width: 115,
              align: 'right',
              valueFormat: 'currency',
              dataBar: true,
            },
          ],
        },
      },
    ],
  });
}

// 1. Full Studio (@pallattu/deck)
const hashConfig = decodeConfigFromHash(window.location.hash);
const savedJson = localStorage.getItem(STORAGE_KEY);
const previewEl = document.getElementById('config-preview')!;

const studioSaveModeSelect = document.getElementById('select-studio-save-mode') as HTMLSelectElement | null;

const QUARTERLY_DRILL_ORDERS = [
  { orderId: 'ORD-301', quarter: 'Q1', region: 'North America', customer: 'Northstar', product: 'Platform', revenue: 42000, status: 'Fulfilled' },
  { orderId: 'ORD-302', quarter: 'Q1', region: 'EMEA', customer: 'Bergmann', product: 'Analytics', revenue: 28000, status: 'Fulfilled' },
  { orderId: 'ORD-303', quarter: 'Q1', region: 'APAC', customer: 'PacificTel', product: 'Services', revenue: 19000, status: 'Fulfilled' },
  { orderId: 'ORD-304', quarter: 'Q2', region: 'North America', customer: 'Solstice', product: 'Platform', revenue: 51000, status: 'Fulfilled' },
  { orderId: 'ORD-305', quarter: 'Q2', region: 'EMEA', customer: 'KlaraPay', product: 'Analytics', revenue: 34000, status: 'Fulfilled' },
  { orderId: 'ORD-306', quarter: 'Q2', region: 'APAC', customer: 'Vanguard', product: 'Platform', revenue: 39000, status: 'Fulfilled' },
  { orderId: 'ORD-307', quarter: 'Q3', region: 'North America', customer: 'Redwood', product: 'Platform', revenue: 64000, status: 'Fulfilled' },
  { orderId: 'ORD-308', quarter: 'Q3', region: 'EMEA', customer: 'Vitesse', product: 'Platform', revenue: 46000, status: 'Pending' },
  { orderId: 'ORD-309', quarter: 'Q3', region: 'EMEA', customer: 'Helios AG', product: 'Analytics', revenue: 31000, status: 'Fulfilled' },
  { orderId: 'ORD-310', quarter: 'Q3', region: 'APAC', customer: 'HarborNet', product: 'Services', revenue: 27000, status: 'Fulfilled' },
  { orderId: 'ORD-311', quarter: 'Q4', region: 'North America', customer: 'Crestline', product: 'Platform', revenue: 72000, status: 'Fulfilled' },
  { orderId: 'ORD-312', quarter: 'Q4', region: 'EMEA', customer: 'NordicCloud', product: 'Analytics', revenue: 49000, status: 'Fulfilled' },
  { orderId: 'ORD-313', quarter: 'Q4', region: 'APAC', customer: 'MetroBank', product: 'Platform', revenue: 44000, status: 'Pending' },
];

function makeQuarterlyDrillConfig() {
  return createDefaultConfig({
    id: 'quarterly-drill-demo',
    title: 'Quarterly Sales Drill Path',
    pages: [
      { id: 'quarterly-overview', title: 'Quarterly Overview' },
      { id: 'order-detail', title: 'Order Detail' },
    ],
    activePageId: 'quarterly-overview',
    filterControls: [
      { id: 'qd-region', datasetId: 'quarterly_orders', field: 'region', label: 'Region', kind: 'select' },
    ],
    actions: [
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
    ],
    widgets: [
      {
        id: 'q-total-kpi',
        type: 'kpi',
        title: 'Total Quarterly Revenue',
        pageId: 'quarterly-overview',
        position: { x: 0, y: 0, w: 4, h: 2 },
        query: {
          datasetId: 'quarterly_orders',
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
        },
        options: { yField: 'revenue', valueFormat: 'currency', kpiLabel: 'Click any quarter to drill' },
      },
      {
        id: 'q-revenue-chart',
        type: 'chart',
        title: 'Quarterly Revenue (Select Quarter to Open Orders)',
        pageId: 'quarterly-overview',
        position: { x: 4, y: 0, w: 8, h: 4 },
        query: {
          datasetId: 'quarterly_orders',
          groupBy: ['quarter'],
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
          sort: [{ field: 'quarter', direction: 'asc' }],
        },
        options: {
          chartType: 'bar',
          xField: 'quarter',
          yField: 'revenue',
          valueFormat: 'currency',
          showLegend: false,
        },
      },
      {
        id: 'q-detail-kpi',
        type: 'kpi',
        title: 'Selected Orders Revenue',
        pageId: 'order-detail',
        position: { x: 0, y: 0, w: 4, h: 2 },
        query: {
          datasetId: 'quarterly_orders',
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
        },
        options: { yField: 'revenue', valueFormat: 'currency', kpiLabel: 'Filtered by drill selection' },
      },
      {
        id: 'q-order-table',
        type: 'table',
        title: 'Matching Quarter Orders',
        pageId: 'order-detail',
        position: { x: 0, y: 2, w: 12, h: 5 },
        query: { datasetId: 'quarterly_orders' },
        options: {
          searchable: true,
          exportable: true,
          columns: [
            { key: 'orderId', label: 'Order ID', width: 110 },
            { key: 'quarter', label: 'Quarter', width: 90 },
            { key: 'region', label: 'Region', width: 130 },
            { key: 'customer', label: 'Customer', width: 140 },
            { key: 'product', label: 'Product', width: 120 },
            { key: 'status', label: 'Status', width: 110 },
            { key: 'revenue', label: 'Revenue', align: 'right', valueFormat: 'currency' },
          ],
        },
      },
    ],
  });
}

const REGIONAL_BOOKMARK_ORDERS = [
  { orderId: 'ORD-401', region: 'North America', customer: 'Northstar', product: 'Platform', status: 'On Time', revenue: 64000 },
  { orderId: 'ORD-402', region: 'North America', customer: 'Crestline', product: 'Analytics', status: 'On Time', revenue: 48000 },
  { orderId: 'ORD-403', region: 'EMEA', customer: 'Vitesse', product: 'Platform', status: 'Delayed', revenue: 52000 },
  { orderId: 'ORD-404', region: 'EMEA', customer: 'Helios AG', product: 'Analytics', status: 'Delayed', revenue: 37000 },
  { orderId: 'ORD-405', region: 'EMEA', customer: 'Bergmann', product: 'Services', status: 'On Time', revenue: 29000 },
  { orderId: 'ORD-406', region: 'EMEA', customer: 'NordicCloud', product: 'Platform', status: 'Escalated', revenue: 61000 },
  { orderId: 'ORD-407', region: 'APAC', customer: 'PacificTel', product: 'Platform', status: 'Delayed', revenue: 33000 },
  { orderId: 'ORD-408', region: 'APAC', customer: 'Vanguard', product: 'Services', status: 'On Time', revenue: 41000 },
  { orderId: 'ORD-409', region: 'North America', customer: 'Solstice', product: 'Services', status: 'Delayed', revenue: 24000 },
];

function makeNamedViewsConfig() {
  return createDefaultConfig({
    id: 'named-views-demo',
    title: 'Operations Exceptions & Named Views',
    pages: [
      { id: 'national-overview', title: 'National Overview' },
      { id: 'regional-exceptions', title: 'Regional Exceptions' },
    ],
    activePageId: 'national-overview',
    activeBookmarkId: 'bm-national',
    filterControls: [
      { id: 'nv-region', datasetId: 'regional_orders', field: 'region', label: 'Region', kind: 'select' },
    ],
    bookmarks: [
      {
        id: 'bm-national',
        name: 'National Overview',
        description: 'All regions summary across National Overview page',
        activePageId: 'national-overview',
        filters: [],
        widgetStates: {},
        scope: { includePage: true, includeFilters: true, includeWidgetStates: true },
      },
      {
        id: 'bm-regional-exceptions',
        name: 'Regional Exceptions',
        description: 'EMEA delayed shipments sorted by revenue on Exceptions page',
        activePageId: 'regional-exceptions',
        filters: [
          {
            id: 'nv-region',
            datasetId: 'regional_orders',
            field: 'region',
            operator: 'eq',
            value: 'EMEA',
            scope: 'dataset',
            targetDatasetId: 'regional_orders',
            provenance: { source: 'filter-bar', label: 'Region' },
          },
        ],
        widgetStates: {
          'nv-exceptions-table': {
            searchQuery: 'Delayed',
            sorts: [{ key: 'revenue', direction: 'desc' }],
          },
        },
        scope: { includePage: true, includeFilters: true, includeWidgetStates: true },
      },
    ],
    widgets: [
      {
        id: 'nv-kpi-national',
        type: 'kpi',
        title: 'National Order Revenue',
        pageId: 'national-overview',
        position: { x: 0, y: 0, w: 4, h: 2 },
        query: {
          datasetId: 'regional_orders',
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
        },
        options: { yField: 'revenue', valueFormat: 'currency', kpiLabel: 'Switch views above' },
      },
      {
        id: 'nv-region-chart',
        type: 'chart',
        title: 'Revenue by Region',
        pageId: 'national-overview',
        position: { x: 4, y: 0, w: 8, h: 4 },
        query: {
          datasetId: 'regional_orders',
          groupBy: ['region'],
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
        },
        options: { chartType: 'bar', xField: 'region', yField: 'revenue', valueFormat: 'currency' },
      },
      {
        id: 'nv-overview-table',
        type: 'table',
        title: 'All Regional Orders',
        pageId: 'national-overview',
        position: { x: 0, y: 4, w: 12, h: 4 },
        query: { datasetId: 'regional_orders' },
        options: {
          searchable: true,
          columns: [
            { key: 'orderId', label: 'Order ID', width: 110 },
            { key: 'region', label: 'Region', width: 130 },
            { key: 'customer', label: 'Customer', width: 140 },
            { key: 'status', label: 'Status', width: 110 },
            { key: 'revenue', label: 'Revenue', align: 'right', valueFormat: 'currency' },
          ],
        },
      },
      {
        id: 'nv-kpi-exceptions',
        type: 'kpi',
        title: 'Filtered Exceptions Revenue',
        pageId: 'regional-exceptions',
        position: { x: 0, y: 0, w: 4, h: 2 },
        query: {
          datasetId: 'regional_orders',
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
        },
        options: { yField: 'revenue', valueFormat: 'currency', kpiLabel: 'Regional bookmark active' },
      },
      {
        id: 'nv-exceptions-table',
        type: 'table',
        title: 'Regional Exceptions Queue',
        pageId: 'regional-exceptions',
        position: { x: 0, y: 2, w: 12, h: 5 },
        query: { datasetId: 'regional_orders' },
        options: {
          searchable: true,
          exportable: true,
          columns: [
            { key: 'orderId', label: 'Order ID', width: 110 },
            { key: 'region', label: 'Region', width: 130 },
            { key: 'customer', label: 'Customer', width: 140 },
            { key: 'product', label: 'Product', width: 120 },
            { key: 'status', label: 'Status', width: 110 },
            { key: 'revenue', label: 'Revenue', align: 'right', valueFormat: 'currency' },
          ],
        },
      },
    ],
  });
}

const PARAM_DEMO_ROWS = [
  { quarter: '2026-Q1', region: 'North America', revenue: 110000, margin: 44000 },
  { quarter: '2026-Q1', region: 'EMEA', revenue: 85000, margin: 34000 },
  { quarter: '2026-Q2', region: 'North America', revenue: 125000, margin: 52000 },
  { quarter: '2026-Q2', region: 'EMEA', revenue: 95000, margin: 41000 },
  { quarter: '2026-Q3', region: 'North America', revenue: 105000, margin: 43000 },
  { quarter: '2026-Q3', region: 'EMEA', revenue: 70000, margin: 29000 },
  { quarter: '2026-Q4', region: 'North America', revenue: 145000, margin: 64000 },
  { quarter: '2026-Q4', region: 'EMEA', revenue: 105000, margin: 47000 },
];

function makeParametersDemoConfig() {
  return createDefaultConfig({
    id: 'parameters-demo',
    title: 'Typed Parameters & Conditional Presentation',
    parameters: [
      {
        id: 'metric',
        label: 'Metric',
        type: 'string',
        defaultValue: 'revenue',
        allowedValues: [
          { value: 'revenue', label: 'Revenue' },
          { value: 'margin', label: 'Gross Margin' },
        ],
      },
      {
        id: 'target',
        label: 'Quarterly Target',
        type: 'number',
        defaultValue: 180000,
        min: 50000,
        max: 500000,
        step: 10000,
      },
      {
        id: 'showDetail',
        label: 'Show Detail Breakdown',
        type: 'boolean',
        defaultValue: false,
      },
    ],
    parameterValues: {
      metric: 'revenue',
      target: 180000,
      showDetail: false,
    },
    widgets: [
      {
        id: 'param-kpi',
        type: 'kpi',
        title: 'Total {{paramLabel.metric}}',
        position: { x: 0, y: 0, w: 4, h: 2 },
        query: {
          datasetId: 'param_metrics',
          aggregations: [{ field: '$param.metric', op: 'sum', as: 'selected_total' }],
        },
        options: {
          yField: 'selected_total',
          valueFormat: 'currency',
          palette: 'ocean',
          kpiLabel: 'Target: {{param.target}}',
        },
        conditionalPresentation: [
          {
            id: 'margin-tone',
            when: { parameterId: 'metric', operator: 'eq', value: 'margin' },
            options: {
              palette: 'emerald',
              kpiLabel: 'Margin Focus (Target: {{param.target}})',
            },
            tone: 'positive',
          },
        ],
      },
      {
        id: 'param-chart',
        type: 'chart',
        title: 'Quarterly {{paramLabel.metric}} vs Target',
        position: { x: 4, y: 0, w: 8, h: 4 },
        query: {
          datasetId: 'param_metrics',
          groupBy: ['quarter'],
          aggregations: [{ field: '$param.metric', op: 'sum', as: 'metric_total' }],
          postCalculatedFields: [
            {
              as: 'variance',
              label: 'Variance vs Target',
              expression: 'metric_total - param.target',
            },
          ],
          sort: [{ field: 'quarter', direction: 'asc' }],
        },
        options: {
          chartType: 'bar',
          xField: 'quarter',
          yField: 'metric_total',
          valueFormat: 'currency',
          palette: 'ocean',
          referenceLine: { value: '$param.target', label: 'Target {{param.target}}' },
        },
        conditionalPresentation: [
          {
            id: 'chart-margin-style',
            when: { parameterId: 'metric', operator: 'eq', value: 'margin' },
            options: { palette: 'emerald' },
            tone: 'positive',
          },
        ],
      },
      {
        id: 'param-detail-table',
        type: 'table',
        title: 'Quarterly {{paramLabel.metric}} & Target Variance',
        position: { x: 0, y: 4, w: 12, h: 4 },
        visibleWhen: { parameterId: 'showDetail', operator: 'isTrue' },
        query: {
          datasetId: 'param_metrics',
          groupBy: ['quarter', 'region'],
          aggregations: [{ field: '$param.metric', op: 'sum', as: 'selected_total' }],
          postCalculatedFields: [
            {
              as: 'variance',
              label: 'Variance vs Target',
              expression: 'selected_total - param.target',
            },
          ],
          sort: [
            { field: 'quarter', direction: 'asc' },
            { field: 'region', direction: 'asc' },
          ],
        },
        options: {
          searchable: true,
          columns: [
            { key: 'quarter', label: 'Quarter', width: 120 },
            { key: 'region', label: 'Region', width: 150 },
            { key: 'selected_total', label: 'Selected Metric', align: 'right', valueFormat: 'currency' },
            { key: 'variance', label: 'Variance vs Target', align: 'right', valueFormat: 'currency' },
          ],
        },
      },
    ],
  });
}

function makePageCompositionConfig() {
  return createDefaultConfig({
    id: 'page-composition-demo',
    title: 'Board Packet: Page Composition & Print',
    sections: [
      {
        id: 'sec-summary',
        title: 'Executive Summary',
        description: 'Top-line revenue snapshot and board commentary',
        order: 0,
        collapsible: true,
      },
      {
        id: 'sec-performance',
        title: 'Regional Performance',
        description: 'Quarter-over-quarter regional revenue breakdown',
        order: 1,
        collapsible: true,
      },
      {
        id: 'sec-appendix',
        title: 'Order Audit Appendix',
        description: 'Starts on a dedicated printed page with repeated header',
        order: 2,
        collapsible: true,
        pageBreakBefore: true,
      },
    ],
    narrowLayout: [
      { widgetId: 'comp-kpi', order: 0 },
      { widgetId: 'comp-chart', order: 1 },
      { widgetId: 'comp-table', order: 2 },
      { widgetId: 'comp-note', order: 3, hidden: true },
    ],
    pagination: {
      pageSize: 'letter',
      orientation: 'portrait',
      repeatHeader: '{{title}} | Page {{page}} of {{pageCount}}',
      repeatFooter: 'Pallattu Board Packet | Page {{page}} of {{pageCount}}',
      maxRowsPerPage: 8,
      showPageNumbers: true,
    },
    widgets: [
      {
        id: 'comp-kpi',
        type: 'kpi',
        title: 'Total Revenue',
        sectionId: 'sec-summary',
        position: { x: 0, y: 0, w: 4, h: 2 },
        query: {
          datasetId: 'param_metrics',
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
        },
        options: {
          yField: 'revenue',
          valueFormat: 'currency',
          kpiLabel: 'FY 2026 Combined',
        },
      },
      {
        id: 'comp-note',
        type: 'text',
        title: 'Desktop Executive Note',
        sectionId: 'sec-summary',
        position: { x: 4, y: 0, w: 8, h: 2 },
        options: {
          content:
            'This desktop summary block is hidden on narrow screens while the KPI, chart, and audit table stack in custom priority order.',
        },
      },
      {
        id: 'comp-chart',
        type: 'chart',
        title: 'Quarterly Revenue by Region',
        sectionId: 'sec-performance',
        position: { x: 0, y: 2, w: 12, h: 4 },
        query: {
          datasetId: 'param_metrics',
          groupBy: ['quarter', 'region'],
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
          sort: [{ field: 'quarter', direction: 'asc' }],
        },
        options: {
          chartType: 'stackedBar',
          xField: 'quarter',
          yField: 'revenue',
          seriesField: 'region',
          valueFormat: 'currency',
          palette: 'ocean',
        },
      },
      {
        id: 'comp-table',
        type: 'table',
        title: 'Regional Order Audit',
        sectionId: 'sec-appendix',
        position: { x: 0, y: 6, w: 12, h: 4 },
        query: {
          datasetId: 'param_metrics',
          sort: [{ field: 'quarter', direction: 'asc' }],
        },
        options: {
          searchable: true,
          exportable: true,
          columns: [
            { key: 'quarter', label: 'Quarter', width: 120 },
            { key: 'region', label: 'Region', width: 150 },
            { key: 'revenue', label: 'Revenue', align: 'right', valueFormat: 'currency' },
            { key: 'margin', label: 'Gross Margin', align: 'right', valueFormat: 'currency' },
          ],
        },
      },
    ],
  });
}

const explainAnalysisDialog = document.getElementById('explain-analysis-modal') as HTMLDialogElement | null;
const explainAnalysisTitle = document.getElementById('explain-analysis-title');
const explainAnalysisMeta = document.getElementById('explain-analysis-meta');
const explainAnalysisMount = document.getElementById('explain-analysis-mount');
let carriedAnalysisCleanup: (() => void) | null = null;

function closeCarriedAnalysisModal(): void {
  carriedAnalysisCleanup?.();
  carriedAnalysisCleanup = null;
  if (explainAnalysisDialog?.open) {
    explainAnalysisDialog.close();
  }
}

document.getElementById('btn-explain-analysis-close')?.addEventListener('click', closeCarriedAnalysisModal);
explainAnalysisDialog?.addEventListener('close', () => {
  carriedAnalysisCleanup?.();
  carriedAnalysisCleanup = null;
});

function handleOpenCarriedAnalysis(event: DeckOpenAnalysisEvent): void {
  if (event.target === 'studio') {
    const carriedConfig = buildDeckConfigFromExplanation(event.explanation, event.question);
    if (event.question.datasetId === 'explain_orders') {
      carriedConfig.relationships = makeExplainNumberDemoConfig().relationships;
    }
    deck.closeExplainDrawer();
    deck.loadConfig(carriedConfig);
    deck.setMode('view');
    showToast(`Opened Studio analysis for ${event.explanation.title}`);
    return;
  }

  if (!explainAnalysisDialog || !explainAnalysisMount) return;
  carriedAnalysisCleanup?.();
  carriedAnalysisCleanup = null;
  explainAnalysisMount.innerHTML = '';

  const groupingSummary =
    event.explanation.grouping.length > 0
      ? event.explanation.grouping.map((g) => `${g.field}=${String(g.value)}`).join(', ')
      : 'None';
  const filterCount = event.explanation.activeFilters.length;
  if (explainAnalysisMeta) {
    explainAnalysisMeta.textContent = `Measure: ${event.explanation.measureLabel} | Grouping: ${groupingSummary} | Carried filters: ${filterCount}${event.explanation.splitByField ? ` | Split by: ${event.explanation.splitByField}` : ''}`;
  }

  if (event.target === 'table') {
    if (explainAnalysisTitle) {
      explainAnalysisTitle.textContent = `Table View: ${event.explanation.title}`;
    }
    const tableOpts = buildTableOptionsFromExplanation(event.explanation);
    const tbl = new PallattuTable(explainAnalysisMount, {
      rows: tableOpts.rows,
      columns: tableOpts.columns.map((c) => ({ key: c.key, label: c.label })),
      searchable: true,
      exportable: true,
      height: 360,
    });
    carriedAnalysisCleanup = () => tbl.destroy();
  } else {
    if (explainAnalysisTitle) {
      explainAnalysisTitle.textContent = `Chart View: ${event.explanation.title}`;
    }
    const chartOpts = buildChartOptionsFromExplanation(event.explanation);
    const ch = new PallattuChart(explainAnalysisMount, {
      ...chartOpts,
      height: 340,
      dataLabels: 'all',
    });
    carriedAnalysisCleanup = () => ch.destroy();
  }

  if (!explainAnalysisDialog.open) {
    explainAnalysisDialog.showModal();
  }
}

const WORKSPACE_OPS_ROWS = [
  { id: 'OP-1', account: 'Northstar Systems', region: 'North', revenue: 145000, trend: [92, 108, 114, 132, 145] },
  { id: 'OP-2', account: 'Meridian Labs', region: 'West', revenue: 98000, trend: [71, 74, 82, 89, 98] },
  { id: 'OP-3', account: 'Harbor Health', region: 'East', revenue: 182000, trend: [154, 160, 168, 179, 182] },
  { id: 'OP-4', account: 'Canyon Logistics', region: 'South', revenue: 64000, trend: [51, 49, 54, 60, 64] },
];

const WORKSPACE_FLOW_ROWS = [
  { source: 'Organic', target: 'Enterprise', value: 420 },
  { source: 'Organic', target: 'Pro', value: 640 },
  { source: 'Paid', target: 'Enterprise', value: 280 },
  { source: 'Paid', target: 'Pro', value: 390 },
  { source: 'Enterprise', target: 'Renewed', value: 620 },
  { source: 'Enterprise', target: 'Churned', value: 80 },
  { source: 'Pro', target: 'Renewed', value: 870 },
  { source: 'Pro', target: 'Churned', value: 160 },
];

const deck = new PallattuDeck({
  config: hashConfig ?? savedJson ?? makeDefaultDemoConfig(),
  enableExplain: true,
  datasets: [
    { id: 'sales', name: 'Sales Orders', rows: salesRows },
    { id: 'orders', name: 'Orders (Returns Demo)', rows: RETURNS_DEMO_ORDERS },
    { id: 'returns', name: 'Returns (Returns Demo)', rows: RETURNS_DEMO_RETURNS },
    { id: 'explain_orders', name: 'Orders (Explain 8% Demo)', rows: EXPLAIN_ORDERS },
    { id: 'explain_returns', name: 'Returns (Explain 8% Demo)', rows: EXPLAIN_RETURNS },
    { id: 'quarterly_windows', name: 'Quarterly Revenue (Windows)', rows: QUARTERLY_WINDOW_ROWS },
    { id: 'quarterly_orders', name: 'Quarterly Orders (Drill Demo)', rows: QUARTERLY_DRILL_ORDERS },
    { id: 'regional_orders', name: 'Regional Orders (Named Views)', rows: REGIONAL_BOOKMARK_ORDERS },
    { id: 'param_metrics', name: 'Quarterly Metrics (Parameters)', rows: PARAM_DEMO_ROWS },
    { id: 'workspace_ops', name: 'Operations Accounts (Workspace)', rows: WORKSPACE_OPS_ROWS },
    { id: 'workspace_flow', name: 'Pipeline Conversion Flow', rows: WORKSPACE_FLOW_ROWS },
  ],
  mode: 'view',
  onOpenAnalysis: handleOpenCarriedAnalysis,
  async onSave(config, meta) {
    const mode = studioSaveModeSelect?.value ?? 'instant';
    if (mode === 'slow') {
      await new Promise((r) => setTimeout(r, 500));
    } else if (mode === 'conflict') {
      await new Promise((r) => setTimeout(r, 120));
      showToast('Save conflict: server revision is ahead. Switch save mode to Instant and retry.');
      return { conflict: true, revision: meta.revision + 2, message: 'Server has a newer revision' };
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    syncPreview();
    showToast(`Saved dashboard (rev ${meta.revision + 1})`);
    return { revision: meta.revision + 1 };
  },
  onDrillThrough(ev) {
    showToast(`Drill-through: ${ev.field} = ${String(ev.value)}`);
  },
});

// Register runnable custom widget matching the Studio Modeling & Widgets API guide
deck.registerWidget({
  type: 'status-banner',
  label: 'Status Banner',
  defaultSize: { w: 12, h: 2 },
  validateOptions: (opts) => {
    const msg = opts?.message;
    return typeof msg === 'string' && msg.trim().length > 0
      ? null
      : 'options.message must be a non-empty string';
  },
  mount(ctx) {
    const el = document.createElement('div');
    el.className = 'demo-status-banner-widget';
    el.style.cssText =
      'display:flex;align-items:center;justify-content:space-between;gap:12px;height:100%;padding:12px 16px;border-radius:8px;background:var(--pd-surface-subtle);border:1px solid var(--pd-border);font-size:13px;';
    const render = (widget: typeof ctx.widget) => {
      const msg = String(widget.options?.message ?? 'All systems operational');
      const severity = String(widget.options?.severity ?? 'ok');
      el.innerHTML = `<strong>Custom Widget (status-banner)</strong><span>${msg}</span><span style="padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:var(--accent-soft);color:var(--accent);">${severity}</span>`;
    };
    render(ctx.widget);
    ctx.container.appendChild(el);
    return {
      update(nextWidget) {
        render(nextWidget);
      },
      destroy() {
        el.remove();
      },
    };
  },
});

document.getElementById('btn-add-custom-widget')?.addEventListener('click', () => {
  deck.addWidget({
    id: `custom-banner-${Date.now()}`,
    type: 'status-banner',
    title: 'System Status (Custom Plugin)',
    options: { message: 'All regional pipelines healthy (custom WidgetDefinition)', severity: 'Healthy' },
  });
  showToast('Added runnable status-banner custom widget');
});

document.getElementById('btn-add-invalid-widget')?.addEventListener('click', () => {
  deck.addWidget({
    id: `invalid-banner-${Date.now()}`,
    type: 'status-banner',
    title: 'Invalid Custom Widget (Isolated Error)',
    options: { message: '' },
  });
  showToast('Added status-banner with invalid options to demonstrate error isolation');
});

function syncPreview(): void {
  previewEl.textContent = deck.exportConfigJSON(true);
}

deck.on('change', syncPreview);
deck.mount('#deck-mount');
syncPreview();

// Sync outer body theme if restored config was dark
if (deck.exportConfig().theme === 'dark') {
  document.body.classList.add('dark');
}

// Template selector
const templateSelect = document.getElementById('select-template') as HTMLSelectElement | null;
const returnsGuideBanner = document.getElementById('returns-guide-banner');
const returnsGuideTitle = document.getElementById('returns-guide-title');

function syncReturnsGuideBanner(templateVal: string): void {
  const isReturns = templateVal === 'returns-finished' || templateVal === 'returns-blank';
  if (returnsGuideBanner) {
    returnsGuideBanner.style.display = isReturns ? 'block' : 'none';
  }
  if (returnsGuideTitle) {
    returnsGuideTitle.textContent =
      templateVal === 'returns-blank'
        ? 'Returns Report Walkthrough: Blank Starting Point (Edit Mode)'
        : 'Returns Report Walkthrough: Finished Report (orders + returns)';
  }
}

templateSelect?.addEventListener('change', () => {
  const val = templateSelect.value;
  if (val === 'default') {
    deck.loadConfig(makeDefaultDemoConfig());
    deck.setMode('view');
  } else if (val === 'returns-finished') {
    deck.loadConfig(makeFinishedReturnsReportConfig());
    deck.setMode('view');
  } else if (val === 'returns-blank') {
    deck.loadConfig(makeBlankReturnsReportConfig());
    deck.setMode('edit');
  } else if (val === 'windows-yoy') {
    deck.loadConfig(makeQuarterlyWindowsConfig());
    deck.setMode('view');
  } else if (val === 'quarterly-drill') {
    deck.loadConfig(makeQuarterlyDrillConfig());
    deck.setMode('view');
  } else if (val === 'named-views') {
    deck.loadConfig(makeNamedViewsConfig());
    deck.setMode('view');
  } else if (val === 'parameters') {
    deck.loadConfig(makeParametersDemoConfig());
    deck.setMode('view');
  } else if (val === 'page-composition') {
    deck.loadConfig(makePageCompositionConfig());
    deck.setMode('view');
  } else if (val === 'explain-number') {
    deck.loadConfig(makeExplainNumberDemoConfig());
    deck.setMode('view');
  } else if (val === 'workspace-ops') {
    deck.loadConfig(
      createConfigFromTemplate('workspace-ops', {
        datasetId: 'workspace_ops',
        flowDatasetId: 'workspace_flow',
        dimensionField: 'region',
        measureField: 'revenue',
      })
    );
    deck.setMode('view');
  } else {
    deck.loadConfig(
      createConfigFromTemplate(val as DashboardTemplateId, {
        datasetId: 'sales',
        dimensionField: 'region',
        measureField: 'revenue',
      })
    );
  }
  syncReturnsGuideBanner(val);
  if (document.body.classList.contains('studio-subpage-mode')) {
    syncStudioSubpageHeader(val);
    if (!window.location.hash.startsWith('#deck=')) {
      window.history.replaceState(null, '', `#studio/${val}`);
    }
  }
  showToast(`Loaded template: ${templateSelect.options[templateSelect.selectedIndex]?.text ?? val}`);
});

document.getElementById('btn-returns-load-finished')?.addEventListener('click', () => {
  if (templateSelect) {
    templateSelect.value = 'returns-finished';
    templateSelect.dispatchEvent(new Event('change'));
  }
});

document.getElementById('btn-returns-load-blank')?.addEventListener('click', () => {
  if (templateSelect) {
    templateSelect.value = 'returns-blank';
    templateSelect.dispatchEvent(new Event('change'));
  }
});

document.getElementById('btn-returns-reopen')?.addEventListener('click', () => {
  const json = deck.exportConfigJSON(false);
  localStorage.setItem(STORAGE_KEY, json);
  deck.loadConfig(json);
  deck.setMode('view');
  syncPreview();
  showToast('Saved JSON and reopened report against host datasets');
});

// Import/Export JSON modal
const modal = document.getElementById('json-modal') as HTMLDialogElement;
const jsonTextarea = document.getElementById('json-textarea') as HTMLTextAreaElement;
const jsonError = document.getElementById('json-error')!;

document.getElementById('btn-json-modal')?.addEventListener('click', () => {
  jsonError.textContent = '';
  jsonTextarea.value = deck.exportConfigJSON(true);
  modal.showModal();
});

document.getElementById('btn-json-close')?.addEventListener('click', () => modal.close());

document.getElementById('btn-json-apply')?.addEventListener('click', () => {
  try {
    deck.loadConfig(jsonTextarea.value);
    localStorage.setItem(STORAGE_KEY, deck.exportConfigJSON(false));
    jsonError.textContent = '';
    modal.close();
    showToast('Loaded JSON config into Studio');
  } catch (err) {
    jsonError.textContent = err instanceof Error ? err.message : String(err);
  }
});

document.getElementById('btn-reset-demo')?.addEventListener('click', () => {
  localStorage.removeItem(STORAGE_KEY);
  if (window.location.hash) {
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  deck.loadConfig(makeDefaultDemoConfig());
  if (templateSelect) templateSelect.value = 'default';
  syncReturnsGuideBanner('default');
  document.body.classList.remove('dark');
  showToast('Demo reset to defaults');
});

const shareBtn = document.getElementById('btn-share-link');
shareBtn?.addEventListener('click', async () => {
  const hash = encodeConfigToHash(deck.exportConfig());
  history.replaceState(null, '', hash);
  try {
    await navigator.clipboard.writeText(window.location.href);
  } catch {
    // Clipboard may be unavailable in non-HTTPS contexts
  }
  const orig = shareBtn.textContent;
  shareBtn.textContent = 'Link Copied!';
  setTimeout(() => {
    shareBtn.textContent = orig;
  }, 1500);
});

const BRAND_PRESETS: Record<
  string,
  { light: DeckThemeTokens; dark: DeckThemeTokens }
> = {
  default: {
    light: {},
    dark: {},
  },
  emerald: {
    light: {
      accent: '#059669',
      accentHover: '#047857',
      bg: '#f0fdf4',
      surface: '#ffffff',
      surfaceSubtle: '#ecfdf5',
      border: '#bbf7d0',
      radius: '10px',
      chartColors: ['#059669', '#0d9488', '#0284c7', '#65a30d', '#d97706', '#0f766e'],
    },
    dark: {
      accent: '#10b981',
      accentHover: '#059669',
      bg: '#052e16',
      surface: '#064e3b',
      surfaceSubtle: '#065f46',
      border: '#047857',
      radius: '10px',
      chartColors: ['#34d399', '#2dd4bf', '#38bdf8', '#a3e635', '#fbbf24', '#5eead4'],
    },
  },
  terracotta: {
    light: {
      fontFamily: 'Georgia, "Times New Roman", serif',
      accent: '#c2410c',
      accentHover: '#9a3412',
      bg: '#fffbeb',
      surface: '#fffdfa',
      surfaceSubtle: '#fef3c7',
      border: '#fde68a',
      text: '#292524',
      textMuted: '#78716c',
      radius: '4px',
      chartColors: ['#c2410c', '#b45309', '#be123c', '#0f766e', '#6d28d9', '#4d7c0f'],
    },
    dark: {
      fontFamily: 'Georgia, "Times New Roman", serif',
      accent: '#fb923c',
      accentHover: '#f97316',
      bg: '#1c1917',
      surface: '#292524',
      surfaceSubtle: '#44403c',
      border: '#57534e',
      text: '#fafaf9',
      textMuted: '#a8a29e',
      radius: '4px',
      chartColors: ['#fb923c', '#fbbf24', '#fb7185', '#2dd4bf', '#a78bfa', '#a3e635'],
    },
  },
  'high-contrast': {
    light: {
      accent: '#000000',
      accentHover: '#1f2937',
      accentText: '#ffffff',
      bg: '#ffffff',
      surface: '#ffffff',
      surfaceSubtle: '#f3f4f6',
      border: '#111827',
      text: '#000000',
      textMuted: '#1f2937',
      radius: '2px',
      chartColors: ['#000000', '#1d4ed8', '#b91c1c', '#047857', '#7c2d12', '#6d28d9'],
    },
    dark: {
      accent: '#facc15',
      accentHover: '#eab308',
      accentText: '#000000',
      bg: '#000000',
      surface: '#0a0a0a',
      surfaceSubtle: '#171717',
      border: '#facc15',
      text: '#ffffff',
      textMuted: '#e5e7eb',
      radius: '2px',
      chartColors: ['#facc15', '#38bdf8', '#f87171', '#4ade80', '#c084fc', '#fb923c'],
    },
  },
};

for (const [brandId, modes] of Object.entries(BRAND_PRESETS)) {
  if (brandId === 'default') continue;
  registerTheme({ name: `${brandId}-light`, base: 'light', tokens: modes.light });
  registerTheme({ name: `${brandId}-dark`, base: 'dark', tokens: modes.dark });
}

let activeBrand = 'default';
let isDarkMode = deck.exportConfig().theme?.endsWith('dark') ?? false;
let appliedRootThemeProps: string[] = [];
const mountedDemoCharts: PallattuChart[] = [];

function applyActiveDemoTheme(): void {
  const mode: 'light' | 'dark' = isDarkMode ? 'dark' : 'light';
  document.body.classList.toggle('dark', isDarkMode);

  const presetTokens = BRAND_PRESETS[activeBrand]?.[mode] ?? {};
  appliedRootThemeProps = applyThemeTokensToElement(
    document.documentElement,
    activeBrand === 'default' ? null : presetTokens,
    appliedRootThemeProps
  );
  if (activeBrand !== 'default' && presetTokens.accent) {
    document.documentElement.style.setProperty('--accent', presetTokens.accent);
  } else {
    document.documentElement.style.removeProperty('--accent');
  }

  const deckThemeName = activeBrand === 'default' ? mode : `${activeBrand}-${mode}`;
  deck.setTheme(deckThemeName);

  // Re-render mounted standalone SVG charts so they pick up new --pd-chart-* variables
  mountedDemoCharts.forEach((c) => c.resize());
  window.dispatchEvent(new Event('resize'));
}

document.getElementById('btn-toggle-theme')?.addEventListener('click', () => {
  isDarkMode = !isDarkMode;
  applyActiveDemoTheme();
});

const brandSelect = document.getElementById('select-brand-theme') as HTMLSelectElement | null;
brandSelect?.addEventListener('change', () => {
  activeBrand = brandSelect.value || 'default';
  applyActiveDemoTheme();
  showToast(`Switched brand theme: ${activeBrand}`);
});

// Load CSV / JSON file into live DataEngine
const fileInput = document.getElementById('input-csv-file') as HTMLInputElement;
document.getElementById('btn-load-csv')?.addEventListener('click', () => fileInput.click());
fileInput?.addEventListener('change', async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  const text = await file.text();
  const baseName = file.name.replace(/\.(csv|json)$/i, '');
  const datasetId = baseName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'uploaded-data';

  let rows: Record<string, unknown>[];
  if (file.name.toLowerCase().endsWith('.json')) {
    const parsed = JSON.parse(text);
    rows = Array.isArray(parsed) ? parsed : [];
  } else {
    rows = parseCsv(text);
  }

  if (rows.length > 0) {
    const registered = deck.registerDataset({ id: datasetId, name: baseName, rows });
    const firstDim = registered.schema.find((f) => f.role === 'dimension')?.name;
    const firstMeasure = registered.schema.find((f) => f.role === 'measure')?.name;

    if (firstDim && firstMeasure) {
      deck.addWidget({
        id: `w-${datasetId}-chart-${Date.now().toString(36)}`,
        type: 'chart',
        title: `${baseName}: ${firstMeasure} by ${firstDim}`,
        query: {
          datasetId,
          groupBy: [firstDim],
          aggregations: [{ field: firstMeasure, op: 'sum', as: firstMeasure }],
        },
        options: { chartType: 'bar', xField: firstDim, yField: firstMeasure },
      });
    }

    deck.addWidget({
      id: `w-${datasetId}-table-${Date.now().toString(36)}`,
      type: 'table',
      title: `${baseName} (${rows.length.toLocaleString()} rows)`,
      query: { datasetId },
    });
    showToast(`Loaded ${rows.length.toLocaleString()} rows from ${file.name}`);
  }
  fileInput.value = '';
});

// 2. Standalone Charts Gallery (lazy-initialized on tab click)
let chartsInitialized = false;
function initStandaloneCharts(): void {
  void loadAdvancedChartDemos();
  if (chartsInitialized) return;
  chartsInitialized = true;

  // Featured Interactive Explorer (C1 + C2 + C3)
  const explorerData = Array.from({ length: 18 }, (_, i) => {
    const monthNum = (i % 12) + 1;
    const year = 2025 + Math.floor(i / 12);
    return {
      month: `${year}-${String(monthNum).padStart(2, '0')}`,
      revenue: Math.round(95000 + i * 9500 + Math.sin(i * 0.9) * 18000),
      margin: Number((0.28 + Math.cos(i * 0.6) * 0.08 + i * 0.004).toFixed(3)),
    };
  });

  const syncStatusEl = document.getElementById('explorer-sync-status');
  const explorerTableHost = document.getElementById('standalone-explorer-table');
  let explorerTable: PallattuTable | null = null;
  if (explorerTableHost) {
    explorerTable = new PallattuTable(explorerTableHost, {
      rows: explorerData,
      rowKey: 'month',
      searchable: false,
      exportable: false,
      selectable: true,
      columns: [
        { key: 'month', label: 'Month', width: 110 },
        { key: 'revenue', label: 'Revenue', align: 'right', valueFormat: 'currency', width: 130 },
        { key: 'margin', label: 'Gross Margin', align: 'right', valueFormat: 'percent', width: 120 },
      ],
    });
  }

  let explorerChart!: PallattuChart;
  const explorerSync = createChartTableSyncAdapter({
    applyTableFilter(field, value) {
      if (!explorerTable) return;
      if (value === undefined || value === null) {
        explorerTable.setColumnFilter(field, null);
        if (syncStatusEl) syncStatusEl.textContent = `Showing all ${explorerData.length} months`;
      } else {
        explorerTable.setColumnFilter(field, { type: 'set', values: [String(value)] });
        if (syncStatusEl) syncStatusEl.textContent = `Filtered to ${String(value)}`;
      }
    },
    applyTableRange(field, values) {
      if (!explorerTable) return;
      if (values.length === 0) {
        explorerTable.setColumnFilter(field, null);
        if (syncStatusEl) syncStatusEl.textContent = `Showing all ${explorerData.length} months`;
      } else {
        explorerTable.setColumnFilter(field, {
          type: 'set',
          values: values.map((v) => String(v)),
        });
        if (syncStatusEl) {
          syncStatusEl.textContent = `Brushed ${values.length} months (${String(values[0])} .. ${String(values[values.length - 1])})`;
        }
      }
    },
    applyChartSelection(category) {
      explorerChart?.setSelectedCategory(category);
    },
  });

  explorerChart = new PallattuChart(document.getElementById('standalone-explorer')!, {
    type: 'combo',
    xField: 'month',
    yAxis: { title: 'Revenue', valueFormat: 'currency' },
    y2Axis: { title: 'Gross Margin', valueFormat: 'percent' },
    series: [
      { key: 'revenue', label: 'Revenue', type: 'bar', color: '#2563eb' },
      { key: 'margin', label: 'Gross Margin', type: 'line', yAxis: 'right', color: '#10b981' },
    ],
    interactiveZoom: true,
    showNavigator: true,
    brushSelection: true,
    crosshair: true,
    sharedTooltip: true,
    annotations: [
      { id: 'target-zone', type: 'band', axis: 'y', from: 160000, to: 210000, label: 'Target Band', color: '#10b981' },
      { id: 'v2-launch', type: 'line', axis: 'x', value: '2025-09', label: 'v2 Launch', color: '#f59e0b' },
    ],
    onSelect: (ev) => explorerSync.handleChartSelect(ev),
    onRangeSelect: (range) => explorerSync.handleChartRangeSelect('month', range),
    onDrillThrough: (ev) => showToast(`Chart drill-through: ${ev.field} = ${String(ev.value)}`),
    data: explorerData,
  });

  document.getElementById('btn-explorer-clear-sync')?.addEventListener('click', () => {
    explorerSync.clear('month');
    explorerChart.clearSelection();
    if (syncStatusEl) syncStatusEl.textContent = `Showing all ${explorerData.length} months`;
  });

  document.getElementById('btn-export-explorer-svg')?.addEventListener('click', () => {
    explorerChart.downloadSvg('pallattu-explorer.svg');
    showToast('Downloaded self-contained SVG');
  });
  document.getElementById('btn-export-explorer-png')?.addEventListener('click', async () => {
    await explorerChart.downloadPng('pallattu-explorer.png', 2);
    showToast('Downloaded 2x PNG');
  });

  // 10,000-Point Downsampling Demo (C3)
  const denseData = Array.from({ length: 10000 }, (_, i) => ({
    sample: i,
    latency: Math.round(45 + Math.sin(i / 180) * 20 + Math.cos(i / 37) * 8),
  }));
  denseData[3120]!.latency = 195;
  denseData[7450]!.latency = 12;

  const denseChart = new PallattuChart(document.getElementById('standalone-dense')!, {
    type: 'line',
    xField: 'sample',
    xAxis: { type: 'linear', title: 'Sample Index' },
    yAxis: { title: 'Latency (ms)' },
    series: [{ key: 'latency', label: 'P95 Latency', color: '#0ea5e9' }],
    crosshair: true,
    sharedTooltip: true,
    data: denseData,
  });
  const denseMeta = denseChart.getRenderMeta();
  const denseBadge = document.getElementById('dense-meta-badge');
  if (denseBadge && denseMeta.downsampled) {
    denseBadge.textContent = `${denseMeta.renderedCount} of ${denseMeta.originalCount.toLocaleString()} pts (${denseMeta.strategy})`;
  }
  mountedDemoCharts.push(explorerChart, denseChart);

  // Analytical C4 charts
  mountedDemoCharts.push(new PallattuChart(document.getElementById('standalone-waterfall')!, {
    type: 'waterfall',
    xField: 'stage',
    yField: 'amount',
    totalField: 'isTotal',
    valueFormat: 'currency',
    data: [
      { stage: 'Gross ARR', amount: 820000 },
      { stage: 'Expansion', amount: 185000 },
      { stage: 'Discounts', amount: -92000 },
      { stage: 'Churn', amount: -64000 },
      { stage: 'Net ARR', amount: 0, isTotal: true },
    ],
  }));

  mountedDemoCharts.push(new PallattuChart(document.getElementById('standalone-boxplot')!, {
    type: 'boxPlot',
    xField: 'service',
    yField: 'ms',
    data: [
      ...([18, 22, 24, 26, 29, 31, 35, 82].map((ms) => ({ service: 'API', ms }))),
      ...([32, 36, 40, 42, 46, 51, 54].map((ms) => ({ service: 'Query', ms }))),
      ...([12, 14, 15, 17, 19, 21, 58].map((ms) => ({ service: 'Cache', ms }))),
    ],
  }));

  mountedDemoCharts.push(new PallattuChart(document.getElementById('standalone-heatmap')!, {
    type: 'heatmap',
    xField: 'day',
    yField: 'slot',
    valueField: 'sessions',
    data: [
      { day: 'Mon', slot: 'AM', sessions: 120 },
      { day: 'Tue', slot: 'AM', sessions: 185 },
      { day: 'Wed', slot: 'AM', sessions: 240 },
      { day: 'Thu', slot: 'AM', sessions: 210 },
      { day: 'Fri', slot: 'AM', sessions: 150 },
      { day: 'Mon', slot: 'PM', sessions: 190 },
      { day: 'Tue', slot: 'PM', sessions: 310 },
      { day: 'Wed', slot: 'PM', sessions: 295 },
      { day: 'Thu', slot: 'PM', sessions: 270 },
      { day: 'Fri', slot: 'PM', sessions: 165 },
      { day: 'Mon', slot: 'Eve', sessions: 60 },
      { day: 'Tue', slot: 'Eve', sessions: 88 },
      { day: 'Wed', slot: 'Eve', sessions: 95 },
      { day: 'Thu', slot: 'Eve', sessions: 72 },
      { day: 'Fri', slot: 'Eve', sessions: 45 },
    ],
  }));

  mountedDemoCharts.push(new PallattuChart(document.getElementById('standalone-histogram')!, {
    type: 'histogram',
    yField: 'ms',
    bins: 8,
    data: [
      12, 15, 18, 21, 22, 24, 25, 25, 27, 29, 31, 32, 33, 34, 35, 36, 38, 40, 42, 44, 48, 52, 55,
      61, 68, 74, 85,
    ].map((ms) => ({ ms })),
  }));

  // Core charts (preserving existing IDs for Playwright suite)
  mountedDemoCharts.push(new PallattuChart(document.getElementById('standalone-stacked')!, {
    type: 'stackedBar',
    xField: 'quarter',
    series: [
      { key: 'Platform', label: 'Platform' },
      { key: 'Analytics', label: 'Analytics' },
      { key: 'Services', label: 'Services' },
    ],
    valueFormat: 'currency',
    data: [
      { quarter: 'Q1', Platform: 152000, Analytics: 106000, Services: 41600 },
      { quarter: 'Q2', Platform: 224400, Analytics: 94700, Services: 88000 },
      { quarter: 'Q3', Platform: 268000, Analytics: 132000, Services: 74500 },
      { quarter: 'Q4', Platform: 315000, Analytics: 164000, Services: 92000 },
    ],
  }));

  mountedDemoCharts.push(new PallattuChart(document.getElementById('standalone-horizontal')!, {
    type: 'horizontalBar',
    xField: 'rep',
    yField: 'revenue',
    valueFormat: 'currency',
    data: [
      { rep: 'A. Patel', revenue: 235800 },
      { rep: 'R. Alvarez', revenue: 191300 },
      { rep: 'J. Kim', revenue: 174500 },
      { rep: 'M. Chen', revenue: 138900 },
    ],
  }));

  const hStackedHost = document.getElementById('standalone-horizontal-stacked');
  if (hStackedHost) {
    const hModeSel = document.getElementById('horizontal-stacked-mode') as HTMLSelectElement | null;
    const hBadge = document.getElementById('horizontal-stacked-badge');
    const hStackedData = [
      { region: 'North America', platform: 210000, analytics: 145000, services: 82000 },
      { region: 'EMEA', platform: 165000, analytics: 118000, services: 64000 },
      { region: 'APAC', platform: 124000, analytics: 96000, services: 51000 },
      { region: 'LATAM', platform: 74000, analytics: 52000, services: 31000 },
    ];
    const buildHStackedOpts = (): ChartOptions => {
      const nextType = (hModeSel?.value === 'horizontalNormalizedStackedBar'
        ? 'horizontalNormalizedStackedBar'
        : 'horizontalStackedBar') as ChartType;
      return {
        type: nextType,
        xField: 'region',
        valueFormat: nextType === 'horizontalNormalizedStackedBar' ? 'number' : 'currency',
        showLegend: true,
        series: [
          { key: 'platform', label: 'Platform' },
          { key: 'analytics', label: 'Analytics' },
          { key: 'services', label: 'Services' },
        ],
        data: hStackedData,
      };
    };
    const hStackedChart = new PallattuChart(hStackedHost, buildHStackedOpts());
    mountedDemoCharts.push(hStackedChart);
    hModeSel?.addEventListener('change', () => {
      const nextOpts = buildHStackedOpts();
      hStackedChart.update(nextOpts);
      if (hBadge) hBadge.textContent = nextOpts.type;
    });
  }

  const divergingHost = document.getElementById('standalone-diverging-bar');
  if (divergingHost) {
    const symChk = document.getElementById('diverging-symmetric') as HTMLInputElement | null;
    const divergingData = [
      { feature: 'Search Speed', detractors: 8, neutralNegative: 14, promoters: 46, strongPromoters: 32 },
      { feature: 'Export Quality', detractors: 5, neutralNegative: 11, promoters: 48, strongPromoters: 36 },
      { feature: 'Pivot Mode', detractors: 12, neutralNegative: 18, promoters: 42, strongPromoters: 28 },
      { feature: 'Onboarding', detractors: 15, neutralNegative: 22, promoters: 39, strongPromoters: 24 },
    ];
    const buildDivergingOpts = (): ChartOptions => ({
      type: 'divergingBar',
      xField: 'feature',
      showLegend: true,
      divergingBar: {
        leftSeries: ['detractors', 'neutralNegative'],
        rightSeries: ['promoters', 'strongPromoters'],
        symmetricAxis: symChk ? symChk.checked : true,
        showValueLabels: true,
      },
      series: [
        { key: 'detractors', label: 'Detractors', color: '#ef4444' },
        { key: 'neutralNegative', label: 'Mixed', color: '#f59e0b' },
        { key: 'promoters', label: 'Satisfied', color: '#38bdf8' },
        { key: 'strongPromoters', label: 'Advocates', color: '#10b981' },
      ],
      data: divergingData,
    });
    const divergingChart = new PallattuChart(divergingHost, buildDivergingOpts());
    mountedDemoCharts.push(divergingChart);
    symChk?.addEventListener('change', () => divergingChart.update(buildDivergingOpts()));
  }

  mountedDemoCharts.push(new PallattuChart(document.getElementById('standalone-scatter')!, {
    type: 'scatter',
    xField: 'units',
    yField: 'revenue',
    valueFormat: 'currency',
    showTrendline: true,
    data: salesRows,
  }));

  mountedDemoCharts.push(new PallattuChart(document.getElementById('standalone-donut')!, {
    type: 'donut',
    xField: 'category',
    yField: 'revenue',
    valueFormat: 'currency',
    data: [
      { category: 'Platform', revenue: 410100 },
      { category: 'Analytics', revenue: 200800 },
      { category: 'Services', revenue: 129600 },
    ],
  }));

  const bubbleHost = document.getElementById('standalone-bubble');
  if (bubbleHost) {
    mountedDemoCharts.push(
      new PallattuChart(bubbleHost, {
        type: 'bubble',
        xField: 'deals',
        yField: 'revenue',
        sizeField: 'teamSize',
        xAxis: { title: 'Closed Deals', type: 'linear' },
        yAxis: { title: 'ARR', valueFormat: 'currency' },
        data: [
          { segment: 'North', deals: 18, revenue: 310000, teamSize: 12 },
          { segment: 'South', deals: 11, revenue: 165000, teamSize: 6 },
          { segment: 'East', deals: 26, revenue: 485000, teamSize: 19 },
          { segment: 'West', deals: 15, revenue: 245000, teamSize: 9 },
          { segment: 'EMEA', deals: 22, revenue: 410000, teamSize: 15 },
        ],
      })
    );
  }

  const normHost = document.getElementById('standalone-normalized');
  if (normHost) {
    mountedDemoCharts.push(
      new PallattuChart(normHost, {
        type: 'normalizedStackedBar',
        xField: 'quarter',
        yAxis: { title: 'Share (%)', valueFormat: 'percent' },
        series: [
          { key: 'expansion', label: 'Expansion', color: '#10b981' },
          { key: 'newBiz', label: 'New Business', color: '#2563eb' },
          { key: 'churn', label: 'Churn', color: '#ef4444' },
          { key: 'discounts', label: 'Discounts', color: '#f59e0b' },
        ],
        data: [
          { quarter: 'Q1', expansion: 120000, newBiz: 180000, churn: -45000, discounts: -25000 },
          { quarter: 'Q2', expansion: 145000, newBiz: 210000, churn: -38000, discounts: -30000 },
          { quarter: 'Q3', expansion: 170000, newBiz: 195000, churn: -62000, discounts: -18000 },
          { quarter: 'Q4', expansion: 205000, newBiz: 240000, churn: -51000, discounts: -29000 },
        ],
      })
    );
  }

  const stylingHost = document.getElementById('standalone-series-styling');
  if (stylingHost) {
    const labelModeSel = document.getElementById('series-styling-label-mode') as HTMLSelectElement | null;
    const labelPosSel = document.getElementById('series-styling-label-pos') as HTMLSelectElement | null;
    const markerSel = document.getElementById('series-styling-marker') as HTMLSelectElement | null;
    const curveSel = document.getElementById('series-styling-curve') as HTMLSelectElement | null;
    const statusBadge = document.getElementById('series-styling-export-status');

    const stylingData = [
      { month: 'Jan', actual: 182000, forecast: null, target: 175000 },
      { month: 'Feb', actual: 198000, forecast: null, target: 188000 },
      { month: 'Mar', actual: 215000, forecast: null, target: 202000 },
      { month: 'Apr', actual: 229000, forecast: null, target: 218000 },
      { month: 'May', actual: 241000, forecast: null, target: 232000 },
      { month: 'Jun', actual: 258000, forecast: null, target: 248000 },
      { month: 'Jul', actual: 264000, forecast: null, target: 262000 },
      { month: 'Aug', actual: 278000, forecast: 278000, target: 274000 },
      { month: 'Sep', actual: null, forecast: 291000, target: 286000 },
      { month: 'Oct', actual: null, forecast: 304000, target: 298000 },
      { month: 'Nov', actual: null, forecast: 312000, target: 309000 },
      { month: 'Dec', actual: null, forecast: 325000, target: 322000 },
    ];

    const buildStylingOptions = (): ChartOptions => {
      const mode = (labelModeSel?.value ?? 'last') as DataLabelMode;
      const position = (labelPosSel?.value ?? 'right') as DataLabelPosition;
      const forecastShape = (markerSel?.value ?? 'diamond') as SeriesMarkerShape;
      const curve = (curveSel?.value ?? 'linear') as SeriesCurveType;
      return {
        type: 'line',
        xField: 'month',
        curve,
        valueFormat: 'currency',
        yAxis: { title: 'ARR ($)', valueFormat: 'compact' },
        showLegend: true,
        sharedTooltip: true,
        crosshair: true,
        dataLabels: {
          show: mode,
          position,
          avoidOverlap: true,
          showSeriesName: mode === 'last' || mode === 'firstAndLast',
        },
        series: [
          {
            key: 'actual',
            label: 'Actuals',
            color: '#2563eb',
            lineStyle: 'solid',
            strokeWidth: 2.5,
            marker: { shape: 'circle', size: 4 },
          },
          {
            key: 'forecast',
            label: 'Forecast',
            color: '#0ea5e9',
            lineStyle: 'dashed',
            strokeWidth: 2.25,
            marker:
              forecastShape === 'none'
                ? 'none'
                : { shape: forecastShape, size: 4.5, hollow: true },
          },
          {
            key: 'target',
            label: 'Target Plan',
            color: '#f59e0b',
            lineStyle: 'dotted',
            strokeWidth: 2,
            marker: { shape: 'triangle', size: 3.5 },
          },
        ],
        data: stylingData,
      };
    };

    const stylingChart = new PallattuChart(stylingHost, buildStylingOptions());
    mountedDemoCharts.push(stylingChart);

    const refreshStylingChart = () => {
      stylingChart.update(buildStylingOptions());
      if (statusBadge) {
        const count = stylingHost.querySelectorAll('[data-pc-data-label="true"]').length;
        statusBadge.textContent = `${count} visible label${count === 1 ? '' : 's'}`;
      }
    };

    labelModeSel?.addEventListener('change', refreshStylingChart);
    labelPosSel?.addEventListener('change', refreshStylingChart);
    markerSel?.addEventListener('change', refreshStylingChart);
    curveSel?.addEventListener('change', refreshStylingChart);

    document.getElementById('btn-export-styling-svg')?.addEventListener('click', () => {
      const ok = stylingChart.downloadSvg('actuals-vs-forecast.svg');
      if (statusBadge && ok) statusBadge.textContent = 'Exported SVG';
    });
    document.getElementById('btn-export-styling-png')?.addEventListener('click', async () => {
      const ok = await stylingChart.downloadPng('actuals-vs-forecast.png', 2);
      if (statusBadge && ok) statusBadge.textContent = 'Exported PNG';
    });
  }

  const multiplesHost = document.getElementById('standalone-small-multiples');
  if (multiplesHost) {
    const yScaleSel = document.getElementById('small-multiples-yscale') as HTMLSelectElement | null;
    const xScaleSel = document.getElementById('small-multiples-xscale') as HTMLSelectElement | null;
    const typeSel = document.getElementById('small-multiples-type') as HTMLSelectElement | null;
    const emptyCheck = document.getElementById('small-multiples-empty-panel') as HTMLInputElement | null;
    const multiplesStatus = document.getElementById('small-multiples-status');

    const regionalData = [
      { region: 'North America', month: 'Jan', revenue: 342000, target: 330000 },
      { region: 'North America', month: 'Feb', revenue: 378000, target: 355000 },
      { region: 'North America', month: 'Mar', revenue: 418000, target: 385000 },
      { region: 'North America', month: 'Apr', revenue: 446000, target: 415000 },
      { region: 'North America', month: 'May', revenue: 482000, target: 445000 },
      { region: 'North America', month: 'Jun', revenue: 518000, target: 475000 },
      { region: 'EMEA', month: 'Jan', revenue: 192000, target: 205000 },
      { region: 'EMEA', month: 'Feb', revenue: 214000, target: 220000 },
      { region: 'EMEA', month: 'Mar', revenue: 241000, target: 235000 },
      { region: 'EMEA', month: 'Apr', revenue: 258000, target: 250000 },
      { region: 'EMEA', month: 'May', revenue: 274000, target: 265000 },
      { region: 'EMEA', month: 'Jun', revenue: 295000, target: 280000 },
      { region: 'APAC', month: 'Jan', revenue: 86000, target: 92000 },
      { region: 'APAC', month: 'Feb', revenue: 102000, target: 105000 },
      { region: 'APAC', month: 'Mar', revenue: 121000, target: 118000 },
      { region: 'APAC', month: 'Apr', revenue: 138000, target: 130000 },
      { region: 'APAC', month: 'May', revenue: 151000, target: 145000 },
      { region: 'APAC', month: 'Jun', revenue: 164000, target: 158000 },
    ];

    let activeMonth: unknown = undefined;

    const buildMultiplesOptions = (): ChartOptions => {
      const yScale = (yScaleSel?.value as 'shared' | 'independent' | undefined) ?? 'shared';
      const xScale = (xScaleSel?.value as 'shared' | 'independent' | undefined) ?? 'shared';
      const chartType = (typeSel?.value as 'line' | 'area' | 'bar' | undefined) ?? 'line';
      const includeEmpty = emptyCheck?.checked ?? true;
      return {
        type: chartType,
        xField: 'month',
        valueFormat: 'currency',
        yAxis: { valueFormat: 'compact' },
        showLegend: true,
        crosshair: true,
        sharedTooltip: true,
        interactiveZoom: true,
        selectedCategory: activeMonth,
        facet: {
          field: 'region',
          values: includeEmpty
            ? ['North America', 'EMEA', 'APAC', 'LATAM']
            : ['North America', 'EMEA', 'APAC'],
          columns: 2,
          yScale,
          xScale,
          emptyMessage: 'No regional bookings yet',
        },
        series: [
          {
            key: 'revenue',
            label: 'Actual Revenue',
            color: '#2563eb',
            lineStyle: 'solid',
            strokeWidth: 2.25,
            marker: { shape: 'circle', size: 3.5 },
          },
          {
            key: 'target',
            label: 'Target Plan',
            color: '#0ea5e9',
            lineStyle: 'dashed',
            strokeWidth: 2,
            marker: { shape: 'diamond', size: 3.5, hollow: true },
          },
        ],
        data: regionalData,
        onSelect: (ev) => {
          activeMonth = activeMonth === ev.value ? undefined : ev.value;
          multiplesChart.update(buildMultiplesOptions());
          if (multiplesStatus) {
            multiplesStatus.textContent =
              activeMonth !== undefined
                ? `Selected ${String(activeMonth)} (${ev.facetValue ?? 'panel'})`
                : `${includeEmpty ? 4 : 3} panels (${yScale} Y)`;
          }
        },
      };
    };

    const multiplesChart = new PallattuChart(multiplesHost, buildMultiplesOptions());
    mountedDemoCharts.push(multiplesChart);

    const refreshMultiples = () => {
      const yScale = yScaleSel?.value ?? 'shared';
      const includeEmpty = emptyCheck?.checked ?? true;
      multiplesChart.update(buildMultiplesOptions());
      if (multiplesStatus) {
        multiplesStatus.textContent = `${includeEmpty ? 4 : 3} panels (${yScale} Y)`;
      }
    };

    yScaleSel?.addEventListener('change', refreshMultiples);
    xScaleSel?.addEventListener('change', refreshMultiples);
    typeSel?.addEventListener('change', refreshMultiples);
    emptyCheck?.addEventListener('change', refreshMultiples);

    document.getElementById('btn-export-multiples-svg')?.addEventListener('click', () => {
      const ok = multiplesChart.downloadSvg('regional-small-multiples.svg');
      if (multiplesStatus && ok) multiplesStatus.textContent = 'Exported SVG';
    });
    document.getElementById('btn-export-multiples-png')?.addEventListener('click', async () => {
      const ok = await multiplesChart.downloadPng('regional-small-multiples.png', 2);
      if (multiplesStatus && ok) multiplesStatus.textContent = 'Exported PNG';
    });
  }

  const intervalsHost = document.getElementById('standalone-intervals');
  if (intervalsHost) {
    const styleSel = document.getElementById('intervals-forecast-style') as HTMLSelectElement | null;
    const missingCheck = document.getElementById('intervals-missing-bounds') as HTMLInputElement | null;
    const fixedBandCheck = document.getElementById('intervals-fixed-annotation') as HTMLInputElement | null;
    const intervalsStatus = document.getElementById('intervals-status');

    const baseIntervalRows = [
      { month: 'Jan', measured: 185000, measuredLow: 173000, measuredHigh: 197000, forecast: null, forecastLow: null, forecastHigh: null },
      { month: 'Feb', measured: 198000, measuredLow: 185000, measuredHigh: 211000, forecast: null, forecastLow: null, forecastHigh: null },
      { month: 'Mar', measured: 212000, measuredLow: 199000, measuredHigh: 225000, forecast: null, forecastLow: null, forecastHigh: null },
      { month: 'Apr', measured: 221000, measuredLow: 207000, measuredHigh: 235000, forecast: null, forecastLow: null, forecastHigh: null },
      { month: 'May', measured: 236000, measuredLow: 222000, measuredHigh: 250000, forecast: null, forecastLow: null, forecastHigh: null },
      { month: 'Jun', measured: 248000, measuredLow: 233000, measuredHigh: 263000, forecast: null, forecastLow: null, forecastHigh: null },
      { month: 'Jul', measured: 256000, measuredLow: 241000, measuredHigh: 271000, forecast: 256000, forecastLow: 247000, forecastHigh: 265000 },
      { month: 'Aug', measured: null, measuredLow: null, measuredHigh: null, forecast: 268000, forecastLow: 252000, forecastHigh: 284000 },
      { month: 'Sep', measured: null, measuredLow: null, measuredHigh: null, forecast: 281000, forecastLow: 258000, forecastHigh: 304000 },
      { month: 'Oct', measured: null, measuredLow: null, measuredHigh: null, forecast: 294000, forecastLow: 264000, forecastHigh: 324000 },
      { month: 'Nov', measured: null, measuredLow: null, measuredHigh: null, forecast: 308000, forecastLow: 270000, forecastHigh: 346000 },
      { month: 'Dec', measured: null, measuredLow: null, measuredHigh: null, forecast: 322000, forecastLow: 276000, forecastHigh: 368000 },
    ];

    const buildIntervalsOptions = (): ChartOptions => {
      const forecastStyle = (styleSel?.value as 'band' | 'both' | 'errorBar' | undefined) ?? 'band';
      const omitMissing = missingCheck?.checked ?? true;
      const showFixedBand = fixedBandCheck?.checked ?? true;
      const rows = baseIntervalRows.map((row) => {
        if (!omitMissing) return row;
        if (row.month === 'Apr') {
          return { ...row, measuredLow: null, measuredHigh: null };
        }
        if (row.month === 'Oct') {
          return { ...row, forecastLow: null, forecastHigh: null };
        }
        return row;
      });
      return {
        type: 'combo',
        xField: 'month',
        valueFormat: 'currency',
        yAxis: { title: 'Revenue ($)', valueFormat: 'compact' },
        showLegend: true,
        crosshair: true,
        sharedTooltip: true,
        annotations: showFixedBand
          ? [
              {
                id: 'target-zone',
                type: 'band',
                axis: 'y',
                from: 210000,
                to: 260000,
                label: 'Fixed Target Zone (Annotation)',
                color: '#10b981',
                opacity: 0.1,
              },
            ]
          : undefined,
        series: [
          {
            key: 'measured',
            label: 'Measured (+/- 1 SD)',
            type: 'bar',
            color: '#2563eb',
            interval: {
              lowerField: 'measuredLow',
              upperField: 'measuredHigh',
              style: 'errorBar',
              color: 'var(--pd-text, #0f172a)',
              strokeWidth: 1.75,
              capWidth: 10,
              label: '+/- 1 SD',
            },
          },
          {
            key: 'forecast',
            label: 'Forecast (90% CI)',
            type: 'line',
            color: '#0ea5e9',
            lineStyle: 'dashed',
            strokeWidth: 2.25,
            marker: { shape: 'diamond', size: 4, hollow: true },
            interval: {
              lowerField: 'forecastLow',
              upperField: 'forecastHigh',
              style: forecastStyle,
              opacity: 0.2,
              connectNulls: false,
              label: '90% CI',
            },
          },
        ],
        data: rows,
        onSelect: (ev) => {
          if (intervalsStatus) {
            intervalsStatus.textContent = `Selected ${String(ev.value)}`;
          }
        },
      };
    };

    const intervalsChart = new PallattuChart(intervalsHost, buildIntervalsOptions());
    mountedDemoCharts.push(intervalsChart);

    const refreshIntervals = () => {
      intervalsChart.update(buildIntervalsOptions());
      if (intervalsStatus) {
        const omitMissing = missingCheck?.checked ?? true;
        intervalsStatus.textContent = omitMissing ? 'Missing bounds omitted' : 'Complete bounds';
      }
    };

    styleSel?.addEventListener('change', refreshIntervals);
    missingCheck?.addEventListener('change', refreshIntervals);
    fixedBandCheck?.addEventListener('change', refreshIntervals);

    document.getElementById('btn-export-intervals-svg')?.addEventListener('click', () => {
      const ok = intervalsChart.downloadSvg('forecast-intervals.svg');
      if (intervalsStatus && ok) intervalsStatus.textContent = 'Exported SVG';
    });
    document.getElementById('btn-export-intervals-png')?.addEventListener('click', async () => {
      const ok = await intervalsChart.downloadPng('forecast-intervals.png', 2);
      if (intervalsStatus && ok) intervalsStatus.textContent = 'Exported PNG';
    });
  }

  const pointSelHost = document.getElementById('standalone-point-selection');
  if (pointSelHost) {
    const modeSel = document.getElementById('point-selection-mode') as HTMLSelectElement | null;
    const sampleBtn = document.getElementById('btn-point-selection-sample');
    const clearBtn = document.getElementById('btn-point-selection-clear');
    const statusBadge = document.getElementById('point-selection-status');
    const recordsPanel = document.getElementById('point-selection-records');

    const dealPoints = [
      // Cluster A: Fast velocity small-mid deals
      { id: 'DL-101', account: 'Northstar Ops', cycleDays: 14, dealValue: 28000, segment: 'SMB' },
      { id: 'DL-102', account: 'Harbor Health', cycleDays: 18, dealValue: 34000, segment: 'SMB' },
      { id: 'DL-103', account: 'Civic Labs', cycleDays: 21, dealValue: 31000, segment: 'SMB' },
      { id: 'DL-104', account: 'Kestrel Retail', cycleDays: 16, dealValue: 41000, segment: 'SMB' },
      { id: 'DL-105', account: 'Ridgeway Freight', cycleDays: 24, dealValue: 38000, segment: 'SMB' },
      { id: 'DL-106', account: 'Clearwater Media', cycleDays: 19, dealValue: 46000, segment: 'SMB' },
      // Cluster B: Mid-market core
      { id: 'DL-201', account: 'Summit Financial', cycleDays: 42, dealValue: 84000, segment: 'Mid-Market' },
      { id: 'DL-202', account: 'Beacon Cloud', cycleDays: 48, dealValue: 96000, segment: 'Mid-Market' },
      { id: 'DL-203', account: 'Redwood Bio', cycleDays: 51, dealValue: 88000, segment: 'Mid-Market' },
      { id: 'DL-204', account: 'Solstice Energy', cycleDays: 45, dealValue: 105000, segment: 'Mid-Market' },
      { id: 'DL-205', account: 'Veridian Transit', cycleDays: 54, dealValue: 112000, segment: 'Mid-Market' },
      { id: 'DL-206', account: 'Meridian Foods', cycleDays: 39, dealValue: 92000, segment: 'Mid-Market' },
      // Cluster C: Enterprise
      { id: 'DL-301', account: 'Apex Aerospace', cycleDays: 78, dealValue: 168000, segment: 'Enterprise' },
      { id: 'DL-302', account: 'Pacific Telecom', cycleDays: 84, dealValue: 182000, segment: 'Enterprise' },
      { id: 'DL-303', account: 'Vanguard Logistics', cycleDays: 89, dealValue: 174000, segment: 'Enterprise' },
      { id: 'DL-304', account: 'Helios Bank', cycleDays: 92, dealValue: 195000, segment: 'Enterprise' },
      { id: 'DL-305', account: 'Aurora Grid', cycleDays: 81, dealValue: 160000, segment: 'Enterprise' },
      // Outliers (fast high-value & slow low-value)
      { id: 'DL-901', account: 'Orion Defense (Outlier)', cycleDays: 22, dealValue: 188000, segment: 'Strategic' },
      { id: 'DL-902', account: 'Atlas Mining (Outlier)', cycleDays: 95, dealValue: 48000, segment: 'Enterprise' },
    ];

    const renderSelectedRecords = (
      records: Array<Record<string, unknown>>,
      source: string
    ) => {
      if (statusBadge) {
        statusBadge.textContent = `${records.length} ${records.length === 1 ? 'point' : 'points'} selected${source && records.length > 0 ? ` (${source})` : ''}`;
      }
      if (!recordsPanel) return;
      recordsPanel.innerHTML = '';
      if (records.length === 0) {
        const empty = document.createElement('span');
        empty.style.color = 'var(--text-muted)';
        empty.textContent =
          'No points selected. Drag a lasso around a cluster, Ctrl/Cmd+Click separate points, or press ArrowRight + Space on focused points.';
        recordsPanel.appendChild(empty);
        return;
      }
      const totalValue = records.reduce((sum, r) => sum + Number(r.dealValue || 0), 0);
      const avgCycle = Math.round(
        records.reduce((sum, r) => sum + Number(r.cycleDays || 0), 0) / records.length
      );
      const summary = document.createElement('div');
      summary.style.fontWeight = '600';
      summary.style.marginBottom = '6px';
      summary.textContent = `Inspected ${records.length} record${records.length === 1 ? '' : 's'} | Total Value: $${totalValue.toLocaleString()} | Avg Cycle: ${avgCycle} days`;
      recordsPanel.appendChild(summary);

      const chips = document.createElement('div');
      chips.style.display = 'flex';
      chips.style.flexWrap = 'wrap';
      chips.style.gap = '6px';
      for (const r of records) {
        const chip = document.createElement('span');
        chip.setAttribute('data-selected-record-id', String(r.id));
        chip.style.padding = '3px 8px';
        chip.style.borderRadius = '999px';
        chip.style.border = '1px solid var(--pd-border, #cbd5e1)';
        chip.style.fontSize = '11px';
        chip.textContent = `${String(r.id)}: ${String(r.account)} ($${Number(r.dealValue).toLocaleString()}, ${String(r.cycleDays)}d)`;
        chips.appendChild(chip);
      }
      recordsPanel.appendChild(chips);
    };

    const buildPointSelOptions = (): ChartOptions => {
      const mode = (modeSel?.value as 'both' | 'lasso' | 'click' | undefined) ?? 'both';
      return {
        type: 'scatter',
        xField: 'cycleDays',
        yField: 'dealValue',
        valueFormat: 'currency',
        showTrendline: true,
        pointSelection: { enabled: true, mode, keyField: 'id' },
        series: [{ key: 'dealValue', label: 'Deal Value', marker: { shape: 'circle', size: 6 } }],
        data: dealPoints,
        onPointSelectionChange: (selection) => {
          renderSelectedRecords(selection.data, selection.source);
        },
      };
    };

    const pointSelChart = new PallattuChart(pointSelHost, buildPointSelOptions());
    mountedDemoCharts.push(pointSelChart);
    renderSelectedRecords([], 'clear');

    modeSel?.addEventListener('change', () => {
      pointSelChart.update(buildPointSelOptions());
    });
    sampleBtn?.addEventListener('click', () => {
      pointSelChart.setSelectedPointKeys(['DL-901', 'DL-902']);
    });
    clearBtn?.addEventListener('click', () => {
      pointSelChart.clearSelection();
    });
  }

  const incrementalHost = document.getElementById('standalone-incremental');
  if (incrementalHost) {
    const policySel = document.getElementById('inc-viewport-policy') as HTMLSelectElement | null;
    const appendBtn = document.getElementById('btn-inc-append');
    const patchBtn = document.getElementById('btn-inc-patch');
    const streamBtn = document.getElementById('btn-inc-stream');
    const zoomBtn = document.getElementById('btn-inc-zoom');
    const resetZoomBtn = document.getElementById('btn-inc-reset-zoom');
    const benchBtn = document.getElementById('btn-inc-bench');
    const incStatusBadge = document.getElementById('incremental-status');
    const benchOutputEl = document.getElementById('incremental-bench-output');

    const MAX_POINTS = 150;
    const baseTime = Date.UTC(2026, 11, 7, 12, 0, 0);
    let seq = 0;

    const makeTelemetryRow = (index: number) => ({
      id: `tick-${index}`,
      ts: new Date(baseTime + index * 5000).toISOString(),
      latencyMs: Math.round(42 + Math.sin(index * 0.28) * 14 + (index % 7) * 2),
      p95Ms: Math.round(68 + Math.cos(index * 0.22) * 16 + (index % 5) * 3),
    });

    const initialTelemetry = Array.from({ length: MAX_POINTS }, (_, idx) => {
      seq = idx + 1;
      return makeTelemetryRow(seq);
    });

    const buildIncOptions = (data: Record<string, unknown>[]): ChartOptions => ({
      type: 'line',
      xField: 'ts',
      xAxis: { type: 'time', ticks: 6 },
      yAxis: { title: 'Latency (ms)', min: 0, max: 120 },
      interactiveZoom: true,
      crosshair: true,
      sharedTooltip: true,
      showLegend: true,
      streaming: {
        maxPoints: MAX_POINTS,
        viewportPolicy: (policySel?.value as 'follow' | 'freeze' | undefined) ?? 'follow',
        keyField: 'id',
      },
      series: [
        { key: 'latencyMs', label: 'Median (ms)', color: '#2563eb', strokeWidth: 2, marker: 'none' },
        {
          key: 'p95Ms',
          label: 'P95 (ms)',
          color: '#f59e0b',
          lineStyle: 'dashed',
          strokeWidth: 2,
          marker: 'none',
        },
      ],
      data,
    });

    const incChart = new PallattuChart(incrementalHost, buildIncOptions(initialTelemetry));
    mountedDemoCharts.push(incChart);

    const updateIncBadge = (label: string, mode?: string) => {
      if (!incStatusBadge) return;
      const vp = incChart.getState().viewport;
      const zoomTag = vp.start > 0.001 || vp.end < 0.999 ? ` | zoom ${Math.round(vp.start * 100)}-${Math.round(vp.end * 100)}%` : '';
      incStatusBadge.textContent = `${incChart.getData().length} pts | ${label}${mode ? ` (${mode})` : ''}${zoomTag}`;
    };

    appendBtn?.addEventListener('click', () => {
      seq += 1;
      const next = makeTelemetryRow(seq);
      const policy = (policySel?.value as 'follow' | 'freeze' | undefined) ?? 'follow';
      const res = incChart.appendPoints(next, { viewportPolicy: policy });
      updateIncBadge(`#${seq}: ${next.latencyMs}ms`, res.mode);
    });

    patchBtn?.addEventListener('click', () => {
      const current = incChart.getData();
      const latest = current[current.length - 1];
      if (!latest) return;
      const correctedMedian = Math.min(115, Number(latest.latencyMs) + 12);
      const correctedP95 = Math.min(118, Number(latest.p95Ms) + 16);
      const res = incChart.patchLatestPoint(
        { latencyMs: correctedMedian, p95Ms: correctedP95 },
        { matchX: latest.ts }
      );
      updateIncBadge(`corrected -> ${correctedMedian}ms`, res.mode);
    });

    policySel?.addEventListener('change', () => {
      const dataCopy = incChart.getData().slice();
      incChart.update(buildIncOptions(dataCopy));
      updateIncBadge(`policy: ${policySel.value}`);
    });

    zoomBtn?.addEventListener('click', () => {
      incChart.setViewport({ start: 0.6, end: 1 });
      updateIncBadge('zoomed tail');
    });

    resetZoomBtn?.addEventListener('click', () => {
      incChart.resetZoom();
      updateIncBadge('full window');
    });

    let streamTimer: ReturnType<typeof setInterval> | null = null;
    streamBtn?.addEventListener('click', () => {
      if (streamTimer) {
        clearInterval(streamTimer);
        streamTimer = null;
        streamBtn.textContent = 'Start Stream';
        updateIncBadge('paused');
        return;
      }
      streamBtn.textContent = 'Pause Stream';
      streamTimer = setInterval(() => {
        if (!incrementalHost.isConnected) {
          if (streamTimer) clearInterval(streamTimer);
          streamTimer = null;
          return;
        }
        seq += 1;
        const policy = (policySel?.value as 'follow' | 'freeze' | undefined) ?? 'follow';
        const res = incChart.appendPoints(makeTelemetryRow(seq), { viewportPolicy: policy });
        updateIncBadge(`#${seq}`, res.mode);
      }, 450);
    });

    benchBtn?.addEventListener('click', () => {
      const benchSize = 300;
      const opsCount = 120;
      const baseData = Array.from({ length: benchSize }, (_, idx) => makeTelemetryRow(idx + 1));
      const benchOpts: ChartOptions = {
        type: 'line',
        xField: 'ts',
        xAxis: { type: 'time', ticks: 5 },
        yAxis: { min: 0, max: 120 },
        streaming: { maxPoints: benchSize, viewportPolicy: 'follow', keyField: 'id' },
        series: [
          { key: 'latencyMs', label: 'Median', color: '#2563eb', marker: 'none' },
          { key: 'p95Ms', label: 'P95', color: '#f59e0b', marker: 'none' },
        ],
        data: baseData.slice(),
      };

      const offscreenA = document.createElement('div');
      offscreenA.style.cssText = 'position:fixed;left:-9999px;width:640px;height:280px;';
      const offscreenB = document.createElement('div');
      offscreenB.style.cssText = 'position:fixed;left:-9999px;width:640px;height:280px;';
      document.body.append(offscreenA, offscreenB);

      try {
        const fastChart = new PallattuChart(offscreenA, { ...benchOpts, data: baseData.slice() });
        const fullChart = new PallattuChart(offscreenB, { ...benchOpts, data: baseData.slice() });

        const tFast0 = performance.now();
        let fastHits = 0;
        for (let i = 0; i < opsCount; i++) {
          const sample = makeTelemetryRow(benchSize + i + 1);
          const a = fastChart.appendPoints(sample);
          const p = fastChart.patchLatestPoint({ latencyMs: Number(sample.latencyMs) + 4 });
          if (a.mode === 'incremental') fastHits += 1;
          if (p.mode === 'incremental') fastHits += 1;
        }
        const fastMs = Math.max(0.1, performance.now() - tFast0);

        let fullData = baseData.slice();
        const tFull0 = performance.now();
        for (let i = 0; i < opsCount; i++) {
          const sample = makeTelemetryRow(benchSize + i + 1);
          fullData = fullData.slice(1).concat(sample);
          fullChart.update({ ...benchOpts, data: fullData });
          const corrected = { ...fullData[fullData.length - 1]!, latencyMs: Number(sample.latencyMs) + 4 };
          fullData = fullData.slice(0, -1).concat(corrected);
          fullChart.update({ ...benchOpts, data: fullData });
        }
        const fullMs = Math.max(0.1, performance.now() - tFull0);

        const speedup = (fullMs / fastMs).toFixed(1);
        if (benchOutputEl) {
          benchOutputEl.textContent = `Workload bounded-telemetry-300x120 (240 ops): incremental ${fastMs.toFixed(1)} ms (${fastHits}/240 fast-path) vs full update() ${fullMs.toFixed(1)} ms (${speedup}x speedup).`;
        }
        updateIncBadge(`benchmark ${speedup}x`, 'incremental');
        fastChart.destroy();
        fullChart.destroy();
      } finally {
        offscreenA.remove();
        offscreenB.remove();
      }
    });
  }

  const funnelHost = document.getElementById('standalone-funnel');
  if (funnelHost) {
    const includeZeroChk = document.getElementById('funnel-include-zero') as HTMLInputElement | null;
    const connectorsChk = document.getElementById('funnel-show-connectors') as HTMLInputElement | null;
    const funnelStatus = document.getElementById('funnel-status');
    const funnelRecordsPanel = document.getElementById('funnel-records-panel');

    const baseFunnelData = [
      {
        stage: 'Signup',
        users: 1200,
        accounts: [
          { account: 'Northstar Ops', plan: 'Growth', source: 'Organic' },
          { account: 'Harbor Health', plan: 'Enterprise', source: 'Partner' },
          { account: 'Kestrel Retail', plan: 'Starter', source: 'Ads' },
        ],
      },
      {
        stage: 'Verified',
        users: 936,
        accounts: [
          { account: 'Northstar Ops', plan: 'Growth', source: 'Organic' },
          { account: 'Harbor Health', plan: 'Enterprise', source: 'Partner' },
        ],
      },
      {
        stage: 'Trial',
        users: 468,
        accounts: [
          { account: 'Northstar Ops', plan: 'Growth', source: 'Organic' },
          { account: 'Beacon Cloud', plan: 'Pro', source: 'Referral' },
        ],
      },
      {
        stage: 'Checkout',
        users: 210,
        accounts: [
          { account: 'Harbor Health', plan: 'Enterprise', source: 'Partner' },
          { account: 'Solstice Energy', plan: 'Pro', source: 'Organic' },
        ],
      },
      {
        stage: 'Payment',
        users: 156,
        accounts: [
          { account: 'Harbor Health', plan: 'Enterprise', source: 'Partner' },
        ],
      },
    ];

    const renderFunnelRecords = (
      stageName: string | null,
      records: Array<Record<string, unknown>>,
      datum?: Record<string, unknown>
    ) => {
      if (!funnelRecordsPanel) return;
      funnelRecordsPanel.innerHTML = '';
      if (!stageName) {
        const hint = document.createElement('span');
        hint.style.color = 'var(--text-muted)';
        hint.textContent =
          'Select any stage bar (click or Tab + Enter) to inspect its conversion summary and contributing accounts.';
        funnelRecordsPanel.appendChild(hint);
        return;
      }

      const countVal = Number(datum?.users ?? records.length);
      const header = document.createElement('div');
      header.style.fontWeight = '600';
      header.style.marginBottom = '6px';
      header.textContent = `Stage "${stageName}": ${countVal.toLocaleString()} accounts (${records.length} sampled records shown)`;
      funnelRecordsPanel.appendChild(header);

      if (records.length === 0) {
        const empty = document.createElement('div');
        empty.style.color = 'var(--text-muted)';
        empty.textContent = 'No contributing records at this stage (0 count handled safely without dividing by zero).';
        funnelRecordsPanel.appendChild(empty);
        return;
      }

      const chips = document.createElement('div');
      chips.style.display = 'flex';
      chips.style.flexWrap = 'wrap';
      chips.style.gap = '6px';
      for (const r of records) {
        const chip = document.createElement('span');
        chip.setAttribute('data-funnel-record', String(r.account ?? 'record'));
        chip.style.padding = '3px 8px';
        chip.style.borderRadius = '999px';
        chip.style.border = '1px solid var(--pd-border, #cbd5e1)';
        chip.style.fontSize = '11px';
        chip.textContent = `${String(r.account ?? '')} | ${String(r.plan ?? '')} (${String(r.source ?? '')})`;
        chips.appendChild(chip);
      }
      funnelRecordsPanel.appendChild(chips);
    };

    const buildFunnelOptions = (): ChartOptions => {
      const includeZero = includeZeroChk?.checked ?? false;
      const showConnectors = connectorsChk?.checked ?? true;
      const stageOrder = includeZero
        ? ['Signup', 'Verified', 'Security Review', 'Trial', 'Checkout', 'Payment']
        : ['Signup', 'Verified', 'Trial', 'Checkout', 'Payment'];
      const data = includeZero
        ? [
            ...baseFunnelData.slice(0, 2),
            { stage: 'Security Review', users: 0, accounts: [] },
            ...baseFunnelData.slice(2),
          ]
        : baseFunnelData;

      return {
        type: 'funnel',
        xField: 'stage',
        yField: 'users',
        funnel: {
          stageOrder,
          recordsField: 'accounts',
          showConnectors,
          showConversion: true,
          showOverallConversion: true,
        },
        data,
        onSelect: (ev) => {
          const stageName = String(ev.value);
          funnelChart.setSelectedCategory(stageName);
          const recs = ev.records ?? [];
          if (funnelStatus) {
            funnelStatus.textContent = `${stageName}: ${Number(ev.datum.users ?? 0).toLocaleString()} (${recs.length} records)`;
          }
          renderFunnelRecords(stageName, recs, ev.datum);
        },
      };
    };

    const funnelChart = new PallattuChart(funnelHost, buildFunnelOptions());
    mountedDemoCharts.push(funnelChart);
    renderFunnelRecords(null, []);

    const refreshFunnel = () => {
      funnelChart.update(buildFunnelOptions());
      const includeZero = includeZeroChk?.checked ?? false;
      if (funnelStatus) {
        funnelStatus.textContent = includeZero ? '6 stages (with 0-count stage)' : '5 stages';
      }
      renderFunnelRecords(null, []);
    };

    includeZeroChk?.addEventListener('change', refreshFunnel);
    connectorsChk?.addEventListener('change', refreshFunnel);

    document.getElementById('btn-export-funnel-svg')?.addEventListener('click', () => {
      const ok = funnelChart.downloadSvg('conversion-funnel.svg');
      if (funnelStatus && ok) funnelStatus.textContent = 'Exported SVG';
    });
    document.getElementById('btn-export-funnel-png')?.addEventListener('click', async () => {
      const ok = await funnelChart.downloadPng('conversion-funnel.png', 2);
      if (funnelStatus && ok) funnelStatus.textContent = 'Exported PNG';
    });
  }

  const treemapHost = document.getElementById('standalone-treemap');
  if (treemapHost) {
    const scaleSel = document.getElementById('treemap-color-scale') as HTMLSelectElement | null;
    const headersChk = document.getElementById('treemap-show-headers') as HTMLInputElement | null;
    const treemapStatus = document.getElementById('treemap-status');
    const inspectorPanel = document.getElementById('treemap-inspector-panel');

    const portfolioRows = [
      { category: 'Cloud Platform', product: 'Compute Core', revenue: 420000, margin: 0.62 },
      { category: 'Cloud Platform', product: 'Managed DB', revenue: 280000, margin: 0.54 },
      { category: 'Cloud Platform', product: 'Object Storage', revenue: 150000, margin: 0.48 },
      { category: 'Hardware', product: 'Edge Appliance', revenue: 210000, margin: 0.28 },
      { category: 'Hardware', product: 'Gateway Kit', revenue: 90000, margin: 0.14 },
      { category: 'Services', product: 'Implementation', revenue: 180000, margin: 0.18 },
      { category: 'Services', product: 'Premium Support', revenue: 120000, margin: 0.42 },
    ];

    const categoryTotals = new Map<string, number>();
    for (const row of portfolioRows) {
      categoryTotals.set(row.category, (categoryTotals.get(row.category) ?? 0) + row.revenue);
    }

    const renderTreemapInspector = (datum?: Record<string, unknown>) => {
      if (!inspectorPanel) return;
      inspectorPanel.innerHTML = '';
      if (!datum) {
        const hint = document.createElement('span');
        hint.style.color = 'var(--text-muted)';
        hint.textContent =
          'Click any tile (or Tab + Enter) to inspect product revenue, margin, and parent category reconciliation.';
        inspectorPanel.appendChild(hint);
        return;
      }
      const cat = String(datum.category ?? '');
      const prod = String(datum.product ?? '');
      const rev = Number(datum.revenue ?? 0);
      const margin = Number(datum.margin ?? 0);
      const catTotal = categoryTotals.get(cat) ?? rev;
      const summary = document.createElement('div');
      summary.style.fontWeight = '600';
      summary.textContent = `${cat} > ${prod} | Revenue: $${rev.toLocaleString()} (${((rev / catTotal) * 100).toFixed(1)}% of ${cat} total $${catTotal.toLocaleString()}) | Margin: ${(margin * 100).toFixed(1)}%`;
      inspectorPanel.appendChild(summary);
    };

    const buildTreemapOptions = (): ChartOptions => {
      const mode = scaleSel?.value ?? 'diverging';
      const showHeaders = headersChk?.checked ?? true;
      return {
        type: 'treemap',
        valueFormat: 'currency',
        treemap: {
          hierarchyFields: ['category', 'product'],
          sizeField: 'revenue',
          colorField: mode === 'category' ? undefined : 'margin',
          colorFormat: 'percent',
          colorScale: mode === 'sequential' ? 'sequential' : 'diverging',
          showGroupHeaders: showHeaders,
          showColorLegend: mode !== 'category',
        },
        data: portfolioRows,
        onSelect: (ev) => {
          treemapChart.setSelectedCategory(ev.value);
          if (treemapStatus) {
            treemapStatus.textContent = `${String(ev.value)} ($${Number(ev.datum.revenue ?? 0).toLocaleString()})`;
          }
          renderTreemapInspector(ev.datum);
        },
      };
    };

    const treemapChart = new PallattuChart(treemapHost, buildTreemapOptions());
    mountedDemoCharts.push(treemapChart);
    renderTreemapInspector();

    const refreshTreemap = () => {
      treemapChart.update(buildTreemapOptions());
      if (treemapStatus) {
        treemapStatus.textContent = `3 categories | $1.45M (${scaleSel?.value ?? 'diverging'})`;
      }
    };

    scaleSel?.addEventListener('change', refreshTreemap);
    headersChk?.addEventListener('change', refreshTreemap);

    document.getElementById('btn-export-treemap-svg')?.addEventListener('click', () => {
      const ok = treemapChart.downloadSvg('portfolio-treemap.svg');
      if (treemapStatus && ok) treemapStatus.textContent = 'Exported SVG';
    });
    document.getElementById('btn-export-treemap-png')?.addEventListener('click', async () => {
      const ok = await treemapChart.downloadPng('portfolio-treemap.png', 2);
      if (treemapStatus && ok) treemapStatus.textContent = 'Exported PNG';
    });
  }

  const stackedAreaHost = document.getElementById('standalone-stacked-area');
  if (stackedAreaHost) {
    const modeSel = document.getElementById('stacked-area-mode') as HTMLSelectElement | null;
    const zeroMonthChk = document.getElementById('stacked-area-zero-month') as HTMLInputElement | null;
    const statusBadge = document.getElementById('stacked-area-status');
    const summaryPanel = document.getElementById('stacked-area-summary');

    const makeStackedAreaData = (includeZeroMonth: boolean) => [
      { month: 'Jan', platform: 120000, analytics: 60000, services: 20000 },
      { month: 'Feb', platform: 135000, analytics: 75000, services: 40000 },
      { month: 'Mar', platform: 150000, analytics: 90000, services: 60000 },
      includeZeroMonth
        ? { month: 'Apr', platform: 0, analytics: 0, services: 0 }
        : { month: 'Apr', platform: 145000, analytics: 95000, services: 50000 },
      { month: 'May', platform: 165000, analytics: 105000, services: 60000 },
      { month: 'Jun', platform: 180000, analytics: 120000, services: 75000 },
      { month: 'Jul', platform: 195000, analytics: 135000, services: 70000 },
    ];

    const seriesDefs = [
      { key: 'platform', label: 'Platform', color: '#2563eb' },
      { key: 'analytics', label: 'Analytics', color: '#0ea5e9' },
      { key: 'services', label: 'Services', color: '#10b981' },
    ];

    const renderMonthSummary = (monthLabel: string | null) => {
      if (!summaryPanel) return;
      summaryPanel.innerHTML = '';
      const rows = makeStackedAreaData(zeroMonthChk?.checked ?? true);
      if (!monthLabel) {
        const hint = document.createElement('span');
        hint.style.color = 'var(--text-muted)';
        hint.textContent =
          'Click or Tab + Enter any month point (or toggle legend series) to inspect product shares and monthly total reconciliation.';
        summaryPanel.appendChild(hint);
        return;
      }
      const row = rows.find((r) => r.month === monthLabel);
      if (!row) return;
      const total = row.platform + row.analytics + row.services;
      const mode = modeSel?.value ?? 'normalizedStackedArea';
      const detail = document.createElement('div');
      detail.style.fontWeight = '600';
      if (total === 0) {
        detail.textContent = `${row.month}: Month Total $0 | Platform 0% ($0), Analytics 0% ($0), Services 0% ($0) (Zero-total month handled cleanly at baseline 0%).`;
      } else {
        const pShare = ((row.platform / total) * 100).toFixed(1);
        const aShare = ((row.analytics / total) * 100).toFixed(1);
        const sShare = ((row.services / total) * 100).toFixed(1);
        detail.textContent = `${row.month} (${mode === 'normalizedStackedArea' ? '100% share' : 'absolute'}): Month Total $${total.toLocaleString()} | Platform $${row.platform.toLocaleString()} (${pShare}%), Analytics $${row.analytics.toLocaleString()} (${aShare}%), Services $${row.services.toLocaleString()} (${sShare}%).`;
      }
      summaryPanel.appendChild(detail);
    };

    const buildStackedAreaOptions = (): ChartOptions => {
      const mode = (modeSel?.value as 'stackedArea' | 'normalizedStackedArea' | undefined) ?? 'normalizedStackedArea';
      const includeZero = zeroMonthChk?.checked ?? true;
      return {
        type: mode,
        xField: 'month',
        valueFormat: 'currency',
        yAxis: { title: mode === 'normalizedStackedArea' ? 'Revenue Share (%)' : 'Monthly Revenue ($)' },
        showLegend: true,
        crosshair: true,
        sharedTooltip: true,
        series: seriesDefs,
        data: makeStackedAreaData(includeZero),
        onSelect: (ev) => {
          const m = String(ev.value);
          stackedAreaChart.setSelectedCategory(m);
          renderMonthSummary(m);
        },
      };
    };

    const stackedAreaChart = new PallattuChart(stackedAreaHost, buildStackedAreaOptions());
    mountedDemoCharts.push(stackedAreaChart);
    renderMonthSummary(null);

    const refreshStackedArea = () => {
      stackedAreaChart.update(buildStackedAreaOptions());
      const mode = modeSel?.value ?? 'normalizedStackedArea';
      if (statusBadge) {
        statusBadge.textContent = `${mode === 'normalizedStackedArea' ? '100% share' : 'Absolute'} | 7 months`;
      }
      renderMonthSummary(null);
    };

    modeSel?.addEventListener('change', refreshStackedArea);
    zeroMonthChk?.addEventListener('change', refreshStackedArea);

    document.getElementById('btn-export-stacked-area-svg')?.addEventListener('click', () => {
      const ok = stackedAreaChart.downloadSvg('product-revenue-stacked-area.svg');
      if (statusBadge && ok) statusBadge.textContent = 'Exported SVG';
    });
    document.getElementById('btn-export-stacked-area-png')?.addEventListener('click', async () => {
      const ok = await stackedAreaChart.downloadPng('product-revenue-stacked-area.png', 2);
      if (statusBadge && ok) statusBadge.textContent = 'Exported PNG';
    });
  }

  const bulletHost = document.getElementById('standalone-bullet');
  if (bulletHost) {
    const scenarioSel = document.getElementById('bullet-scenario') as HTMLSelectElement | null;
    const bandLegendChk = document.getElementById('bullet-show-bands') as HTMLInputElement | null;
    const valueLabelsChk = document.getElementById('bullet-show-values') as HTMLInputElement | null;
    const bulletStatus = document.getElementById('bullet-status');
    const bulletSummary = document.getElementById('bullet-summary');

    const revenueRows = [
      { region: 'North America', subtitle: 'Enterprise + Core', actual: 1080000, target: 1000000 },
      { region: 'EMEA', subtitle: 'DACH & Benelux', actual: 740000, target: 900000 },
      { region: 'APAC', subtitle: 'ANZ & Singapore', actual: 940000, target: 850000 },
      { region: 'UKI', subtitle: 'UK & Ireland', actual: 520000, target: 650000 },
      { region: 'LATAM', subtitle: 'Brazil & Mexico', actual: 640000, target: 600000 },
    ];
    const attainmentRows = [
      { region: 'North America', subtitle: 'Enterprise + Core', actual: 1.08, target: 1.0 },
      { region: 'EMEA', subtitle: 'DACH & Benelux', actual: 0.82, target: 1.0 },
      { region: 'APAC', subtitle: 'ANZ & Singapore', actual: 1.11, target: 1.0 },
      { region: 'UKI', subtitle: 'UK & Ireland', actual: 0.8, target: 1.0 },
      { region: 'LATAM', subtitle: 'Brazil & Mexico', actual: 1.07, target: 1.0 },
    ];

    const renderBulletSummary = (regionName: string | null) => {
      if (!bulletSummary) return;
      bulletSummary.innerHTML = '';
      const strong = document.createElement('strong');
      strong.textContent = 'Regional Target Check: ';
      bulletSummary.appendChild(strong);
      const isAttainment = scenarioSel?.value === 'attainment';
      const rows = isAttainment ? attainmentRows : revenueRows;
      const targetRow = rows.find((r) => r.region === regionName) ?? rows[1]!;
      const diff = targetRow.actual - targetRow.target;
      const diffPct = ((diff / targetRow.target) * 100).toFixed(1);
      const sign = diff >= 0 ? '+' : '-';
      const fmt = (v: number) =>
        isAttainment ? `${Math.round(v * 100)}%` : `$${Math.round(v).toLocaleString()}`;
      const bandName = isAttainment
        ? targetRow.actual <= 0.8
          ? 'Below Plan'
          : targetRow.actual <= 1.0
            ? 'On Track'
            : 'Strong'
        : targetRow.actual <= 600000
          ? 'Below Plan'
          : targetRow.actual <= 950000
            ? 'On Track'
            : 'Strong';
      const span = document.createElement('span');
      span.textContent = `${targetRow.region}: Actual ${fmt(targetRow.actual)} vs Target ${fmt(targetRow.target)} (${diff >= 0 ? 'above' : 'below'} target by ${sign}${fmt(Math.abs(diff))} / ${sign}${Math.abs(Number(diffPct)).toFixed(1)}%, band: ${bandName}).`;
      bulletSummary.appendChild(span);
    };

    const buildBulletOptions = (): ChartOptions => {
      const isAttainment = scenarioSel?.value === 'attainment';
      const bands = isAttainment
        ? [
            { label: 'Below Plan', max: 0.8 },
            { label: 'On Track', max: 1.0 },
            { label: 'Strong', max: 1.25 },
          ]
        : [
            { label: 'Below Plan', max: 600000 },
            { label: 'On Track', max: 950000 },
            { label: 'Strong', max: 1200000 },
          ];
      return {
        type: 'bullet',
        caption: isAttainment ? 'Regional Quota Attainment Bullet Chart' : 'Regional Revenue Bullet Chart',
        xField: 'region',
        yField: 'actual',
        valueFormat: isAttainment ? 'percent' : 'currency',
        xAxis: { title: isAttainment ? 'Quota Attainment (%)' : 'Quarterly Revenue (USD)' },
        bullet: {
          targetField: 'target',
          subtitleField: 'subtitle',
          bands,
          min: 0,
          max: isAttainment ? 1.25 : 1200000,
          showBandLegend: bandLegendChk?.checked ?? true,
          showValueLabels: valueLabelsChk?.checked ?? true,
        },
        data: isAttainment ? attainmentRows : revenueRows,
        onSelect: (ev) => {
          const r = String(ev.value);
          bulletChart.setSelectedCategory(r);
          renderBulletSummary(r);
        },
      };
    };

    const bulletChart = new PallattuChart(bulletHost, buildBulletOptions());
    mountedDemoCharts.push(bulletChart);
    renderBulletSummary(null);

    const refreshBullet = () => {
      bulletChart.update(buildBulletOptions());
      if (bulletStatus) {
        bulletStatus.textContent = '3 above / 2 below target';
      }
      renderBulletSummary(null);
    };

    scenarioSel?.addEventListener('change', refreshBullet);
    bandLegendChk?.addEventListener('change', refreshBullet);
    valueLabelsChk?.addEventListener('change', refreshBullet);

    document.getElementById('btn-export-bullet-svg')?.addEventListener('click', () => {
      const ok = bulletChart.downloadSvg('regional-bullet-chart.svg');
      if (bulletStatus && ok) bulletStatus.textContent = 'Exported SVG';
    });
    document.getElementById('btn-export-bullet-png')?.addEventListener('click', async () => {
      const ok = await bulletChart.downloadPng('regional-bullet-chart.png', 2);
      if (bulletStatus && ok) bulletStatus.textContent = 'Exported PNG';
    });
  }

  const ganttHost = document.getElementById('standalone-gantt');
  if (ganttHost) {
    const ganttProgChk = document.getElementById('gantt-show-progress') as HTMLInputElement | null;
    const ganttStatus = document.getElementById('gantt-status');
    const ganttRows = [
      { task: 'Architecture Spec', phase: 'Design', start: '2026-03-01T00:00:00Z', end: '2026-03-05T00:00:00Z', progress: 100 },
      { task: 'API Contracts', phase: 'Engineering', start: '2026-03-04T00:00:00Z', end: '2026-03-10T00:00:00Z', progress: 80 },
      { task: 'SVG & Canvas Layer', phase: 'Engineering', start: '2026-03-07T00:00:00Z', end: '2026-03-14T00:00:00Z', progress: 55 },
      { task: 'WCAG AA Verification', phase: 'Quality', start: '2026-03-12T00:00:00Z', end: '2026-03-17T00:00:00Z', progress: 30 },
      { task: 'Release Gate', phase: 'Release', start: '2026-03-18T00:00:00Z', end: '2026-03-18T00:00:00Z', milestone: true },
    ];
    const buildGanttOptions = (): ChartOptions => ({
      type: 'gantt',
      caption: 'Q1 Delivery Gantt Timeline',
      xField: 'task',
      gantt: {
        startField: 'start',
        endField: 'end',
        groupField: 'phase',
        progressField: 'progress',
        milestoneField: 'milestone',
        todayLine: '2026-03-11T00:00:00Z',
        showProgress: ganttProgChk?.checked ?? true,
      },
      data: ganttRows,
      onSelect: (ev) => {
        ganttChart.setSelectedCategory(ev.value);
        if (ganttStatus) ganttStatus.textContent = `Selected: ${String(ev.value)}`;
      },
    });
    const ganttChart = new PallattuChart(ganttHost, buildGanttOptions());
    mountedDemoCharts.push(ganttChart);
    ganttProgChk?.addEventListener('change', () => ganttChart.update(buildGanttOptions()));
  }

  const gaugeHost = document.getElementById('standalone-gauge');
  if (gaugeHost) {
    const sweepSel = document.getElementById('gauge-sweep-mode') as HTMLSelectElement | null;
    const valSel = document.getElementById('gauge-scenario-val') as HTMLSelectElement | null;
    const buildGaugeOpts = (): ChartOptions => {
      const isWide = sweepSel?.value === 'wide';
      const val = Number(valSel?.value ?? '86');
      return {
        type: 'gauge',
        xField: 'metric',
        yField: 'value',
        gauge: {
          min: 0,
          max: 100,
          target: 80,
          startAngle: isWide ? -225 : -180,
          endAngle: isWide ? 45 : 0,
          subtext: 'Target 80% SLA',
          bands: [
            { label: 'At Risk', max: 50, color: '#ef4444' },
            { label: 'Warning', max: 75, color: '#f59e0b' },
            { label: 'Healthy', max: 100, color: '#10b981' },
          ],
        },
        data: [{ metric: 'SLA Attainment', value: Number.isFinite(val) ? val : 86 }],
      };
    };
    const gaugeChart = new PallattuChart(gaugeHost, buildGaugeOpts());
    mountedDemoCharts.push(gaugeChart);
    sweepSel?.addEventListener('change', () => gaugeChart.update(buildGaugeOpts()));
    valSel?.addEventListener('change', () => gaugeChart.update(buildGaugeOpts()));
  }

  const radarHost = document.getElementById('standalone-radar');
  if (radarHost) {
    const shapeSel = document.getElementById('radar-grid-shape') as HTMLSelectElement | null;
    const radarData = [
      { dimension: 'Speed', platform: 92, benchmark: 76 },
      { dimension: 'Reliability', platform: 88, benchmark: 82 },
      { dimension: 'Usability', platform: 85, benchmark: 74 },
      { dimension: 'Security', platform: 95, benchmark: 84 },
      { dimension: 'Scalability', platform: 90, benchmark: 78 },
    ];
    const buildRadarOpts = (): ChartOptions => ({
      type: 'radar',
      xField: 'dimension',
      showLegend: true,
      radar: {
        gridShape: shapeSel?.value === 'circle' ? 'circle' : 'polygon',
        levels: 4,
        min: 0,
        max: 100,
      },
      series: [
        { key: 'platform', label: 'Platform' },
        { key: 'benchmark', label: 'Benchmark' },
      ],
      data: radarData,
    });
    const radarChart = new PallattuChart(radarHost, buildRadarOpts());
    mountedDemoCharts.push(radarChart);
    shapeSel?.addEventListener('change', () => radarChart.update(buildRadarOpts()));
  }

  const dumbbellHost = document.getElementById('standalone-dumbbell');
  if (dumbbellHost) {
    const varSel = document.getElementById('dumbbell-variant') as HTMLSelectElement | null;
    const sortSel = document.getElementById('dumbbell-sort') as HTMLSelectElement | null;
    const dumbbellData = [
      { region: 'North America', q1: 48, q4: 79 },
      { region: 'EMEA', q1: 42, q4: 68 },
      { region: 'APAC', q1: 55, q4: 72 },
      { region: 'LATAM', q1: 51, q4: 44 },
      { region: 'UKI', q1: 39, q4: 61 },
    ];
    const buildDumbbellOpts = (): ChartOptions => ({
      type: 'dumbbell',
      xField: 'region',
      dumbbell: {
        startField: 'q1',
        endField: 'q4',
        startLabel: 'Q1 Score',
        endLabel: 'Q4 Score',
        variant: varSel?.value === 'rangeBar' ? 'rangeBar' : 'dumbbell',
        sortBy: (sortSel?.value as 'none' | 'delta' | 'end' | 'start') ?? 'none',
        colorByDirection: true,
        showDeltaLabels: true,
      },
      data: dumbbellData,
    });
    const dumbbellChart = new PallattuChart(dumbbellHost, buildDumbbellOpts());
    mountedDemoCharts.push(dumbbellChart);
    varSel?.addEventListener('change', () => dumbbellChart.update(buildDumbbellOpts()));
    sortSel?.addEventListener('change', () => dumbbellChart.update(buildDumbbellOpts()));
  }

  const calendarHost = document.getElementById('standalone-calendar-heatmap');
  if (calendarHost) {
    const weekSel = document.getElementById('calendar-week-start') as HTMLSelectElement | null;
    const scaleSel = document.getElementById('calendar-color-scale') as HTMLSelectElement | null;
    const calData: Array<{ date: string; deploys: number }> = [];
    const baseMs = Date.UTC(2026, 0, 5);
    for (let d = 0; d < 112; d++) {
      if (d % 7 === 6 && d % 14 !== 6) continue;
      const dt = new Date(baseMs + d * 86_400_000);
      const iso = dt.toISOString().slice(0, 10);
      calData.push({ date: iso, deploys: ((d * 7 + 3) % 19) + 1 });
    }
    const buildCalendarOpts = (): ChartOptions => ({
      type: 'calendarHeatmap',
      xField: 'date',
      valueField: 'deploys',
      calendarHeatmap: {
        dateField: 'date',
        valueField: 'deploys',
        weekStart: weekSel?.value === '1' ? 1 : 0,
        colorScale: scaleSel?.value === 'diverging' ? 'diverging' : 'sequential',
      },
      data: calData,
    });
    const calendarChart = new PallattuChart(calendarHost, buildCalendarOpts());
    mountedDemoCharts.push(calendarChart);
    weekSel?.addEventListener('change', () => calendarChart.update(buildCalendarOpts()));
    scaleSel?.addEventListener('change', () => calendarChart.update(buildCalendarOpts()));
  }

  const candlestickHost = document.getElementById('standalone-candlestick');
  if (candlestickHost) {
    const varSel = document.getElementById('candlestick-variant') as HTMLSelectElement | null;
    const hollowChk = document.getElementById('candlestick-hollow-up') as HTMLInputElement | null;
    const ohlcData = [
      { day: 'Mon', open: 142, high: 149, low: 139, close: 147 },
      { day: 'Tue', open: 147, high: 152, low: 144, close: 145 },
      { day: 'Wed', open: 145, high: 148, low: 138, close: 140 },
      { day: 'Thu', open: 140, high: 150, low: 139, close: 149 },
      { day: 'Fri', open: 149, high: 156, low: 146, close: 154 },
      { day: 'Mon 2', open: 154, high: 158, low: 150, close: 151 },
    ];
    const buildCandlestickOpts = (): ChartOptions => ({
      type: 'candlestick',
      xField: 'day',
      valueFormat: 'currency',
      candlestick: {
        openField: 'open',
        highField: 'high',
        lowField: 'low',
        closeField: 'close',
        variant: varSel?.value === 'ohlc' ? 'ohlc' : 'candlestick',
        hollowUp: hollowChk?.checked ?? true,
      },
      data: ohlcData,
    });
    const candleChart = new PallattuChart(candlestickHost, buildCandlestickOpts());
    mountedDemoCharts.push(candleChart);
    varSel?.addEventListener('change', () => candleChart.update(buildCandlestickOpts()));
    hollowChk?.addEventListener('change', () => candleChart.update(buildCandlestickOpts()));
  }

  const sunburstHost = document.getElementById('standalone-sunburst');
  if (sunburstHost) {
    const lblChk = document.getElementById('sunburst-show-labels') as HTMLInputElement | null;
    const sunburstData = [
      { division: 'Cloud', product: 'Compute', revenue: 420000 },
      { division: 'Cloud', product: 'Storage', revenue: 260000 },
      { division: 'Cloud', product: 'Network', revenue: 150000 },
      { division: 'Analytics', product: 'BI Studio', revenue: 310000 },
      { division: 'Analytics', product: 'Data Engine', revenue: 215000 },
      { division: 'Services', product: 'Advisory', revenue: 165000 },
      { division: 'Services', product: 'Training', revenue: 95000 },
    ];
    const buildSunburstOpts = (): ChartOptions => ({
      type: 'sunburst',
      valueFormat: 'currency',
      sunburst: {
        hierarchyFields: ['division', 'product'],
        sizeField: 'revenue',
        showLabels: lblChk?.checked ?? true,
        showCenterTotal: true,
      },
      data: sunburstData,
    });
    const sunburstChart = new PallattuChart(sunburstHost, buildSunburstOpts());
    mountedDemoCharts.push(sunburstChart);
    lblChk?.addEventListener('change', () => sunburstChart.update(buildSunburstOpts()));
  }

  const barHost = document.getElementById('standalone-bar');
  if (barHost) {
    mountedDemoCharts.push(
      new PallattuChart(barHost, {
        type: 'bar',
        xField: 'quarter',
        yField: 'revenue',
        valueFormat: 'currency',
        yAxis: { title: 'Revenue', valueFormat: 'currency' },
        data: [
          { quarter: 'Q1', revenue: 310000 },
          { quarter: 'Q2', revenue: 407000 },
          { quarter: 'Q3', revenue: 474000 },
          { quarter: 'Q4', revenue: 571000 },
        ],
      })
    );
  }

  const areaHost = document.getElementById('standalone-area');
  if (areaHost) {
    mountedDemoCharts.push(
      new PallattuChart(areaHost, {
        type: 'area',
        xField: 'month',
        yField: 'activeUsers',
        valueFormat: 'compact',
        crosshair: true,
        data: [
          { month: 'Jan', activeUsers: 18400 },
          { month: 'Feb', activeUsers: 21900 },
          { month: 'Mar', activeUsers: 24700 },
          { month: 'Apr', activeUsers: 29100 },
          { month: 'May', activeUsers: 33800 },
          { month: 'Jun', activeUsers: 38200 },
        ],
      })
    );
  }

  const pieHost = document.getElementById('standalone-pie');
  if (pieHost) {
    mountedDemoCharts.push(
      new PallattuChart(pieHost, {
        type: 'pie',
        xField: 'channel',
        yField: 'revenue',
        valueFormat: 'currency',
        data: [
          { channel: 'Direct', revenue: 482000 },
          { channel: 'Partner', revenue: 265000 },
          { channel: 'Self-Serve', revenue: 194000 },
          { channel: 'Marketplace', revenue: 112000 },
        ],
      })
    );
  }

  const kpiHost = document.getElementById('standalone-kpi');
  if (kpiHost) {
    mountedDemoCharts.push(
      new PallattuChart(kpiHost, {
        type: 'kpi',
        yField: 'arr',
        valueFormat: 'currency',
        kpiLabel: 'Annual Recurring Revenue',
        kpiSubtext: '+24.8% YoY across 4 regions',
        data: [{ arr: 2480000 }],
      })
    );
  }
}

// 3. Standalone 50,000-Row Table + Tree + 120-Col Wide Table Demo
let tableInitialized = false;
function initStandaloneTable(): void {
  if (tableInitialized) return;
  tableInitialized = true;

  const regions = ['North', 'South', 'East', 'West'];
  const categories = ['Platform', 'Analytics', 'Services'];
  const reps = ['A. Patel', 'M. Chen', 'R. Alvarez', 'J. Kim'];
  const bigRows = Array.from({ length: 50_000 }, (_, idx) => ({
    id: `ORD-${10000 + idx}`,
    region: regions[idx % regions.length]!,
    category: categories[idx % categories.length]!,
    rep: reps[idx % reps.length]!,
    units: (idx % 25) + 1,
    revenue: ((idx % 40) + 5) * 1250,
  }));

  const columns: TableColumn[] = [
    { key: 'id', label: 'Order ID', group: 'Order Info', width: 120, pinned: 'left', editable: false },
    {
      key: 'region',
      label: 'Region',
      group: 'Order Info',
      width: 110,
      editor: 'select',
      editorOptions: regions,
    },
    {
      key: 'category',
      label: 'Category',
      group: 'Order Info',
      width: 120,
      editor: 'select',
      editorOptions: categories,
    },
    { key: 'rep', label: 'Rep', group: 'Order Info', width: 120, editor: 'text' },
    {
      key: 'units',
      label: 'Units',
      group: 'Metrics',
      width: 90,
      align: 'right',
      valueFormat: 'number',
      editor: 'number',
      aggFunc: 'sum',
    },
    {
      key: 'revenue',
      label: 'Revenue',
      group: 'Metrics',
      width: 145,
      pinned: 'right',
      align: 'right',
      valueFormat: 'currency',
      editor: 'number',
      dataBar: true,
      aggFunc: 'sum',
    },
  ];

  const groupChk = document.getElementById('chk-group-region') as HTMLInputElement;
  const multiChk = document.getElementById('chk-multi-group') as HTMLInputElement;
  const totalsChk = document.getElementById('chk-pinned-totals') as HTMLInputElement;
  const pageChk = document.getElementById('chk-pagination') as HTMLInputElement;
  const editChk = document.getElementById('chk-editable') as HTMLInputElement;

  const makeTableOpts = () => ({
    rows: bigRows,
    rowKey: 'id',
    columns,
    searchable: true,
    columnFilters: true,
    selectable: true,
    editable: editChk.checked,
    pinnedTotals: totalsChk.checked,
    pagination: pageChk.checked ? { pageSize: 50, pageSizeOptions: [25, 50, 100] } : false,
    groupBy: multiChk.checked
      ? (['region', 'category'] as string[])
      : groupChk.checked
        ? 'region'
        : undefined,
    exportFilename: 'pallattu-50k-orders.csv',
  });

  const table = new PallattuTable(document.getElementById('standalone-table')!, makeTableOpts());

  const refreshTableOpts = () => {
    table.update({ ...makeTableOpts(), rows: table.getRows() });
  };
  groupChk.addEventListener('change', () => {
    if (groupChk.checked) multiChk.checked = false;
    refreshTableOpts();
  });
  multiChk.addEventListener('change', () => {
    if (multiChk.checked) groupChk.checked = false;
    refreshTableOpts();
  });
  totalsChk.addEventListener('change', refreshTableOpts);
  pageChk.addEventListener('change', refreshTableOpts);
  editChk.addEventListener('change', refreshTableOpts);

  document.getElementById('btn-table-undo')?.addEventListener('click', () => {
    void table.undoEdit();
  });
  document.getElementById('btn-table-redo')?.addEventListener('click', () => {
    void table.redoEdit();
  });
  document.getElementById('btn-table-print')?.addEventListener('click', () => {
    const html = table.buildPrintHtml('Pallattu Orders Print Preview', 'filtered');
    const win = window.open('', '_blank', 'width=900,height=640');
    if (win) {
      win.document.write(html);
      win.document.close();
    }
  });

  // Tree Data + Master/Detail showcase
  const treeHost = document.getElementById('standalone-tree-table');
  if (treeHost) {
    new PallattuTable(treeHost, {
      rows: [
        { id: 'org', parent: null, name: 'Global Revenue', owner: 'VP Sales', arr: 1420000 },
        { id: 'na', parent: 'org', name: 'North America', owner: 'A. Patel', arr: 840000 },
        { id: 'na-ent', parent: 'na', name: 'Enterprise', owner: 'J. Kim', arr: 560000 },
        { id: 'na-mid', parent: 'na', name: 'Mid-Market', owner: 'R. Alvarez', arr: 280000 },
        { id: 'emea', parent: 'org', name: 'EMEA', owner: 'M. Chen', arr: 580000 },
        { id: 'emea-uk', parent: 'emea', name: 'UK & Ireland', owner: 'L. Brooks', arr: 340000 },
      ],
      rowKey: 'id',
      searchable: false,
      exportable: false,
      treeData: { idField: 'id', parentField: 'parent' },
      columns: [
        { key: 'name', label: 'Segment', width: 200 },
        { key: 'owner', label: 'Owner', width: 120 },
        { key: 'arr', label: 'ARR', width: 120, align: 'right', valueFormat: 'currency' },
      ],
      detailRenderer: (row) => {
        const el = document.createElement('div');
        el.style.fontSize = '12px';
        el.textContent = `Segment "${String(row.name)}" owned by ${String(row.owner)} (ARR $${Number(row.arr).toLocaleString()})`;
        return el;
      },
    });
  }

  // 120-Column Horizontal Virtualization showcase
  const wideHost = document.getElementById('standalone-wide-table');
  if (wideHost) {
    const wideCols: TableColumn[] = [
      { key: 'id', label: 'Account', width: 100, pinned: 'left' },
      ...Array.from({ length: 118 }, (_, i) => ({
        key: `m${i + 1}`,
        label: `Metric ${i + 1}`,
        width: 96,
        align: 'right' as const,
      })),
      { key: 'score', label: 'Score', width: 90, pinned: 'right', align: 'right' },
    ];
    const wideRows = Array.from({ length: 400 }, (_, r) => {
      const row: Record<string, unknown> = { id: `ACCT-${100 + r}`, score: 60 + (r % 40) };
      for (let c = 1; c <= 118; c++) {
        row[`m${c}`] = ((r * 7 + c * 13) % 900) + 100;
      }
      return row;
    });
    new PallattuTable(wideHost, {
      rows: wideRows,
      rowKey: 'id',
      columns: wideCols,
      virtualizeColumns: true,
      searchable: false,
      exportable: false,
    });
  }

  // Multi-Level Grouping & Pinned Totals showcase
  const groupedHost = document.getElementById('standalone-grouped-table');
  if (groupedHost) {
    const groupedRows = salesRows.map((r, idx) => ({
      id: `grp-${idx}`,
      region: r.region,
      category: r.category,
      revenue: r.revenue,
      margin: Number(((0.22 + ((idx * 7) % 35) / 100)).toFixed(2)),
    }));
    new PallattuTable(groupedHost, {
      rows: groupedRows,
      rowKey: 'id',
      groupBy: ['region', 'category'],
      pinnedTotals: true,
      searchable: false,
      exportable: false,
      columns: [
        { key: 'region', label: 'Region', width: 100 },
        { key: 'category', label: 'Category', width: 110 },
        { key: 'revenue', label: 'Revenue', width: 120, align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
        { key: 'margin', label: 'Avg Margin', width: 100, align: 'right', valueFormat: 'percent', aggFunc: 'avg' },
      ],
    });
  }

  // Live Streaming Updates & Density Switcher showcase
  const streamHost = document.getElementById('standalone-stream-table');
  if (streamHost) {
    const tickers = [
      { symbol: 'PLTU', sector: 'Analytics', price: 148.4, change: 0.024, volume: 184200 },
      { symbol: 'GRID', sector: 'Data', price: 89.15, change: -0.011, volume: 96400 },
      { symbol: 'SVGC', sector: 'Charts', price: 212.8, change: 0.038, volume: 241500 },
      { symbol: 'DECK', sector: 'Studio', price: 324.5, change: 0.016, volume: 152900 },
      { symbol: 'ZDEP', sector: 'Infra', price: 64.9, change: -0.005, volume: 78100 },
      { symbol: 'EDGE', sector: 'Cloud', price: 175.2, change: 0.019, volume: 133800 },
    ];
    let currentDensity: 'compact' | 'comfortable' | 'spacious' = 'comfortable';
    const streamCols: TableColumn[] = [
      { key: 'symbol', label: 'Symbol', width: 88 },
      { key: 'sector', label: 'Sector', width: 96 },
      { key: 'price', label: 'Price', width: 100, align: 'right', valueFormat: 'currency' },
      { key: 'change', label: 'Delta', width: 90, align: 'right', valueFormat: 'percent' },
      { key: 'volume', label: 'Volume', width: 100, align: 'right', valueFormat: 'number' },
    ];
    const streamTable = new PallattuTable(streamHost, {
      rows: tickers.map((t) => ({ ...t })),
      rowKey: 'symbol',
      density: currentDensity,
      searchable: false,
      exportable: false,
      columns: streamCols,
    });

    let streamTimer: ReturnType<typeof setInterval> | null = null;
    const streamBtn = document.getElementById('btn-stream-toggle');
    streamBtn?.addEventListener('click', () => {
      if (streamTimer) {
        clearInterval(streamTimer);
        streamTimer = null;
        streamBtn.textContent = 'Start Stream';
      } else {
        streamBtn.textContent = 'Stop Stream';
        streamTimer = setInterval(() => {
          const idx = Math.floor(Math.random() * tickers.length);
          const item = tickers[idx]!;
          const delta = (Math.random() - 0.48) * 0.02;
          item.price = Number(Math.max(10, item.price * (1 + delta)).toFixed(2));
          item.change = Number(delta.toFixed(3));
          item.volume += Math.floor(Math.random() * 2500);
          streamTable.applyTransaction({ update: [{ ...item }] });
        }, 300);
      }
    });

    const densitySelect = document.getElementById('select-stream-density') as HTMLSelectElement | null;
    densitySelect?.addEventListener('change', () => {
      currentDensity = densitySelect.value as 'compact' | 'comfortable' | 'spacious';
      streamTable.update({
        rows: tickers.map((t) => ({ ...t })),
        rowKey: 'symbol',
        density: currentDensity,
        searchable: false,
        exportable: false,
        columns: streamCols,
      });
    });
  }

  // Async Remote Row Model (100K Virtual Rows + Remote Grouping & Unloaded Totals) showcase
  const remoteHost = document.getElementById('standalone-remote-table');
  if (remoteHost) {
    let fetchCount = 0;
    const fetchBadge = document.getElementById('remote-fetch-badge');
    const reqPreview = document.getElementById('remote-request-preview');
    const errorChk = document.getElementById('chk-remote-error') as HTMLInputElement | null;
    const groupChk = document.getElementById('chk-remote-group') as HTMLInputElement | null;
    const regions = ['North', 'South', 'East', 'West'];
    // Deterministic 100,000-row simulated server catalog
    const remoteCatalog = Array.from({ length: 100_000 }, (_, i) => ({
      id: `REM-${String(i + 1).padStart(6, '0')}`,
      region: regions[i % 4]!,
      account: `Enterprise ${((i * 37) % 500) + 1}`,
      amount: 1250 + ((i * 197) % 48000),
    }));

    const remoteColumns: TableColumn[] = [
      { key: 'id', label: 'Row ID', width: 115 },
      { key: 'region', label: 'Region', width: 95, filterType: 'set' },
      { key: 'account', label: 'Account', width: 135, filterType: 'text' },
      { key: 'amount', label: 'Amount', width: 120, align: 'right', valueFormat: 'currency', filterType: 'number', aggFunc: 'sum' },
    ];

    const remoteSource = {
      blockSize: 100,
      maxCachedBlocks: 8,
      getDistinctValues: async ({ columnKey, searchQuery, columnFilters, filterSearch }: {
        columnKey: string;
        searchQuery: string;
        columnFilters: Record<string, any>;
        filterSearch?: string;
      }) => {
        await new Promise((r) => setTimeout(r, 40));
        if (errorChk?.checked) {
          throw new Error('Simulated backend timeout');
        }
        const q = searchQuery.trim().toLowerCase();
        const fq = (filterSearch ?? '').trim().toLowerCase();
        const filterEntries = Object.entries(columnFilters);
        const counts = new Map<string, number>();
        for (const row of remoteCatalog) {
          if (
            q &&
            !row.id.toLowerCase().includes(q) &&
            !row.region.toLowerCase().includes(q) &&
            !row.account.toLowerCase().includes(q)
          ) {
            continue;
          }
          let matches = true;
          for (const [colKey, spec] of filterEntries) {
            if (!matchesColumnFilter((row as Record<string, unknown>)[colKey], spec)) {
              matches = false;
              break;
            }
          }
          if (!matches) continue;
          const val = String((row as Record<string, unknown>)[columnKey] ?? '');
          if (fq && !val.toLowerCase().includes(fq)) continue;
          counts.set(val, (counts.get(val) ?? 0) + 1);
        }
        return Array.from(counts.entries())
          .sort((a, b) => a[0].localeCompare(b[0]))
          .slice(0, 100)
          .map(([value, count]) => ({ value, count }));
      },
      getRows: async ({ startRow, endRow, sorts, searchQuery, columnFilters, groupKeys, groupPath, measures }: {
        startRow: number;
        endRow: number;
        sorts: Array<{ key: string; direction: 'asc' | 'desc' }>;
        searchQuery: string;
        columnFilters: Record<string, any>;
        groupKeys?: string[];
        groupPath?: string[];
        measures?: Array<{ field: string; aggFunc: string }>;
      }) => {
        fetchCount += 1;
        if (fetchBadge) fetchBadge.textContent = `${fetchCount} fetches`;
        await new Promise((r) => setTimeout(r, 70));
        if (errorChk?.checked) {
          throw new Error('Simulated backend timeout');
        }
        const q = searchQuery.trim().toLowerCase();
        const filterEntries = Object.entries(columnFilters);
        let matched = remoteCatalog;
        if (q || filterEntries.length > 0) {
          matched = remoteCatalog.filter((row) => {
            if (
              q &&
              !row.id.toLowerCase().includes(q) &&
              !row.region.toLowerCase().includes(q) &&
              !row.account.toLowerCase().includes(q)
            ) {
              return false;
            }
            for (const [colKey, spec] of filterEntries) {
              if (!matchesColumnFilter((row as Record<string, unknown>)[colKey], spec)) {
                return false;
              }
            }
            return true;
          });
        }

        // Compute grand total across ALL matching (including unloaded) rows
        let grandAmount = 0;
        for (const r of matched) grandAmount += r.amount;

        // Remote group path child request (e.g. expanding "North")
        if (groupKeys && groupKeys.length > 0 && groupPath && groupPath.length > 0) {
          const regionTarget = groupPath[0]!;
          const children = matched.filter((r) => r.region === regionTarget);
          const slice = children.slice(startRow, endRow);
          if (reqPreview) {
            reqPreview.textContent = `Request #${fetchCount}: groupPath=${JSON.stringify(groupPath)} | measures=${JSON.stringify(measures ?? [])} -> ${slice.length} child rows loaded of ${children.length.toLocaleString()}`;
          }
          return { rows: slice, totalRows: children.length };
        }

        // Root remote grouping request
        if (groupKeys && groupKeys.length > 0) {
          const buckets = new Map<string, { count: number; amount: number }>();
          for (const r of matched) {
            const b = buckets.get(r.region) ?? { count: 0, amount: 0 };
            b.count += 1;
            b.amount += r.amount;
            buckets.set(r.region, b);
          }
          const groups = Array.from(buckets.entries()).map(([regionName, stats]) => ({
            groupKey: regionName,
            label: regionName,
            path: [regionName],
            childCount: stats.count,
            aggregates: { amount: stats.amount },
          }));
          if (reqPreview) {
            reqPreview.textContent = `Request #${fetchCount}: groupKeys=${JSON.stringify(groupKeys)} | measures=${JSON.stringify(measures ?? [])} -> ${groups.length} groups / ${matched.length.toLocaleString()} total rows (sum=$${grandAmount.toLocaleString()})`;
          }
          return {
            rows: [],
            totalRows: matched.length,
            groups,
            aggregates: { amount: grandAmount },
          };
        }

        let ordered = matched;
        if (sorts.length > 0) {
          ordered = [...matched].sort((a, b) => {
            for (const s of sorts) {
              const av = (a as Record<string, unknown>)[s.key];
              const bv = (b as Record<string, unknown>)[s.key];
              const cmp =
                typeof av === 'number' && typeof bv === 'number'
                  ? av - bv
                  : String(av ?? '').localeCompare(String(bv ?? ''));
              if (cmp !== 0) return s.direction === 'asc' ? cmp : -cmp;
            }
            return 0;
          });
        }
        const rows = ordered.slice(startRow, endRow);
        if (reqPreview) {
          reqPreview.textContent = `Request #${fetchCount}: range [${startRow}..${endRow}) | sorts=${JSON.stringify(sorts)} | search=${JSON.stringify(searchQuery)} | filters=${JSON.stringify(columnFilters)} -> ${rows.length} loaded / ${ordered.length.toLocaleString()} total matches`;
        }
        return { rows, totalRows: ordered.length, aggregates: { amount: grandAmount } };
      },
    };

    let activeRemoteTable: PallattuTable | null = null;
    const bulkActionBtn = document.getElementById('btn-remote-bulk-action');
    const mountRemoteTable = (grouped: boolean) => {
      activeRemoteTable?.destroy();
      remoteHost.innerHTML = '';
      activeRemoteTable = new PallattuTable(remoteHost, {
        rows: [],
        rowKey: 'id',
        selectable: true,
        columnFilters: true,
        pinnedTotals: true,
        groupBy: grouped ? ['region'] : undefined,
        exportable: false,
        columns: remoteColumns,
        remoteRowSource: remoteSource,
      });
    };

    bulkActionBtn?.addEventListener('click', () => {
      if (!activeRemoteTable) return;
      const desc = activeRemoteTable.getSelectionDescriptor();
      if (reqPreview) {
        reqPreview.textContent = `Bulk Action Descriptor: mode=${desc.mode} | selected=${desc.selectedCount.toLocaleString()} / ${desc.totalMatchingRows.toLocaleString()} | excluded=${JSON.stringify(desc.excludedRowKeys)} | query=${JSON.stringify(desc.query)}`;
      }
      showToast(
        `Prepared bulk action for ${desc.selectedCount.toLocaleString()} matching records (${desc.excludedRowKeys.length} excluded)`
      );
    });

    mountRemoteTable(false);
    groupChk?.addEventListener('change', () => {
      mountRemoteTable(Boolean(groupChk.checked));
    });
  }

  // Editing Lifecycle, Custom Cell Renderers, Validation & Saved View showcase
  const customHost = document.getElementById('standalone-custom-table');
  if (customHost) {
    const statusPalette: Record<string, [string, string]> = {
      Healthy: ['#dcfce7', '#166534'],
      'At Risk': ['#fef3c7', '#92400e'],
      Blocked: ['#fee2e2', '#991b1b'],
    };
    const priorities = ['Critical', 'High', 'Medium', 'Low'];
    const projectRows = [
      { id: 'p1', priority: 'Medium', project: 'Billing Migration', status: 'Healthy', budget: 185000, owner: 'A. Patel' },
      { id: 'p2', priority: 'High', project: 'Realtime Sync', status: 'At Risk', budget: 142000, owner: 'J. Kim' },
      { id: 'p3', priority: 'Critical', project: 'EU Data Residency', status: 'Healthy', budget: 230000, owner: 'R. Alvarez' },
      { id: 'p4', priority: 'Low', project: 'Legacy Sunset', status: 'Blocked', budget: 64000, owner: 'M. Chen' },
      { id: 'p5', priority: 'Medium', project: 'Mobile Analytics', status: 'Healthy', budget: 118000, owner: 'S. Nair' },
    ];
    const saveModeSelect = document.getElementById('select-edit-save-mode') as HTMLSelectElement | null;
    const statusEl = document.getElementById('custom-edit-status');
    const VIEW_STORAGE_KEY = 'pallattu-custom-table-view-v1';
    let savedViewSnapshot: TableState | null = null;

    const customTable = new PallattuTable(customHost, {
      rows: projectRows,
      rowActions: true,
      rowKey: 'id',
      editable: true,
      selectable: true,
      columnFilters: true,
      searchable: false,
      exportable: false,
      columns: [
        { key: 'project', label: 'Project', width: 155, filterType: 'text' },
        {
          key: 'status',
          label: 'Status',
          width: 105,
          filterType: 'text',
          editor: 'select',
          editorOptions: ['Healthy', 'At Risk', 'Blocked'],
          cellRenderer: ({ value }) => {
            const label = String(value ?? '');
            const [bg, fg] = statusPalette[label] ?? ['#f1f5f9', '#334155'];
            const pill = document.createElement('span');
            pill.textContent = label;
            pill.style.cssText = `display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:${bg};color:${fg};`;
            return pill;
          },
        },
        {
          key: 'budget',
          label: 'Budget',
          width: 120,
          align: 'right',
          editor: 'number',
          valueFormat: 'currency',
          validate: (next) => (Number(next) < 0 ? 'Budget must be >= 0' : null),
        },
        { key: 'owner', label: 'Owner', width: 105 },
        {
          key: 'priority', label: 'Priority', editor: 'select', editorOptions: priorities,
          comparator: (a, b) => priorities.indexOf(String(a)) - priorities.indexOf(String(b)),
        },
      ],
      async onBeforeEditCommit(changes) {
        const mode = saveModeSelect?.value ?? 'instant';
        if (statusEl) {
          statusEl.textContent = `Pending host commit for ${changes.length} cell(s) (${mode})...`;
        }
        if (mode === 'delayed') {
          await new Promise((r) => setTimeout(r, 400));
        } else if (mode === 'reject') {
          await new Promise((r) => setTimeout(r, 150));
          throw new Error('Host rejected save (simulated server conflict)');
        }
      },
      onCellEdit(changes) {
        const summary = changes
          .map((c) => `${c.rowKey}.${c.columnKey}: ${String(c.previousValue)} -> ${String(c.nextValue)}`)
          .join(', ');
        if (statusEl) statusEl.textContent = `Committed to host: ${summary}`;
      },
      onEditError(err) {
        if (statusEl) statusEl.textContent = `Rolled back: ${err.message}. Switch mode to Instant and click Retry.`;
      },
      getContextMenuItems: ({ row }) => [
        {
          id: 'notify',
          label: `Flag "${String(row.project)}" for review`,
          onSelect: () => showToast(`Flagged ${String(row.project)} (${String(row.owner)})`),
        },
      ],
    });

    const analysisHost = document.getElementById('custom-analysis-controls');
    if (analysisHost) {
      const key = 'pallattu-project-named-views-v1';
      mountTableAnalysisControls(analysisHost, customTable, {
        load: () => JSON.parse(localStorage.getItem(key) ?? '[]'),
        save: views => localStorage.setItem(key, JSON.stringify(views)),
      });
    }

    document.getElementById('btn-custom-undo')?.addEventListener('click', () => {
      const ok = customTable.undo();
      if (statusEl) statusEl.textContent = ok ? 'Undid last edit.' : 'Nothing to undo.';
    });
    document.getElementById('btn-custom-redo')?.addEventListener('click', () => {
      const ok = customTable.redo();
      if (statusEl) statusEl.textContent = ok ? 'Redid edit.' : 'Nothing to redo.';
    });
    document.getElementById('btn-custom-save-view')?.addEventListener('click', () => {
      savedViewSnapshot = customTable.getState();
      localStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify(savedViewSnapshot));
      if (statusEl) {
        statusEl.textContent = `Saved view state (columns=${savedViewSnapshot.columnOrder.join(',')}, filters=${Object.keys(savedViewSnapshot.columnFilters).length}, selected=${savedViewSnapshot.selectedRowKeys.length}).`;
      }
      showToast('Saved table view state');
    });
    document.getElementById('btn-custom-restore-view')?.addEventListener('click', () => {
      const raw = localStorage.getItem(VIEW_STORAGE_KEY);
      const state = savedViewSnapshot ?? (raw ? (JSON.parse(raw) as TableState) : null);
      if (state) {
        customTable.setState(state);
        if (statusEl) statusEl.textContent = 'Restored saved column order, filters, and selection.';
        showToast('Restored table view state');
      } else if (statusEl) {
        statusEl.textContent = 'No saved view yet. Click Save View first.';
      }
    });
  }

  // Derived Columns & Richer Aggregates showcase
  const derivedHost = document.getElementById('standalone-derived-table');
  if (derivedHost) {
    const derivedRows = [
      { id: 'd1', account: 'Northwind', closeDate: '2026-01-15', revenue: 100000, cost: 80000 }, // 20.0%
      { id: 'd2', account: 'Northwind', closeDate: '2026-02-10', revenue: 10000, cost: 2000 }, // 80.0%
      { id: 'd3', account: 'Contoso', closeDate: '2026-02-22', revenue: 0, cost: 0 }, // null margin
      { id: 'd4', account: null, closeDate: '2026-03-08', revenue: 50000, cost: 25000 }, // 50.0%, null account
    ];
    const marginGetter = (row: Record<string, unknown>) => {
      const rev = Number(row.revenue);
      const cost = Number(row.cost);
      return Number.isFinite(rev) && rev > 0 ? (rev - cost) / rev : null;
    };
    const weightedMarginAgg = (groupRows: Record<string, unknown>[]) => {
      let totalRev = 0;
      let totalProfit = 0;
      for (const r of groupRows) {
        const rev = Number(r.revenue);
        const cost = Number(r.cost);
        if (Number.isFinite(rev) && Number.isFinite(cost)) {
          totalRev += rev;
          totalProfit += rev - cost;
        }
      }
      return totalRev > 0 ? totalProfit / totalRev : null;
    };
    const derivedTable = new PallattuTable(derivedHost, {
      rows: derivedRows,
      rowKey: 'id',
      columnFilters: true,
      pinnedTotals: true,
      searchable: false,
      exportable: false,
      editableCalculatedColumns: true,
      columns: [
        { key: 'account', label: 'Account (Distinct)', width: 145, aggFunc: 'countDistinct' },
        { key: 'closeDate', label: 'Close Date', width: 105, filterType: 'date' },
        { key: 'revenue', label: 'Revenue', group: 'Financials', width: 115, align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
        { key: 'cost', label: 'Cost', group: 'Financials', width: 105, align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
        {
          key: 'marginAvg',
          label: 'Margin (Row Avg)',
          group: 'Financials',
          width: 135,
          align: 'right',
          filterType: 'number',
          valueGetter: marginGetter,
          valueFormat: { type: 'percent', decimals: 1 },
          aggFunc: 'avg',
        },
        {
          key: 'marginWeighted',
          label: 'Margin (Weighted)',
          group: 'Financials',
          width: 145,
          align: 'right',
          filterType: 'number',
          valueGetter: marginGetter,
          valueFormat: { type: 'percent', decimals: 1 },
          aggFunc: weightedMarginAgg,
        },
        { key: 'profit', label: 'Profit', valueFormat: 'currency', hidden: true, valueGetter: row => Number(row.revenue) - Number(row.cost) },
      ],
    });
    const analysisHost = document.getElementById('derived-analysis-controls');
    if (analysisHost) {
      const key = 'pallattu-derived-named-views-v1';
      mountTableAnalysisControls(analysisHost, derivedTable, {
        load: () => JSON.parse(localStorage.getItem(key) ?? '[]'),
        save: views => localStorage.setItem(key, JSON.stringify(views)),
      });
    }
    document.getElementById('btn-derived-export-xlsx')?.addEventListener('click', () => {
      const bytes = derivedTable.downloadXlsx('pallattu-derived-margin.xlsx', {
        sheetName: 'Derived Margin',
        includeTotals: true,
        escapeFormulas: true,
      });
      showToast(`Exported typed XLSX workbook (${bytes.byteLength.toLocaleString()} bytes)`);
    });
    document.getElementById('btn-derived-export-csv')?.addEventListener('click', () => {
      const csv = derivedTable.exportCsv({ scope: 'filtered', escapeFormulas: true });
      showToast(`Exported derived margin CSV (${csv.split('\r\n').length - 1} rows)`);
    });
  }

  // Interactive Revenue Pivot showcase
  const pivotHost = document.getElementById('standalone-pivot-table');
  if (pivotHost) {
    const pivotRows = [
      { id: 'pv1', region: 'North', quarter: 'Q1', category: 'Hardware', revenue: 12000, profit: 3600 },
      { id: 'pv2', region: 'North', quarter: 'Q1', category: 'Services', revenue: 8000, profit: 4000 },
      { id: 'pv3', region: 'North', quarter: 'Q2', category: 'Hardware', revenue: 15000, profit: 4500 },
      { id: 'pv4', region: 'South', quarter: 'Q1', category: 'Hardware', revenue: 10000, profit: 2000 },
      { id: 'pv5', region: 'South', quarter: 'Q2', category: 'Services', revenue: 20000, profit: 10000 },
    ];
    const pivotTable = new PallattuTable(pivotHost, {
      rows: pivotRows,
      rowKey: 'id',
      pivotable: true,
      editableCalculatedColumns: true,
      pinnedTotals: true,
      columnFilters: true,
      searchable: true,
      exportable: true,
      calculatedColumns: [
        {
          key: 'margin',
          label: 'Margin',
          formula: 'profit / revenue',
          valueFormat: { type: 'percent', decimals: 1 },
          width: 110,
          align: 'right',
        },
      ],
      columns: [
        { key: 'id', label: 'ID', width: 80 },
        { key: 'region', label: 'Region', width: 120 },
        { key: 'quarter', label: 'Quarter', width: 100 },
        { key: 'category', label: 'Category', width: 120 },
        { key: 'revenue', label: 'Revenue', width: 120, align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
        { key: 'profit', label: 'Profit', width: 120, align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
      ],
    });
    const pivotAnalysisHost = document.getElementById('pivot-analysis-controls');
    if (pivotAnalysisHost) {
      const storageKey = 'pallattu-pivot-named-views-v1';
      mountTableAnalysisControls(pivotAnalysisHost, pivotTable, {
        load: () => JSON.parse(localStorage.getItem(storageKey) ?? '[]'),
        save: views => localStorage.setItem(storageKey, JSON.stringify(views)),
      });
    }
  }

  void loadTableWorkspaceDemos();

  // Automatic Row Height, Wrapped Text, Detail Panel & Cell Spanning showcase
  const spanningHost = document.getElementById('standalone-spanning-table');
  if (spanningHost) {
    const depts = ['Platform', 'Analytics', 'Security', 'Infrastructure'];
    const spanningRows = Array.from({ length: 24 }, (_, idx) => {
      const isBanner = idx % 6 === 0;
      const dept = depts[Math.floor(idx / 6) % depts.length]!;
      return {
        id: `sp-${idx + 1}`,
        department: dept,
        isBanner,
        rowSpanCount: idx % 6 === 1 ? 2 : 1,
        owner: isBanner ? '' : ['A. Patel', 'J. Kim', 'R. Alvarez', 'M. Chen'][idx % 4]!,
        description: isBanner
          ? `${dept} Q4 Milestone Summary (spans across Owner and Description columns)`
          : idx % 3 === 1
            ? `Long wrapped operational description for ${dept} item #${idx + 1}: validates multi-line row virtualization, prefix-sum scroll offsets, and zero overlap with expanded detail panels.`
            : `Standard ${dept} task #${idx + 1} with normal single-line height.`,
        status: isBanner ? 'Milestone' : idx % 2 === 0 ? 'On Track' : 'In Review',
      };
    });

    const spanningTable = new PallattuTable(spanningHost, {
      rows: spanningRows,
      rowKey: 'id',
      autoRowHeight: true,
      detailRowHeight: 92,
      searchable: false,
      exportable: false,
      columns: [
        {
          key: 'department',
          label: 'Department',
          width: 115,
          pinned: 'left',
          rowSpan: (row) => Number(row.rowSpanCount ?? 1),
        },
        {
          key: 'description',
          label: 'Description (Wrapped)',
          width: 240,
          wrapText: true,
          colSpan: (row) => (row.isBanner ? 2 : 1),
        },
        { key: 'owner', label: 'Owner', width: 100 },
        { key: 'status', label: 'Status', width: 100 },
      ],
      detailRenderer: (row) => {
        const panel = document.createElement('div');
        panel.style.cssText =
          'padding:10px 16px;font-size:12px;line-height:1.5;background:var(--pd-surface-subtle);width:100%;';
        panel.textContent = `Expanded Detail Panel for ${String(row.id)} (${String(row.department)}): ${String(row.description)}`;
        return panel;
      },
    });

    document.getElementById('btn-spanning-toggle-detail')?.addEventListener('click', () => {
      spanningTable.toggleRowDetail('sp-2');
    });
  }

  // Create Chart from Selected Range (Linked vs Snapshot) showcase
  const rangeTableHost = document.getElementById('standalone-range-chart-table');
  const rangeChartHost = document.getElementById('standalone-range-chart');
  if (rangeTableHost && rangeChartHost) {
    const rangeRows = [
      { id: 'q1', quarter: 'Q1', revenue: 180000, expenses: 110000 },
      { id: 'q2', quarter: 'Q2', revenue: 235000, expenses: 132000 },
      { id: 'q3', quarter: 'Q3', revenue: 278000, expenses: 148000 },
      { id: 'q4', quarter: 'Q4', revenue: 342000, expenses: 175000 },
    ];
    const typeSelect = document.getElementById('select-range-chart-type') as HTMLSelectElement | null;
    const modeSelect = document.getElementById('select-range-chart-mode') as HTMLSelectElement | null;
    const statusEl = document.getElementById('range-chart-status');
    let rangeChart: PallattuChart | null = null;
    let rangeAdapter: RangeChartAdapter | null = null;

    const rangeTable = new PallattuTable(rangeTableHost, {
      rows: rangeRows,
      rowKey: 'id',
      editable: true,
      columnFilters: true,
      searchable: false,
      exportable: false,
      columns: [
        { key: 'quarter', label: 'Quarter', width: 90, filterType: 'text' },
        { key: 'revenue', label: 'Revenue', width: 115, align: 'right', editor: 'number', valueFormat: 'currency' },
        { key: 'expenses', label: 'Expenses', width: 115, align: 'right', editor: 'number', valueFormat: 'currency' },
      ],
      onCellEdit() {
        const updated = rangeAdapter?.refresh();
        if (updated && statusEl) {
          statusEl.textContent = `Linked chart updated after cell edit (${updated.data.length} rows).`;
        }
      },
      onFilterChange() {
        const updated = rangeAdapter?.refresh();
        if (updated && statusEl) {
          statusEl.textContent = `Linked chart updated after grid filter (${updated.data.length} rows).`;
        }
      },
    });

    const createOrUpdateRangeChart = () => {
      let rangeData = rangeTable.getSelectedRangeData();
      if (rangeData.rows.length === 0 || rangeData.numericFields.length === 0) {
        rangeTable.setCellRange(
          { rowKey: 'q1', columnKey: 'quarter' },
          { rowKey: 'q4', columnKey: 'expenses' }
        );
        rangeData = rangeTable.getSelectedRangeData();
      }
      const boundKeys = {
        rowKeys: [...rangeData.rowKeys],
        columnKeys: [...rangeData.columnKeys],
      };
      const chartType = (typeSelect?.value ?? 'bar') as ChartType;
      const mode = (modeSelect?.value ?? 'linked') as RangeChartBindingMode;
      rangeAdapter = createRangeChartAdapter({
        chartType,
        mode,
        getRangeData: () => rangeTable.getSelectedRangeData(boundKeys),
        overrides: { valueFormat: 'currency' },
        onOptions: (opts) => {
          if (!rangeChart) {
            rangeChart = new PallattuChart(rangeChartHost, opts);
            mountedDemoCharts.push(rangeChart);
          } else {
            rangeChart.update(opts);
          }
        },
      });
      const snap = rangeAdapter.getSnapshot();
      if (statusEl) {
        statusEl.textContent = `Created ${chartType} chart in ${mode} mode (${snap.rows.length} rows, series: ${snap.numericFields.join(', ')}).`;
      }
    };

    document.getElementById('btn-range-select-demo')?.addEventListener('click', () => {
      rangeTable.setCellRange(
        { rowKey: 'q1', columnKey: 'quarter' },
        { rowKey: 'q4', columnKey: 'expenses' }
      );
      if (statusEl) statusEl.textContent = 'Selected Q1-Q4 (Quarter, Revenue, Expenses). Click Create Chart.';
    });

    document.getElementById('btn-range-create-chart')?.addEventListener('click', createOrUpdateRangeChart);

    typeSelect?.addEventListener('change', () => {
      rangeAdapter?.setChartType((typeSelect.value ?? 'bar') as ChartType);
    });
    modeSelect?.addEventListener('change', () => {
      const nextMode = (modeSelect.value ?? 'linked') as RangeChartBindingMode;
      rangeAdapter?.setMode(nextMode);
      if (statusEl) {
        statusEl.textContent =
          nextMode === 'linked'
            ? 'Switched to linked mode: grid edits and filters update the chart.'
            : 'Switched to snapshot mode: chart is frozen at current range.';
      }
    });
  }
}

// 4. Standalone Layout Demo
let layoutInitialized = false;
function initStandaloneLayout(): void {
  if (layoutInitialized) return;
  layoutInitialized = true;

  const gridEl = document.getElementById('standalone-layout')!;
  let items: LayoutItem[] = [
    { id: 'panel-a', x: 0, y: 0, w: 6, h: 2 },
    { id: 'panel-b', x: 6, y: 0, w: 6, h: 2 },
    { id: 'panel-c', x: 0, y: 2, w: 4, h: 2 },
    { id: 'panel-d', x: 4, y: 2, w: 8, h: 2 },
  ];

  const cards = new Map<string, HTMLElement>();
  for (const item of items) {
    const card = document.createElement('div');
    card.className = 'demo-layout-card';
    card.dataset.layoutId = item.id;

    const header = document.createElement('div');
    header.className = 'demo-layout-header';
    header.setAttribute('data-pd-drag-handle', '');
    header.innerHTML = `<span>${item.id.toUpperCase()}</span><span class="badge" data-coords></span>`;

    const body = document.createElement('div');
    body.className = 'demo-layout-body';
    body.textContent = 'Drag header or resize bottom-right corner to test collision compaction.';

    const resize = document.createElement('div');
    resize.className = 'demo-layout-resize';
    resize.setAttribute('data-pd-resize-handle', '');

    card.append(header, body, resize);
    gridEl.appendChild(card);
    cards.set(item.id, card);
  }

  const applyPositions = (nextItems: LayoutItem[]) => {
    for (const item of nextItems) {
      const el = cards.get(item.id);
      if (!el) continue;
      el.style.gridColumn = `${item.x + 1} / span ${item.w}`;
      el.style.gridRow = `${item.y + 1} / span ${item.h}`;
      const coords = el.querySelector('[data-coords]');
      if (coords) coords.textContent = `${item.w}×${item.h} @ (${item.x},${item.y})`;
    }
  };
  applyPositions(items);

  new GridInteractionController({
    container: gridEl,
    metrics: { columns: 12, rowHeight: 76, gap: 12 },
    getItems: () => items,
    onPreview: (next) => applyPositions(next),
    onCommit: (next) => {
      items = next;
      applyPositions(next);
    },
  });
}

// Tab switching & sidebar navigation
const tabButtons = document.querySelectorAll<HTMLButtonElement>('[data-tab]');
const tabPanels = document.querySelectorAll<HTMLElement>('.tab-panel');
const sidebarToggleBtn = document.getElementById('btn-toggle-sidebar');
const sidebarBackdrop = document.getElementById('sidebar-backdrop');

function closeMobileSidebar(): void {
  document.body.classList.remove('sidebar-mobile-open');
}

const docButtons = document.querySelectorAll<HTMLButtonElement>('[data-doc]');
const docsRootEl = document.getElementById('docs-content-root');

const docsController = docsRootEl
  ? new DocsController({
      container: docsRootEl,
      onNavigateDoc: (docId) => activateDoc(docId),
      onApplyCustomTheme: (tokens, density) => {
        appliedRootThemeProps = applyThemeTokensToElement(
          document.documentElement,
          tokens,
          appliedRootThemeProps
        );
        if (tokens.accent) {
          document.documentElement.style.setProperty('--accent', tokens.accent);
        }
        deck.setThemeTokens(tokens);
        deck.setDensity(density);
        mountedDemoCharts.forEach((c) => c.resize());
        showToast(`Applied custom theme (${density} density) across the entire site`);
      },
    })
  : null;

const jumpButtons = document.querySelectorAll<HTMLButtonElement>('[data-tab-jump]');
const backToGalleryBtn = document.getElementById('btn-back-to-gallery');
const exampleFocusCrumb = document.getElementById('example-focus-crumb');
let activeFocusParentTab: string | null = null;

function clearExampleFocus(): void {
  document.body.classList.remove('example-focus-mode');
  document.querySelectorAll('.demo-card.focused-example').forEach((c) => {
    c.classList.remove('focused-example');
  });
  jumpButtons.forEach((b) => b.classList.remove('active'));
  activeFocusParentTab = null;
}

const STUDIO_TEMPLATES_META: Record<string, { title: string; description: string }> = {
  default: {
    title: 'Sales Analytics',
    description:
      'Interactive multi-widget dashboard with KPI cards, regional revenue breakdown, category share, and live cross-filtering.',
  },
  'returns-finished': {
    title: 'Order Returns & Joins',
    description:
      'Left-join orders with returns, compute distinct conditional return counts and rates, and highlight the March spike.',
  },
  'returns-blank': {
    title: 'Guided Report Builder (Blank)',
    description:
      'Blank edit-mode starting point wired to the orders and returns datasets so you can author the returns report from scratch.',
  },
  'windows-yoy': {
    title: 'Quarterly Growth (YoY)',
    description:
      'Prior-period YoY percent change, 3-quarter rolling average, regional rank, and share of total across KPIs, charts, and grid.',
  },
  'quarterly-drill': {
    title: 'Quarterly Drill Path',
    description:
      'Select any quarterly revenue bar to open the Order Detail page with mapped quarter filters and navigate back with origin context restored.',
  },
  'named-views': {
    title: 'Named Views & Bookmarks',
    description:
      'Switch between National Overview and Regional Exceptions views with page, filters, and table/chart states saved across reloads.',
  },
  parameters: {
    title: 'Typed Parameters & Conditional Presentation',
    description:
      'Switch metrics from Revenue to Gross Margin across KPI and chart, adjust a numeric target reference line and variance calculation, and toggle a conditional detail breakdown.',
  },
  'page-composition': {
    title: 'Page Composition & Print Layout',
    description:
      'Group widgets into collapsible sections, preview a custom narrow-screen stack without changing desktop coordinates, and inspect paginated sheets with repeated headers.',
  },
  'explain-number': {
    title: 'Explain This Number (8.0% Return Rate)',
    description:
      'Trace the 8.0% return rate across KPI, monthly trend chart, and audit table down to distinct numerator and denominator records, deduplicated return entries, product split reconciliation, and shareable questions.',
  },
  'executive-kpi': {
    title: 'Executive KPI Overview',
    description:
      'Compact executive layout pairing top-line KPI summary cards with high-level trend and category charts.',
  },
  'analytics-grid': {
    title: 'Multi-Page Analytics',
    description:
      'Multi-page Studio report demonstrating tabbed pages, shared filter controls, and mixed chart and table widgets.',
  },
  'workspace-ops': {
    title: 'Operations Workspace & Flow',
    description:
      'Combines KPI cards, a Sankey pipeline conversion chart, and a full workspace Table widget with Set filters, Side Bar, Status Bar, full-row edit, and inline sparklines.',
  },
  blank: {
    title: 'Blank Canvas',
    description:
      'Empty 12-column Studio canvas ready for adding charts, tables, KPI cards, and custom widgets in edit mode.',
  },
};

const templateJumpButtons = document.querySelectorAll<HTMLButtonElement>('[data-template-jump]');
const studioBackHomeBtn = document.getElementById('btn-studio-back-home');
const studioPageCrumb = document.getElementById('studio-page-crumb');
const studioPageTitle = document.getElementById('studio-page-title');
const studioPageDesc = document.getElementById('studio-page-desc');

const productNavButtons = document.querySelectorAll<HTMLButtonElement>('[data-product-nav]');
const productHomeButtons = document.querySelectorAll<HTMLButtonElement>('[data-product-home]');
const docShortcutButtons = document.querySelectorAll<HTMLButtonElement>('[data-doc-shortcut]');
const topDocButtons = document.querySelectorAll<HTMLButtonElement>('[data-top-doc]');
const productsMenuLabelEl = document.getElementById('products-menu-label');
const installPillCmdEl = document.getElementById('install-pill-cmd');

function syncSidebarOverviewHighlight(): void {
  const isHomeView =
    !document.body.classList.contains('docs-mode') &&
    !document.body.classList.contains('studio-subpage-mode') &&
    !document.body.classList.contains('example-focus-mode');
  productHomeButtons.forEach((b) => {
    b.classList.toggle('active', isHomeView && b.dataset.productHome === activeProduct);
  });
}

function setActiveProduct(product: SiteProduct): void {
  activeProduct = product;
  document.body.dataset.product = product;
  activeInstallCommand = PRODUCT_INSTALL_COMMANDS[product];
  if (installPillCmdEl) {
    installPillCmdEl.textContent = activeInstallCommand;
  }
  if (productsMenuLabelEl) {
    productsMenuLabelEl.textContent = PRODUCT_LABELS[product];
  }
  productNavButtons.forEach((b) => {
    const match = b.dataset.productNav === product;
    b.classList.toggle('active', match);
    b.setAttribute('aria-current', match ? 'page' : 'false');
  });
  syncSidebarOverviewHighlight();
}

function syncStudioSubpageHeader(templateId: string): void {
  const meta = STUDIO_TEMPLATES_META[templateId] ?? STUDIO_TEMPLATES_META.default!;
  if (studioPageCrumb) studioPageCrumb.textContent = `Studio / ${meta.title}`;
  if (studioPageTitle) studioPageTitle.textContent = meta.title;
  if (studioPageDesc) studioPageDesc.textContent = meta.description;
  const activeJumpKey = templateId === 'returns-blank' ? 'returns-finished' : templateId;
  templateJumpButtons.forEach((b) =>
    b.classList.toggle('active', document.body.classList.contains('studio-subpage-mode') && b.dataset.templateJump === activeJumpKey)
  );
}

function activateStudioTemplatePage(templateId: string): void {
  document.body.classList.remove('docs-mode', 'subpage-mode');
  clearExampleFocus();
  document.body.classList.add('studio-subpage-mode');
  setActiveProduct('studio');
  tabButtons.forEach((b) => b.classList.remove('active'));
  docButtons.forEach((b) => b.classList.remove('active'));
  tabPanels.forEach((p) => p.classList.toggle('active', p.id === 'tab-studio'));
  if (templateSelect && templateSelect.value !== templateId) {
    templateSelect.value = templateId;
    templateSelect.dispatchEvent(new Event('change'));
  } else if (templateSelect) {
    syncReturnsGuideBanner(templateId);
  }
  syncStudioSubpageHeader(templateId);
  if (!window.location.hash.startsWith('#deck=')) {
    window.history.replaceState(null, '', `#studio/${templateId}`);
  }
  window.scrollTo({ top: 0 });
  closeMobileSidebar();
  requestAnimationFrame(() => {
    mountedDemoCharts.forEach((c) => c.resize());
    window.dispatchEvent(new Event('resize'));
  });
}

studioBackHomeBtn?.addEventListener('click', () => {
  if (window.location.hash.startsWith('#studio/')) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  activateTab('studio', false);
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

function activateTab(target: string, updateHash = true): void {
  const product = (target === 'foundations' ? 'layout' : target) as SiteProduct;
  document.body.classList.remove('docs-mode', 'studio-subpage-mode');
  document.body.classList.toggle('subpage-mode', product !== 'studio');
  clearExampleFocus();
  setActiveProduct(product);
  tabButtons.forEach((b) => b.classList.toggle('active', b.dataset.tab === product));
  templateJumpButtons.forEach((b) => b.classList.remove('active'));
  docButtons.forEach((b) => b.classList.remove('active'));
  topDocButtons.forEach((b) => b.classList.remove('active'));
  tabPanels.forEach((p) => p.classList.toggle('active', p.id === `tab-${product}`));
  if (product === 'charts') initStandaloneCharts();
  if (product === 'table') initStandaloneTable();
  if (product === 'transport') void loadTransportDemo();
  if (product === 'ingest') void loadIngestDemo();
  if (product === 'schedule') void loadScheduleDemo();
  if (product === 'flow') void loadFlowDemo();
  if (product === 'query') void loadQueryDemo();
  if (product === 'diff') void loadDiffDemo();
  if (product === 'forms') void loadFormsDemo();
  if (product === 'export') void loadExportDemo();
  if (product === 'layout') initStandaloneLayout();
  if (updateHash && !window.location.hash.startsWith('#deck=')) {
    if (product === 'studio') {
      if (window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } else {
      window.history.replaceState(null, '', `#${product}`);
    }
  }
  window.scrollTo({ top: 0 });
  closeMobileSidebar();
  requestAnimationFrame(() => {
    mountedDemoCharts.forEach((c) => c.resize());
    window.dispatchEvent(new Event('resize'));
  });
}

function activateExamplePage(tab: string, targetId: string, label?: string): void {
  const product = tab as SiteProduct;
  document.body.classList.remove('docs-mode', 'studio-subpage-mode');
  clearExampleFocus();
  setActiveProduct(product);
  tabButtons.forEach((b) => b.classList.toggle('active', b.dataset.tab === product));
  templateJumpButtons.forEach((b) => b.classList.remove('active'));
  docButtons.forEach((b) => b.classList.remove('active'));
  topDocButtons.forEach((b) => b.classList.remove('active'));
  tabPanels.forEach((p) => p.classList.toggle('active', p.id === `tab-${product}`));
  if (product === 'charts') initStandaloneCharts();
  if (product === 'table') initStandaloneTable();
  if (product === 'transport') void loadTransportDemo();
  if (product === 'ingest') void loadIngestDemo();
  if (product === 'schedule') void loadScheduleDemo();
  if (product === 'flow') void loadFlowDemo();
  if (product === 'query') void loadQueryDemo();
  if (product === 'diff') void loadDiffDemo();
  if (product === 'forms') void loadFormsDemo();
  if (product === 'export') void loadExportDemo();
  if (product === 'layout') initStandaloneLayout();

  const targetEl = document.getElementById(targetId);
  const card = targetEl?.closest<HTMLElement>('.demo-card');
  if (card) {
    document.body.classList.add('example-focus-mode');
    syncSidebarOverviewHighlight();
    card.classList.add('focused-example');
    activeFocusParentTab = product;
    jumpButtons.forEach((b) => b.classList.toggle('active', b.dataset.scrollTarget === targetId));
    const sectionName =
      product === 'charts'
        ? 'Charts'
        : product === 'table'
          ? 'Data Grid'
          : product === 'transport'
            ? 'Transport'
            : product === 'ingest'
              ? 'Ingest'
              : product === 'schedule'
                ? 'Schedule'
                : product === 'flow'
                  ? 'Flow'
                  : product === 'query'
                    ? 'Query'
                    : product === 'diff'
                      ? 'Diff'
                      : product === 'forms'
                        ? 'Forms'
                        : product === 'export'
                          ? 'Export'
                          : 'Layout';
    if (backToGalleryBtn) {
      backToGalleryBtn.textContent = `← All ${sectionName} Examples`;
    }
    if (exampleFocusCrumb) {
      const heading = label || card.querySelector('h2')?.textContent || targetId;
      exampleFocusCrumb.textContent = `${sectionName} / ${heading}`;
    }
    if (!window.location.hash.startsWith('#deck=')) {
      window.history.replaceState(null, '', `#example/${targetId}`);
    }
  }
  window.scrollTo({ top: 0 });
  closeMobileSidebar();
  requestAnimationFrame(() => {
    mountedDemoCharts.forEach((c) => c.resize());
    window.dispatchEvent(new Event('resize'));
  });
}

backToGalleryBtn?.addEventListener('click', () => {
  const parent = activeFocusParentTab ?? 'studio';
  if (window.location.hash.startsWith('#example/')) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  activateTab(parent, parent !== 'studio');
});

function activateDoc(docId: string, sectionId?: string): void {
  const mappedProduct = getProductForDoc(docId);
  clearExampleFocus();
  document.body.classList.remove('studio-subpage-mode');
  document.body.classList.add('docs-mode');
  if (mappedProduct) {
    setActiveProduct(mappedProduct);
  } else {
    syncSidebarOverviewHighlight();
  }
  templateJumpButtons.forEach((b) => b.classList.remove('active'));
  docButtons.forEach((b) => b.classList.toggle('active', b.dataset.doc === docId));
  topDocButtons.forEach((b) => b.classList.toggle('active', b.dataset.topDoc === docId));
  tabPanels.forEach((p) => p.classList.toggle('active', p.id === 'tab-docs'));
  docsController?.renderDoc(docId);
  if (!window.location.hash.startsWith('#deck=')) {
    window.history.replaceState(null, '', `#docs/${docId}`);
  }
  if (sectionId) {
    requestAnimationFrame(() => {
      document.getElementById(`doc-sec-${sectionId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });
  } else {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  closeMobileSidebar();
}

docButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    activateDoc(btn.dataset.doc!);
  });
});

// Restore doc, studio template, product tab, or focused example page from URL hash
function syncDocFromHash(): void {
  const hash = window.location.hash;
  if (hash.startsWith('#docs/')) {
    const docId = hash.slice('#docs/'.length);
    if (DOC_PAGES.some((p) => p.id === docId)) {
      activateDoc(docId);
    }
  } else if (hash.startsWith('#studio/')) {
    const tplId = hash.slice('#studio/'.length);
    if (tplId in STUDIO_TEMPLATES_META) {
      activateStudioTemplatePage(tplId);
    }
  } else if (hash.startsWith('#question=')) {
    activateStudioTemplatePage('explain-number');
    deck.openSavedQuestion(hash);
  } else if (hash.startsWith('#example/')) {
    const targetId = hash.slice('#example/'.length);
    const matchingBtn = Array.from(jumpButtons).find(
      (b) => b.dataset.scrollTarget === targetId
    );
    if (matchingBtn?.dataset.tabJump) {
      activateExamplePage(
        matchingBtn.dataset.tabJump,
        targetId,
        matchingBtn.textContent?.trim()
      );
    }
  } else if (
    hash === '#table' ||
    hash === '#charts' ||
    hash === '#transport' ||
    hash === '#ingest' ||
    hash === '#schedule' ||
    hash === '#flow' ||
    hash === '#query' ||
    hash === '#diff' ||
    hash === '#forms' ||
    hash === '#export' ||
    hash === '#layout' ||
    hash === '#foundations'
  ) {
    activateTab(hash.slice(1), false);
  } else if (hash === '' || hash === '#studio') {
    setActiveProduct('studio');
  }
}
syncDocFromHash();
window.addEventListener('hashchange', syncDocFromHash);

// Cmd/Ctrl + K Quick Search across Docs, API symbols, and Live Demos
const qsDialog = document.getElementById('quick-search-modal') as HTMLDialogElement | null;
const qsInput = document.getElementById('quick-search-input') as HTMLInputElement | null;
const qsList = document.getElementById('quick-search-list');
const qsTrigger = document.getElementById('btn-quick-search');

if (qsDialog && qsInput && qsList) {
  const entries: SearchEntry[] = [
    {
      id: 'demo-studio',
      title: 'Full Dashboard Studio (@pallattu/deck)',
      subtitle: 'Multi-page reports, drag/resize layout, semantic filters, and templates',
      kind: 'Demo',
      keywords: 'studio dashboard deck drag resize widgets filters templates',
      onSelect: () => activateTab('studio'),
    },
    {
      id: 'demo-charts',
      title: 'Standalone Charts (@pallattu/charts)',
      subtitle: '16 native SVG chart families, zoom/pan, downsampling, and exports',
      kind: 'Demo',
      keywords: 'charts svg bar line scatter waterfall heatmap boxplot histogram downsample',
      onSelect: () => activateTab('charts'),
    },
    {
      id: 'demo-table',
      title: '50K Row Table (@pallattu/table)',
      subtitle: 'Virtualized grid, inline editing, tree data, detail rows, 120-col scroll',
      kind: 'Demo',
      keywords: 'table grid 50k virtualized edit undo tree detail pinned totals csv',
      onSelect: () => activateTab('table'),
    },
    {
      id: 'demo-returns-report',
      title: 'Order Returns & Joins (Studio Walkthrough)',
      subtitle: 'Join orders + returns, distinct conditional counts, returnRate, March spike annotation',
      kind: 'Demo',
      keywords: 'returns report order joins countDistinct whereField postCalculatedFields studio',
      onSelect: () => activateStudioTemplatePage('returns-finished'),
    },
    {
      id: 'demo-windows-yoy',
      title: 'Quarterly Growth (YoY & Window Calculations)',
      subtitle: 'Prior-period YoY %, 3Q rolling average, regional rank, and share of total across KPI, chart, and grid',
      kind: 'Demo',
      keywords: 'quarterly growth yoy rolling average rank share windows postWindowFilters studio',
      onSelect: () => activateStudioTemplatePage('windows-yoy'),
    },
    {
      id: 'demo-quarterly-drill',
      title: 'Quarterly Sales Drill Path (Studio Actions)',
      subtitle: 'Select a quarterly result to open Order Detail with mapped parameters and return with origin context restored',
      kind: 'Demo',
      keywords: 'actions drill path navigatePage parameterMappings filterScope resetBehavior back navigation studio',
      onSelect: () => activateStudioTemplatePage('quarterly-drill'),
    },
    {
      id: 'demo-named-views',
      title: 'Named Views & Bookmarks (Studio)',
      subtitle: 'Save and switch report views capturing page, filters, and table/chart component states across reloads',
      kind: 'Demo',
      keywords: 'bookmarks named views saveBookmark applyBookmark widgetStates persistence reload studio',
      onSelect: () => activateStudioTemplatePage('named-views'),
    },
    {
      id: 'demo-parameters',
      title: 'Typed Parameters & Conditional Presentation (Studio)',
      subtitle: 'Switch metrics across KPIs and charts, bind targets to expressions/reference lines, and reveal conditional sections',
      kind: 'Demo',
      keywords: 'parameters visibleWhen conditionalPresentation DeckParameterConfig expression target metric studio',
      onSelect: () => activateStudioTemplatePage('parameters'),
    },
    {
      id: 'demo-page-composition',
      title: 'Page Composition & Print Layout (Studio)',
      subtitle: 'Group widgets into sections, customize narrow-screen ordering, and preview paginated sheets with repeated headers',
      kind: 'Demo',
      keywords: 'sections narrowLayout pagination pageBreakBefore print preview repeatHeader studio',
      onSelect: () => activateStudioTemplatePage('page-composition'),
    },
    {
      id: 'demo-explain-number',
      title: 'Explain This Number (8.0% Return Rate)',
      subtitle: 'Trace KPI, chart point, and table subtotal metrics to numerator/denominator records, deduplication, split reconciliation, and carried-over views',
      kind: 'Demo',
      keywords: 'explain number lineage numerator denominator deduplicate return rate snapshot live share question studio',
      onSelect: () => {
        activateStudioTemplatePage('explain-number');
        deck.explainWidgetMetric('explain-kpi-8pct');
      },
    },
    {
      id: 'demo-workspace-ops',
      title: 'Operations Workspace & Flow (Studio Template)',
      subtitle: 'KPIs, Sankey conversion flow, and workspace Table widget with Set filters, Side Bar, Status Bar, full-row edit, and sparklines',
      kind: 'Demo',
      keywords: 'workspace-ops studio template sankey sparkline sideBar statusBar filterPopovers groupPanel',
      onSelect: () => activateStudioTemplatePage('workspace-ops'),
    },
    {
      id: 'demo-sankey',
      title: 'Sankey Flow Diagram (@pallattu/charts)',
      subtitle: 'Multi-stage weighted conversion flows with crossing minimization, ribbon highlights, and SVG/PNG export',
      kind: 'Demo',
      keywords: 'sankey flow ribbon stages branching source target weight charts',
      onSelect: () => activateExamplePage('charts', 'standalone-sankey', 'Sankey Flow'),
    },
    {
      id: 'demo-gantt-chart',
      title: 'Read-Only Gantt Timeline (@pallattu/charts)',
      subtitle: 'Phase-grouped timeline bars, progress fills, milestone diamonds, UTC ticks, and today marker',
      kind: 'Demo',
      keywords: 'gantt timeline milestone progress todayLine ChartGanttOptions charts',
      onSelect: () => activateExamplePage('charts', 'standalone-gantt', 'Gantt Timeline'),
    },
    {
      id: 'demo-gauge-chart',
      title: 'Radial Gauge Chart (@pallattu/charts)',
      subtitle: 'Semi-circle and 270-degree arc gauges with threshold bands, target notch, needle, and band legend',
      kind: 'Demo',
      keywords: 'gauge radial arc meter sla target bands needle ChartGaugeOptions charts',
      onSelect: () => activateExamplePage('charts', 'standalone-gauge', 'Gauge Chart'),
    },
    {
      id: 'demo-radar-chart',
      title: 'Multi-Axis Radar Chart (@pallattu/charts)',
      subtitle: 'Polygon and circular radar spider charts comparing multiple series across radial axes',
      kind: 'Demo',
      keywords: 'radar spider polar multi-axis gridShape polygon circle ChartRadarOptions charts',
      onSelect: () => activateExamplePage('charts', 'standalone-radar', 'Radar Chart'),
    },
    {
      id: 'demo-dumbbell-chart',
      title: 'Dumbbell & Range Bar Chart (@pallattu/charts)',
      subtitle: 'Paired before/after dots and range bars with signed delta labels and sorting',
      kind: 'Demo',
      keywords: 'dumbbell rangeBar delta startField endField comparison sortBy charts',
      onSelect: () => activateExamplePage('charts', 'standalone-dumbbell', 'Dumbbell & Range Bar'),
    },
    {
      id: 'demo-calendar-heatmap',
      title: 'Calendar Activity Heatmap (@pallattu/charts)',
      subtitle: 'UTC daily activity calendar grid with Sunday/Monday start, month headers, and color scale legend',
      kind: 'Demo',
      keywords: 'calendarHeatmap calendar grid weekStart dateField daily activity charts',
      onSelect: () => activateExamplePage('charts', 'standalone-calendar-heatmap', 'Calendar Heatmap'),
    },
    {
      id: 'demo-candlestick-chart',
      title: 'Candlestick & OHLC Chart (@pallattu/charts)',
      subtitle: 'Open/High/Low/Close financial price series with hollow-up distinction and OHLC bar toggle',
      kind: 'Demo',
      keywords: 'candlestick ohlc open high low close hollowUp financial charts',
      onSelect: () => activateExamplePage('charts', 'standalone-candlestick', 'Candlestick & OHLC'),
    },
    {
      id: 'demo-sunburst-chart',
      title: 'Sunburst Hierarchy Chart (@pallattu/charts)',
      subtitle: 'Concentric multi-level hierarchy rings with reconciled totals, contrast labels, and center summary',
      kind: 'Demo',
      keywords: 'sunburst hierarchy radial rings partition parent total charts',
      onSelect: () => activateExamplePage('charts', 'standalone-sunburst', 'Sunburst Hierarchy'),
    },
    {
      id: 'demo-geo-map',
      title: 'Geographic Map (@pallattu/charts)',
      subtitle: 'Choropleth regions and lat/lon point markers with unmatched key and missing coordinate diagnostics',
      kind: 'Demo',
      keywords: 'geoMap geographic map choropleth points projection mercator diagnostics charts',
      onSelect: () => activateExamplePage('charts', 'standalone-geo-map', 'Geographic Map'),
    },
    {
      id: 'demo-canvas-plot',
      title: '100K High-Density Canvas Plot Layer (@pallattu/charts)',
      subtitle: 'HiDPI <canvas> plot layer under accessible SVG axes, tooltips, keyboard navigation, and composited exports',
      kind: 'Demo',
      keywords: 'canvas 100k scatter line heatmap renderer auto canvasThreshold charts',
      onSelect: () => activateExamplePage('charts', 'standalone-canvas-plot', '100K Canvas Plot Layer'),
    },
    {
      id: 'demo-explorer-sync',
      title: 'Interactive Explorer & Linked Table Sync',
      subtitle: 'Brush time ranges or click bars to filter a standalone @pallattu/table via createChartTableSyncAdapter',
      kind: 'Demo',
      keywords: 'explorer sync brush linked table createChartTableSyncAdapter zoom navigator',
      onSelect: () => activateExamplePage('charts', 'standalone-explorer', 'Interactive Explorer & Sync'),
    },
    {
      id: 'demo-bubble',
      title: 'Bubble Chart (3-Metric sizeField)',
      subtitle: 'Standalone @pallattu/charts bubble plot with xField, yField, and sizeField',
      kind: 'Demo',
      keywords: 'bubble sizeField scatter multi-variable charts',
      onSelect: () => activateExamplePage('charts', 'standalone-bubble', 'Bubble (sizeField)'),
    },
    {
      id: 'demo-horizontal-stacked',
      title: 'Horizontal Stacked & 100% Normalized Bars (@pallattu/charts)',
      subtitle: 'Horizontal stacked and normalized composition bars with legend filtering and tooltips',
      kind: 'Demo',
      keywords: 'horizontalStackedBar horizontalNormalizedStackedBar horizontal bar stacked charts',
      onSelect: () => activateExamplePage('charts', 'standalone-horizontal-stacked', 'Horizontal Stacked Bar'),
    },
    {
      id: 'demo-diverging-bar',
      title: 'Diverging Sentiment / Tornado Bar (@pallattu/charts)',
      subtitle: 'Mirrored left/right horizontal bars around a centered zero axis with symmetric scale option',
      kind: 'Demo',
      keywords: 'divergingBar tornado sentiment diverging leftSeries rightSeries charts',
      onSelect: () => activateExamplePage('charts', 'standalone-diverging-bar', 'Diverging Bar'),
    },
    {
      id: 'demo-series-styling',
      title: 'Actuals vs Forecast: Series Styling & Selective Labels',
      subtitle: 'Solid actuals, dashed forecast, marker shapes, collision-aware final-value labels, and SVG/PNG export',
      kind: 'Demo',
      keywords: 'lineStyle dashed dotted marker shape hollow dataLabels selective labels actuals forecast',
      onSelect: () => activateExamplePage('charts', 'standalone-series-styling', 'Series Styling & Selective Labels'),
    },
    {
      id: 'demo-normalized',
      title: 'Normalized Stacked Bar (+/- Values)',
      subtitle: '100% composition chart with positive expansion and negative churn/discount series',
      kind: 'Demo',
      keywords: 'normalizedStackedBar stacked mixed sign negative positive charts',
      onSelect: () => activateExamplePage('charts', 'standalone-normalized', 'Normalized Stack (+/-)'),
    },
    {
      id: 'demo-remote-table',
      title: '100K Remote Row Model (Global Sort & Filter)',
      subtitle: 'Block loading over 100,000 deterministic rows honoring global sorts, search, and column filters',
      kind: 'Demo',
      keywords: 'remoteRowSource 100k block loading server sort filter lru cache',
      onSelect: () => activateExamplePage('table', 'standalone-remote-table', '100K Remote Row Model'),
    },
    {
      id: 'demo-edit-lifecycle',
      title: 'Grid Editing Lifecycle, Rollback & Saved View',
      subtitle: 'Delayed/rejected saves, cellRenderer, validate, undo/redo, and save/restore table view',
      kind: 'Demo',
      keywords: 'editing rollback retry onBeforeEditCommit cellRenderer validate save view table',
      onSelect: () => activateExamplePage('table', 'standalone-custom-table', 'Renderers & Validation'),
    },
    {
      id: 'demo-filters-headers',
      title: 'Filter Popovers & Header Menus (@pallattu/table)',
      subtitle: 'Searchable Set Filter with Blanks, numeric/date operators, filter chips, header menus, drag reorder, and XLSX AutoFilter',
      kind: 'Demo',
      keywords: 'set filter filterPopovers headerMenus columnDragReorder chips freezeHeader autoFilter xlsx',
      onSelect: () => activateExamplePage('table', 'standalone-filters-headers-table', 'Filter Popovers & Header Menus'),
    },
    {
      id: 'demo-rich-editors',
      title: 'Spreadsheet Navigation & Rich Editors (@pallattu/table)',
      subtitle: 'Type-to-edit, Tab/Enter cell flow, autocomplete, multiselect, textarea, valueParser, valueSetter, and TSV with headers',
      kind: 'Demo',
      keywords: 'typeToEdit singleClickEdit enterNavigatesVertically autocomplete multiselect textarea valueParser valueSetter',
      onSelect: () => activateExamplePage('table', 'standalone-rich-editors-table', 'Spreadsheet & Rich Editors'),
    },
    {
      id: 'demo-row-crud',
      title: 'Full-Row Edit, Inline CRUD & Row Drag (@pallattu/table)',
      subtitle: 'editMode row validation, Add/Delete row controls, pointer drag handles, pinnedBottomRows, and custom empty overlay',
      kind: 'Demo',
      keywords: 'editMode row startRowEdit allowRowAdd allowRowDelete rowDragReorder pinnedBottomRows emptyOverlayRenderer',
      onSelect: () => activateExamplePage('table', 'standalone-row-crud-table', 'Full-Row Edit, CRUD & Row Drag'),
    },
    {
      id: 'demo-workspace-panels',
      title: 'Workspace Panels, Sparklines & Live Flash (@pallattu/table)',
      subtitle: 'Group bar & display modes, dockable Side Bar, Status Bar, line/bar/area sparklines, and applyTransactionAsync flash',
      kind: 'Demo',
      keywords: 'groupPanel groupDisplayType groupIncludeFooter sideBar statusBar sparkline applyTransactionAsync flashCells',
      onSelect: () => activateExamplePage('table', 'standalone-workspace-table', 'Panels, Sparklines & Live Flash'),
    },
    {
      id: 'demo-conditional-format-table',
      title: 'Conditional Formatting & Native XLSX Rules (@pallattu/table)',
      subtitle: 'Highlight operators, WCAG-contrasted 3-stop color scales, icon sets, and native OpenXML Excel rules',
      kind: 'Demo',
      keywords: 'conditionalFormats highlight colorScale iconSet xlsx conditionalFormatting table',
      onSelect: () => activateExamplePage('table', 'standalone-conditional-format-table', 'Conditional Formatting & XLSX'),
    },
    {
      id: 'demo-transport-cache',
      title: 'TTL Cache, SWR & Invalidation (@pallattu/transport)',
      subtitle: 'Fresh TTL hits, stale-while-revalidate background refresh, Cache-Control, LRU eviction, and invalidation',
      kind: 'Demo',
      keywords: 'transport cache ttl swr stale-while-revalidate lru invalidate Cache-Control',
      onSelect: () => activateExamplePage('transport', 'standalone-transport-cache', 'TTL Cache & SWR'),
    },
    {
      id: 'demo-transport-dedupe',
      title: 'Dedupe & Concurrency Limit (@pallattu/transport)',
      subtitle: 'Coalesce identical parallel GETs and cap concurrent upstream requests in FIFO order',
      kind: 'Demo',
      keywords: 'transport dedupe concurrency limit withDedupe withConcurrencyLimit',
      onSelect: () => activateExamplePage('transport', 'standalone-transport-dedupe', 'Dedupe & Concurrency'),
    },
    {
      id: 'demo-transport-retry',
      title: 'Retry, Backoff & Timeout (@pallattu/transport)',
      subtitle: 'Retry 503/429 responses with Retry-After and enforce per-attempt AbortSignal timeouts',
      kind: 'Demo',
      keywords: 'transport retry backoff timeout withRetry withTimeout TransportError',
      onSelect: () => activateExamplePage('transport', 'standalone-transport-retry', 'Retry, Backoff & Timeout'),
    },
    {
      id: 'demo-transport-stream',
      title: 'POST SSE & NDJSON Streaming (@pallattu/transport)',
      subtitle: 'Stream SSE over POST with Last-Event-ID resume, NDJSON chunks, and micro-batched sink delivery',
      kind: 'Demo',
      keywords: 'transport sse ndjson streaming Last-Event-ID connectStreamToSink',
      onSelect: () => activateExamplePage('transport', 'standalone-transport-stream', 'POST SSE & NDJSON Streams'),
    },
    {
      id: 'demo-ingest-wizard',
      title: 'Import Wizard UI (@pallattu/ingest)',
      subtitle: 'Upload CSV/TSV/XLSX, auto-map columns, fix validation errors inline, export failed CSV, and retry rejections',
      kind: 'Demo',
      keywords: 'ingest wizard csv xlsx mapping validation batch commit PallattuIngest',
      onSelect: () => activateExamplePage('ingest', 'standalone-ingest-wizard', 'Import Wizard UI'),
    },
    {
      id: 'demo-ingest-headless',
      title: 'Headless Ingestion Pipeline (@pallattu/ingest)',
      subtitle: 'Compose parseDelimitedText, autoMapColumns, validateIngestRows, and exportFailedRowsCsv',
      kind: 'Demo',
      keywords: 'ingest headless parseDelimitedText autoMapColumns validateIngestRows exportFailedRowsCsv',
      onSelect: () => activateExamplePage('ingest', 'standalone-ingest-headless', 'Headless Pipeline'),
    },
    {
      id: 'demo-ingest-wc',
      title: '<pallattu-ingest> Web Component (@pallattu/ingest)',
      subtitle: 'Declarative JSON schema slot, theme/dir attributes, and pi-* custom DOM events',
      kind: 'Demo',
      keywords: 'pallattu-ingest PallattuIngestElement registerPallattuIngestElement web component',
      onSelect: () => activateExamplePage('ingest', 'standalone-ingest-wc', '<pallattu-ingest> Element'),
    },
    {
      id: 'demo-schedule-view',
      title: 'Interactive Gantt & Resource Timeline (@pallattu/schedule)',
      subtitle: 'Virtualized rows, pointer drag/resize with cascade, CPM critical path, conflicts, and undo/redo',
      kind: 'Demo',
      keywords: 'schedule gantt timeline PallattuSchedule computeCriticalPath cascadeTaskMove',
      onSelect: () => activateExamplePage('schedule', 'standalone-schedule-view', 'Gantt & Resource Timeline'),
    },
    {
      id: 'demo-schedule-wc',
      title: '<pallattu-schedule> Web Component (@pallattu/schedule)',
      subtitle: 'Declarative schedule attributes, reconnect state restoration, and ps-* custom DOM events',
      kind: 'Demo',
      keywords: 'pallattu-schedule PallattuScheduleElement registerPallattuScheduleElement web component',
      onSelect: () => activateExamplePage('schedule', 'standalone-schedule-wc', '<pallattu-schedule> Element'),
    },
    {
      id: 'demo-flow-canvas',
      title: 'Visual Pipeline & Node Canvas (@pallattu/flow)',
      subtitle: 'Alignment guides, typed port snap, auto-layout, minimap, fullscreen, undo/redo & standalone SVG export',
      kind: 'Demo',
      keywords: 'flow graph dag PallattuFlow autoLayoutFlowGraph canConnectPorts routeAllFlowEdges fullscreen',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-canvas', 'Visual Pipeline Canvas'),
    },
    {
      id: 'demo-flow-shapes',
      title: 'Diagram Shapes & Edge Markers (@pallattu/flow)',
      subtitle: '8 node shapes, ER entity cards, edge line/marker styles, and group-aware auto-layout',
      kind: 'Demo',
      keywords: 'flow shapes diamond cylinder hexagon stadium circle entity markers lineStyle strokeWidth',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-shapes', 'Diagram Shapes & Edge Markers'),
    },
    {
      id: 'demo-flow-dsl-flowchart',
      title: 'Flowchart Diagram (Flow DSL & JSON)',
      subtitle: 'Two-way Flow DSL and JSON (FlowGraphConfig) editor for approval pipelines, diamonds, cylinders, and groups',
      kind: 'Demo',
      keywords: 'flow dsl json FlowGraphConfig parseFlowDsl serializeFlowDsl flowchart diamond cylinder hexagon',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-dsl-flowchart', 'Flowchart Diagram'),
    },
    {
      id: 'demo-flow-dsl-state',
      title: 'State Machine Diagram (Flow DSL & JSON)',
      subtitle: 'Cyclic order lifecycle with start/end terminals, state aliases, and Flow DSL / JSON tabs',
      kind: 'Demo',
      keywords: 'flow dsl json state machine terminal transitions cycle',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-dsl-state', 'State Machine Diagram'),
    },
    {
      id: 'demo-flow-dsl-er',
      title: 'ER Schema Diagram (Flow DSL & JSON)',
      subtitle: 'Entity cards with PK/FK/UK badges, nullable fields, crow-foot cardinality, and Flow DSL / JSON tabs',
      kind: 'Demo',
      keywords: 'flow dsl json er entity schema PK FK UK cardinality',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-dsl-er', 'ER Schema Diagram'),
    },
    {
      id: 'demo-flow-class',
      title: 'Class Diagram (Flow DSL & JSON)',
      subtitle: 'UML class cards with stereotypes, attributes, methods, and inheritance/realization/composition markers',
      kind: 'Demo',
      keywords: 'flow dsl json class uml stereotype methods attributes openTriangle openDiamond',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-class', 'Class Diagram'),
    },
    {
      id: 'demo-flow-architecture',
      title: 'System Architecture (Flow DSL & JSON)',
      subtitle: 'Container and service topology with technology subtitles, group framing, and Flow DSL / JSON tabs',
      kind: 'Demo',
      keywords: 'flow dsl json architecture system container subtitle group',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-architecture', 'System Architecture'),
    },
    {
      id: 'demo-flow-mindmap',
      title: 'Mindmap Tree (Flow DSL & JSON)',
      subtitle: 'Indented hierarchy parsing and branch layout with Flow DSL and JSON tabs',
      kind: 'Demo',
      keywords: 'flow dsl json mindmap tree hierarchy branches',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-mindmap', 'Mindmap Tree'),
    },
    {
      id: 'demo-flow-sequence',
      title: 'Sequence Diagram (Flow DSL & JSON)',
      subtitle: 'Participant lifelines, activation bars, alt/par/loop frames, and notes with Flow DSL and JSON tabs',
      kind: 'Demo',
      keywords: 'flow dsl json sequenceDiagram sequence lifeline activation frame alt par note',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-sequence', 'Sequence Diagram'),
    },
    {
      id: 'demo-flow-swimlane',
      title: 'Swimlane Process (Flow DSL & JSON)',
      subtitle: 'Cross-functional horizontal and vertical lanes with layoutMode swimlane and Flow DSL / JSON tabs',
      kind: 'Demo',
      keywords: 'flow dsl json swimlane lane process band layoutMode',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-swimlane', 'Swimlane Process'),
    },
    {
      id: 'demo-flow-orgchart',
      title: 'Org Chart (Flow DSL & JSON)',
      subtitle: 'Top-to-bottom reporting hierarchy with role subtitles and orthogonal connectors in Flow DSL and JSON',
      kind: 'Demo',
      keywords: 'flow dsl json orgchart org chart hierarchy reporting roles subtitles',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-orgchart', 'Org Chart'),
    },
    {
      id: 'demo-flow-gitgraph',
      title: 'Git Branch Graph (Flow DSL & JSON)',
      subtitle: 'Branch lanes, commits, merges, cherry-picks, release tags, and highlight/reverse markers in Flow DSL and JSON',
      kind: 'Demo',
      keywords: 'flow dsl json gitgraph git branch commit merge cherry-pick tag release',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-gitgraph', 'Git Branch Graph'),
    },
    {
      id: 'demo-flow-timeline',
      title: 'Timeline Roadmap (Flow DSL & JSON)',
      subtitle: 'Chronological phase sections, period milestones, and stacked deliverable cards in Flow DSL and JSON',
      kind: 'Demo',
      keywords: 'flow dsl json timeline roadmap milestone phases sections periods events',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-timeline', 'Timeline Roadmap'),
    },
    {
      id: 'demo-flow-journey',
      title: 'User Journey Map (Flow DSL & JSON)',
      subtitle: 'Stage sections, task scores (1-5), actor pills, and sentiment curve editable in Flow DSL and JSON',
      kind: 'Demo',
      keywords: 'flow dsl json journey map user experience actor sentiment score stages',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-journey', 'User Journey Map'),
    },
    {
      id: 'demo-flow-c4',
      title: 'C4 Architecture (Flow DSL & JSON)',
      subtitle: 'Persons, software systems, containers, databases, queues, boundaries, and relationships in Flow DSL and JSON',
      kind: 'Demo',
      keywords: 'flow dsl json c4 c4context c4container c4component system_boundary person container_db container_queue rel',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-c4', 'C4 Architecture'),
    },
    {
      id: 'demo-flow-deploy',
      title: 'Cloud & K8s Deploy Topology (Flow DSL & JSON)',
      subtitle: 'VPCs, regions, clusters, Kubernetes pods, WAF, load balancers, databases, caches, and icons in Flow DSL and JSON',
      kind: 'Demo',
      keywords: 'flow dsl json deploy infra topology cloud kubernetes k8s vpc region cluster pod cdn firewall gateway icon',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-deploy', 'Cloud & K8s Deploy'),
    },
    {
      id: 'demo-flow-packet',
      title: 'Packet Bit-Field Diagram (Flow DSL & JSON)',
      subtitle: 'RFC-style bit rulers, byte/word row offsets, TCP/binary header fields, and +width steps in Flow DSL and JSON',
      kind: 'Demo',
      keywords: 'flow dsl json packet packet-beta bit field protocol tcp header rfc bitsPerRow layoutPacketDiagram',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-packet', 'Packet Bit-Field'),
    },
    {
      id: 'demo-flow-bpmn',
      title: 'BPMN 2.0 Process Diagram (Flow DSL & JSON)',
      subtitle: 'Pools, swimlanes, start/intermediate/end event rings, XOR/AND/OR gateways, tasks, and message flows in Flow DSL and JSON',
      kind: 'Demo',
      keywords: 'flow dsl json bpmn pool lane start_event timer_event end_event xor_gateway and_gateway or_gateway message_flow',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-bpmn', 'BPMN 2.0 Process'),
    },
    {
      id: 'demo-flow-req',
      title: 'Requirement & Block Traceability (Flow DSL & JSON)',
      subtitle: 'Functional/security requirements, hardware blocks, test cases, and satisfies/verifies/derives links in Flow DSL and JSON',
      kind: 'Demo',
      keywords: 'flow dsl json req requirement requirementDiagram sysml block test_case satisfies verifies derives refines contains',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-req', 'Requirement & Block'),
    },
    {
      id: 'demo-flow-quadrant',
      title: 'Quadrant Priority Matrix (Flow DSL & JSON)',
      subtitle: '2x2 strategic grid with corner quadrant titles, axes, and normalized plotted items in Flow DSL and JSON',
      kind: 'Demo',
      keywords: 'flow dsl json quadrant quadrantChart matrix impact effort priority layoutQuadrantDiagram buildQuadrantSvgMarkup',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-quadrant', 'Quadrant Matrix'),
    },
    {
      id: 'demo-flow-usecase',
      title: 'UML Use-Case Diagram (Flow DSL & JSON)',
      subtitle: 'Actors, system boundaries, oval use cases, and uses/include/extend/generalization edges in Flow DSL and JSON',
      kind: 'Demo',
      keywords: 'flow dsl json usecase usecaseDiagram actor system include extend generalizes uses',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-usecase', 'UML Use-Case'),
    },
    {
      id: 'demo-flow-markdown',
      title: 'Markdown Embedding (@pallattu/flow/markdown)',
      subtitle: 'Render fenced pallattu-flow DSL and JSON code blocks as static SVGs or interactive PallattuFlow canvases, plus remark and markdown-it plugins',
      kind: 'Demo',
      keywords: 'flow markdown pallattu-flow pflow pallattu-flow-json renderFlowBlockToSvg renderFlowBlocks remarkPallattuFlow markdownItPallattuFlow',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-markdown', 'Markdown Embedding'),
    },
    {
      id: 'demo-flow-wc',
      title: '<pallattu-flow> Web Component (@pallattu/flow)',
      subtitle: 'Declarative flow canvas attributes, reconnect state restoration, and pf-* custom DOM events',
      kind: 'Demo',
      keywords: 'pallattu-flow PallattuFlowElement registerPallattuFlowElement web component',
      onSelect: () => activateExamplePage('flow', 'standalone-flow-wc', '<pallattu-flow> Element'),
    },
    {
      id: 'demo-query-builder',
      title: 'Visual Query & Rule Builder (@pallattu/query)',
      subtitle: 'Nested AND/OR/NOT rules, async pickers, compact chips, parameterized SQL & Table/Data adapters',
      kind: 'Demo',
      keywords: 'query filter rule builder PallattuQuery compileToSql toTableColumnFilters toDataFilterRules',
      onSelect: () => activateExamplePage('query', 'standalone-query-builder', 'Visual Rule Builder'),
    },
    {
      id: 'demo-query-wc',
      title: '<pallattu-query> Web Component (@pallattu/query)',
      subtitle: 'Declarative query builder attributes, reconnect state restoration, and pq-* custom DOM events',
      kind: 'Demo',
      keywords: 'pallattu-query PallattuQueryElement registerPallattuQueryElement web component',
      onSelect: () => activateExamplePage('query', 'standalone-query-wc', '<pallattu-query> Element'),
    },
    {
      id: 'demo-diff-viewer',
      title: 'Structured Diff & Approval Viewer (@pallattu/diff)',
      subtitle: 'Myers text diff, nested JSON diff, keyed table import deltas, and per-change Accept/Reject approvals',
      kind: 'Demo',
      keywords: 'diff compare myers approval PallattuDiff diffTable diffJson diffText',
      onSelect: () => activateExamplePage('diff', 'standalone-diff-viewer', 'Import & Diff Viewer'),
    },
    {
      id: 'demo-diff-wc',
      title: '<pallattu-diff> Web Component (@pallattu/diff)',
      subtitle: 'Declarative diff viewer attributes, reconnect approval state preservation, and pdiff-* custom events',
      kind: 'Demo',
      keywords: 'pallattu-diff PallattuDiffElement registerPallattuDiffElement web component',
      onSelect: () => activateExamplePage('diff', 'standalone-diff-wc', '<pallattu-diff> Element'),
    },
    {
      id: 'demo-forms-wizard',
      title: 'Enterprise Forms & Multi-Step Wizard (@pallattu/forms)',
      subtitle: 'Conditional visibility, repeatable field arrays, localized currencies, async validators, and draft autosave',
      kind: 'Demo',
      keywords: 'forms wizard validation PallattuForm serializeFormDraft validateFormAsync',
      onSelect: () => activateExamplePage('forms', 'standalone-forms-wizard', 'Enterprise Onboarding Wizard'),
    },
    {
      id: 'demo-forms-wc',
      title: '<pallattu-form> Web Component (@pallattu/forms)',
      subtitle: 'SSR-safe custom form element preserving values and stepIndex across reconnect with pfm-* events',
      kind: 'Demo',
      keywords: 'pallattu-form PallattuFormElement registerPallattuFormElement web component',
      onSelect: () => activateExamplePage('forms', 'standalone-forms-wc', '<pallattu-form> Element'),
    },
    {
      id: 'demo-export-panel',
      title: 'Accessible Export Panel (@pallattu/export)',
      subtitle: 'Instant .pptx / .pdf downloads, print HTML preview, and cancellable server export jobs',
      kind: 'Demo',
      keywords: 'export pptx pdf print PallattuExport downloadPptx downloadPdfAsync',
      onSelect: () => activateExamplePage('export', 'standalone-export-panel', 'Export Controls UI'),
    },
    {
      id: 'demo-export-adapter',
      title: 'Dashboard Snapshot Adapter (@pallattu/export)',
      subtitle: 'Translate dashboard widgets and filters by grid reading order into ExportDocument',
      kind: 'Demo',
      keywords: 'export deck adapter buildExportDocumentFromDeckSnapshot snapshot',
      onSelect: () => activateExamplePage('export', 'standalone-export-deck-adapter', 'Deck Snapshot Adapter'),
    },
    {
      id: 'demo-export-wc',
      title: '<pallattu-export> Web Component (@pallattu/export)',
      subtitle: 'Declarative ExportDocument slot, format attributes, and pe-export-* DOM events',
      kind: 'Demo',
      keywords: 'pallattu-export PallattuExportElement registerPallattuExportElement web component',
      onSelect: () => activateExamplePage('export', 'standalone-export-wc', '<pallattu-export> Element'),
    },
    {
      id: 'demo-export-native-chart',
      title: 'Native Editable PPTX Charts & Unicode PDF (@pallattu/export)',
      subtitle: 'OpenXML <c:chart> with embedded .xlsx workbooks and TrueType .ttf Unicode PDF font subsetting',
      kind: 'Demo',
      keywords: 'export pptx chart xlsx openxml pdf ttf unicode subset ExportChartBlock',
      onSelect: () => activateExamplePage('export', 'standalone-export-native-chart', 'Native PPTX Chart & Unicode PDF'),
    },
    {
      id: 'demo-layout',
      title: 'Standalone Layout Grid (@pallattu/layout)',
      subtitle: '12-column collision/compaction math with Pointer Events drag & resize',
      kind: 'Demo',
      keywords: 'layout grid pointer drag resize collision compaction',
      onSelect: () => activateTab('layout'),
    },
  ];

  for (const page of DOC_PAGES) {
    entries.push({
      id: `doc-${page.id}`,
      title: page.title,
      subtitle: page.summary,
      kind: 'Doc',
      keywords: `${page.category} ${page.keywords.join(' ')}`,
      onSelect: () => activateDoc(page.id),
    });
    for (const sec of page.sections) {
      for (const api of sec.apiRows ?? []) {
        entries.push({
          id: `api-${page.id}-${sec.id}-${api.name}`,
          title: api.name,
          subtitle: `${page.title}: ${api.description}`,
          kind: 'API',
          keywords: `${api.type} ${api.description} ${page.id} ${page.parentTitle ?? ''}`,
          onSelect: () => activateDoc(page.id, sec.id),
        });
      }
    }
  }

  initQuickSearch({
    dialog: qsDialog,
    input: qsInput,
    list: qsList,
    triggerBtn: qsTrigger,
    entries,
  });
}

tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    activateTab(btn.dataset.tab!);
  });
});

// Sidebar sub-item links open a dedicated full-width page for that single example
jumpButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tabJump!;
    const targetId = btn.dataset.scrollTarget;
    if (targetId) {
      activateExamplePage(tab, targetId, btn.textContent?.trim());
    } else {
      activateTab(tab);
    }
  });
});

// Sidebar Studio template pages open as dedicated subpages (hiding the landing hero)
templateJumpButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const tpl = btn.dataset.templateJump ?? 'default';
    activateStudioTemplatePage(tpl);
  });
});

// Sidebar collapse (desktop) & slide-over drawer (mobile)
sidebarToggleBtn?.addEventListener('click', () => {
  const isMobile = window.matchMedia('(max-width: 900px)').matches;
  if (isMobile) {
    const open = document.body.classList.toggle('sidebar-mobile-open');
    sidebarToggleBtn.setAttribute('aria-expanded', String(open));
  } else {
    const collapsed = document.body.classList.toggle('sidebar-collapsed');
    sidebarToggleBtn.setAttribute('aria-expanded', String(!collapsed));
    // Trigger resize so responsive charts/tables reflow cleanly into the wider canvas
    setTimeout(() => window.dispatchEvent(new Event('resize')), 220);
  }
});

sidebarBackdrop?.addEventListener('click', closeMobileSidebar);

// Home hero 8.0% Return Rate spotlight -> one-click Explain drawer
document.querySelectorAll<HTMLElement>('[data-home-explain-8pct="true"]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activateStudioTemplatePage('explain-number');
    deck.explainWidgetMetric('explain-kpi-8pct', { triggerEl: btn });
  });
});

// Sidebar product overview buttons & shortcuts
productHomeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    activateTab(btn.dataset.productHome!);
  });
});

docShortcutButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    activateDoc(btn.dataset.docShortcut!);
  });
});

topDocButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    activateDoc(btn.dataset.topDoc!);
  });
});

const productsTrigger = document.getElementById('btn-products-menu') as HTMLButtonElement | null;
const productsMenu = document.getElementById('products-dropdown-menu');
const docsTrigger = document.getElementById('btn-docs-menu') as HTMLButtonElement | null;
const docsMenu = document.getElementById('docs-dropdown-menu');
if (productsTrigger && productsMenu && docsTrigger && docsMenu) {
  initNavDropdowns([
    { trigger: productsTrigger, menu: productsMenu },
    { trigger: docsTrigger, menu: docsMenu },
  ]);
}

document.querySelectorAll<HTMLElement>('[data-hero-doc]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activateDoc(btn.dataset.heroDoc!);
  });
});

document.querySelectorAll<HTMLElement>('[data-hero-template]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activateStudioTemplatePage(btn.dataset.heroTemplate!);
  });
});

document.querySelectorAll<HTMLElement>('[data-hero-scroll]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.heroScroll!;
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
});

// Home hero CTAs, product cards, and brand logo navigation
document.querySelectorAll<HTMLElement>('[data-home-action]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const action = btn.dataset.homeAction;
    if (action === 'studio') {
      activateTab('studio');
      document.getElementById('studio-live-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (action === 'table') {
      activateTab('table');
      window.scrollTo({ top: 0 });
    } else if (action === 'charts') {
      activateTab('charts');
      window.scrollTo({ top: 0 });
    } else if (action === 'docs') {
      activateDoc('getting-started');
    } else if (action === 'theme-builder') {
      activateDoc('theming-api');
    }
  });
});

document.querySelector<HTMLAnchorElement>('.brand')?.addEventListener('click', (ev) => {
  ev.preventDefault();
  if (window.location.hash && !window.location.hash.startsWith('#deck=')) {
    window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }
  activateTab('studio');
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

attachDemoCodeDrawers();
