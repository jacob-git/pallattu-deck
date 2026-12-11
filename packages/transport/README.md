# @pallattu/transport

Zero-dependency composable `fetch` middleware, Server-Sent Events (SSE) and NDJSON streaming readers, and remote data transport helpers for data-heavy web apps and Pallattu packages.

## Install

```bash
npm install @pallattu/transport
```

Works in modern browsers, Node, Bun, and edge runtimes with zero runtime dependencies.

## Quick Start

Use `createTransport()` to build a standard `fetch`-compatible function with response caching, in-flight request deduplication, concurrency limits, retries, and timeouts.

```ts
import { createTransport, createTransportCache, fetchJson } from '@pallattu/transport';

const cache = createTransportCache({
  ttlMs: 30_000,
  staleWhileRevalidateMs: 60_000,
  maxEntries: 100,
});

const apiFetch = createTransport({
  baseUrl: 'https://api.example.com/v1',
  headers: () => ({ Authorization: `Bearer ${getSessionToken()}` }),
  cache,
  dedupe: true,
  concurrency: { maxConcurrent: 6 },
  retry: { maxRetries: 2 },
  timeoutMs: 10_000,
});

const summary = await fetchJson<{ total: number }>(apiFetch, '/orders/summary', {
  query: { region: 'North', year: 2026 },
});

// After a mutation, invalidate affected cached endpoints
await fetchJson(apiFetch, '/orders/42', { method: 'PATCH', body: { status: 'shipped' } });
cache.invalidate('/orders');
```

Because `createTransport()` and `composeFetch()` return a standard `(input, init) => Promise<Response>` function, you can pass the result directly into `fetchJson()`, `streamSse()`, `streamNdjson()`, or any third-party SDK that accepts a `fetch` implementation.

## Composable Middleware

When you want explicit control over wrapping order, use `composeFetch(baseFetch, ...middlewares)`. Middlewares run outer-to-inner on the request and inner-to-outer on the response:

```ts
import {
  composeFetch,
  createTransportCache,
  withBaseUrl,
  withCache,
  withConcurrencyLimit,
  withDedupe,
  withHeaders,
  withRetry,
  withTimeout,
} from '@pallattu/transport';

const cache = createTransportCache({ ttlMs: 30_000, staleWhileRevalidateMs: 60_000 });

const transport = composeFetch(
  globalThis.fetch,
  withBaseUrl('https://api.example.com'),
  withHeaders({ 'X-Client': 'analytics-web' }),
  withCache(cache),
  withDedupe(),
  withConcurrencyLimit({ maxConcurrent: 6, maxQueue: 50 }),
  withRetry({ maxRetries: 2, baseDelayMs: 250 }),
  withTimeout(8000)
);
```

- `withBaseUrl(baseUrl)`: Prepends `baseUrl` to relative string paths while leaving absolute URLs untouched.
- `withHeaders(headersOrFn)`: Applies default static or async headers only when the request does not already define them.
- `withCache(cacheOrOptions)` / `createTransportCache(options)`: Bounded LRU HTTP response cache for safe `GET`/`HEAD` requests with `ttlMs`, `staleWhileRevalidateMs` background refresh, `Cache-Control` handling (`no-store`, `no-cache`, `max-age`, `stale-while-revalidate`), `Authorization` key isolation, and `cache.invalidate(matcher)` / `cache.clear()`.
- `withDedupe(options)`: Coalesces identical in-flight `GET`/`HEAD` requests (keyed by method, URL, credentials, `Authorization`, and `Accept`), clones responses per caller, and aborts upstream only when all callers abort.
- `withConcurrencyLimit(options)`: Bounds concurrent in-flight requests with optional `maxQueue` and `queueTimeoutMs`.
- `withRetry(options)`: Retries safe methods (or `POST` with an `Idempotency-Key` header) on network errors and transient HTTP statuses (`408`, `425`, `429`, `500`, `502`, `503`, `504`), honoring `Retry-After` up to `maxRetryAfterMs` with exponential backoff and jitter.
- `withTimeout(msOrOptions)`: Enforces per-attempt timeouts using `AbortController` and throws `TransportError` with `code: 'timeout'`.

