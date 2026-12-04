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
});
