import { describe, expect, it } from 'vitest';
import { buildCalculatedColumns } from '../src/calc-columns.js';
import { getTableCellValue } from '../src/row-model.js';

const base = [
  { key: 'revenue' },
  { key: 'profit', valueGetter: (row: Record<string, unknown>) => Number(row.revenue) - Number(row.cost) },
];

describe('calculated columns', () => {
  it('uses resolved column values and earlier calculations without mutating rows', () => {
    const { columns, errors } = buildCalculatedColumns([
      { key: 'margin', formula: 'profit / revenue' },
      { key: 'points', formula: 'round(coalesce(margin, 0) * 100)' },
    ], base);
    expect(errors.size).toBe(0);
    const row = { revenue: 100, cost: 75 };
    expect(columns.map((column) => getTableCellValue(row, column))).toEqual([0.25, 25]);
    expect(columns.map((column) => getTableCellValue({ revenue: 0, cost: 0 }, column))).toEqual([null, 0]);
    expect(row).toEqual({ revenue: 100, cost: 75 });
  });

  it('rejects unknown fields, duplicate keys, and functions outside the formula syntax', () => {
    const { columns, errors } = buildCalculatedColumns([
      { key: 'margin', formula: 'profit / turnover' },
      { key: 'revenue', formula: '100' },
      { key: 'custom', formula: 'constructor(1)' },
    ], base);
    expect([...errors]).toEqual([
      ['margin', 'Unknown field "turnover"'],
      ['revenue', 'Column "revenue" already exists.'],
      ['custom', 'Unknown function "constructor"'],
    ]);
    expect(columns.map((column) => column.key)).toEqual(['margin', 'custom']);
  });
});
