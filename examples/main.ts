import { PallattuDeck, createDefaultConfig } from '@pallattu/deck';

const salesRows = [
  { id: 'ORD-101', month: 'Jan', region: 'North', category: 'Platform', revenue: 42000, units: 14, rep: 'A. Patel' },
  { id: 'ORD-102', month: 'Jan', region: 'South', category: 'Analytics', revenue: 28500, units: 9, rep: 'M. Chen' },
  { id: 'ORD-103', month: 'Jan', region: 'West', category: 'Services', revenue: 19200, units: 6, rep: 'R. Alvarez' },
  { id: 'ORD-104', month: 'Feb', region: 'North', category: 'Analytics', revenue: 36400, units: 12, rep: 'A. Patel' },
  { id: 'ORD-105', month: 'Feb', region: 'East', category: 'Platform', revenue: 51000, units: 17, rep: 'J. Kim' },
  { id: 'ORD-106', month: 'Feb', region: 'West', category: 'Platform', revenue: 33800, units: 11, rep: 'R. Alvarez' },
  { id: 'ORD-107', month: 'Mar', region: 'South', category: 'Services', revenue: 22400, units: 8, rep: 'M. Chen' },
  { id: 'ORD-108', month: 'Mar', region: 'North', category: 'Platform', revenue: 58900, units: 19, rep: 'A. Patel' },
  { id: 'ORD-109', month: 'Mar', region: 'East', category: 'Analytics', revenue: 41200, units: 13, rep: 'J. Kim' },
  { id: 'ORD-110', month: 'Apr', region: 'West', category: 'Analytics', revenue: 46500, units: 15, rep: 'R. Alvarez' },
  { id: 'ORD-111', month: 'Apr', region: 'South', category: 'Platform', revenue: 39800, units: 13, rep: 'M. Chen' },
  { id: 'ORD-112', month: 'Apr', region: 'East', category: 'Services', revenue: 27600, units: 10, rep: 'J. Kim' },
  { id: 'ORD-113', month: 'May', region: 'North', category: 'Services', revenue: 31000, units: 11, rep: 'A. Patel' },
  { id: 'ORD-114', month: 'May', region: 'West', category: 'Platform', revenue: 62400, units: 21, rep: 'R. Alvarez' },
  { id: 'ORD-115', month: 'May', region: 'East', category: 'Platform', revenue: 54700, units: 18, rep: 'J. Kim' },
  { id: 'ORD-116', month: 'Jun', region: 'South', category: 'Analytics', revenue: 48200, units: 16, rep: 'M. Chen' },
  { id: 'ORD-117', month: 'Jun', region: 'North', category: 'Platform', revenue: 67500, units: 22, rep: 'A. Patel' },
  { id: 'ORD-118', month: 'Jun', region: 'West', category: 'Services', revenue: 29400, units: 9, rep: 'R. Alvarez' },
];

const formatUsd = (v: number) => `$${Math.round(v).toLocaleString()}`;

const initialConfig = createDefaultConfig({
  id: 'sales-analytics-v1',
  title: 'Sales Analytics Overview',
  filterControls: [
    { id: 'filter-region', datasetId: 'sales', field: 'region', label: 'Region' },
    { id: 'filter-category', datasetId: 'sales', field: 'category', label: 'Category' },
    { id: 'filter-month', datasetId: 'sales', field: 'month', label: 'Month' },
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
        formatValue: formatUsd,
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
        formatValue: formatUsd,
      },
    },
    {
      id: 'chart-trend',
      type: 'chart',
      title: 'Monthly Revenue Trend',
      position: { x: 6, y: 2, w: 6, h: 4 },
      query: {
        datasetId: 'sales',
        groupBy: ['month'],
        aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
      },
      options: {
        chartType: 'area',
        xField: 'month',
        yField: 'revenue',
        formatValue: formatUsd,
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
        formatValue: formatUsd,
      },
    },
    {
      id: 'table-orders',
      type: 'table',
      title: 'Order Explorer',
      position: { x: 4, y: 6, w: 8, h: 4 },
      query: {
        datasetId: 'sales',
        sort: [{ field: 'revenue', direction: 'desc' }],
      },
      options: {
        columns: [
          { key: 'id', label: 'Order ID', width: 100 },
          { key: 'month', label: 'Month', width: 80 },
          { key: 'region', label: 'Region', width: 95 },
          { key: 'category', label: 'Category', width: 110 },
          { key: 'rep', label: 'Rep', width: 110 },
          { key: 'units', label: 'Units', width: 75, align: 'right' },
          {
            key: 'revenue',
            label: 'Revenue',
            width: 110,
            align: 'right',
            format: (v: unknown) => formatUsd(Number(v)),
          },
        ],
      },
    },
  ],
});

const previewEl = document.getElementById('config-preview')!;

const deck = new PallattuDeck({
  config: initialConfig,
  datasets: [{ id: 'sales', name: 'Sales Orders', rows: salesRows }],
  mode: 'view',
  onSave(config) {
    localStorage.setItem('pallattu-deck-demo', JSON.stringify(config));
    syncPreview();
  },
});

function syncPreview(): void {
  previewEl.textContent = deck.exportConfigJSON(true);
}

deck.on('change', syncPreview);
deck.mount('#deck-mount');
syncPreview();

let noteCounter = 1;

document.getElementById('btn-add-note')?.addEventListener('click', () => {
  const id = `w-note-${noteCounter++}`;
  deck.addWidget({
    id,
    type: 'text',
    title: `Note #${noteCounter - 1}`,
    options: {
      content: 'Drag my header or resize from the bottom-right corner in Edit mode.',
    },
  });
});

document.getElementById('btn-toggle-theme')?.addEventListener('click', () => {
  const currentTheme = deck.exportConfig().theme ?? 'light';
  const nextTheme = currentTheme === 'light' ? 'dark' : 'light';
  deck.setTheme(nextTheme);
  document.body.classList.toggle('dark', nextTheme === 'dark');
});
