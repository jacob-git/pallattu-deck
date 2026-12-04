import { describe, expect, it } from 'vitest';
import {
  buildTablePrintHtml,
  computeColumnAggregation,
  computeColumnTotals,
  toCsv,
  type TableColumn,
  type TableRow,
} from '../src/index.js';
import { processTableRows } from '../src/row-model.js';

describe('derived columns and richer aggregates', () => {
  const rows: TableRow[] = [
    { id: 'd1', account: 'Northwind', revenue: 1000, cost: 800 }, // 20% margin
    { id: 'd2', account: 'Northwind', revenue: 100, cost: 20 }, // 80% margin
    { id: 'd3', account: 'Contoso', revenue: 0, cost: 0 }, // null margin (zero revenue)
    { id: 'd4', account: null, revenue: 500, cost: 250 }, // 50% margin, null account
  ];

  const marginGetter = (row: TableRow) => {
    const rev = Number(row.revenue);
    const cost = Number(row.cost);
    return Number.isFinite(rev) && rev > 0 ? (rev - cost) / rev : null;
  };

  const weightedMarginAgg = (groupRows: TableRow[]) => {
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

  const columns: TableColumn[] = [
    { key: 'account', label: 'Account', aggFunc: 'countDistinct' },
    { key: 'revenue', label: 'Revenue', valueFormat: 'currency', aggFunc: 'sum' },
    { key: 'cost', label: 'Cost', valueFormat: 'currency', aggFunc: 'sum' },
    {
      key: 'marginAvg',
      label: 'Row Margin (Avg)',
      valueGetter: marginGetter,
      valueFormat: { type: 'percent', decimals: 1 },
      aggFunc: 'avg',
    },
    {
      key: 'marginWeighted',
      label: 'Weighted Margin',
      valueGetter: marginGetter,
      valueFormat: { type: 'percent', decimals: 1 },
      aggFunc: weightedMarginAgg,
    },
  ];

  it('sorts, filters, totals, and exports a derived margin column defined once via valueGetter', () => {
    const filtered = processTableRows(
      rows,
      columns,
      '',
      new Map([['marginWeighted', { type: 'number', operator: 'gte', value: 0.4 }]]),
      [{ key: 'marginWeighted', direction: 'desc' }]
    ).processedRows;

    // Only d2 (80%) and d4 (50%) match >= 40%, sorted descending
    expect(filtered.map((r) => r.id)).toEqual(['d2', 'd4']);

    const csv = toCsv(filtered, columns);
    expect(csv).toContain('Weighted Margin');
    expect(csv).toContain('80%');
    expect(csv).toContain('50%');

    const html = buildTablePrintHtml(filtered, columns, 'Margin Report');
    expect(html).toContain('80%');
    expect(html).toContain('50%');
  });

  it('distinguishes weighted margin from unweighted average of row percentages and computes countDistinct ignoring nulls', () => {
    const totals = computeColumnTotals(rows, columns);

    // Distinct non-null accounts: Northwind, Contoso -> 2 (null ignored)
    expect(totals.account).toBe(2);
    expect(totals.revenue).toBe(1600);
    expect(totals.cost).toBe(1070);

    // Unweighted average of row margins: (0.20 + 0.80 + 0.50) / 3 = 0.50 (d3 null ignored)
    expect(totals.marginAvg).toBeCloseTo(0.5, 6);

    // Weighted margin: (200 + 80 + 0 + 250) / (1000 + 100 + 0 + 500) = 530 / 1600 = 0.33125
    expect(totals.marginWeighted).toBeCloseTo(530 / 1600, 6);
  });

  it('returns null on zero denominator in custom aggregation and 0 on all-null countDistinct', () => {
    const zeroRows: TableRow[] = [{ id: 'z1', account: null, revenue: 0, cost: 0 }];
    expect(computeColumnAggregation(zeroRows, 'marginWeighted', weightedMarginAgg, columns[4])).toBeNull();
    expect(computeColumnAggregation(zeroRows, 'account', 'countDistinct', columns[0])).toBe(0);
  });
});
