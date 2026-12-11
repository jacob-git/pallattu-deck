import { describe, expect, it } from 'vitest';
import { resolveTableMessages } from '../src/messages.js';
import type { DisplayRow } from '../src/row-model.js';
import {
  computeTableFindMatches,
  formatTableFindAnnouncement,
} from '../src/table-find.js';
import {
  computeColumnScrollLeft,
  findAdjacentEditableTableCell,
} from '../src/table-viewport-wiring.js';
import type { TableColumn, TableOptions } from '../src/types.js';

describe('@pallattu/table extracted helpers', () => {
  const columns: TableColumn[] = [
    { key: 'id', label: 'ID', width: 80, editable: false },
    { key: 'region', label: 'Region', width: 140, editable: true },
    { key: 'revenue', label: 'Revenue', width: 160, valueFormat: 'currency', editable: true },
  ];

  const rows = [
    { id: 'R1', region: 'North America', revenue: 1200 },
    { id: 'R2', region: 'Europe', revenue: 450 },
    { id: 'R3', region: 'North Asia', revenue: 1250 },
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

  it('computes formatted cell matches across visible columns and formats announcements', () => {
    const matches = computeTableFindMatches('north', displayRows, columns, options);
    expect(matches).toEqual([
      { rowKey: 'R1', columnKey: 'region', displayIndex: 0 },
      { rowKey: 'R3', columnKey: 'region', displayIndex: 2 },
    ]);

    const currencyMatches = computeTableFindMatches('$1,2', displayRows, columns, options);
    expect(currencyMatches).toEqual([
      { rowKey: 'R1', columnKey: 'revenue', displayIndex: 0 },
      { rowKey: 'R3', columnKey: 'revenue', displayIndex: 2 },
    ]);

    const messages = resolveTableMessages();
    expect(formatTableFindAnnouncement('', 0, -1, messages, (n) => String(n))).toBe('');
    expect(formatTableFindAnnouncement('xyz', 0, -1, messages, (n) => String(n))).toBe('No matches');
    expect(formatTableFindAnnouncement('north', 2, 0, messages, (n) => String(n))).toBe('1 of 2');
  });

  it('finds adjacent editable cells across columns and rows', () => {
    const nextCol = findAdjacentEditableTableCell(
      'R1',
      'region',
      'nextCol',
      displayRows,
      columns,
      options,
      (row) => String(row.id)
    );
    expect(nextCol).toEqual({ rowKey: 'R1', columnKey: 'revenue' });

    const wrapNextRow = findAdjacentEditableTableCell(
      'R1',
      'revenue',
      'nextCol',
      displayRows,
      columns,
      options,
      (row) => String(row.id)
    );
    expect(wrapNextRow).toEqual({ rowKey: 'R2', columnKey: 'region' });

    const prevColSkipsReadOnly = findAdjacentEditableTableCell(
      'R2',
      'region',
      'prevCol',
      displayRows,
      columns,
      options,
      (row) => String(row.id)
    );
    expect(prevColSkipsReadOnly).toEqual({ rowKey: 'R1', columnKey: 'revenue' });

    const nextRow = findAdjacentEditableTableCell(
      'R1',
      'region',
      'nextRow',
      displayRows,
      columns,
      options,
      (row) => String(row.id)
    );
    expect(nextRow).toEqual({ rowKey: 'R2', columnKey: 'region' });
  });

  it('computes scroll offset for offscreen unpinned columns and skips pinned columns', () => {
    const pinned = new Map<string, 'left' | 'right'>([['id', 'left']]);

    expect(
      computeColumnScrollLeft('id', columns, pinned, 36, 0, 260, 'ltr', (c) => c.width ?? 120)
    ).toBeNull();

    // Available scrollable width = 260 - (36 + 80) = 144.
    // Revenue starts at 140, width 160 -> right edge 300 > 144; since columnWidth > available, aligns start 140.
    expect(
      computeColumnScrollLeft('revenue', columns, pinned, 36, 0, 260, 'ltr', (c) => c.width ?? 120)
    ).toBe(140);

    // Narrow region column fits inside available (144) when starting from scrollLeft 0 -> already visible.
    expect(
      computeColumnScrollLeft('region', columns, pinned, 36, 0, 260, 'ltr', (c) => c.width ?? 120)
    ).toBeNull();
  });
});
