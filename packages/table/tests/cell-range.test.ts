import { describe, expect, it } from 'vitest';
import {
  buildFillDownChanges,
  buildFillRightChanges,
  buildSelectionTsv,
  resolveSelectedCellRange,
} from '../src/cell-range.js';
import type { DisplayRow } from '../src/row-model.js';
import type { TableColumn, TableOptions, TableRow } from '../src/types.js';

const columns: TableColumn[] = [
  { key: 'region', label: 'Region' },
  { key: 'q1', label: 'Q1', editable: true },
  { key: 'q2', label: 'Q2', editable: true },
];

const rows: TableRow[] = [
  { id: 'R1', region: 'North', q1: 10, q2: 20 },
  { id: 'R2', region: 'South', q1: 30, q2: 40 },
];

const options: TableOptions = {
  rows,
  columns,
  rowKey: 'id',
};

const displayRows: DisplayRow[] = rows.map((row, dataIndex) => ({
  kind: 'data',
  row,
  dataIndex,
}));

function findDataRowByKey(key: string): { row: TableRow; index: number } | null {
  const index = rows.findIndex((r) => r.id === key);
  return index >= 0 ? { row: rows[index]!, index } : null;
}

describe('table cell-range helpers', () => {
  it('deduplicates overlapping ranges in display-row then visible-column order', () => {
    const coords = resolveSelectedCellRange(
      [
        {
          start: { rowKey: 'R1', columnKey: 'q1' },
          end: { rowKey: 'R2', columnKey: 'q2' },
        },
        {
          start: { rowKey: 'R1', columnKey: 'q1' },
          end: { rowKey: 'R1', columnKey: 'q2' },
        },
      ],
      null,
      null,
      columns,
      displayRows,
      options
    );
    expect(coords).toEqual([
      { rowKey: 'R1', columnKey: 'q1' },
      { rowKey: 'R1', columnKey: 'q2' },
      { rowKey: 'R2', columnKey: 'q1' },
      { rowKey: 'R2', columnKey: 'q2' },
    ]);
    expect(buildSelectionTsv(coords, columns, findDataRowByKey)).toBe('10\t20\n30\t40');
  });

  it('computes fillDown and fillRight changes respecting editable columns', () => {
    const down = buildFillDownChanges(
      [
        { rowKey: 'R1', columnKey: 'q1' },
        { rowKey: 'R2', columnKey: 'q1' },
      ],
      columns,
      options,
      findDataRowByKey
    );
    expect(down).toHaveLength(1);
    expect(down[0]).toMatchObject({ rowKey: 'R2', columnKey: 'q1', previousValue: 30, nextValue: 10 });

    const right = buildFillRightChanges(
      [
        { rowKey: 'R1', columnKey: 'q1' },
        { rowKey: 'R1', columnKey: 'q2' },
      ],
      columns,
      options,
      findDataRowByKey
    );
    expect(right).toHaveLength(1);
    expect(right[0]).toMatchObject({ rowKey: 'R1', columnKey: 'q2', previousValue: 20, nextValue: 10 });
  });
});
