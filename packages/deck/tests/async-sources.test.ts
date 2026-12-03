import { describe, expect, it, vi } from 'vitest';
import { createDefaultConfig } from '../src/core/config.js';
import { PallattuDeck } from '../src/core/deck.js';
import type {
  DatasetRow,
  QueryResult,
  WidgetConfig,
  WidgetContext,
} from '../src/core/types.js';
import { AsyncWidgetLoader, type WidgetDataState } from '../src/widgets/async-loader.js';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeWidget(datasetId = 'remote'): WidgetConfig {
  return {
    id: 'w-async',
    type: 'chart',
    title: 'Remote Chart',
    position: { x: 0, y: 0, w: 6, h: 4 },
    query: { datasetId },
  };
}

function makeContext(deck: PallattuDeck, widget: WidgetConfig): WidgetContext {
  return {
    container: null as unknown as HTMLElement,
    widget,
    mode: 'view',
    filters: deck.exportConfig().filters,
    getFilters: () => deck.exportConfig().filters,
    getDataset: (id) => deck.getDataset(id),
    isAsyncDataset: (id) => deck.isAsyncDataset(id),
    query: (spec) => deck.query(spec, widget.id),
    queryAsync: (spec, signal) => deck.queryAsync(spec, widget.id, signal),
    emitFilter: () => {},
    updateOptions: () => {},
  };
}

