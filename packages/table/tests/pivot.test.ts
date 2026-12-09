import { describe, expect, it } from 'vitest';
import { computeTablePivot, defaultTableMessages, type TableColumn } from '../src/index.js';
import { resolveTableMessages } from '../src/messages.js';

const messages = resolveTableMessages(defaultTableMessages);

const sampleColumns: TableColumn[] = [
  { key: 'id', label: 'ID' },
  { key: 'region', label: 'Region' },
  { key: 'quarter', label: 'Quarter' },
  { key: 'category', label: 'Category' },
  { key: 'revenue', label: 'Revenue', valueFormat: 'currency' },
  { key: 'margin', label: 'Margin', valueFormat: { type: 'percent', decimals: 1 } },
];

const sampleRows = [
  { id: '1', region: 'North', quarter: 'Q1', category: 'Hardware', revenue: 12000, margin: 0.3 },
  { id: '2', region: 'North', quarter: 'Q1', category: 'Services', revenue: 8000, margin: 0.5 },
  { id: '3', region: 'North', quarter: 'Q2', category: 'Hardware', revenue: 15000, margin: 0.3 },
  { id: '4', region: 'South', quarter: 'Q1', category: 'Hardware', revenue: 10000, margin: 0.2 },
  { id: '5', region: 'South', quarter: 'Q2', category: 'Services', revenue: 20000, margin: 0.5 },
];

