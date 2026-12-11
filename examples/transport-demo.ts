import {
  buildPivotQueryPayload,
  connectStreamToSink,
  createHttpAggregationAdapter,
  createHttpRemotePivotSource,
  createTransport,
  createTransportCache,
  fetchJson,
  isTransportError,
  streamNdjson,
  streamSse,
  type FetchLike,
  type StreamSubscription,
} from '@pallattu/transport';

let initialized = false;
let activeStreamSub: StreamSubscription | null = null;

interface SimPanelRefs {
  summaryEl: HTMLElement;
  appendLog: (msg: string) => void;
  clearLog: () => void;
}

function formatTime(): string {
  return new Date().toTimeString().slice(0, 8);
}

function mountSimPanel(
  mountId: string,
  summaryId: string,
  initialMessage: string,
  buttonsHtml: string
): SimPanelRefs | null {
  const host = document.getElementById(mountId);
  if (!host) return null;

  host.innerHTML = `
    <div class="transport-sim">
      <div class="transport-sim-toolbar">${buttonsHtml}</div>
      <div id="${summaryId}" class="transport-sim-summary" role="status" aria-live="polite">${initialMessage}</div>
      <pre class="transport-sim-log" aria-label="Transport execution log"></pre>
    </div>
  `;

  const summaryEl = document.getElementById(summaryId)!;
  const logEl = host.querySelector<HTMLPreElement>('.transport-sim-log')!;
  const lines: string[] = [];

  return {
    summaryEl,
    appendLog: (msg: string) => {
      lines.push(`[${formatTime()}] ${msg}`);
      if (lines.length > 25) lines.shift();
      logEl.textContent = lines.join('\n');
    },
    clearLog: () => {
      lines.length = 0;
      logEl.textContent = '';
    },
  };
}

