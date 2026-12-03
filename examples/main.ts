import { PallattuChart } from '@pallattu/charts';
import { parseCsv } from '@pallattu/data';
import {
  PallattuDeck,
  createDefaultConfig,
  decodeConfigFromHash,
  encodeConfigToHash,
  registerPallattuDeckElement,
} from '@pallattu/deck';
import { GridInteractionController, type LayoutItem } from '@pallattu/layout';
import { PallattuTable } from '@pallattu/table';

registerPallattuDeckElement();

const STORAGE_KEY = 'pallattu-deck-demo-v5';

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

const deck = new PallattuDeck({
  config: hashConfig ?? savedJson ?? makeDefaultDemoConfig(),
  datasets: [{ id: 'sales', name: 'Sales Orders', rows: salesRows }],
  mode: 'view',
  onSave(config) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    syncPreview();
  },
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
  document.body.classList.remove('dark');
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

document.getElementById('btn-toggle-theme')?.addEventListener('click', () => {
  const currentTheme = deck.exportConfig().theme ?? 'light';
  const nextTheme = currentTheme === 'light' ? 'dark' : 'light';
  deck.setTheme(nextTheme);
  document.body.classList.toggle('dark', nextTheme === 'dark');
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
  }
  fileInput.value = '';
});

// 2. Standalone Charts Demo (lazy-initialized on tab click)
let chartsInitialized = false;
function initStandaloneCharts(): void {
  if (chartsInitialized) return;
  chartsInitialized = true;

  new PallattuChart(document.getElementById('standalone-stacked')!, {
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
  });

  new PallattuChart(document.getElementById('standalone-horizontal')!, {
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
  });

  new PallattuChart(document.getElementById('standalone-scatter')!, {
    type: 'scatter',
    xField: 'units',
    yField: 'revenue',
    valueFormat: 'currency',
    showTrendline: true,
    data: salesRows,
  });

  new PallattuChart(document.getElementById('standalone-donut')!, {
    type: 'donut',
    xField: 'category',
    yField: 'revenue',
    valueFormat: 'currency',
    data: [
      { category: 'Platform', revenue: 410100 },
      { category: 'Analytics', revenue: 200800 },
      { category: 'Services', revenue: 129600 },
    ],
  });
}

// 3. Standalone 50,000-Row Table Demo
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

  const columns = [
    { key: 'id', label: 'Order ID', width: 120, pinned: 'left' as const },
    { key: 'region', label: 'Region', width: 110 },
    { key: 'category', label: 'Category', width: 120 },
    { key: 'rep', label: 'Rep', width: 120 },
    { key: 'units', label: 'Units', width: 90, align: 'right' as const, valueFormat: 'number' as const },
    { key: 'revenue', label: 'Revenue', width: 130, align: 'right' as const, valueFormat: 'currency' as const },
  ];

  const table = new PallattuTable(document.getElementById('standalone-table')!, {
    rows: bigRows,
    columns,
    exportFilename: 'pallattu-50k-orders.csv',
  });

  const groupChk = document.getElementById('chk-group-region') as HTMLInputElement;
  groupChk.addEventListener('change', () => {
    table.update({
      rows: bigRows,
      columns,
      groupBy: groupChk.checked ? 'region' : undefined,
      exportFilename: 'pallattu-50k-orders.csv',
    });
  });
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
    header.textContent = item.id.toUpperCase();

    const body = document.createElement('div');
    body.className = 'demo-layout-body';
    body.textContent = 'Drag header or resize bottom-right corner.';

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
    }
  };
  applyPositions(items);

  new GridInteractionController({
    container: gridEl,
    metrics: { columns: 12, rowHeight: 72, gap: 12 },
    getItems: () => items,
    onPreview: (next) => applyPositions(next),
    onCommit: (next) => {
      items = next;
      applyPositions(next);
    },
  });
}

// Tab switching
const tabButtons = document.querySelectorAll<HTMLButtonElement>('.playground-tabs button');
tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const tab = btn.dataset.tab!;
    tabButtons.forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll<HTMLElement>('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${tab}`);
    });
    if (tab === 'charts') initStandaloneCharts();
    if (tab === 'table') initStandaloneTable();
    if (tab === 'layout') initStandaloneLayout();
  });
});
