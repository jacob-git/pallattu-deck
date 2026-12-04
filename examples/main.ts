import { PallattuChart } from '@pallattu/charts';
import { parseCsv } from '@pallattu/data';
import {
  PallattuDeck,
  applyThemeTokensToElement,
  createConfigFromTemplate,
  createDefaultConfig,
  decodeConfigFromHash,
  encodeConfigToHash,
  registerPallattuDeckElement,
  registerTheme,
  type DashboardTemplateId,
  type DeckThemeTokens,
} from '@pallattu/deck';
import { GridInteractionController, type LayoutItem } from '@pallattu/layout';
import { PallattuTable, type TableColumn } from '@pallattu/table';
import { DOC_PAGES } from './docs-content.js';
import { DocsController, initQuickSearch, type SearchEntry } from './docs-ui.js';
import { attachDemoCodeDrawers } from './demo-code.js';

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

// Copy install pill
document.getElementById('btn-copy-install')?.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText('npm i @pallattu/deck');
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

const deck = new PallattuDeck({
  config: hashConfig ?? savedJson ?? makeDefaultDemoConfig(),
  datasets: [{ id: 'sales', name: 'Sales Orders', rows: salesRows }],
  mode: 'view',
  onSave(config, meta) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    syncPreview();
    showToast(`Saved dashboard (rev ${meta.revision + 1})`);
    return { revision: meta.revision + 1 };
  },
  onDrillThrough(ev) {
    showToast(`Drill-through: ${ev.field} = ${String(ev.value)}`);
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

// Template selector
const templateSelect = document.getElementById('select-template') as HTMLSelectElement | null;
templateSelect?.addEventListener('change', () => {
  const val = templateSelect.value;
  if (val === 'default') {
    deck.loadConfig(makeDefaultDemoConfig());
  } else {
    deck.loadConfig(
      createConfigFromTemplate(val as DashboardTemplateId, {
        datasetId: 'sales',
        dimensionField: 'region',
        measureField: 'revenue',
      })
    );
  }
  showToast(`Loaded template: ${templateSelect.options[templateSelect.selectedIndex]?.text ?? val}`);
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

  const explorerChart = new PallattuChart(document.getElementById('standalone-explorer')!, {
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
    crosshair: true,
    sharedTooltip: true,
    annotations: [
      { id: 'target-zone', type: 'band', axis: 'y', from: 160000, to: 210000, label: 'Target Band', color: '#10b981' },
      { id: 'v2-launch', type: 'line', axis: 'x', value: '2025-09', label: 'v2 Launch', color: '#f59e0b' },
    ],
    onDrillThrough: (ev) => showToast(`Chart drill-through: ${ev.field} = ${String(ev.value)}`),
    data: explorerData,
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

  // Async Remote Row Model (100K Virtual Rows) showcase
  const remoteHost = document.getElementById('standalone-remote-table');
  if (remoteHost) {
    let fetchCount = 0;
    const fetchBadge = document.getElementById('remote-fetch-badge');
    const errorChk = document.getElementById('chk-remote-error') as HTMLInputElement | null;
    const regions = ['North', 'South', 'East', 'West'];
    new PallattuTable(remoteHost, {
      rows: [],
      rowKey: 'id',
      exportable: false,
      columns: [
        { key: 'id', label: 'Row ID', width: 110 },
        { key: 'region', label: 'Region', width: 95 },
        { key: 'account', label: 'Account', width: 130 },
        { key: 'amount', label: 'Amount', width: 110, align: 'right', valueFormat: 'currency' },
      ],
      remoteRowSource: {
        blockSize: 100,
        maxCachedBlocks: 8,
        getRows: async ({ startRow, endRow, searchQuery }) => {
          fetchCount += 1;
          if (fetchBadge) fetchBadge.textContent = `${fetchCount} fetches`;
          await new Promise((r) => setTimeout(r, 90));
          if (errorChk?.checked) {
            throw new Error('Simulated backend timeout');
          }
          const totalRows = searchQuery ? 500 : 100_000;
          const rows: Record<string, unknown>[] = [];
          for (let i = startRow; i < Math.min(endRow, totalRows); i++) {
            rows.push({
              id: `REM-${String(i + 1).padStart(6, '0')}`,
              region: regions[i % 4]!,
              account: searchQuery ? `${searchQuery} #${i + 1}` : `Enterprise ${i + 1}`,
              amount: 1250 + ((i * 197) % 48000),
            });
          }
          return { rows, totalRows };
        },
      },
    });
  }

  // Custom Cell Renderers, Validation & Context Menu showcase
  const customHost = document.getElementById('standalone-custom-table');
  if (customHost) {
    const statusPalette: Record<string, [string, string]> = {
      Healthy: ['#dcfce7', '#166534'],
      'At Risk': ['#fef3c7', '#92400e'],
      Blocked: ['#fee2e2', '#991b1b'],
    };
    const projectRows = [
      { id: 'p1', project: 'Billing Migration', status: 'Healthy', budget: 185000, owner: 'A. Patel' },
      { id: 'p2', project: 'Realtime Sync', status: 'At Risk', budget: 142000, owner: 'J. Kim' },
      { id: 'p3', project: 'EU Data Residency', status: 'Healthy', budget: 230000, owner: 'R. Alvarez' },
      { id: 'p4', project: 'Legacy Sunset', status: 'Blocked', budget: 64000, owner: 'M. Chen' },
      { id: 'p5', project: 'Mobile Analytics', status: 'Healthy', budget: 118000, owner: 'S. Nair' },
    ];
    new PallattuTable(customHost, {
      rows: projectRows,
      rowKey: 'id',
      editable: true,
      searchable: false,
      exportable: false,
      columns: [
        { key: 'project', label: 'Project', width: 150 },
        {
          key: 'status',
          label: 'Status',
          width: 100,
          editor: 'select',
          editorOptions: ['Healthy', 'At Risk', 'Blocked'],
          renderer: ({ value }) => {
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
          width: 115,
          align: 'right',
          editor: 'number',
          valueFormat: 'currency',
          validator: (next) => (Number(next) < 0 ? 'Budget must be >= 0' : null),
        },
        { key: 'owner', label: 'Owner', width: 100 },
      ],
      getContextMenuItems: ({ row }) => [
        {
          id: 'notify',
          label: `Flag "${String(row.project)}" for review`,
          onSelect: () => showToast(`Flagged ${String(row.project)} (${String(row.owner)})`),
        },
      ],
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

function activateTab(target: string): void {
  document.body.classList.remove('docs-mode');
  document.body.classList.toggle('subpage-mode', target !== 'studio');
  clearExampleFocus();
  tabButtons.forEach((b) => b.classList.toggle('active', b.dataset.tab === target));
  docButtons.forEach((b) => b.classList.remove('active'));
  tabPanels.forEach((p) => p.classList.toggle('active', p.id === `tab-${target}`));
  if (target === 'charts') initStandaloneCharts();
  if (target === 'table') initStandaloneTable();
  if (target === 'layout') initStandaloneLayout();
  closeMobileSidebar();
  requestAnimationFrame(() => {
    mountedDemoCharts.forEach((c) => c.resize());
    window.dispatchEvent(new Event('resize'));
  });
}

function activateExamplePage(tab: string, targetId: string, label?: string): void {
  document.body.classList.remove('docs-mode');
  clearExampleFocus();
  tabButtons.forEach((b) => b.classList.remove('active'));
  docButtons.forEach((b) => b.classList.remove('active'));
  tabPanels.forEach((p) => p.classList.toggle('active', p.id === `tab-${tab}`));
  if (tab === 'charts') initStandaloneCharts();
  if (tab === 'table') initStandaloneTable();
  if (tab === 'layout') initStandaloneLayout();

  const targetEl = document.getElementById(targetId);
  const card = targetEl?.closest<HTMLElement>('.demo-card');
  if (card) {
    document.body.classList.add('example-focus-mode');
    card.classList.add('focused-example');
    activeFocusParentTab = tab;
    jumpButtons.forEach((b) => b.classList.toggle('active', b.dataset.scrollTarget === targetId));
    const sectionName = tab === 'charts' ? 'Charts' : tab === 'table' ? 'Data Grid' : 'Layout';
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
  activateTab(parent);
});

const docGroups = document.querySelectorAll<HTMLElement>('.sidebar-group[data-doc-group]');

function syncDocSidebarGroups(docId: string): void {
  docGroups.forEach((group) => {
    const containsDoc = Boolean(group.querySelector(`[data-doc="${docId}"]`));
    group.classList.toggle('open', containsDoc);
    const toggle = group.querySelector<HTMLButtonElement>('.sidebar-group-toggle');
    toggle?.setAttribute('aria-expanded', String(containsDoc));
  });
}

function activateDoc(docId: string, sectionId?: string): void {
  clearExampleFocus();
  document.body.classList.add('docs-mode');
  tabButtons.forEach((b) => b.classList.remove('active'));
  docButtons.forEach((b) => b.classList.toggle('active', b.dataset.doc === docId));
  syncDocSidebarGroups(docId);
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

// Restore doc or focused example page if URL hash is #docs/<id> or #example/<id>
function syncDocFromHash(): void {
  if (window.location.hash.startsWith('#docs/')) {
    const docId = window.location.hash.slice('#docs/'.length);
    if (DOC_PAGES.some((p) => p.id === docId)) {
      activateDoc(docId);
    }
  } else if (window.location.hash.startsWith('#example/')) {
    const targetId = window.location.hash.slice('#example/'.length);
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

// Sidebar template shortcuts
document.querySelectorAll<HTMLButtonElement>('[data-template-jump]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const tpl = btn.dataset.templateJump as DashboardTemplateId;
    activateTab('studio');
    if (templateSelect) {
      templateSelect.value = tpl;
      templateSelect.dispatchEvent(new Event('change'));
    }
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