function initCacheCard(): void {
  const panel = mountSimPanel(
    'standalone-transport-cache',
    'transport-cache-summary',
    'Exercise fresh TTL hits, stale-while-revalidate background refresh, Cache-Control, LRU eviction, and invalidation.',
    `
      <button id="btn-transport-cache" class="demo-btn demo-btn-primary" type="button">Run TTL Cache + SWR + Invalidate</button>
      <button id="btn-transport-cache-lru" class="demo-btn" type="button">Run Cache-Control &amp; LRU Eviction</button>
    `
  );
  if (!panel) return;

  document.getElementById('btn-transport-cache')?.addEventListener('click', async () => {
    panel.clearLog();
    let clock = 1000;
    let upstreamCalls = 0;
    let freshHits = 0;
    let swrHits = 0;

    const mockFetch: FetchLike = async (input) => {
      upstreamCalls += 1;
      panel.appendLog(`upstream #${upstreamCalls}: ${String(input)} -> v=${upstreamCalls}`);
      return new Response(JSON.stringify({ v: upstreamCalls }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const cache = createTransportCache({
      ttlMs: 1000,
      staleWhileRevalidateMs: 5000,
      maxEntries: 50,
      now: () => clock,
      onHit: (info) => {
        if (info.stale) swrHits += 1;
        else freshHits += 1;
        panel.appendLog(`cache hit (${info.stale ? 'stale -> background refresh' : 'fresh'}): ${info.url}`);
      },
      onMiss: (info) => panel.appendLog(`cache miss: ${info.url}`),
    });

    const client = createTransport({ cache, dedupe: true, fetch: mockFetch });
    const r1 = await fetchJson<{ v: number }>(client, '/orders');
    const r2 = await fetchJson<{ v: number }>(client, '/orders');
    clock += 2000;
    const r3 = await fetchJson<{ v: number }>(client, '/orders');
    await new Promise((r) => setTimeout(r, 20));
    const r4 = await fetchJson<{ v: number }>(client, '/orders');
    const removed = cache.invalidate('/orders');
    panel.appendLog(`cache.invalidate('/orders') removed ${removed} entry.`);
    const r5 = await fetchJson<{ v: number }>(client, '/orders');

    const summary = `Cache: ${freshHits + swrHits} hits (${freshHits} fresh, ${swrHits} SWR), ${removed} invalidated -> ${upstreamCalls} upstream calls (v=${r1.v},${r2.v},${r3.v},${r4.v},${r5.v})`;
    panel.summaryEl.textContent = summary;
    panel.appendLog(`Done: ${summary}`);
  });

  document.getElementById('btn-transport-cache-lru')?.addEventListener('click', async () => {
    panel.clearLog();
    let upstreamCalls = 0;
    const mockFetch: FetchLike = async (input) => {
      upstreamCalls += 1;
      const url = String(input);
      const headers: HeadersInit =
        url === '/secret'
          ? { 'content-type': 'application/json', 'cache-control': 'no-store' }
          : { 'content-type': 'application/json' };
      panel.appendLog(`upstream #${upstreamCalls}: ${url}`);
      return new Response(JSON.stringify({ url, call: upstreamCalls }), { status: 200, headers });
    };

    const cache = createTransportCache({ maxEntries: 2, ttlMs: 30_000 });
    const client = createTransport({ cache, fetch: mockFetch });

    await fetchJson(client, '/a');
    await fetchJson(client, '/b');
    await fetchJson(client, '/a'); // touch /a so /b is LRU
    await fetchJson(client, '/c'); // evicts /b
    await fetchJson(client, '/secret');
    await fetchJson(client, '/secret'); // bypassed by no-store

    const summary = `LRU (maxEntries=2) kept [${cache.keys().map((k) => k.split('|')[0]).join(', ')}]; /secret skipped via Cache-Control: no-store (${upstreamCalls} calls).`;
    panel.summaryEl.textContent = summary;
    panel.appendLog(summary);
  });
}

function initDedupeCard(): void {
  const panel = mountSimPanel(
    'standalone-transport-dedupe',
    'transport-dedupe-summary',
    'Fire 6 overlapping requests or run a cached server-side pivot + aggregation query.',
    `
      <button id="btn-transport-dedupe" class="demo-btn demo-btn-primary" type="button">Run Dedupe + Concurrency Burst (6 calls)</button>
      <button id="btn-transport-pivot" class="demo-btn" type="button">Run Server Pivot &amp; Aggregation</button>
    `
  );
  if (!panel) return;

  document.getElementById('btn-transport-dedupe')?.addEventListener('click', async () => {
    panel.clearLog();
    let active = 0;
    let maxConcurrentSeen = 0;
    let upstreamCount = 0;

    const mockFetch: FetchLike = async (input) => {
      upstreamCount += 1;
      active += 1;
      maxConcurrentSeen = Math.max(maxConcurrentSeen, active);
      panel.appendLog(`upstream #${upstreamCount} started (active=${active}): ${String(input)}`);
      await new Promise((r) => setTimeout(r, 70));
      active -= 1;
      return new Response(JSON.stringify({ url: String(input), upstreamId: upstreamCount }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const client = createTransport({
      baseUrl: 'https://api.example.com/v1',
      dedupe: true,
      concurrency: { maxConcurrent: 2 },
      fetch: mockFetch,
    });

    panel.appendLog('Firing 6 parallel caller requests (4x /metrics + 2x /orders)...');
    const results = await Promise.all([
      fetchJson<{ upstreamId: number }>(client, '/metrics'),
      fetchJson<{ upstreamId: number }>(client, '/metrics'),
      fetchJson<{ upstreamId: number }>(client, '/metrics'),
      fetchJson<{ upstreamId: number }>(client, '/metrics'),
      fetchJson<{ upstreamId: number }>(client, '/orders?page=1'),
      fetchJson<{ upstreamId: number }>(client, '/orders?page=2'),
    ]);

    const summary = `6 caller requests -> ${upstreamCount} upstream fetches (max ${maxConcurrentSeen} concurrent)`;
    panel.summaryEl.textContent = summary;
    panel.appendLog(`Done: ${summary}. Shared /metrics upstreamId=${results[0].upstreamId}.`);
  });

  document.getElementById('btn-transport-pivot')?.addEventListener('click', async () => {
    panel.clearLog();
    let pivotHits = 0;
    const mockFetch: FetchLike = async (_input, init) => {
      pivotHits += 1;
      const body = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
      panel.appendLog(`Server pivot query #${pivotHits}: measures=${JSON.stringify(body.measures ?? body.spec?.aggregations ?? [])}`);
      return new Response(
        JSON.stringify({
          rows: [{ region: 'North America', revenue: 1420000 }],
          totalRows: 1,
          aggregates: { revenue: 1420000 },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    };

    const cachedFetch = createTransport({ fetch: mockFetch, cache: { ttlMs: 5000 } });
    const pivotSource = createHttpRemotePivotSource({
      url: '/api/table/pivot',
      fetch: cachedFetch,
      defaultMeasures: [{ field: 'revenue', aggFunc: 'sum' }],
      defaultPivot: { pivotMode: true, pivotCols: ['quarter'], pivotValues: ['revenue'] },
    });
    const aggAdapter = createHttpAggregationAdapter({
      url: '/api/deck/aggregate',
      fetch: cachedFetch,
    });
    const payload = buildPivotQueryPayload(
      { startRow: 0, endRow: 50, sorts: [], searchQuery: '', columnFilters: {}, groupKeys: ['region'] },
      { defaultMeasures: [{ field: 'revenue', aggFunc: 'sum' }] }
    );
    const pivotRes = await pivotSource.getRows(payload);
    const aggRes = await aggAdapter.execute({
      datasetId: 'orders',
      groupBy: ['region'],
      aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
    });
    const summary = `Server pivot (${pivotRes.totalRows} group) & aggregation (${aggRes.rows[0]?.revenue ?? 0}) completed across ${pivotHits} HTTP requests.`;
    panel.summaryEl.textContent = summary;
    panel.appendLog(summary);
  });
}

function initRetryCard(): void {
  const panel = mountSimPanel(
    'standalone-transport-retry',
    'transport-retry-summary',
    'Test automatic retries with backoff on 503 responses and per-attempt AbortSignal timeouts.',
    `
      <button id="btn-transport-retry" class="demo-btn demo-btn-primary" type="button">Simulate 503 Retry + Backoff</button>
      <button id="btn-transport-timeout" class="demo-btn" type="button">Simulate Timeout Error</button>
    `
  );
  if (!panel) return;

  document.getElementById('btn-transport-retry')?.addEventListener('click', async () => {
    panel.clearLog();
    let attempts = 0;
    const client = createTransport({
      retry: {
        maxRetries: 2,
        baseDelayMs: 60,
        jitter: false,
        onRetry: (ctx) => panel.appendLog(`onRetry #${ctx.attempt}/${ctx.maxRetries}: waiting ${ctx.delayMs}ms`),
      },
      fetch: async () => {
        attempts += 1;
        if (attempts < 3) {
          panel.appendLog(`attempt #${attempts}: HTTP 503 Service Unavailable`);
          return new Response('Busy', { status: 503 });
        }
        panel.appendLog(`attempt #${attempts}: HTTP 200 OK`);
        return new Response(JSON.stringify({ status: 'healthy', attempts }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      },
    });

    const res = await fetchJson<{ status: string; attempts: number }>(client, '/health');
    panel.summaryEl.textContent = `Recovered on attempt #${res.attempts} (${res.status}) with backoff.`;
  });

  document.getElementById('btn-transport-timeout')?.addEventListener('click', async () => {
    panel.clearLog();
    const client = createTransport({
      timeoutMs: 40,
      fetch: (_input, init) =>
        new Promise((_resolve, reject) => {
          panel.appendLog('Started slow request (timeoutMs=40)...');
          init?.signal?.addEventListener('abort', () => {
            reject(init.signal?.reason ?? new DOMException('Aborted', 'AbortError'));
          });
        }),
    });

    try {
      await fetchJson(client, '/slow-report');
    } catch (err) {
      if (isTransportError(err)) {
        const msg = `Caught TransportError(code='${err.code}'): ${err.message}`;
        panel.summaryEl.textContent = msg;
        panel.appendLog(msg);
      }
    }
  });
}

function initStreamCard(): void {
  const panel = mountSimPanel(
    'standalone-transport-stream',
    'transport-stream-summary',
    'Stream POST SSE events with Last-Event-ID resumption or NDJSON records with micro-batched sink delivery.',
    `
      <button id="btn-transport-sse" class="demo-btn demo-btn-primary" type="button">Run POST SSE + Reconnect</button>
      <button id="btn-transport-ndjson" class="demo-btn" type="button">Stream NDJSON Records</button>
      <button id="btn-transport-stop" class="demo-btn" type="button" disabled>Stop Stream</button>
    `
  );
  if (!panel) return;

  const stopBtn = document.getElementById('btn-transport-stop') as HTMLButtonElement;
  const stopActive = (): void => {
    if (activeStreamSub) {
      activeStreamSub.stop();
      activeStreamSub = null;
    }
    stopBtn.disabled = true;
  };

  stopBtn.addEventListener('click', () => {
    stopActive();
    panel.summaryEl.textContent = 'Stream stopped by caller.';
    panel.appendLog('Stream subscription stopped via subscription.stop().');
  });

  document.getElementById('btn-transport-sse')?.addEventListener('click', () => {
    stopActive();
    panel.clearLog();
    const encoder = new TextEncoder();
    let connectCount = 0;

    const transport = createTransport({
      fetch: async (_input, init) => {
        connectCount += 1;
        const resumeId = new Headers(init?.headers).get('last-event-id');
        panel.appendLog(`SSE ${init?.method ?? 'GET'} connect #${connectCount} (Last-Event-ID: ${resumeId ?? 'none'})`);

        let step = connectCount === 1 ? 0 : 2;
        const stream = new ReadableStream<Uint8Array>({
          async pull(controller) {
            step += 1;
            await new Promise((r) => setTimeout(r, 55));
            if (connectCount === 1 && step > 2) {
              panel.appendLog('Simulated transient socket drop after event #2...');
              controller.error(new Error('Simulated stream drop'));
              return;
            }
            if (step <= 4) {
              controller.enqueue(
                encoder.encode(`id: ${step}\ndata: ${JSON.stringify({ seq: step, throughput: 120 + step * 15 })}\n\n`)
              );
              return;
            }
            controller.close();
          },
        });
        return new Response(stream, { status: 200 });
      },
    });

    stopBtn.disabled = false;
    panel.summaryEl.textContent = 'Streaming POST SSE events with automatic Last-Event-ID resume...';

    activeStreamSub = connectStreamToSink(
      (signal) =>
        streamSse<{ seq: number; throughput: number }>(transport, '/telemetry/sse', {
          method: 'POST',
          body: { topic: 'orders-throughput' },
          signal,
          parseData: (raw) => JSON.parse(raw) as { seq: number; throughput: number },
          reconnect: {
            maxRetries: 2,
            baseDelayMs: 60,
            jitter: false,
            onReconnect: (info) =>
              panel.appendLog(`Reconnecting (attempt #${info.attempt}, Last-Event-ID=${info.lastEventId ?? 'none'})...`),
          },
        }),
      {
        batchWindowMs: 40,
        maxBatchSize: 2,
        onBatch: (events) =>
          panel.appendLog(`Delivered batch: ${events.map((e) => `#${e.data.seq}(${e.data.throughput}/s)`).join(', ')}`),
        onError: (err) => {
          stopBtn.disabled = true;
          panel.summaryEl.textContent = `Stream error: ${isTransportError(err) ? err.message : String(err)}`;
        },
        onComplete: () => {
          stopBtn.disabled = true;
          activeStreamSub = null;
          panel.summaryEl.textContent = 'POST SSE stream completed after Last-Event-ID resume (events #1 to #4).';
          panel.appendLog('Stream completed cleanly.');
        },
      }
    );
  });

  document.getElementById('btn-transport-ndjson')?.addEventListener('click', async () => {
    stopActive();
    panel.clearLog();
    const encoder = new TextEncoder();
    const transport = createTransport({
      fetch: async () => {
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('{"id":"ORD-1","total":420}\n{"id":"ORD-2","total":'));
            controller.enqueue(encoder.encode('890}\n{"id":"ORD-3","total":310}\n'));
            controller.close();
          },
        });
        return new Response(stream, { status: 200 });
      },
    });

    const rows: Array<{ id: string; total: number }> = [];
    for await (const row of streamNdjson<{ id: string; total: number }>(transport, '/exports/orders.ndjson')) {
      rows.push(row);
      panel.appendLog(`NDJSON record: ${row.id} ($${row.total})`);
    }
    panel.summaryEl.textContent = `Streamed ${rows.length} NDJSON records across split chunks.`;
  });
}

export function initStandaloneTransport(): void {
  if (initialized) return;
  initialized = true;
  initCacheCard();
  initDedupeCard();
  initRetryCard();
  initStreamCard();
}