describe('computeTablePivot', () => {
  it('pivots region x quarter with revenue sum and margin avg and exact grand totals', () => {
    const result = computeTablePivot(
      sampleRows,
      sampleColumns,
      {
        enabled: true,
        rowFields: ['region'],
        columnFields: ['quarter'],
        values: [
          { field: 'revenue', aggFunc: 'sum' },
          { field: 'margin', aggFunc: 'avg' },
        ],
        showRowTotals: true,
        showGrandTotals: true,
      },
      [],
      messages
    );

    // Expect: region col + (Q1 rev, Q1 margin) + (Q2 rev, Q2 margin) + (RowTotal rev, RowTotal margin)
    expect(result.columns.map((c) => c.group ?? c.key)).toEqual([
      'region',
      'Q1',
      'Q1',
      'Q2',
      'Q2',
      'Row Total',
      'Row Total',
    ]);
    expect(result.dataRowCount).toBe(2);

    const north = result.rows.find((r) => r.region === 'North')!;
    const south = result.rows.find((r) => r.region === 'South')!;

    // North: Q1 rev=20000 avgMargin=0.4; Q2 rev=15000 avgMargin=0.3; RowTotal rev=35000 avgMargin=(0.3+0.5+0.3)/3
    expect(north['__ptPivotSlice:0:0:revenue:sum']).toBe(20000);
    expect(north['__ptPivotSlice:0:1:margin:avg']).toBeCloseTo(0.4, 6);
    expect(north['__ptPivotSlice:1:0:revenue:sum']).toBe(15000);
    expect(north['__ptPivotSlice:1:1:margin:avg']).toBeCloseTo(0.3, 6);
    expect(north['__ptPivotRowTotal:0:revenue:sum']).toBe(35000);
    expect(north['__ptPivotRowTotal:1:margin:avg']).toBeCloseTo(1.1 / 3, 6);

    // South: Q1 rev=10000 avgMargin=0.2; Q2 rev=20000 avgMargin=0.5; RowTotal rev=30000 avgMargin=0.35
    expect(south['__ptPivotSlice:0:0:revenue:sum']).toBe(10000);
    expect(south['__ptPivotSlice:1:0:revenue:sum']).toBe(20000);
    expect(south['__ptPivotRowTotal:0:revenue:sum']).toBe(30000);
    expect(south['__ptPivotRowTotal:1:margin:avg']).toBeCloseTo(0.35, 6);

    // Grand Totals directly over underlying filteredRows:
    // Q1 rev=30000 avg=(0.3+0.5+0.2)/3; Q2 rev=35000 avg=(0.3+0.5)/2=0.4; Total rev=65000 avg=(0.3+0.5+0.3+0.2+0.5)/5=0.36
    expect(result.grandTotals['__ptPivotSlice:0:0:revenue:sum']).toBe(30000);
    expect(result.grandTotals['__ptPivotSlice:0:1:margin:avg']).toBeCloseTo(1 / 3, 6);
    expect(result.grandTotals['__ptPivotSlice:1:0:revenue:sum']).toBe(35000);
    expect(result.grandTotals['__ptPivotSlice:1:1:margin:avg']).toBeCloseTo(0.4, 6);
    expect(result.grandTotals['__ptPivotRowTotal:0:revenue:sum']).toBe(65000);
    expect(result.grandTotals['__ptPivotRowTotal:1:margin:avg']).toBeCloseTo(0.36, 6);
  });

  it('emits parent subtotal rows for multi-level row dimensions without averaging subtotals', () => {
    const result = computeTablePivot(
      sampleRows,
      sampleColumns,
      {
        enabled: true,
        rowFields: ['region', 'category'],
        columnFields: ['quarter'],
        values: [{ field: 'margin', aggFunc: 'avg' }],
      },
      [],
      messages
    );

    const northSubtotal = result.rows.find((r) => r.__ptPivotSubtotal && r.region === 'North (Subtotal)');
    expect(northSubtotal).toBeDefined();
    // Exact average across 3 North rows (0.3, 0.5, 0.3) = 1.1 / 3
    expect(northSubtotal!['__ptPivotRowTotal:0:margin:avg']).toBeCloseTo(1.1 / 3, 6);
    expect(result.dataRowCount).toBe(4); // North/Hardware, North/Services, South/Hardware, South/Services
  });

  it('supports min, max, count, countDistinct and swaps dimensions cleanly', () => {
    const swapped = computeTablePivot(
      sampleRows,
      sampleColumns,
      {
        enabled: true,
        rowFields: ['quarter'],
        columnFields: ['region'],
        values: [
          { field: 'revenue', aggFunc: 'min' },
          { field: 'revenue', aggFunc: 'max' },
          { field: 'category', aggFunc: 'count' },
          { field: 'category', aggFunc: 'countDistinct' },
        ],
      },
      [],
      messages
    );

    expect(swapped.dataRowCount).toBe(2);
    const q1 = swapped.rows.find((r) => r.quarter === 'Q1')!;
    // Q1 x North has 2 rows (12000 Hardware, 8000 Services)
    expect(q1['__ptPivotSlice:0:0:revenue:min']).toBe(8000);
    expect(q1['__ptPivotSlice:0:1:revenue:max']).toBe(12000);
    expect(q1['__ptPivotSlice:0:2:category:count']).toBe(2);
    expect(q1['__ptPivotSlice:0:3:category:countDistinct']).toBe(2);
    // Q1 x South has 1 row (10000 Hardware)
    expect(q1['__ptPivotSlice:1:2:category:count']).toBe(1);
    expect(q1['__ptPivotSlice:1:3:category:countDistinct']).toBe(1);
    // Count column uses count formatting rather than currency
    const countCol = swapped.columns.find((c) => c.key === '__ptPivotSlice:0:2:category:count')!;
    expect(countCol.valueFormat).toEqual({ type: 'number', decimals: 0 });
  });

  it('supports 0 row fields and empty filtered sets safely', () => {
    const summaryOnly = computeTablePivot(
      sampleRows,
      sampleColumns,
      {
        enabled: true,
        rowFields: [],
        columnFields: ['quarter'],
        values: [{ field: 'revenue', aggFunc: 'sum' }],
      },
      [],
      messages
    );
    expect(summaryOnly.dataRowCount).toBe(1);
    expect(summaryOnly.rows[0]!['__ptPivotRowTotal:0:revenue:sum']).toBe(65000);

    const empty = computeTablePivot(
      [],
      sampleColumns,
      {
        enabled: true,
        rowFields: ['region'],
        columnFields: ['quarter'],
        values: [{ field: 'revenue', aggFunc: 'sum' }],
      },
      [],
      messages
    );
    expect(empty.rows).toEqual([]);
    expect(empty.dataRowCount).toBe(0);
    expect(empty.grandTotals).toEqual({});
  });
});
