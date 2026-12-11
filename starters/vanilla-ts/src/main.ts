import {
  PallattuDeck,
  createDefaultConfig,
  parseDeckConfig,
  serializeDeckConfig,
} from '@pallattu/deck';
import '@pallattu/deck/style.css';
import {
  buildExportDocumentFromDeckSnapshot,
  downloadPdf,
  downloadPptx,
} from '@pallattu/export';
import { createTransport, fetchJson } from '@pallattu/transport';

const STORAGE_KEY = 'pallattu-starter-dashboard';

interface SalesRow {
  [key: string]: string | number;
  id: string;
  region: string;
  product: string;
  revenue: number;
  units: number;
}

const initialRows: SalesRow[] = [
  { id: 'ORD-101', region: 'North', product: 'Tables', revenue: 42000, units: 120 },
  { id: 'ORD-102', region: 'South', product: 'Charts', revenue: 28500, units: 85 },
  { id: 'ORD-103', region: 'West', product: 'Studio', revenue: 51200, units: 140 },
  { id: 'ORD-104', region: 'East', product: 'Tables', revenue: 34800, units: 96 },
  { id: 'ORD-105', region: 'North', product: 'Studio', revenue: 39400, units: 110 },
];

// Host transport client with retries and timeout for remote dataset or config endpoints.
const apiTransport = createTransport({
  timeoutMs: 8000,
  retry: { maxRetries: 2 },
});

const defaultConfig = createDefaultConfig({
  id: 'revenue-overview',
  title: 'Revenue Overview',
  widgets: [
    {
      id: 'kpi-total',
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
      options: {
        chartType: 'bar',
        xField: 'region',
        yField: 'revenue',
        valueFormat: 'currency',
      },
    },
    {
      id: 'table-orders',
      type: 'table',
      title: 'Orders',
      position: { x: 0, y: 4, w: 12, h: 4 },
      query: { datasetId: 'sales' },
      options: {
        searchable: true,
        exportable: true,
        pinnedTotals: true,
        conditionalFormats: [
          {
            id: 'high-revenue',
            kind: 'highlight',
            columnKey: 'revenue',
            operator: 'gte',
            value: 40000,
            style: { backgroundColor: '#dcfce7', textColor: '#166534', bold: true },
          },
        ],
      },
    },
  ],
});

const savedJson = localStorage.getItem(STORAGE_KEY);
const initialConfig = savedJson ? parseDeckConfig(savedJson) : defaultConfig;
const statusEl = document.querySelector('#save-status');
let currentRows: SalesRow[] = [...initialRows];

const deck = new PallattuDeck({
  config: initialConfig,
  datasets: [{ id: 'sales', rows: currentRows }],
  mode: 'view',
  onSave: async (config) => {
    localStorage.setItem(STORAGE_KEY, serializeDeckConfig(config));
    if (statusEl) statusEl.textContent = 'Saved configuration to localStorage.';
  },
});

deck.mount('#app');

function buildSnapshotExport() {
  const totalsByRegion = new Map<string, number>();
  for (const row of currentRows) {
    totalsByRegion.set(row.region, (totalsByRegion.get(row.region) ?? 0) + row.revenue);
  }
  const categories = Array.from(totalsByRegion.keys());
  const values = categories.map((region) => totalsByRegion.get(region) ?? 0);
  const totalRevenue = currentRows.reduce((sum, row) => sum + row.revenue, 0);

  return buildExportDocumentFromDeckSnapshot({
    id: deck.exportConfig().id,
    title: deck.exportConfig().title,
    widgets: [
      {
        id: 'kpi-total',
        type: 'kpi',
        title: 'Total Revenue',
        position: { x: 0, y: 0, w: 4, h: 2 },
        kpi: { label: 'Total Revenue', value: `$${totalRevenue.toLocaleString()}` },
      },
      {
        id: 'chart-region',
        type: 'chart',
        title: 'Revenue by Region',
        position: { x: 4, y: 0, w: 8, h: 4 },
        chart: {
          alt: 'Revenue by Region bar chart',
          nativeChart: {
            chartType: 'column',
            title: 'Revenue by Region',
            categories,
            series: [{ name: 'Revenue', values }],
          },
        },
      },
      {
        id: 'table-orders',
        type: 'table',
        title: 'Orders',
        position: { x: 0, y: 4, w: 12, h: 4 },
        table: {
          columns: [
            { key: 'id', label: 'Order ID' },
            { key: 'region', label: 'Region' },
            { key: 'product', label: 'Product' },
            { key: 'revenue', label: 'Revenue', align: 'right', format: 'currency' },
            { key: 'units', label: 'Units', align: 'right' },
          ],
          rows: currentRows,
        },
      },
    ],
  });
}

document.querySelector('#btn-export-pdf')?.addEventListener('click', () => {
  downloadPdf(buildSnapshotExport());
  if (statusEl) statusEl.textContent = 'Downloaded PDF report.';
});

document.querySelector('#btn-export-pptx')?.addEventListener('click', () => {
  downloadPptx(buildSnapshotExport());
  if (statusEl) statusEl.textContent = 'Downloaded PowerPoint deck with native chart.';
});

document.querySelector('#btn-sync-remote')?.addEventListener('click', async () => {
  try {
    // Point this URL to your host API route (returns { rows: SalesRow[] }).
    const remote = await fetchJson<{ rows: SalesRow[] }>(apiTransport, '/api/sales');
    currentRows = remote.rows;
    deck.updateDatasetRows('sales', currentRows);
    if (statusEl) statusEl.textContent = `Synced ${currentRows.length} remote rows via @pallattu/transport.`;
  } catch {
    const refreshed: SalesRow = {
      id: `ORD-${106 + currentRows.length}`,
      region: 'West',
      product: 'Transport',
      revenue: 46800,
      units: 132,
    };
    currentRows = [...currentRows, refreshed];
    deck.updateDatasetRows('sales', currentRows);
    if (statusEl) {
      statusEl.textContent =
        'Host /api/sales endpoint not connected; applied sample row via fallback (see src/main.ts).';
    }
  }
});