async function flushMicrotasks(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('Async data sources in @pallattu/deck', () => {
  it('ignores stale out-of-order responses and aborts superseded requests on rapid filter changes', async () => {
    const req1 = deferred<QueryResult>();
    const req2 = deferred<QueryResult>();
    const signals: Array<AbortSignal | undefined> = [];
    let call = 0;

    const deck = new PallattuDeck({
      config: createDefaultConfig({ id: 'async-race', widgets: [makeWidget()] }),
      asyncSources: [
        {
          id: 'remote',
          name: 'Remote Sales',
          query: (_spec, _filters, ctx) => {
            signals.push(ctx?.signal);
            call += 1;
            return call === 1 ? req1.promise : req2.promise;
          },
        },
      ],
    });

    const widget = deck.exportConfig().widgets[0]!;
    const receivedRows: DatasetRow[][] = [];
    const states: WidgetDataState[] = [];
    const loader = new AsyncWidgetLoader(
      makeContext(deck, widget),
      (_w, rows) => receivedRows.push(rows),
      (state) => states.push(state)
    );

    // First query starts
    loader.load(widget);
    expect(signals[0]?.aborted).toBe(false);

    // Rapid filter change triggers second query before first finishes
    deck.setFilters([{ field: 'region', operator: 'eq', value: 'North' }]);
    loader.load(widget);
    expect(signals[0]?.aborted).toBe(true);
    expect(signals[1]?.aborted).toBe(false);

    // Second request resolves first
    req2.resolve({ rows: [{ region: 'North', revenue: 99 }], totalRows: 1, schema: [] });
    await flushMicrotasks();

    // First (stale) request resolves later and must be ignored
    req1.resolve({ rows: [{ region: 'Stale', revenue: 1 }], totalRows: 1, schema: [] });
    await flushMicrotasks();

    expect(receivedRows).toEqual([[{ region: 'North', revenue: 99 }]]);
    expect(states[states.length - 1]).toEqual({
      status: 'ready',
      rows: [{ region: 'North', revenue: 99 }],
    });
  });

  it('handles rejected requests and recovers cleanly on retry()', async () => {
    let attempt = 0;
    const deck = new PallattuDeck({
      config: createDefaultConfig({ id: 'async-retry', widgets: [makeWidget()] }),
      asyncSources: [
        {
          id: 'remote',
          query: async () => {
            attempt += 1;
            if (attempt === 1) {
              throw new Error('Network timeout');
            }
            return {
              rows: [{ region: 'East', revenue: 500 }],
              totalRows: 1,
              schema: [{ name: 'region', type: 'string' }, { name: 'revenue', type: 'number' }],
            };
          },
        },
      ],
    });

    const widget = deck.exportConfig().widgets[0]!;
    const receivedRows: DatasetRow[][] = [];
    const states: WidgetDataState[] = [];
    const loader = new AsyncWidgetLoader(
      makeContext(deck, widget),
      (_w, rows) => receivedRows.push(rows),
      (state) => states.push(state)
    );

    loader.load(widget);
    await flushMicrotasks();
    expect(states[states.length - 1]).toEqual({ status: 'error', message: 'Network timeout' });

    loader.retry();
    await flushMicrotasks();
    expect(receivedRows).toEqual([[{ region: 'East', revenue: 500 }]]);
    expect(states[states.length - 1]).toEqual({
      status: 'ready',
      rows: [{ region: 'East', revenue: 500 }],
    });

    // Remote schema discovery populated dataset metadata
    expect(deck.getDataset('remote')?.schema.map((f) => f.name)).toEqual(['region', 'revenue']);
  });

  it('transitions to empty state on zero rows and supports source replacement', async () => {
    const deck = new PallattuDeck({
      config: createDefaultConfig({ id: 'async-empty', widgets: [makeWidget()] }),
      asyncSources: [
        {
          id: 'remote',
          query: async () => ({ rows: [], totalRows: 0, schema: [] }),
        },
      ],
    });

    const widget = deck.exportConfig().widgets[0]!;
    const states: WidgetDataState[] = [];
    const loader = new AsyncWidgetLoader(
      makeContext(deck, widget),
      () => {},
      (state) => states.push(state)
    );

    loader.load(widget);
    await flushMicrotasks();
    expect(states[states.length - 1]).toEqual({ status: 'empty' });

    // Replace the async source with a new adapter returning data
    deck.registerAsyncSource({
      id: 'remote',
      query: async () => ({ rows: [{ id: 1 }], totalRows: 1, schema: [] }),
    });
    loader.load(widget);
    await flushMicrotasks();
    expect(states[states.length - 1]).toEqual({ status: 'ready', rows: [{ id: 1 }] });
  });

  it('aborts pending requests and ignores completions after destroy()', async () => {
    const pending = deferred<QueryResult>();
    let capturedSignal: AbortSignal | undefined;

    const deck = new PallattuDeck({
      config: createDefaultConfig({ id: 'async-destroy', widgets: [makeWidget()] }),
      asyncSources: [
        {
          id: 'remote',
          query: (_spec, _filters, ctx) => {
            capturedSignal = ctx?.signal;
            return pending.promise;
          },
        },
      ],
    });

    const widget = deck.exportConfig().widgets[0]!;
    const onRows = vi.fn();
    const states: WidgetDataState[] = [];
    const loader = new AsyncWidgetLoader(
      makeContext(deck, widget),
      onRows,
      (state) => states.push(state)
    );

    loader.load(widget);
    expect(capturedSignal?.aborted).toBe(false);

    loader.destroy();
    expect(capturedSignal?.aborted).toBe(true);

    pending.resolve({ rows: [{ id: 99 }], totalRows: 1, schema: [] });
    await flushMicrotasks();

    expect(onRows).not.toHaveBeenCalled();
    expect(states).toEqual([{ status: 'loading' }]);
  });

  it('preserves the synchronous in-memory dataset path without entering loading', () => {
    const deck = new PallattuDeck({
      config: createDefaultConfig({ id: 'sync-fast', widgets: [makeWidget('local')] }),
      datasets: [{ id: 'local', rows: [{ region: 'West', revenue: 123 }] }],
    });

    const widget = deck.exportConfig().widgets[0]!;
    const states: WidgetDataState[] = [];
    const loader = new AsyncWidgetLoader(
      makeContext(deck, widget),
      () => {},
      (state) => states.push(state)
    );

    const rows = loader.load(widget);
    expect(rows).toEqual([{ region: 'West', revenue: 123 }]);
    expect(states).toEqual([{ status: 'ready', rows: [{ region: 'West', revenue: 123 }] }]);
  });

  it('ignores late remote resolutions and rejections after switching to a local dataset or no query (issue #3)', async () => {
    const reqResolve = deferred<QueryResult>();
    const reqReject = deferred<QueryResult>();
    let call = 0;

    const deck = new PallattuDeck({
      config: createDefaultConfig({ id: 'async-to-local', widgets: [makeWidget('remote')] }),
      datasets: [{ id: 'local', rows: [{ region: 'Local', revenue: 42 }] }],
      asyncSources: [
        {
          id: 'remote',
          query: () => {
            call += 1;
            // Deliberately ignore AbortSignal to verify generation invalidation
            return call === 1 ? reqResolve.promise : reqReject.promise;
          },
        },
      ],
    });

    const remoteWidget = deck.exportConfig().widgets[0]!;
    const receivedRows: DatasetRow[][] = [];
    const states: WidgetDataState[] = [];
    const loader = new AsyncWidgetLoader(
      makeContext(deck, remoteWidget),
      (_w, rows) => receivedRows.push(rows),
      (state) => states.push(state)
    );

    // 1. Start async load, then switch to local dataset before remote resolves
    loader.load(remoteWidget);
    const localWidget: WidgetConfig = { ...remoteWidget, query: { datasetId: 'local' } };
    const localRows = loader.load(localWidget);
    expect(localRows).toEqual([{ region: 'Local', revenue: 42 }]);

    reqResolve.resolve({ rows: [{ region: 'StaleRemote', revenue: 999 }], totalRows: 1, schema: [] });
    await flushMicrotasks();

    expect(receivedRows).toEqual([]);
    expect(states[states.length - 1]).toEqual({
      status: 'ready',
      rows: [{ region: 'Local', revenue: 42 }],
    });

    // 2. Start another async load, then remove query (no-query transition), then reject old remote
    loader.load(remoteWidget);
    const noQueryWidget: WidgetConfig = { ...remoteWidget, query: undefined, datasetId: undefined };
    expect(loader.load(noQueryWidget)).toEqual([]);

    reqReject.reject(new Error('Late remote failure'));
    await flushMicrotasks();

    expect(receivedRows).toEqual([]);
    expect(states[states.length - 1]).toEqual({ status: 'ready', rows: [] });
  });
});
