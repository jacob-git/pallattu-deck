import { describe, expect, it } from 'vitest';
import { applyTableDiffDecisions, diffTable } from '../src/index.js';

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
});
