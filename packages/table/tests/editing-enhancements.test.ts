import { describe, expect, it } from 'vitest';
import {
  applyChangesToRows,
  parseValueForColumn,
  parseValueForEditor,
  type TableColumn,
  type TableRow,
} from '../src/index.js';
import { buildSelectionTsv } from '../src/cell-range.js';
import {
  buildRowEditChanges,
  createDefaultNewRow,
  createRowEditSession,
  updateRowEditField,
  validateRowEditSession,
} from '../src/row-editing.js';
import { defaultTableMessages } from '../src/messages.js';

describe('editing enhancements: valueParser, valueSetter, multiselect, row editing, TSV headers', () => {
  it('parses shorthand numeric inputs with valueParser and applies valueSetter on copy-on-write', () => {
    const col: TableColumn = {
      key: 'budget',
      valueGetter: (row) => (row.meta as { budget?: number } | undefined)?.budget ?? null,
      valueParser: (raw) => {
        const clean = raw.trim().toLowerCase();
        if (clean.endsWith('k')) return Number(clean.slice(0, -1)) * 1000;
        return Number(clean);
      },
      valueSetter: (row, nextValue) => ({
        ...row,
        meta: { ...(row.meta as Record<string, unknown> | undefined), budget: nextValue },
      }),
    };
    const row: TableRow = { id: 'R-1', meta: { budget: 1000 } };
    const parsed = parseValueForColumn('2.5k', col, row, 1000);
    expect(parsed).toEqual({ ok: true, value: 2500 });

    const nextRows = applyChangesToRows(
      [row],
      { rows: [row] },
      [{ rowKey: 'R-1', columnKey: 'budget', previousValue: 1000, nextValue: 2500, row }],
      false,
      new Map([[col.key, col]])
    );
    expect((nextRows[0]!.meta as { budget: number }).budget).toBe(2500);
    expect((row.meta as { budget: number }).budget).toBe(1000);
  });

  it('parses multiselect and autocomplete editor values', () => {
    expect(
      parseValueForEditor('alpha, beta', 'multiselect', ['alpha', 'beta', 'gamma'])
    ).toEqual({ ok: true, value: ['alpha', 'beta'] });
    expect(
      parseValueForEditor('unknown', 'multiselect', ['alpha', 'beta']).ok
    ).toBe(false);
    expect(
      parseValueForEditor('North', 'autocomplete', ['North', 'South'])
    ).toEqual({ ok: true, value: 'North' });
  });

  it('supports copy-with-headers in buildSelectionTsv', () => {
    const rows: TableRow[] = [
      { id: '1', name: 'Alice', score: 95 },
      { id: '2', name: 'Bob', score: 88 },
    ];
    const cols: TableColumn[] = [
      { key: 'name', label: 'Full Name' },
      { key: 'score', label: 'Score' },
    ];
    const tsv = buildSelectionTsv(
      [
        { rowKey: '1', columnKey: 'name' },
        { rowKey: '1', columnKey: 'score' },
        { rowKey: '2', columnKey: 'name' },
        { rowKey: '2', columnKey: 'score' },
      ],
      cols,
      (rk) => {
        const idx = rows.findIndex((r) => r.id === rk);
        return idx === -1 ? null : { row: rows[idx]!, index: idx };
      },
      true
    );
    expect(tsv).toBe('Full Name\tScore\nAlice\t95\nBob\t88');
  });

  it('validates and builds changes for full-row edit sessions and new rows', () => {
    const cols: TableColumn[] = [
      { key: 'id', editable: false },
      { key: 'owner', editable: true, validate: (v) => (!v ? 'Required' : null) },
      { key: 'units', editable: true, editor: 'number', validate: (v) => (Number(v) < 0 ? 'Must be >= 0' : null) },
    ];
    const row: TableRow = { id: 'R-1', owner: 'Alice', units: 10 };
    const session = createRowEditSession('R-1', row, 0, cols, { rows: [row] });
    updateRowEditField(session, cols[1]!, '', defaultTableMessages);
    updateRowEditField(session, cols[2]!, -5, defaultTableMessages);
    expect(validateRowEditSession(session, cols, { rows: [row] })).toBe(false);
    expect(session.errors.get('owner')).toBe('Required');
    expect(session.errors.get('units')).toBe('Must be >= 0');

    updateRowEditField(session, cols[1]!, 'Bob', defaultTableMessages);
    updateRowEditField(session, cols[2]!, 25, defaultTableMessages);
    expect(validateRowEditSession(session, cols, { rows: [row] })).toBe(true);
    expect(buildRowEditChanges(session, cols)).toEqual([
      { rowKey: 'R-1', columnKey: 'owner', previousValue: 'Alice', nextValue: 'Bob', row },
      { rowKey: 'R-1', columnKey: 'units', previousValue: 10, nextValue: 25, row },
    ]);

    const created = createDefaultNewRow(cols, [row], { rows: [row] });
    expect(created.id).toBe('NEW-2');
    expect(created.units).toBe(0);
  });
});
