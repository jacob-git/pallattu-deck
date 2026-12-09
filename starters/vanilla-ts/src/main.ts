import {
  PallattuDeck,
  createDefaultConfig,
  parseDeckConfig,
  serializeDeckConfig,
} from '@pallattu/deck';
import '@pallattu/deck/style.css';

const STORAGE_KEY = 'pallattu-starter-dashboard';

const salesRows = [
  { id: 'ORD-101', region: 'North', product: 'Tables', revenue: 42000, units: 120 },
  { id: 'ORD-102', region: 'South', product: 'Charts', revenue: 28500, units: 85 },
  { id: 'ORD-103', region: 'West', product: 'Studio', revenue: 51200, units: 140 },
  { id: 'ORD-104', region: 'East', product: 'Tables', revenue: 34800, units: 96 },
  { id: 'ORD-105', region: 'North', product: 'Studio', revenue: 39400, units: 110 },
];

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
      },
    },
  ],
});

const savedJson = localStorage.getItem(STORAGE_KEY);
const initialConfig = savedJson ? parseDeckConfig(savedJson) : defaultConfig;
const statusEl = document.querySelector('#save-status');

const deck = new PallattuDeck({
  config: initialConfig,
  datasets: [{ id: 'sales', rows: salesRows }],
  mode: 'view',
  onSave: async (config) => {
    localStorage.setItem(STORAGE_KEY, serializeDeckConfig(config));
    if (statusEl) statusEl.textContent = 'Saved configuration to localStorage.';
  },
});

deck.mount('#app');
