import { describe, expect, it } from 'vitest';
import { DataEngine } from '@pallattu/data';
import type { TableRemoteRowSource } from '@pallattu/table';
import {
  connectStreamToSink,
  createHttpAsyncQueryAdapter,
  createHttpRemoteRowSource,
  type FetchLike,
} from '../src/index.js';

describe('Pallattu adapters & SSR safety', () => {
  it('runs cleanly in Node without DOM globals', () => {
    expect(typeof window).toBe('undefined');
    expect(typeof document).toBe('undefined');
  });

  it('createHttpRemoteRowSource satisfies TableRemoteRowSource and strips AbortSignal from JSON body', async () => {
    let seenBody = '';
    let seenSignal: AbortSignal | null | undefined;

    const mockFetch: FetchLike = async (_input, init) => {
      seenBody = String(init?.body ?? '');
      seenSignal = init?.signal;
      return new Response(
        JSON.stringify({
          rows: [{ id: 'R1', revenue: 100 }],
          totalRows: 1,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };

    const remoteSource: TableRemoteRowSource = createHttpRemoteRowSource({
      url: '/api/orders/rows',
      fetch: mockFetch,
      blockSize: 50,
      maxCachedBlocks: 10,
    });

    const controller = new AbortController();
    const res = await remoteSource.getRows({
      startRow: 0,
      endRow: 50,
      sorts: [{ key: 'revenue', dir: 'desc' }],
      searchQuery: 'north',
      columnFilters: {},
      signal: controller.signal,
    });

    expect(res).toEqual({ rows: [{ id: 'R1', revenue: 100 }], totalRows: 1 });
    expect(remoteSource.blockSize).toBe(50);
    expect(remoteSource.maxCachedBlocks).toBe(10);
    expect(seenSignal).toBe(controller.signal);
    const parsedBody = JSON.parse(seenBody) as Record<string, unknown>;
    expect(parsedBody).not.toHaveProperty('signal');
    expect(parsedBody['searchQuery']).toBe('north');
  });

  it('createHttpAsyncQueryAdapter integrates with DataEngine.registerAsyncSource', async () => {
    let seenBody = '';
    let seenSignal: AbortSignal | null | undefined;

    const mockFetch: FetchLike = async (_input, init) => {
      seenBody = String(init?.body ?? '');
      seenSignal = init?.signal;
      return new Response(
        JSON.stringify({
          rows: [{ region: 'NA', total: 500 }],
          totalRows: 1,
          schema: [
            { name: 'region', label: 'Region', type: 'string', role: 'dimension' },
            { name: 'total', label: 'Total', type: 'number', role: 'measure' },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };

    const adapter = createHttpAsyncQueryAdapter({
      url: '/api/analytics/query',
      fetch: mockFetch,
    });

    const engine = new DataEngine();
    engine.registerAsyncSource('remote-sales', adapter);

    const controller = new AbortController();
    const result = await engine.queryAsync(
      {
        datasetId: 'remote-sales',
        groupBy: ['region'],
        aggregations: [{ field: 'total', op: 'sum', as: 'total' }],
      },
      [{ field: 'year', op: 'eq', value: 2026 }],
      { signal: controller.signal }
    );

    expect(result.rows).toEqual([{ region: 'NA', total: 500 }]);
    expect(seenSignal).toBe(controller.signal);
    const bodyObj = JSON.parse(seenBody) as { spec: { datasetId: string }; globalFilters: unknown[] };
    expect(bodyObj.spec.datasetId).toBe('remote-sales');
    expect(bodyObj.globalFilters).toHaveLength(1);
  });

  it('connectStreamToSink batches items and tears down cleanly on stop()', async () => {
    const batches: number[][] = [];
    let completed = false;

    async function* numberStream(): AsyncGenerator<number> {
      yield 1;
      yield 2;
      yield 3;
      yield 4;
      yield 5;
    }

    const sub = connectStreamToSink(numberStream(), {
      maxBatchSize: 2,
      batchWindowMs: 10,
      onBatch: (items) => batches.push(items),
      onComplete: () => {
        completed = true;
      },
    });

    await sub.done;
    expect(completed).toBe(true);
    expect(sub.isActive()).toBe(false);
    expect(batches).toEqual([[1, 2], [3, 4], [5]]);

    // Now verify stop() aborts an infinite stream and prevents further deliveries
    const deliveredAfterStop: number[] = [];
    let stoppedSignalAborted = false;

    const sub2 = connectStreamToSink(
      async function* (signal) {
        let i = 0;
        while (!signal.aborted) {
          yield ++i;
          await new Promise((r) => setTimeout(r, 15));
        }
        stoppedSignalAborted = true;
      },
      {
        onItem: (v) => deliveredAfterStop.push(v),
      }
    );

    await new Promise((r) => setTimeout(r, 20));
    sub2.stop();
    await sub2.done;
    const countAtStop = deliveredAfterStop.length;
    await new Promise((r) => setTimeout(r, 25));

    expect(sub2.isActive()).toBe(false);
    expect(stoppedSignalAborted).toBe(true);
    expect(deliveredAfterStop.length).toBe(countAtStop);
  });
});
