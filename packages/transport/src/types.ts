export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export type FetchMiddleware = (next: FetchLike) => FetchLike;

export type TransportErrorCode = 'timeout' | 'aborted' | 'network' | 'http' | 'parse' | 'stream';

export interface TransportErrorOptions {
  code: TransportErrorCode;
  status?: number;
  statusText?: string;
  url?: string;
  method?: string;
  response?: Response;
  body?: unknown;
  retryAfterMs?: number;
  cause?: unknown;
}

export type HeadersProvider = HeadersInit | (() => HeadersInit | Promise<HeadersInit>);

export interface TimeoutOptions {
  timeoutMs: number;
  message?: string;
}

export interface RetryContext {
  attempt: number;
  maxRetries: number;
  method: string;
  url: string;
  response?: Response;
  error?: unknown;
  delayMs: number;
}

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  maxRetryAfterMs?: number;
  jitter?: boolean;
  methods?: readonly string[];
  retryWithIdempotencyKey?: boolean;
  retryStatuses?: readonly number[];
  respectRetryAfter?: boolean;
  shouldRetry?: (ctx: Omit<RetryContext, 'delayMs'>) => boolean;
  onRetry?: (ctx: RetryContext) => void;
  random?: () => number;
}

export interface DedupeKeyContext {
  url: string;
  method: string;
  headers: Headers;
  credentials?: RequestCredentials;
}

export interface DedupeOptions {
  methods?: readonly string[];
  key?: (ctx: DedupeKeyContext) => string | null;
}

export interface ConcurrencyOptions {
  maxConcurrent: number;
  maxQueue?: number;
  queueTimeoutMs?: number;
}

export interface CacheKeyContext {
  url: string;
  method: string;
  headers: Headers;
  credentials?: RequestCredentials;
}

export interface TransportCacheEntryMeta {
  key: string;
  url: string;
  method: string;
  status: number;
  createdAt: number;
  expiresAt: number;
  staleUntil: number;
  byteLength: number;
}

export type CacheInvalidationMatcher =
  | string
  | RegExp
  | ((meta: TransportCacheEntryMeta) => boolean);

export interface TransportCacheOptions {
  ttlMs?: number;
  staleWhileRevalidateMs?: number;
  maxEntries?: number;
  maxBodyBytes?: number;
  methods?: readonly string[];
  cacheStatuses?: readonly number[];
  respectCacheControl?: boolean;
  key?: (ctx: CacheKeyContext) => string | null;
  now?: () => number;
  onHit?: (info: { key: string; url: string; stale: boolean }) => void;
  onMiss?: (info: { key: string; url: string }) => void;
  onRevalidateError?: (error: unknown, info: { key: string; url: string }) => void;
}

export interface TransportCache {
  invalidate: (matcher: CacheInvalidationMatcher) => number;
  clear: () => void;
  size: () => number;
  keys: () => string[];
}

export type CacheMiddlewareOptions = TransportCache | TransportCacheOptions;

export interface CreateTransportOptions {
  fetch?: FetchLike;
  baseUrl?: string;
  headers?: HeadersProvider;
  cache?: boolean | TransportCache | TransportCacheOptions;
  timeoutMs?: number;
  retry?: boolean | RetryOptions;
  dedupe?: boolean | DedupeOptions;
  concurrency?: ConcurrencyOptions;
  middleware?: readonly FetchMiddleware[];
}

export type QueryParamValue = string | number | boolean | null | undefined;

export type QueryParams = Record<string, QueryParamValue | readonly QueryParamValue[]>;

export interface JsonRequestOptions<T = unknown> extends Omit<RequestInit, 'body'> {
  body?: unknown;
  query?: QueryParams;
  validate?: (data: unknown) => T;
  parseErrorBody?: boolean;
}

export interface SseEvent<T = string> {
  event: string;
  data: T;
  id?: string;
  retryMs?: number;
}

export interface StreamReconnectInfo {
  attempt: number;
  delayMs: number;
  lastEventId?: string;
  error?: unknown;
}

