import { describe, expect, it } from 'vitest';
import { RemoteRowModel, type TableRemoteBlockRequest } from '../src/index.js';

describe('RemoteRowModel grouping, aggregates, caching, and cancellation', () => {
  it('forwards groupKeys, groupPath, measures, and pivot metadata, caches children, and retains grand totals over unloaded rows', async () => {
    const requests: TableRemoteBlockRequest[] = [];
    let updates = 0;

    const model = new RemoteRowModel(
      {
        blockSize: 25,
        async getRows(req) {
          requests.push(req);
          if (req.groupPath && req.groupPath.length === 1) {
            const region = req.groupPath[0]!;
            return {
              totalRows: 2,
              rows: [
                { id: `${region}-1`, region, amount: 1200 },
                { id: `${region}-2`, region, amount: 1800 },
              ],
            };
          }
          return {
            totalRows: 10000,
            rows: [],
            groups: [
              { groupKey: 'North', label: 'North', path: ['North'], childCount: 5000, aggregates: { amount: 750000 } },
              { groupKey: 'South', label: 'South', path: ['South'], childCount: 5000, aggregates: { amount: 650000 } },
            ],
            aggregates: { amount: 1400000 },
          };
        },
      },
      () => {
        updates += 1;
      }
    );

    const params = {
      sorts: [],
      searchQuery: '',
      columnFilters: {},
      groupKeys: ['region'],
      measures: [{ field: 'amount', aggFunc: 'sum' as const }],
      pivot: { pivotMode: false },
    };

    model.invalidateAndReset(params);
    await new Promise((r) => setTimeout(r, 10));

    expect(model.isGrouped()).toBe(true);
    expect(model.getRootGroups()).toHaveLength(2);
    expect(model.getGrandAggregates()).toEqual({ amount: 1400000 });
    expect(requests[0]?.groupKeys).toEqual(['region']);
    expect(requests[0]?.groupPath).toEqual([]);
    expect(requests[0]?.measures).toEqual([{ field: 'amount', aggFunc: 'sum' }]);

    // Expand North -> fetches children once and caches them
    model.ensureGroupChildren(['North'], params);
    await new Promise((r) => setTimeout(r, 10));

    const children = model.getGroupChildren(['North']);
    expect(children?.loading).toBe(false);
    expect(children?.rows).toHaveLength(2);
    expect(requests[1]?.groupPath).toEqual(['North']);

    // Second ensure hits cache without another request
    model.ensureGroupChildren(['North'], params);
    expect(requests).toHaveLength(2);
    expect(updates).toBeGreaterThanOrEqual(2);
    model.destroy();
  });

  it('aborts in-flight group child requests on invalidateAndReset', async () => {
    let aborted = false;
    const model = new RemoteRowModel(
      {
        async getRows(req) {
          if (req.groupPath && req.groupPath.length === 1) {
            return new Promise((_resolve, reject) => {
              req.signal?.addEventListener('abort', () => {
                aborted = true;
                reject(new Error('Aborted'));
              });
            });
          }
          return { totalRows: 0, rows: [], groups: [] };
        },
      },
      () => {}
    );

    const params = { sorts: [], searchQuery: '', columnFilters: {}, groupKeys: ['region'] };
    model.ensureGroupChildren(['North'], params);
    model.invalidateAndReset(params);
    await new Promise((r) => setTimeout(r, 10));

    expect(aborted).toBe(true);
    model.destroy();
  });

  it('loads multiple child blocks when paging through a 25-child remote group with blockSize 10 (issue #7)', async () => {
    const childRequests: Array<{ path: string[]; startRow: number; endRow: number }> = [];
    const allNorth = Array.from({ length: 25 }, (_, i) => ({
      id: `N-${i + 1}`,
      region: 'North',
      amount: (i + 1) * 100,
    }));

    const model = new RemoteRowModel(
      {
        blockSize: 10,
        async getRows(req) {
          if (req.groupPath && req.groupPath.length === 1) {
            childRequests.push({
              path: req.groupPath,
              startRow: req.startRow,
              endRow: req.endRow,
            });
            return {
              totalRows: allNorth.length,
              rows: allNorth.slice(req.startRow, req.endRow),
            };
          }
          return {
            totalRows: 25,
            rows: [],
            groups: [
              { groupKey: 'North', label: 'North', path: ['North'], childCount: 25, aggregates: { amount: 32500 } },
            ],
            aggregates: { amount: 32500 },
          };
        },
      },
      () => {}
    );

    const params = { sorts: [], searchQuery: '', columnFilters: {}, groupKeys: ['region'] };
    model.invalidateAndReset(params);
    await new Promise((r) => setTimeout(r, 10));

    // Request blocks covering rows 0..9, 10..19, and 20..24
    model.ensureGroupChildren(['North'], params, 0, 9);
    model.ensureGroupChildren(['North'], params, 10, 19);
    model.ensureGroupChildren(['North'], params, 20, 24);
    await new Promise((r) => setTimeout(r, 15));

    expect(childRequests).toEqual([
      { path: ['North'], startRow: 0, endRow: 10 },
      { path: ['North'], startRow: 10, endRow: 20 },
      { path: ['North'], startRow: 20, endRow: 30 },
    ]);
    expect(model.getGroupChildRowAt(['North'], 0)?.id).toBe('N-1');
    expect(model.getGroupChildRowAt(['North'], 24)?.id).toBe('N-25');
    const loaded = model.getGroupChildren(['North']);
    expect(loaded?.rows.map((r) => r.id)).toEqual(allNorth.map((r) => r.id));
    model.destroy();
  });

  it('reissues failed group child requests on retryFailed while preserving loaded sibling groups (issue #10)', async () => {
    const requestedPaths: string[] = [];
    let failSouthOnce = true;

    const model = new RemoteRowModel(
      {
        blockSize: 10,
        async getRows(req) {
          if (req.groupPath && req.groupPath.length === 1) {
            const region = req.groupPath[0]!;
            requestedPaths.push(region);
            if (region === 'South' && failSouthOnce) {
              failSouthOnce = false;
              throw new Error('South shard unavailable');
            }
            return {
              totalRows: 1,
              rows: [{ id: `${region}-1`, region, amount: 500 }],
            };
          }
          return {
            totalRows: 2,
            rows: [],
            groups: [
              { groupKey: 'North', label: 'North', path: ['North'], childCount: 1 },
              { groupKey: 'South', label: 'South', path: ['South'], childCount: 1 },
            ],
          };
        },
      },
      () => {}
    );

    const params = { sorts: [], searchQuery: '', columnFilters: {}, groupKeys: ['region'] };
    model.invalidateAndReset(params);
    await new Promise((r) => setTimeout(r, 10));

    // North succeeds, South fails
    model.ensureGroupChildren(['North'], params, 0, 9);
    model.ensureGroupChildren(['South'], params, 0, 9);
    await new Promise((r) => setTimeout(r, 15));

    expect(model.getGroupChildRowAt(['North'], 0)?.id).toBe('North-1');
    expect(model.getLastError()).toBe('South shard unavailable');
    expect(model.getGroupChildRowAt(['South'], 0)).toBeNull();

    // Retry reissues South only; North stays cached
    model.retryFailed(params);
    await new Promise((r) => setTimeout(r, 15));

    expect(model.getLastError()).toBeNull();
    expect(model.getGroupChildRowAt(['South'], 0)?.id).toBe('South-1');
    expect(model.getGroupChildRowAt(['North'], 0)?.id).toBe('North-1');
    expect(requestedPaths).toEqual(['North', 'South', 'South']);
    model.destroy();
  });

  it('orders getLoadedRowEntries by tree display order even when later groups load first', async () => {
    const model = new RemoteRowModel(
      {
        blockSize: 10,
        async getRows(req) {
          if (req.groupPath && req.groupPath.length === 1) {
            const g = req.groupPath[0]!;
            return {
              totalRows: 2,
              rows: [
                { id: `${g}1`, group: g },
                { id: `${g}2`, group: g },
              ],
            };
          }
          return {
            totalRows: 4,
            rows: [],
            groups: [
              { groupKey: 'A', label: 'Group A', path: ['A'], childCount: 2 },
              { groupKey: 'B', label: 'Group B', path: ['B'], childCount: 2 },
            ],
          };
        },
      },
      () => {}
    );

    const params = { sorts: [], searchQuery: '', columnFilters: {}, groupKeys: ['group'] };
    model.invalidateAndReset(params);
    await new Promise((r) => setTimeout(r, 10));

    // Load group B before group A
    model.ensureGroupChildren(['B'], params, 0, 9);
    await new Promise((r) => setTimeout(r, 10));
    model.ensureGroupChildren(['A'], params, 0, 9);
    await new Promise((r) => setTimeout(r, 10));

    expect(model.getLoadedRowEntries().map((e) => [e.row.id, e.index])).toEqual([
      ['A1', 0],
      ['A2', 1],
      ['B1', 2],
      ['B2', 3],
    ]);
    model.destroy();
  });
});
