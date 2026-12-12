import { describe, expect, it } from 'vitest';
import { DiffConfigError, applyTableDiffDecisions, diffTable } from '../src/index.js';

describe('@pallattu/diff keyed table diff', () => {
  it('detects added, removed, modified rows and per-cell deltas', () => {
    const oldRows = [
      { id: 'r1', sku: 'A-1', price: 100, qty: 2 },
      { id: 'r2', sku: 'B-2', price: 50, qty: 1 },
      { id: 'r3', sku: 'C-3', price: 75, qty: 4 },
    ];
    const newRows = [
      { id: 'r1', sku: 'A-1', price: 120, qty: 2 },
      { id: 'r3', sku: 'C-3', price: 75, qty: 4 },
      { id: 'r4', sku: 'D-4', price: 200, qty: 1 },
    ];

    const diff = diffTable(oldRows, newRows, { keyField: 'id' });
    expect(diff.summary).toEqual({
      added: 1,
      removed: 1,
      modified: 1,
      unchanged: 1,
      totalChanges: 3,
    });

    const modifiedRow = diff.rows.find((r) => r.key === '"r1"');
    expect(modifiedRow?.cells).toEqual([{ column: 'price', status: 'modified', oldValue: 100, newValue: 120 }]);

    const addedRow = diff.rows.find((r) => r.key === '"r4"')!;
    const removedRow = diff.rows.find((r) => r.key === '"r2"')!;

    // Accept modification to r1 and addition of r4; keep r2 (reject removal)
    const merged = applyTableDiffDecisions(oldRows, diff, {
      [modifiedRow!.id]: 'accepted',
      [addedRow.id]: 'accepted',
      [removedRow.id]: 'rejected',
    });
    expect(merged.map((r) => r.id)).toEqual(['r1', 'r2', 'r3', 'r4']);
    expect(merged.find((r) => r.id === 'r1')?.price).toBe(120);
  });

  it('rejects duplicate row keys and supports unique composite keys cleanly', () => {
    const dupOld = [
      { id: 'dup', tenant: 'us', price: 10 },
      { id: 'dup', tenant: 'eu', price: 20 },
    ];
    const dupNew = [
      { id: 'dup', tenant: 'us', price: 15 },
      { id: 'dup', tenant: 'eu', price: 20 },
    ];

    expect(() => diffTable(dupOld, dupNew, { keyField: 'id' })).toThrow(DiffConfigError);

    const compositeDiff = diffTable(dupOld, dupNew, { keyFields: ['tenant', 'id'] });
    expect(compositeDiff.summary.modified).toBe(1);
    expect(compositeDiff.rows).toHaveLength(1);
    const merged = applyTableDiffDecisions(dupOld, compositeDiff, {
      [compositeDiff.rows[0]!.id]: 'accepted',
    });
    expect(merged).toEqual([
      { id: 'dup', tenant: 'us', price: 15 },
      { id: 'dup', tenant: 'eu', price: 20 },
    ]);

    expect(() => applyTableDiffDecisions(dupOld, compositeDiff, {})).not.toThrow();
    expect(() =>
      applyTableDiffDecisions(
        dupOld,
        { ...compositeDiff, keyFields: ['id'] },
        { [compositeDiff.rows[0]!.id]: 'accepted' }
      )
    ).toThrow(DiffConfigError);
  });
});
