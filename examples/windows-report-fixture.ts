import { createDefaultConfig, type DeckConfig } from '@pallattu/deck';

export const QUARTERLY_WINDOW_ROWS = [
  { quarter: '2025-Q1', region: 'North', revenue: 100000 },
  { quarter: '2025-Q2', region: 'North', revenue: 120000 },
  { quarter: '2025-Q3', region: 'North', revenue: 140000 },
  { quarter: '2025-Q4', region: 'North', revenue: 160000 },
  { quarter: '2026-Q1', region: 'North', revenue: 150000 }, // YoY = +50%
  { quarter: '2026-Q2', region: 'North', revenue: 180000 }, // YoY = +50%

  { quarter: '2025-Q1', region: 'South', revenue: 100000 },
  { quarter: '2025-Q2', region: 'South', revenue: 0 }, // Zero denominator for 2026-Q2 YoY
  { quarter: '2025-Q3', region: 'South', revenue: 60000 },
  { quarter: '2025-Q4', region: 'South', revenue: 80000 },
  { quarter: '2026-Q1', region: 'South', revenue: 150000 }, // Ties North for rank 1
  { quarter: '2026-Q2', region: 'South', revenue: 90000 }, // YoY = null (prior = 0)
];

const SHARED_WINDOW_FIELDS = [
  {
    as: 'yoyChange',
    op: 'pctChange' as const,
    field: 'revenue',
    partitionBy: ['region'],
    orderBy: [{ field: 'quarter', direction: 'asc' as const }],
    offset: 4,
  },
  {
    as: 'rolling3QAvg',
    op: 'rollingAvg' as const,
    field: 'revenue',
    partitionBy: ['region'],
    orderBy: [{ field: 'quarter', direction: 'asc' as const }],
    frameSize: 3,
  },
  {
    as: 'regionalRank',
    op: 'rank' as const,
    field: 'revenue',
    partitionBy: ['quarter'],
    orderBy: [{ field: 'revenue', direction: 'desc' as const }],
  },
  {
    as: 'shareOfQuarter',
    op: 'shareOfTotal' as const,
    field: 'revenue',
    partitionBy: ['quarter'],
  },
];

export function makeQuarterlyWindowsConfig(): DeckConfig {
  return createDefaultConfig({
    id: 'quarterly-windows-report',
    title: 'Quarterly YoY & Window Calculations',
    description:
      'Consistent prior-period YoY growth, 3-quarter rolling average, regional rank, and share of parent across KPI, chart, and grid.',
    widgets: [
      {
        id: 'win-kpi-yoy',
        type: 'kpi',
        title: 'North 2026-Q1 YoY Growth',
        position: { x: 0, y: 0, w: 4, h: 3 },
        query: {
          datasetId: 'quarterly_windows',
          groupBy: ['quarter', 'region'],
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
          windowFields: SHARED_WINDOW_FIELDS,
          postWindowFilters: [
            { id: 'pw-q', field: 'quarter', operator: 'eq', value: '2026-Q1' },
            { id: 'pw-r', field: 'region', operator: 'eq', value: 'North' },
          ],
        },
        options: {
          yField: 'yoyChange',
          valueFormat: 'percent',
          kpiLabel: 'North 2026-Q1 YoY',
          kpiSubtext: 'Computed before postWindowFilters (150K vs 100K)',
        },
      },
      {
        id: 'win-chart-rolling',
        type: 'chart',
        title: 'North Quarterly Revenue vs 3Q Rolling Avg',
        position: { x: 4, y: 0, w: 8, h: 4 },
        query: {
          datasetId: 'quarterly_windows',
          groupBy: ['quarter', 'region'],
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
          windowFields: SHARED_WINDOW_FIELDS,
          postWindowFilters: [
            { id: 'pw-north', field: 'region', operator: 'eq', value: 'North' },
          ],
          sort: [{ field: 'quarter', direction: 'asc' }],
        },
        options: {
          chartType: 'combo',
          xField: 'quarter',
          series: [
            { key: 'revenue', label: 'Quarterly Revenue', type: 'bar', color: '#2563eb' },
            { key: 'rolling3QAvg', label: '3Q Rolling Avg', type: 'line', color: '#10b981' },
          ],
          valueFormat: 'currency',
          sharedTooltip: true,
        },
      },
      {
        id: 'win-grid-audit',
        type: 'table',
        title: 'Quarterly Window Audit (Missing Prior & Zero Denominator)',
        position: { x: 0, y: 4, w: 12, h: 5 },
        query: {
          datasetId: 'quarterly_windows',
          groupBy: ['quarter', 'region'],
          aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
          windowFields: SHARED_WINDOW_FIELDS,
          sort: [
            { field: 'quarter', direction: 'asc' },
            { field: 'region', direction: 'asc' },
          ],
        },
        options: {
          columns: [
            { key: 'quarter', label: 'Quarter', width: 95 },
            { key: 'region', label: 'Region', width: 85 },
            { key: 'revenue', label: 'Revenue', align: 'right', valueFormat: 'currency', width: 115 },
            { key: 'yoyChange', label: 'YoY Change', align: 'right', valueFormat: 'percent', width: 110 },
            { key: 'rolling3QAvg', label: '3Q Rolling Avg', align: 'right', valueFormat: 'currency', width: 125 },
            { key: 'regionalRank', label: 'Rank', align: 'right', width: 70 },
            { key: 'shareOfQuarter', label: 'Share of Quarter', align: 'right', valueFormat: 'percent' },
          ],
        },
      },
    ],
  });
}