## Streaming (SSE and NDJSON)

`streamSse()` supports `POST` requests, JSON request bodies, custom headers (such as `Authorization`), `Last-Event-ID` reconnection, and heartbeat stall detection.

```ts
import { streamNdjson, streamSse } from '@pallattu/transport';

for await (const event of streamSse<{ value: number }>(apiFetch, '/telemetry/stream', {
  method: 'POST',
  body: { metric: 'throughput' },
  parseData: (raw) => JSON.parse(raw),
  heartbeatTimeoutMs: 15_000,
  reconnect: { maxRetries: 5 },
})) {
  console.log(event.id, event.data.value);
}

for await (const row of streamNdjson<{ id: string; revenue: number }>(apiFetch, '/exports/orders.ndjson')) {
  console.log(row.id, row.revenue);
}
```

Use `parseSseStream(stream)` and `parseNdjsonStream(stream)` directly when you already have a `ReadableStream<Uint8Array>`.

## Using with Pallattu Table, Charts, and Deck

`@pallattu/transport` has zero dependencies on other `@pallattu/*` packages and wires into them through compatible structural contracts:

```ts
import { DataEngine } from '@pallattu/data';
import { PallattuTable } from '@pallattu/table';
import {
  connectStreamToSink,
  createHttpAsyncQueryAdapter,
  createHttpRemoteRowSource,
  createTransport,
  streamSse,
} from '@pallattu/transport';

const apiFetch = createTransport({
  baseUrl: 'https://api.example.com',
  dedupe: true,
  concurrency: { maxConcurrent: 4 },
  retry: { maxRetries: 2 },
});

// 1. Remote Table row source
const table = new PallattuTable(document.getElementById('grid')!, {
  columns: [{ key: 'id', label: 'Order ID' }, { key: 'total', label: 'Total' }],
  remoteRowSource: createHttpRemoteRowSource({
    url: '/orders/blocks',
    fetch: apiFetch,
    blockSize: 100,
    maxCachedBlocks: 20,
  }),
});

// 2. Async DataEngine / Deck source & server-side pivot/aggregation adapters
const engine = new DataEngine();
engine.registerAsyncSource(
  'orders',
  createHttpAsyncQueryAdapter({ url: '/analytics/query', fetch: apiFetch })
);
// Or use createHttpRemotePivotSource({ url: '/table/pivot', fetch: apiFetch })
// and createHttpAggregationAdapter({ url: '/analytics/aggregate', fetch: apiFetch })

// 3. Stream live telemetry into a Chart or Table with micro-batching
const subscription = connectStreamToSink(
  (signal) =>
    streamSse(apiFetch, '/telemetry', {
      signal,
      parseData: (raw) => JSON.parse(raw),
      reconnect: true,
    }),
  {
    batchWindowMs: 100,
    maxBatchSize: 50,
    onBatch: (events) => chart.appendPoints(events.map((ev) => ev.data)),
  }
);
```

## Error Handling

`fetchJson()`, `withTimeout()`, and streaming helpers throw `TransportError` instances with a discriminated `code`:

- `'http'`: Non-2xx response (`status`, `statusText`, `body`, `retryAfterMs`, `response`).
- `'timeout'`: Request timeout, queue timeout, or stream heartbeat stall.
- `'aborted'`: Request cancelled via `AbortSignal` (`isAbortError(err)` returns `true`).
- `'network'`: Connection failure or queue capacity exceeded.
- `'parse'`: Invalid JSON, SSE payload parse error, NDJSON line error, or `validate()` rejection.
- `'stream'`: Missing or unusable response body stream.

Use `isTransportError(err)` and `isAbortError(err)` to narrow caught values safely.

## Auth and Security

The host application owns authentication, token refresh, cookies, and authorization. Pass fresh credentials per request via `withHeaders(() => ...)` or a host-supplied `fetch` wrapper; `@pallattu/transport` does not store tokens or coordinate browser auth state.
