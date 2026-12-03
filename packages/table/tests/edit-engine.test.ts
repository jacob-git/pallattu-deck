import { describe, expect, it } from 'vitest';
import {
  EditHistoryStack,
  applyChangesToRows,
  computeSelectionSummary,
  parseTsvClipboard,
  parseValueForEditor,
  serializeGridToTsv,
} from '../src/edit-engine.js';

describe('@pallattu/table T2 edit engine, history, and clipboard', () => {
  it('parses and validates values for number, boolean, date, and select editors', () => {
    expect(parseValueForEditor('$1,250.50', 'number')).toEqual({ ok: true, value: 1250.5 });
    expect(parseValueForEditor('not-a-num', 'number').ok).toBe(false);

    expect(parseValueForEditor('yes', 'boolean')).toEqual({ ok: true, value: true });
    expect(parseValueForEditor('0', 'boolean')).toEqual({ ok: true, value: false });
    expect(parseValueForEditor('maybe', 'boolean').ok).toBe(false);

    expect(parseValueForEditor('2026-04-15', 'date')).toEqual({ ok: true, value: '2026-04-15' });
    expect(parseValueForEditor('not-a-date', 'date').ok).toBe(false);

    expect(parseValueForEditor('North', 'select', ['North', 'South'])).toEqual({
      ok: true,
      value: 'North',
    });
    expect(parseValueForEditor('Invalid', 'select', ['North', 'South']).ok).toBe(false);
  });

  it('applies changes immutably by default (copy-on-write) without mutating untouched or offscreen rows', () => {
    const r1 = { id: 'R1', revenue: 100 };
    const r2 = { id: 'R2', revenue: 200 };
    const original = [r1, r2];

    const updated = applyChangesToRows(
      original,
      { rows: original },
      [{ rowKey: 'R1', columnKey: 'revenue', previousValue: 100, nextValue: 999, row: r1 }],
      false
    );

    expect(updated[0]!.revenue).toBe(999);
    expect(r1.revenue).toBe(100); // Original object preserved
    expect(updated[1]).toBe(r2); // Untouched/offscreen row reference preserved
  });

  it('tracks undo/redo edit batches independently and inverts changes cleanly', () => {
    const history = new EditHistoryStack();
    const batch = [
      { rowKey: 'R1', columnKey: 'units', previousValue: 5, nextValue: 12, row: { id: 'R1' } },
    ];
    history.push(batch);
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(false);

    const undone = history.undo();
    expect(undone?.[0]?.nextValue).toBe(5);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(true);

    const redone = history.redo();
    expect(redone?.[0]?.nextValue).toBe(12);
  });

  it('serializes/parses TSV clipboard grids and computes numeric selection summaries', () => {
    const tsv = serializeGridToTsv([
      ['North', 100],
      ['South', 250],
    ]);
    expect(tsv).toBe('North\t100\nSouth\t250');
    expect(parseTsvClipboard(`${tsv}\n`)).toEqual([
      ['North', '100'],
      ['South', '250'],
    ]);

    expect(computeSelectionSummary(['North', 100, 'South', 250])).toEqual({
      cellCount: 4,
      numericCount: 2,
      sum: 350,
      avg: 175,
      min: 100,
      max: 250,
    });
  });
});