export interface StreamReconnectOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  jitter?: boolean;
  retryStatuses?: readonly number[];
  onReconnect?: (info: StreamReconnectInfo) => void;
  random?: () => number;
}

export interface SseParseOptions {
  signal?: AbortSignal;
  heartbeatTimeoutMs?: number;
}

export interface SseStreamOptions<T = string> extends Omit<RequestInit, 'body'> {
  body?: unknown;
  query?: QueryParams;
  parseData?: (raw: string, event: SseEvent<string>) => T;
  heartbeatTimeoutMs?: number;
  reconnect?: boolean | StreamReconnectOptions;
  lastEventId?: string;
}

export interface NdjsonParseOptions<T = unknown> {
  signal?: AbortSignal;
  heartbeatTimeoutMs?: number;
  parseLine?: (line: string, lineNumber: number) => T;
  validate?: (value: unknown, lineNumber: number) => T;
  onParseError?: (error: Error, rawLine: string, lineNumber: number) => void;
}

export interface NdjsonStreamOptions<T = unknown> extends Omit<RequestInit, 'body'> {
  body?: unknown;
  query?: QueryParams;
  heartbeatTimeoutMs?: number;
  parseLine?: (line: string, lineNumber: number) => T;
  validate?: (value: unknown, lineNumber: number) => T;
  onParseError?: (error: Error, rawLine: string, lineNumber: number) => void;
}

export interface HttpRemoteRowSourceRequest {
  startRow: number;
  endRow: number;
  sorts: unknown[];
  searchQuery: string;
  columnFilters: Record<string, unknown>;
  signal?: AbortSignal;
  [key: string]: unknown;
}

export interface HttpRemoteRowSourceResult<TRow = Record<string, unknown>> {
  rows: TRow[];
  totalRows: number;
  [key: string]: unknown;
}

export interface HttpRemoteRowSourceOptions<
  TReq extends HttpRemoteRowSourceRequest = HttpRemoteRowSourceRequest,
  TRes = HttpRemoteRowSourceResult,
> {
  url: string;
  fetch?: FetchLike;
  method?: 'POST' | 'GET';
  headers?: HeadersInit;
  blockSize?: number;
  maxCachedBlocks?: number;
  buildRequest?: (request: Omit<TReq, 'signal'>) => { url?: string; init?: JsonRequestOptions };
  mapResponse?: (data: unknown, request: Omit<TReq, 'signal'>) => TRes;
}

export interface HttpRemoteRowSource<
  TReq extends HttpRemoteRowSourceRequest = HttpRemoteRowSourceRequest,
  TRes = HttpRemoteRowSourceResult,
> {
  getRows: (request: TReq) => Promise<TRes>;
  blockSize?: number;
  maxCachedBlocks?: number;
}

export interface HttpAsyncQueryAdapterOptions<
  TSpec = Record<string, unknown>,
  TFilter = unknown,
  TResult = Record<string, unknown>,
> {
  url: string;
  fetch?: FetchLike;
  method?: 'POST' | 'GET';
  headers?: HeadersInit;
  buildRequest?: (
    spec: TSpec,
    globalFilters: TFilter[]
  ) => { url?: string; init?: JsonRequestOptions };
  mapResponse?: (data: unknown) => TResult;
}

export interface HttpAsyncQueryContext {
  signal?: AbortSignal;
}

export type HttpAsyncQueryAdapter<
  TSpec = Record<string, unknown>,
  TFilter = unknown,
  TResult = Record<string, unknown>,
> = (spec: TSpec, globalFilters: TFilter[], context?: HttpAsyncQueryContext) => Promise<TResult>;

export interface StreamSinkOptions<T> {
  onItem?: (item: T) => void;
  onBatch?: (items: T[]) => void;
  batchWindowMs?: number;
  maxBatchSize?: number;
  onError?: (error: unknown) => void;
  onComplete?: () => void;
  signal?: AbortSignal;
}

export interface StreamSubscription {
  stop: () => void;
  done: Promise<void>;
  isActive: () => boolean;
}
