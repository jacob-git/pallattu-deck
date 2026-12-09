import { createDefaultConfig, type DatasetRow, type DeckConfig } from '@pallattu/deck';

function buildExplainOrders(): DatasetRow[] {
  const rows: DatasetRow[] = [];
  const pushSlice = (
    startIdx: number,
    count: number,
    product: string,
    region: string,
    month: string,
    amount: number
  ) => {
    for (let i = 0; i < count; i++) {
      const idNum = 1000 + startIdx + i;
      const day = String((i % 26) + 1).padStart(2, '0');
      rows.push({
        order_id: `O-${idNum}`,
        order_date: `${month}-${day}`,
        order_month: month,
        product,
        region,
        order_amount: amount + (i % 5) * 15,
      });
    }
  };

  // Hardware: 40 orders (O-1001..O-1040)
  pushSlice(1, 15, 'Hardware', 'West', '2026-01', 280);
  pushSlice(16, 13, 'Hardware', 'East', '2026-02', 295);
  pushSlice(29, 12, 'Hardware', 'Central', '2026-03', 310);

  // Accessories: 40 orders (O-1041..O-1080)
  pushSlice(41, 14, 'Accessories', 'East', '2026-01', 85);
  pushSlice(55, 13, 'Accessories', 'West', '2026-02', 90);
  pushSlice(68, 13, 'Accessories', 'South', '2026-03', 95);

  // Apparel: 20 orders (O-1081..O-1100)
  pushSlice(81, 5, 'Apparel', 'South', '2026-01', 120);
  pushSlice(86, 7, 'Apparel', 'Central', '2026-02', 125);
  pushSlice(93, 8, 'Apparel', 'West', '2026-03', 130);

  return rows;
}

export const EXPLAIN_ORDERS: DatasetRow[] = buildExplainOrders();

// 9 raw return entries across 8 distinct orders (O-1001 has 2 return entries).
// Total returned orders = 8 / 100 = 8.0%.
// 2026-02 has 0 return entries (demonstrating a valid zero-return month).
export const EXPLAIN_RETURNS: DatasetRow[] = [
  { return_id: 'R-1', order_id: 'O-1001', return_date: '2026-01-12', reason: 'Damaged unit' },
  { return_id: 'R-2', order_id: 'O-1001', return_date: '2026-01-14', reason: 'Missing cable' },
  { return_id: 'R-3', order_id: 'O-1002', return_date: '2026-01-18', reason: 'Defective port' },
  { return_id: 'R-4', order_id: 'O-1003', return_date: '2026-01-22', reason: 'Wrong spec' },
  { return_id: 'R-5', order_id: 'O-1041', return_date: '2026-01-25', reason: 'Changed mind' },
  { return_id: 'R-6', order_id: 'O-1029', return_date: '2026-03-08', reason: 'Damaged unit' },
  { return_id: 'R-7', order_id: 'O-1030', return_date: '2026-03-11', reason: 'Dead on arrival' },
  { return_id: 'R-8', order_id: 'O-1068', return_date: '2026-03-15', reason: 'Compatibility' },
  { return_id: 'R-9', order_id: 'O-1093', return_date: '2026-03-21', reason: 'Size mismatch' },
];

export const EXPLAIN_ORDERS_RETURNS_REL_ID = 'rel-explain-orders-returns';

export const EXPLAIN_SHARED_QUERY = {
  datasetId: 'explain_orders',
  joinRelationshipIds: [EXPLAIN_ORDERS_RETURNS_REL_ID],
  aggregations: [
    { field: 'order_id', op: 'countDistinct' as const, whereField: 'return_id', as: 'returned_orders' },
    { field: 'order_id', op: 'countDistinct' as const, as: 'eligible_orders' },
  ],
  postCalculatedFields: [
    { as: 'return_rate', expression: 'returned_orders / eligible_orders' },
  ],
};

export function makeExplainNumberDemoConfig(): DeckConfig {
  return createDefaultConfig({
    id: 'explain-number-8pct-demo',
    title: 'Explain This Number (8.0% Return Rate)',
    description:
      'Inspect any KPI, chart point, or table subtotal to trace numerator and denominator records, deduplication, split reconciliation, and carried-over analysis.',
    theme: 'light',
    layout: { columns: 12, rowHeight: 88, gap: 16 },
    relationships: [
      {
        id: EXPLAIN_ORDERS_RETURNS_REL_ID,
        name: 'Orders -> Returns (Explain Demo)',
        fromDataset: 'explain_orders',
        toDataset: 'explain_returns',
        fromField: 'order_id',
        toField: 'order_id',
        type: 'left',
        cardinality: 'one-to-many',
      },
    ],
    filters: [],
    filterControls: [
      { id: 'fc-explain-region', datasetId: 'explain_orders', field: 'region', label: 'Region' },
      { id: 'fc-explain-product', datasetId: 'explain_orders', field: 'product', label: 'Product' },
    ],
    widgets: [
      {
        id: 'explain-kpi-8pct',
        type: 'kpi',
        title: 'Overall Return Rate',
        position: { x: 0, y: 0, w: 4, h: 3 },
        query: { ...EXPLAIN_SHARED_QUERY },
        options: {
          yField: 'return_rate',
          valueFormat: { style: 'percent', decimals: 1 },
          kpiLabel: 'Return Rate (8 distinct returned / 100 orders)',
          kpiSubtext: 'Click ? to inspect numerator, denominator & product split',
          explainable: true,
        },
      },
      {
        id: 'explain-chart-monthly',
        type: 'chart',
        title: 'Monthly Return Rate',
        position: { x: 4, y: 0, w: 8, h: 3 },
        query: {
          ...EXPLAIN_SHARED_QUERY,
          groupBy: ['order_month'],
          sort: [{ field: 'order_month', direction: 'asc' }],
        },
        options: {
          chartType: 'bar',
          xField: 'order_month',
          yField: 'return_rate',
          valueFormat: { style: 'percent', decimals: 1 },
          dataLabels: 'all',
          explainable: true,
        },
      },
      {
        id: 'explain-table-audit',
        type: 'table',
        title: 'Orders & Returns Audit by Product',
        position: { x: 0, y: 3, w: 12, h: 5 },
        query: {
          datasetId: 'explain_orders',
          joinRelationshipIds: [EXPLAIN_ORDERS_RETURNS_REL_ID],
        },
        options: {
          groupBy: 'product',
          searchable: true,
          exportable: true,
          explainable: true,
          columns: [
            { key: 'order_id', label: 'Order ID', width: 175 },
            { key: 'order_month', label: 'Month', width: 100 },
            { key: 'product', label: 'Product', width: 130 },
            { key: 'region', label: 'Region', width: 110 },
            { key: 'order_amount', label: 'Amount', aggFunc: 'sum', width: 110 },
            { key: 'return_id', label: 'Return ID', width: 110 },
            { key: 'reason', label: 'Return Reason', width: 160 },
          ],
        },
      },
    ],
  });
}
