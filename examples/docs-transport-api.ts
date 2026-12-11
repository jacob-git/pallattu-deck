import type { DocPage } from './docs-types.js';

export const TRANSPORT_API_PAGES: DocPage[] = [
  {
    id: 'transport-api',
    title: 'Transport API (@pallattu/transport)',
    category: 'API Reference',
    summary:
      'Zero-dependency composable fetch middleware, TTL/SWR response caching, SSE/NDJSON streaming readers, and structural adapters for remote Table, async Deck, and live Charts.',
    keywords: [
      'transport',
      'fetch',
      'createTransport',
      'composeFetch',
      'fetchJson',
      'TransportError',
      'middleware',
      'cache',
      'sse',
      'ndjson',
    ],
    sections: [
      {
        id: 'transport-quickstart',
        heading: 'Quick Start (TypeScript & Composable Pipeline)',
        paragraphs: [
          'Install @pallattu/transport standalone with zero runtime dependencies. Both createTransport() and composeFetch() return a standard fetch-compatible function that works with fetchJson(), streamSse(), streamNdjson(), or any SDK accepting fetch.',
        ],
        codeTabs: [
          {
            label: 'TypeScript',
            language: 'ts',
            content: `import { createTransport, createTransportCache, fetchJson } from '@pallattu/transport';

const cache = createTransportCache({ ttlMs: 30_000, staleWhileRevalidateMs: 60_000 });

const apiFetch = createTransport({
  baseUrl: 'https://api.example.com/v1',
  headers: () => ({ Authorization: \`Bearer \${getSessionToken()}\` }),
  cache,
  dedupe: true,
  concurrency: { maxConcurrent: 6 },
  retry: { maxRetries: 2 },
  timeoutMs: 10_000,
});

const summary = await fetchJson<{ total: number }>(apiFetch, '/orders/summary', {
  query: { region: 'North', year: 2026 },
});`,
          },
          {
            label: 'Composable Pipeline',
            language: 'ts',
            content: `import {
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

const apiFetch = composeFetch(
  globalThis.fetch,
  withBaseUrl('https://api.example.com/v1'),
  withHeaders({ 'X-Client': 'analytics-web' }),
  withCache(cache),
  withDedupe(),
  withConcurrencyLimit({ maxConcurrent: 6, maxQueue: 50 }),
  withRetry({ maxRetries: 2, baseDelayMs: 250 }),
  withTimeout(10_000)
);`,
          },
        ],
      },
      {
        id: 'transport-errors',
        heading: 'Typed TransportError & Narrowing Helpers',
        paragraphs: [
          'fetchJson(), withTimeout(), and the streaming helpers throw TransportError instances with a discriminated code property so callers can distinguish HTTP responses, timeouts, caller aborts, network drops, payload parse errors, and missing streams.',
        ],
        apiRows: [
          {
            name: 'TransportError',
            type: 'class extends Error',
            description:
              "Error carrying code ('http' | 'timeout' | 'aborted' | 'network' | 'parse' | 'stream'), status, statusText, url, method, response, body, retryAfterMs, and cause.",
          },
          {
            name: 'isTransportError(value)',
            type: '(value: unknown) => value is TransportError',
            description: 'Type guard checking whether a caught value is a TransportError.',
          },
          {
            name: 'isAbortError(value)',
            type: '(value: unknown) => boolean',
            description:
              "Returns true for TransportError with code 'aborted' as well as standard AbortError DOMExceptions or Errors.",
          },
          {
            name: 'parseRetryAfterMs(headerValue, now?)',
            type: '(headerValue: string | null, now?: number) => number | undefined',
            description:
              'Parses numeric second delays or HTTP-date Retry-After headers into non-negative millisecond delays.',
          },
        ],
      },
      {
        id: 'transport-auth-boundary',
        heading: 'Host-Owned Auth, CSP & SSR Safety',
        paragraphs: [
          'Your host application owns authentication, token refresh, cookies, and authorization. Supply per-request credentials via withHeaders(() => ...) or pass a custom base fetch wrapper into createTransport({ fetch }).',
          '@pallattu/transport keeps zero runtime dependencies, stores no credentials globally, uses no eval() or dynamic script injection, and runs safely in browsers, Node SSR, Bun, and edge runtimes.',
        ],
      },
    ],
  },
  {
    id: 'transport-cache-api',
    title: 'Response Caching & SWR',
    parentTitle: 'Transport API',
    category: 'API Reference',
    summary:
      'Bounded LRU HTTP response cache with TTL expiration, stale-while-revalidate background refresh, Cache-Control parsing, and epoch-safe invalidation.',
    keywords: [
      'withCache',
      'createTransportCache',
      'TransportCache',
      'TransportCacheOptions',
      'staleWhileRevalidateMs',
      'ttlMs',
      'maxEntries',
      'invalidate',
      'Cache-Control',
      'LRU',
    ],
    sections: [
      {
        id: 'transport-cache-lifecycle',
        heading: 'TTL, Stale-While-Revalidate & LRU Eviction',
        paragraphs: [
          'createTransportCache() maintains an in-memory LRU cache keyed by HTTP method, URL, credentials, Authorization, and Accept headers so requests for different users or auth tokens never share cached payloads.',
          'Fresh hits (within ttlMs) return a cloned Response immediately without network I/O. Stale hits (within staleWhileRevalidateMs after ttlMs) also return immediately while kicking off one deduplicated background refresh. Call cache.invalidate(matcher) after writes; an internal epoch counter prevents pre-invalidation in-flight fetches from repopulating deleted entries.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { createTransport, createTransportCache, fetchJson } from '@pallattu/transport';

const cache = createTransportCache({
  ttlMs: 30_000,
  staleWhileRevalidateMs: 60_000,
  maxEntries: 100,
  maxBodyBytes: 5 * 1024 * 1024,
  onHit: ({ url, stale }) => console.log('Cache hit:', url, stale ? 'SWR' : 'fresh'),
  onRevalidateError: (err, { url }) => console.warn('Background refresh failed:', url, err),
});

const apiFetch = createTransport({
  baseUrl: 'https://api.example.com/v1',
  cache,
  dedupe: true,
});

// Serves fresh within 30s, or serves stale + refreshes in background up to 90s
const orders = await fetchJson(apiFetch, '/orders');

// Clear matching entries after a mutation (string prefix, RegExp, or predicate)
await fetchJson(apiFetch, '/orders/101', { method: 'PATCH', body: { status: 'closed' } });
cache.invalidate('/orders');`,
        },
      },
      {
        id: 'transport-cache-reference',
        heading: 'Cache & Invalidation API',
        apiRows: [
          {
            name: 'createTransportCache(options?)',
            type: '(options?: TransportCacheOptions) => TransportCache',
            description:
              'Creates an explicit response cache with ttlMs (default 30s), staleWhileRevalidateMs (0), maxEntries (100), maxBodyBytes (5 MiB), and respectCacheControl (true).',
          },
          {
            name: 'withCache(cacheOrOptions?)',
            type: '(cacheOrOptions?: TransportCache | TransportCacheOptions) => FetchMiddleware',
            description:
              'Middleware that reads/writes buffered GET/HEAD responses, honors request/response Cache-Control directives, and skips caching null-body errors or oversized payloads.',
          },
          {
            name: 'cache.invalidate(matcher)',
            type: '(matcher: string | RegExp | ((meta: TransportCacheEntryMeta) => boolean)) => number',
            description:
              'Removes matching entries, advances the invalidation epoch to guard in-flight refreshes, and returns the count removed.',
          },
          {
            name: 'cache.clear() / size() / keys()',
            type: '() => void | number | string[]',
            description:
              'Clears all entries (advancing epoch), inspects current cached count, or lists active cache keys.',
          },
        ],
      },
    ],
  },
  {
    id: 'transport-middleware-api',
    title: 'Middleware & Traffic Control',
    parentTitle: 'Transport API',
    category: 'API Reference',
    summary:
      'Compose standard fetch wrappers for base URLs, dynamic headers, in-flight deduplication, concurrency limits, retries with Retry-After, timeouts, and JSON parsing.',
    keywords: [
      'withBaseUrl',
      'withHeaders',
      'withDedupe',
      'withConcurrencyLimit',
      'withRetry',
      'withTimeout',
      'composeFetch',
      'fetchJson',
      'Retry-After',
      'Idempotency-Key',
    ],
    sections: [
      {
        id: 'transport-pipeline-order',
        heading: 'Middleware Execution Order',
        paragraphs: [
          'composeFetch(baseFetch, ...middlewares) applies wrappers outer-to-inner on request entry and inner-to-outer on response return. Placing withCache() outside withDedupe() and withConcurrencyLimit() serves cached hits immediately while coalescing misses.',
          'createTransport() wires enabled wrappers in this default order: withBaseUrl -> withHeaders -> withCache -> withDedupe -> withConcurrencyLimit -> withRetry -> withTimeout -> custom middleware.',
        ],
      },
      {
        id: 'transport-middleware-reference',
        heading: 'Middleware & JSON Reference',
        apiRows: [
          {
            name: 'composeFetch(baseFetch, ...middlewares)',
            type: '(baseFetch: FetchLike, ...middlewares: FetchMiddleware[]) => FetchLike',
            description: 'Composes middleware functions around a base fetch implementation.',
          },
          {
            name: 'createTransport(options?)',
            type: '(options?: CreateTransportOptions) => FetchLike',
            description:
              'Builds a configured fetch-compatible function from baseUrl, headers, cache, dedupe, concurrency, retry, timeoutMs, and custom middleware.',
          },
          {
            name: 'withBaseUrl(baseUrl)',
            type: '(baseUrl: string) => FetchMiddleware',
            description:
              'Prepends baseUrl onto relative string paths while leaving absolute URLs untouched.',
          },
          {
            name: 'withHeaders(provider)',
            type: '(provider: HeadersInit | (() => HeadersInit | Promise<HeadersInit>)) => FetchMiddleware',
            description:
              'Applies static or async default headers only for keys not already set on the outgoing Request or RequestInit.',
          },
          {
            name: 'withDedupe(options?)',
            type: '(options?: DedupeOptions) => FetchMiddleware',
            description:
              'Coalesces concurrent in-flight GET/HEAD requests, clones responses per caller, and aborts upstream only when every caller aborts.',
          },
          {
            name: 'withConcurrencyLimit(options)',
            type: '(options: { maxConcurrent: number; maxQueue?: number; queueTimeoutMs?: number }) => FetchMiddleware',
            description:
              'Caps simultaneous in-flight requests in FIFO order, skipping aborted queued requests and rejecting when maxQueue or queueTimeoutMs is exceeded.',
          },
          {
            name: 'withRetry(options?)',
            type: '(options?: RetryOptions) => FetchMiddleware',
            description:
              'Retries safe methods (and POST with Idempotency-Key) on network/timeout errors or retryable statuses (408, 425, 429, 500, 502, 503, 504), honoring Retry-After up to maxRetryAfterMs.',
          },
          {
            name: 'withTimeout(options)',
            type: '(options: number | { timeoutMs: number; message?: string }) => FetchMiddleware',
            description:
              "Aborts attempts exceeding timeoutMs and throws TransportError with code 'timeout' while preserving caller AbortSignal cancellations.",
          },
          {
            name: 'fetchJson<T>(fetchImpl, input, options?)',
            type: '<T = unknown>(fetchImpl: FetchLike, input: RequestInfo | URL, options?: JsonRequestOptions<T>) => Promise<T>',
            description:
              'Encodes query params and JSON body, checks response.ok (parsing JSON/text error bodies), handles 204/empty responses, and runs optional validate.',
          },
        ],
      },
    ],
  },
  {
    id: 'transport-streaming-api',
    title: 'SSE & NDJSON Streaming',
    parentTitle: 'Transport API',
    category: 'API Reference',
    summary:
      'Consume POST Server-Sent Events (SSE) and NDJSON streams with custom headers, Last-Event-ID reconnection, and heartbeat stall detection.',
    keywords: [
      'streamSse',
      'parseSseStream',
      'streamNdjson',
      'parseNdjsonStream',
      'Last-Event-ID',
      'heartbeatTimeoutMs',
      'reconnect',
      'SseEvent',
    ],
    sections: [
      {
        id: 'transport-sse-ndjson',
        heading: 'POST SSE & NDJSON Streams',
        paragraphs: [
          'Unlike browser EventSource, streamSse() supports POST requests, JSON request bodies, and custom headers such as Authorization. It decodes chunk-split UTF-8 text, supports Last-Event-ID reconnection and server retry hints, detects stalled streams via heartbeatTimeoutMs, and cancels the reader on AbortSignal or early loop exit.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { streamNdjson, streamSse } from '@pallattu/transport';

// POST SSE stream with automatic Last-Event-ID resume and stall detection
for await (const ev of streamSse<{ x: string; y: number }>(apiFetch, '/telemetry/sse', {
  method: 'POST',
  body: { series: 'throughput' },
  parseData: (raw) => JSON.parse(raw),
  heartbeatTimeoutMs: 15_000,
  reconnect: { maxRetries: 5 },
})) {
  console.log(ev.id, ev.event, ev.data);
}

// NDJSON record stream
for await (const row of streamNdjson<{ id: string; revenue: number }>(apiFetch, '/exports/orders.ndjson')) {
  console.log(row.id, row.revenue);
}`,
        },
        apiRows: [
          {
            name: 'streamSse<T>(fetchImpl, input, options?)',
            type: 'AsyncGenerator<SseEvent<T>>',
            description:
              'Opens an SSE stream (GET or POST), yields parsed SseEvent objects, reconnects on transient failures with Last-Event-ID, and stops cleanly on 204 or non-retryable 4xx.',
          },
          {
            name: 'parseSseStream(stream, options?)',
            type: '(stream: ReadableStream<Uint8Array>, options?: SseParseOptions) => AsyncGenerator<SseEvent<string>>',
            description:
              'Parses a raw ReadableStream of SSE bytes across arbitrary UTF-8 chunk boundaries with optional heartbeatTimeoutMs and signal.',
          },
          {
            name: 'streamNdjson<T>(fetchImpl, input, options?)',
            type: 'AsyncGenerator<T>',
            description:
              'Streams newline-delimited JSON records with optional parseLine, validate, and onParseError recovery.',
          },
          {
            name: 'parseNdjsonStream<T>(stream, options?)',
            type: '(stream: ReadableStream<Uint8Array>, options?: NdjsonParseOptions<T>) => AsyncGenerator<T>',
            description:
              'Parses a raw ReadableStream of NDJSON bytes into typed items with line-number error reporting.',
          },
        ],
      },
    ],
  },
  {
    id: 'transport-adapters-api',
    title: 'Table, Deck & Chart Adapters',
    parentTitle: 'Transport API',
    category: 'API Reference',
    summary:
      'Connect remote HTTP endpoints and micro-batched live streams directly to @pallattu/table, @pallattu/data, @pallattu/deck, and @pallattu/charts without cross-package dependencies.',
    keywords: [
      'createHttpRemoteRowSource',
      'createHttpAsyncQueryAdapter',
      'connectStreamToSink',
      'TableRemoteRowSource',
      'AsyncQueryAdapter',
      'StreamSubscription',
      'batchWindowMs',
    ],
    sections: [
      {
        id: 'transport-pallattu-adapters',
        heading: 'Structural Adapters for Pallattu Components',
        paragraphs: [
          '@pallattu/transport keeps zero imports from other @pallattu/* packages and provides structural adapters compatible with PallattuTable.remoteRowSource, DataEngine.registerAsyncSource(), Deck asyncSources, and incremental chart/table updates.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { DataEngine } from '@pallattu/data';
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
  cache: true,
  dedupe: true,
  concurrency: { maxConcurrent: 4 },
  retry: { maxRetries: 2 },
});

const table = new PallattuTable(document.getElementById('grid')!, {
  columns: [{ key: 'id', label: 'ID' }, { key: 'total', label: 'Total' }],
  remoteRowSource: createHttpRemoteRowSource({
    url: '/orders/blocks',
    fetch: apiFetch,
    blockSize: 100,
    maxCachedBlocks: 20,
  }),
});

const engine = new DataEngine();
engine.registerAsyncSource(
  'orders',
  createHttpAsyncQueryAdapter({ url: '/analytics/query', fetch: apiFetch })
);

const subscription = connectStreamToSink(
  (signal) =>
    streamSse<{ x: string; y: number }>(apiFetch, '/telemetry/sse', {
      signal,
      parseData: (raw) => JSON.parse(raw),
      reconnect: true,
    }),
  {
    batchWindowMs: 100,
    maxBatchSize: 50,
    onBatch: (events) => chart.appendPoints(events.map((ev) => ev.data)),
  }
);`,
        },
        apiRows: [
          {
            name: 'createHttpRemoteRowSource(options)',
            type: '(options: HttpRemoteRowSourceOptions) => HttpRemoteRowSource',
            description:
              'Creates a TableRemoteRowSource-compatible object that strips AbortSignal from the JSON body and forwards request.signal to fetchJson().',
          },
          {
            name: 'createHttpRemotePivotSource(options) / buildPivotQueryPayload(req, defaults?)',
            type: '(options: HttpRemotePivotSourceOptions) => HttpRemotePivotSource',
            description:
              'Creates a server-side grouping and pivot row source forwarding groupKeys, groupPath, measures, and pivot metadata over GET/POST.',
          },
          {
            name: 'createHttpAsyncQueryAdapter(options) / createHttpAggregationAdapter(options)',
            type: '(options: HttpAsyncQueryAdapterOptions | HttpAggregationAdapterOptions) => HttpAsyncQueryAdapter | HttpAggregationAdapter',
            description:
              'Creates DataEngine AsyncQueryAdapter-compatible HTTP query and aggregation adapters forwarding QuerySpec, globalFilters, and context.signal.',
          },
          {
            name: 'connectStreamToSink(source, options)',
            type: '<T>(source: AsyncIterable<T> | ((signal: AbortSignal) => AsyncIterable<T>), options: StreamSinkOptions<T>) => StreamSubscription',
            description:
              'Pumps an async stream into onItem or micro-batched onBatch callbacks (batchWindowMs, maxBatchSize) with stop(), done, and isActive() controls.',
          },
        ],
      },
    ],
  },
];
