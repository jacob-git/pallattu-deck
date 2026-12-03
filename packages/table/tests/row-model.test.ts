import { describe, expect, it } from 'vitest';
import {
  buildDisplayRows,
  clampColumnWidth,
  computePinnedOffsets,
  getTableRowKey,
  matchesColumnFilter,
  processTableRows,
} from '../src/row-model.js';
import type { TableColumn, TableColumnFilter } from '../src/types.js';

describe('@pallattu/table row model & T1 filters/pinning', () => {
  it('evaluates text, number, date, set, and composable and/or filters', () => {
    expect(matchesColumnFilter('North America', { type: 'text', operator: 'startsWith', value: 'north' })).toBe(true);
    expect(matchesColumnFilter('North America', { type: 'text', operator: 'endsWith', value: 'south' })).toBe(false);

    expect(matchesColumnFilter(42000, { type: 'number', operator: 'between', value: [20000, 50000] })).toBe(true);
    expect(matchesColumnFilter(15000, { type: 'number', operator: 'gte', value: 20000 })).toBe(false);

    expect(matchesColumnFilter('2026-03-15', { type: 'date', operator: 'between', value: ['2026-03-01', '2026-03-31'] })).toBe(true);
    expect(matchesColumnFilter('2026-02-15', { type: 'date', operator: 'after', value: '2026-03-01' })).toBe(false);

    expect(matchesColumnFilter('Platform', { type: 'set', values: ['Platform', 'Analytics'] })).toBe(true);
    expect(matchesColumnFilter('Services', { type: 'set', values: ['Platform', 'Analytics'] })).toBe(false);

    const composed: TableColumnFilter = {
      type: 'and',
      conditions: [
        { type: 'number', operator: 'gte', value: 10 },
        {
          type: 'or',
          conditions: [
            { type: 'number', operator: 'lte', value: 20 },
            { type: 'number', operator: 'eq', value: 50 },
          ],
        },
      ],
    };
    expect(matchesColumnFilter(15, composed)).toBe(true);
    expect(matchesColumnFilter(50, composed)).toBe(true);
    expect(matchesColumnFilter(30, composed)).toBe(false);
  });

  it('computes left and right pinned offsets and clamps column widths to min/max policies', () => {
    const cols: TableColumn[] = [
      { key: 'id', width: 100, minWidth: 80, maxWidth: 160, pinned: 'left' },
      { key: 'region', width: 120 },
      { key: 'revenue', width: 130, pinned: 'right' },
      { key: 'status', width: 90, pinned: 'right' },
    ];
    const pinned = new Map<string, 'left' | 'right'>([
      ['id', 'left'],
      ['revenue', 'right'],
      ['status', 'right'],
    ]);

    const { leftOffsets, rightOffsets } = computePinnedOffsets(
      cols,
      pinned,
      36,
      (col) => col.width ?? 140
    );
    expect(leftOffsets.get('id')).toBe(36);
    expect(rightOffsets.get('status')).toBe(0);
    expect(rightOffsets.get('revenue')).toBe(90);

    expect(clampColumnWidth(cols[0]!, 40)).toBe(80);
    expect(clampColumnWidth(cols[0]!, 300)).toBe(160);
    expect(clampColumnWidth(cols[1]!, 40)).toBe(60);
  });

  it('supports string and function rowKey resolvers and applies typed filters in processTableRows', () => {
    const rows = [
      { code: 'A1', region: 'North', revenue: 50000 },
      { code: 'B2', region: 'South', revenue: 15000 },
      { code: 'C3', region: 'West', revenue: 32000 },
    ];
    expect(getTableRowKey({ rows, rowKey: 'code' }, rows[1]!, 1)).toBe('B2');
    expect(getTableRowKey({ rows, rowKey: (r) => `k-${String(r.code)}` }, rows[2]!, 2)).toBe('k-C3');

    const filters = new Map<string, TableColumnFilter>([
      ['revenue', { type: 'number', operator: 'gte', value: 20000 }],
      ['region', { type: 'set', values: ['North', 'West'] }],
    ]);
    const { processedRows } = processTableRows(
      rows,
      [{ key: 'code' }, { key: 'region' }, { key: 'revenue' }],
      '',
      filters,
      [{ key: 'revenue', direction: 'asc' }]
    );
    expect(processedRows.map((r) => r.code)).toEqual(['C3', 'A1']);
  });

  it('preserves original source dataIndex for rows without IDs after sorting and grouping (issue #1)', () => {
    const rows = [
      { name: 'A', group: 'G1', value: 20 },
      { name: 'B', group: 'G2', value: 10 },
      { name: 'C', group: 'G1', value: 5 },
    ];
    const sourceIndexMap = new Map(rows.map((r, idx) => [r, idx]));
    const { processedRows } = processTableRows(
      rows,
      [{ key: 'name' }, { key: 'group' }, { key: 'value' }],
      '',
      new Map(),
      [{ key: 'value', direction: 'asc' }]
    );
    const displaySorted = buildDisplayRows(
      processedRows,
      [{ key: 'name' }, { key: 'value' }],
      undefined,
      new Set(),
      sourceIndexMap
    );
    expect(
      displaySorted.map((d) =>
        d.kind === 'data' ? [d.row.name, getTableRowKey({ rows }, d.row, d.dataIndex)] : null
      )
    ).toEqual([
      ['C', '__row_2'],
      ['B', '__row_1'],
      ['A', '__row_0'],
    ]);

    const displayGrouped = buildDisplayRows(
      processedRows,
      [{ key: 'name' }, { key: 'group' }, { key: 'value' }],
      'group',
      new Set(),
      sourceIndexMap
    );
    const groupedDataKeys = displayGrouped
      .filter((d) => d.kind === 'data')
      .map((d) => [d.row.name, getTableRowKey({ rows }, d.row, d.dataIndex)]);
    expect(groupedDataKeys).toEqual([
      ['C', '__row_2'],
      ['A', '__row_0'],
      ['B', '__row_1'],
    ]);
  });
});
