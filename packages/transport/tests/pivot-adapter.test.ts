import { describe, expect, it } from 'vitest';
import {
  buildPivotQueryPayload,
  createHttpAggregationAdapter,
  createHttpRemotePivotSource,
  createTransport,
  type FetchLike,
} from '../src/index.js';

describe('@pallattu/transport pivot and aggregation adapters', () => {
  it('buildPivotQueryPayload strips AbortSignal and injects default measures and pivot metadata', () => {
    const controller = new AbortController();
    const payload = buildPivotQueryPayload(
      {
        startRow: 0,
        endRow: 50,
        sorts: [{ key: 'revenue', direction: 'desc' }],
        searchQuery: '',
        columnFilters: {},
        groupKeys: ['region'],
        signal: controller.signal,
      },
      {
        defaultMeasures: [{ field: 'revenue', aggFunc: 'sum' }],
        defaultPivot: { pivotMode: true, pivotCols: ['quarter'], pivotValues: ['revenue'] },
      }
    );

    expect('signal' in payload).toBe(false);
    expect(payload.measures).toEqual([{ field: 'revenue', aggFunc: 'sum' }]);
    expect(payload.pivot).toEqual({ pivotMode: true, pivotCols: ['quarter'], pivotValues: ['revenue'] });
  });

  it('createHttpRemotePivotSource posts grouping, measures, and pivot requests cleanly', async () => {
    const calls: Array<{ url: string; method: string; body: string }> = [];
    const mockFetch: FetchLike = async (input, init) => {
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: typeof init?.body === 'string' ? init.body : '',
      });
      return new Response(
        JSON.stringify({
          rows: [{ region: 'North America', q1_revenue: 42000 }],
          totalRows: 1,
          groups: [{ groupKey: 'North America', label: 'North America', path: ['North America'], childCount: 14 }],
          aggregates: { q1_revenue: 42000 },
          pivot: { pivotMode: true, pivotCols: ['quarter'], pivotValues: ['q1_revenue'] },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };

    const source = createHttpRemotePivotSource({
      url: 'https://api.example.com/table/pivot',
      fetch: mockFetch,
      blockSize: 100,
      maxCachedBlocks: 8,
      defaultMeasures: [{ field: 'revenue', aggFunc: 'sum' }],
    });

    const result = await source.getRows({
      startRow: 0,
      endRow: 100,
      sorts: [],
      searchQuery: 'North',
      columnFilters: {},
      groupKeys: ['region'],
      groupPath: [],
    });

    expect(calls).toHaveLength(1);
    expect(calls[0]!.method).toBe('POST');
    expect(JSON.parse(calls[0]!.body).measures).toEqual([{ field: 'revenue', aggFunc: 'sum' }]);
    expect(result.totalRows).toBe(1);
    expect(result.groups).toHaveLength(1);
    expect(result.aggregates?.q1_revenue).toBe(42000);
    expect(source.blockSize).toBe(100);
  });

  it('createHttpAggregationAdapter integrates with createTransport caching and asAsyncQueryAdapter', async () => {
    let serverHits = 0;
    const mockFetch: FetchLike = async () => {
      serverHits += 1;
      return new Response(
        JSON.stringify({
          rows: [{ region: 'West', totalRevenue: 98000 }],
          totalRows: 1,
          aggregates: { totalRevenue: 98000 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };

    const transportFetch = createTransport({ fetch: mockFetch, cache: { ttlMs: 5000 } });
    const adapter = createHttpAggregationAdapter({
      url: 'https://api.example.com/query',
      fetch: transportFetch,
      method: 'GET',
    });

    const runQuery = adapter.asAsyncQueryAdapter();
    const res1 = await runQuery(
      { datasetId: 'orders', groupBy: ['region'], aggregations: [{ field: 'revenue', op: 'sum', as: 'totalRevenue' }] },
      [{ field: 'status', operator: 'eq', value: 'paid' }]
    );
    const res2 = await runQuery(
      { datasetId: 'orders', groupBy: ['region'], aggregations: [{ field: 'revenue', op: 'sum', as: 'totalRevenue' }] },
      [{ field: 'status', operator: 'eq', value: 'paid' }]
    );

    expect(res1.totalRows).toBe(1);
    expect(res2.rows[0]?.totalRevenue).toBe(98000);
    expect(serverHits).toBe(1);
  });
});
