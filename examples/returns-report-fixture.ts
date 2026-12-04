import { createDefaultConfig, type DeckConfig } from '@pallattu/deck';

export const RETURNS_DEMO_ORDERS = [
  // Jan 2026: 4 orders, 2 distinct returned (O1 has 2 return records, O2 has 1) -> 50%
  { orderId: 'O1', orderDate: '2026-01-05', amount: 100 },
  { orderId: 'O2', orderDate: '2026-01-12', amount: 150 },
  { orderId: 'O3', orderDate: '2026-01-18', amount: 200 },
  { orderId: 'O4', orderDate: '2026-01-25', amount: 120 },
  // Feb 2026: 2 orders, 0 returns -> 0%
  { orderId: 'O5', orderDate: '2026-02-04', amount: 180 },
  { orderId: 'O6', orderDate: '2026-02-19', amount: 90 },
  // Mar 2026: 4 orders, 3 distinct returned -> 75% spike
  { orderId: 'O7', orderDate: '2026-03-02', amount: 110 },
  { orderId: 'O8', orderDate: '2026-03-09', amount: 140 },
  { orderId: 'O9', orderDate: '2026-03-16', amount: 160 },
  { orderId: 'O10', orderDate: '2026-03-23', amount: 130 },
];

export const RETURNS_DEMO_RETURNS = [
  { returnId: 'R1', orderId: 'O1', reason: 'Damaged' },
  { returnId: 'R2', orderId: 'O1', reason: 'Duplicate claim' },
  { returnId: 'R3', orderId: 'O2', reason: 'Wrong size' },
  { returnId: 'R4', orderId: 'O7', reason: 'Defective' },
  { returnId: 'R5', orderId: 'O8', reason: 'Defective' },
  { returnId: 'R6', orderId: 'O9', reason: 'Late delivery' },
];

export function makeBlankReturnsReportConfig(): DeckConfig {
  return createDefaultConfig({
    id: 'returns-report-blank',
    title: 'Monthly Returns Report (Blank Starting Point)',
    description:
      'Add a chart on the orders dataset, join returns (one-to-many), count distinct returned orders, and plot returnRate.',
  });
}

export function makeFinishedReturnsReportConfig(): DeckConfig {
  return createDefaultConfig({
    id: 'returns-report-finished',
    title: 'Monthly Distinct-Order Returns Report',
    description:
      'Orders left-joined to Returns (one-to-many), counting distinct returned orders so duplicate return rows never inflate monthly rates.',
    relationships: [
      {
        id: 'orders-returns',
        fromDataset: 'orders',
        fromField: 'orderId',
        toDataset: 'returns',
        toField: 'orderId',
        joinType: 'left',
        cardinality: 'one-to-many',
      },
    ],
    widgets: [
      {
        id: 'returns-rate-chart',
        type: 'chart',
        title: 'Monthly Distinct-Order Return Rate',
        position: { x: 0, y: 0, w: 8, h: 5 },
        query: {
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
          sort: [{ field: 'orderDate', direction: 'asc' }],
        },
        options: {
          chartType: 'bar',
          xField: 'orderDate',
          yField: 'returnRate',
          valueFormat: 'percent',
          yAxis: { title: 'Return Rate', valueFormat: 'percent' },
          annotations: [
            {
              type: 'point',
              value: '2026-03',
              yValue: 0.75,
              label: 'March spike',
              color: '#dc2626',
            },
          ],
        },
      },
      {
        id: 'returns-monthly-table',
        type: 'table',
        title: 'Monthly Audit Totals',
        position: { x: 8, y: 0, w: 4, h: 5 },
        query: {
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
          sort: [{ field: 'orderDate', direction: 'asc' }],
        },
        options: {
          columns: [
            { key: 'orderDate', label: 'Month', width: 95 },
            { key: 'totalOrders', label: 'Orders', align: 'right', width: 70 },
            { key: 'returnedOrders', label: 'Returned', align: 'right', width: 80 },
            { key: 'returnRate', label: 'Rate', align: 'right', valueFormat: 'percent' },
          ],
        },
      },
    ],
  });
}
