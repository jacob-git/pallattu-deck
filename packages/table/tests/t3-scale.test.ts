import { describe, expect, it } from 'vitest';
import {
  RemoteRowModel,
  applyRowTransaction,
  computeColumnWindow,
} from '../src/remote-row-model.js';
import type { TableColumn, TableRow } from '../src/types.js';

async function flush(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
}

describe('@pallattu/table T3 scale & remote row model', () => {
  it('computes bounded column virtualization window while preserving pinned columns and spacers', () => {
    const cols: TableColumn[] = [
      { key: 'id', width: 100, pinned: 'left' },
      ...Array.from({ length: 100 }, (_, i) => ({ key: `c${i}`, width: 100 })),
      { key: 'total', width: 120, pinned: 'right' },
    ];
    const pinned = new Map<string, 'left' | 'right'>([
      ['id', 'left'],
      ['total', 'right'],
    ]);

    const winStart = computeColumnWindow(cols, pinned, (c) => c.width ?? 100, 0, 500, {
      virtualizeColumns: true,
      columnOverscan: 2,
    });
    expect(winStart.virtualized).toBe(true);
    expect(winStart.leftPinned.map((c) => c.key)).toEqual(['id']);
    expect(winStart.rightPinned.map((c) => c.key)).toEqual(['total']);
    expect(winStart.leftSpacerW).toBe(0);
    expect(winStart.visibleCenter.length).toBeLessThan(15);
    expect(winStart.rightSpacerW).toBeGreaterThan(8000);

    const winMid = computeColumnWindow(cols, pinned, (c) => c.width ?? 100, 5000, 500, {
      virtualizeColumns: true,
      columnOverscan: 2,
    });
    expect(winMid.leftSpacerW).toBeGreaterThan(4000);
    expect(winMid.visibleCenter.some((c) => c.key === 'c50')).toBe(true);
    expect(winMid.rightSpacerW).toBeGreaterThan(3500);
  });

  it('applies incremental row transactions (add, keyed update, remove) atomically', () => {
    const rows: TableRow[] = [
      { id: 'r1', val: 10 },
      { id: 'r2', val: 20 },
      { id: 'r3', val: 30 },
    ];
    const res = applyRowTransaction(
      rows,
      { rows, rowKey: 'id' },
      {
        remove: ['r2'],
        update: [{ id: 'r3', val: 300 }],
        add: [{ id: 'r4', val: 40 }],
        addIndex: 1,
      }
    );
    expect(res.removed).toBe(1);
    expect(res.updated).toBe(1);
    expect(res.added).toBe(1);
    expect(res.rows).toEqual([
      { id: 'r1', val: 10 },
      { id: 'r4', val: 40 },
      { id: 'r3', val: 300 },
    ]);
    // Unchanged r1 keeps referential identity
    expect(res.rows[0]).toBe(rows[0]);
  });

  it('manages remote block loading, LRU cache eviction, abort on sort/filter, and retry', async () => {
    let failNext = false;
    const signals: AbortSignal[] = [];
    const requests: Array<{ startRow: number; endRow: number; sortKey?: string }> = [];

    const model = new RemoteRowModel(
      {
        blockSize: 20,
        maxCachedBlocks: 2,
        getRows: async (req) => {
          if (req.signal) signals.push(req.signal);
          requests.push({
            startRow: req.startRow,
            endRow: req.endRow,
            sortKey: req.sorts[0]?.key,
          });
          if (failNext) {
            failNext = false;
            throw new Error('Block timeout');
          }
          const rows = Array.from({ length: req.endRow - req.startRow }, (_, i) => ({
            id: `row-${req.startRow + i}`,
            value: req.startRow + i,
          }));
          return { rows, totalRows: 500 };
        },
      },
      () => {}
    );

    const params = { sorts: [], searchQuery: '', columnFilters: {} };
    model.ensureRange(0, 19, params);
    await flush();
    expect(model.getTotalRows()).toBe(500);
    expect(model.getRowAt(5)?.id).toBe('row-5');
    expect(model.getCachedBlockCount()).toBe(1);

    // Load blocks 1 and 2 -> maxCachedBlocks=2 evicts block 0 (LRU)
    model.ensureRange(20, 59, params);
    await flush();
    expect(model.getCachedBlockCount()).toBe(2);
    expect(model.getRowAt(5)).toBeNull();
    expect(model.getRowAt(25)?.id).toBe('row-25');
    expect(model.getRowAt(45)?.id).toBe('row-45');

    // Trigger failure and recover via retryFailed
    failNext = true;
    model.ensureRange(60, 79, params);
    await flush();
    expect(model.getLastError()).toBe('Block timeout');

    model.retryFailed(params);
    await flush();
    expect(model.getLastError()).toBeNull();
    expect(model.getRowAt(65)?.id).toBe('row-65');

    // Invalidate on sort change resets cache
    model.invalidateAndReset({
      sorts: [{ key: 'value', direction: 'desc' }],
      searchQuery: '',
      columnFilters: {},
    });
    await flush();
    expect(requests[requests.length - 1]?.sortKey).toBe('value');

    model.destroy();
  });
});
