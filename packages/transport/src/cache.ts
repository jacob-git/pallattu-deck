import { createAbortError } from './errors.js';
import { extractRequestMeta } from './signal.js';
import type {
  CacheInvalidationMatcher,
  CacheMiddlewareOptions,
  FetchLike,
  FetchMiddleware,
  TransportCache,
  TransportCacheEntryMeta,
  TransportCacheOptions,
} from './types.js';

const DEFAULT_CACHE_METHODS = ['GET', 'HEAD'] as const;
const DEFAULT_CACHE_STATUSES = [200, 203, 204] as const;
const DEFAULT_TTL_MS = 30_000;
const DEFAULT_MAX_ENTRIES = 100;
const DEFAULT_MAX_BODY_BYTES = 5 * 1024 * 1024;
const NULL_BODY_STATUSES = new Set([204, 205, 304]);

interface CacheRecord {
  status: number;
  statusText: string;
  headers: Array<[string, string]>;
  body: ArrayBuffer;
  meta: TransportCacheEntryMeta;
}

interface InternalCacheState {
  entries: Map<string, CacheRecord>;
  revalidating: Set<string>;
  epoch: number;
  ttlMs: number;
  staleWhileRevalidateMs: number;
  maxEntries: number;
  maxBodyBytes: number;
  methods: Set<string>;
  cacheStatuses: Set<number>;
  respectCacheControl: boolean;
  keyFn?: TransportCacheOptions['key'];
  now: () => number;
  onHit?: TransportCacheOptions['onHit'];
  onMiss?: TransportCacheOptions['onMiss'];
  onRevalidateError?: TransportCacheOptions['onRevalidateError'];
}

const CACHE_STATES = new WeakMap<TransportCache, InternalCacheState>();

interface ParsedCacheControl {
  noStore: boolean;
  noCache: boolean;
  maxAgeMs?: number;
  swrMs?: number;
}

function parseCacheControl(headerValue: string | null): ParsedCacheControl {
  const result: ParsedCacheControl = { noStore: false, noCache: false };
  if (!headerValue) {
    return result;
  }

  for (const part of headerValue.split(',')) {
    const trimmed = part.trim().toLowerCase();
    if (!trimmed) continue;

    if (trimmed === 'no-store') {
      result.noStore = true;
    } else if (trimmed === 'no-cache') {
      result.noCache = true;
    } else if (trimmed.startsWith('max-age=')) {
      const raw = trimmed.slice('max-age='.length).replace(/^"|"$/g, '');
      if (/^\d+$/.test(raw)) {
        result.maxAgeMs = Number(raw) * 1000;
      }
    } else if (trimmed.startsWith('stale-while-revalidate=')) {
      const raw = trimmed.slice('stale-while-revalidate='.length).replace(/^"|"$/g, '');
      if (/^\d+$/.test(raw)) {
        result.swrMs = Number(raw) * 1000;
      }
    }
  }

  return result;
}

function buildResponseFromRecord(record: CacheRecord): Response {
  const body = NULL_BODY_STATUSES.has(record.status) ? null : record.body.slice(0);
  return new Response(body, {
    status: record.status,
    statusText: record.statusText,
    headers: new Headers(record.headers),
  });
}

function touchLru(entries: Map<string, CacheRecord>, key: string, record: CacheRecord): void {
  entries.delete(key);
  entries.set(key, record);
}

function setLru(state: InternalCacheState, key: string, record: CacheRecord): void {
  if (state.maxEntries <= 0) {
    return;
  }
  if (state.entries.has(key)) {
    state.entries.delete(key);
  }
  state.entries.set(key, record);
  while (state.entries.size > state.maxEntries) {
    const oldestKey = state.entries.keys().next().value;
    if (oldestKey === undefined) break;
    state.entries.delete(oldestKey);
  }
}

function matchesInvalidation(
  matcher: CacheInvalidationMatcher,
  meta: TransportCacheEntryMeta
): boolean {
  if (typeof matcher === 'string') {
    return meta.url.includes(matcher) || meta.key === matcher;
  }
  if (matcher instanceof RegExp) {
    matcher.lastIndex = 0;
    return matcher.test(meta.url) || matcher.test(meta.key);
  }
  return matcher({ ...meta });
}

export function createTransportCache(options?: TransportCacheOptions): TransportCache {
  const state: InternalCacheState = {
    entries: new Map(),
    revalidating: new Set(),
    epoch: 0,
    ttlMs: Math.max(0, options?.ttlMs ?? DEFAULT_TTL_MS),
    staleWhileRevalidateMs: Math.max(0, options?.staleWhileRevalidateMs ?? 0),
    maxEntries: Math.max(0, Math.floor(options?.maxEntries ?? DEFAULT_MAX_ENTRIES)),
    maxBodyBytes: Math.max(0, Math.floor(options?.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES)),
    methods: new Set((options?.methods ?? DEFAULT_CACHE_METHODS).map((m) => m.toUpperCase())),
    cacheStatuses: new Set(options?.cacheStatuses ?? DEFAULT_CACHE_STATUSES),
    respectCacheControl: options?.respectCacheControl ?? true,
    keyFn: options?.key,
    now: options?.now ?? Date.now,
    onHit: options?.onHit,
    onMiss: options?.onMiss,
    onRevalidateError: options?.onRevalidateError,
  };

  const cache: TransportCache = {
    invalidate(matcher: CacheInvalidationMatcher): number {
      state.epoch += 1;
      let removed = 0;
      for (const [key, record] of Array.from(state.entries.entries())) {
        if (matchesInvalidation(matcher, record.meta)) {
          state.entries.delete(key);
          removed += 1;
        }
      }
      return removed;
    },
    clear(): void {
      state.epoch += 1;
      state.entries.clear();
    },
    size(): number {
      return state.entries.size;
    },
    keys(): string[] {
      return Array.from(state.entries.keys());
    },
  };

  CACHE_STATES.set(cache, state);
  return cache;
}

async function storeResponseIfEligible(
  state: InternalCacheState,
  key: string,
  url: string,
  method: string,
  response: Response,
  requestEpoch: number
): Promise<void> {
  if (!state.cacheStatuses.has(response.status) || state.maxEntries <= 0) {
    return;
  }

  let effectiveTtlMs = state.ttlMs;
  let effectiveSwrMs = state.staleWhileRevalidateMs;

  if (state.respectCacheControl) {
    const resCc = parseCacheControl(response.headers.get('cache-control'));
    if (resCc.noStore) {
      return;
    }
    if (resCc.maxAgeMs !== undefined) {
      effectiveTtlMs = resCc.maxAgeMs;
    }
    if (resCc.swrMs !== undefined) {
      effectiveSwrMs = resCc.swrMs;
    }
  }

  if (effectiveTtlMs <= 0 && effectiveSwrMs <= 0) {
    return;
  }

  const contentLengthRaw = response.headers.get('content-length');
  if (contentLengthRaw && /^\d+$/.test(contentLengthRaw.trim())) {
    if (Number(contentLengthRaw.trim()) > state.maxBodyBytes) {
      return;
    }
  }

  const body = NULL_BODY_STATUSES.has(response.status)
    ? new ArrayBuffer(0)
    : await response.clone().arrayBuffer();

  if (body.byteLength > state.maxBodyBytes) {
    return;
  }

  if (state.epoch !== requestEpoch) {
    return;
  }

  const createdAt = state.now();
  const expiresAt = createdAt + effectiveTtlMs;
  const staleUntil = expiresAt + effectiveSwrMs;
  const headers: Array<[string, string]> = [];
  response.headers.forEach((value, headerKey) => {
    headers.push([headerKey, value]);
  });

  setLru(state, key, {
    status: response.status,
    statusText: response.statusText,
    headers,
    body,
    meta: {
      key,
      url,
      method,
      status: response.status,
      createdAt,
      expiresAt,
      staleUntil,
      byteLength: body.byteLength,
    },
  });
}

function triggerBackgroundRevalidate(
  state: InternalCacheState,
  next: FetchLike,
  input: RequestInfo | URL,
  init: RequestInit | undefined,
  key: string,
  url: string,
  method: string
): void {
  if (state.revalidating.has(key)) {
    return;
  }

  state.revalidating.add(key);
  const requestEpoch = state.epoch;
  const bgInput = typeof Request !== 'undefined' && input instanceof Request ? input.clone() : input;
  const bgInit: RequestInit = { ...init, signal: undefined };

  void (async () => {
    try {
      const response = await next(bgInput, bgInit);
      await storeResponseIfEligible(state, key, url, method, response, requestEpoch);
    } catch (err) {
      state.onRevalidateError?.(err, { key, url });
    } finally {
      state.revalidating.delete(key);
    }
  })();
}

function resolveCacheState(cacheOrOptions?: CacheMiddlewareOptions): InternalCacheState {
  if (cacheOrOptions && typeof cacheOrOptions === 'object') {
    const existing = CACHE_STATES.get(cacheOrOptions as TransportCache);
    if (existing) {
      return existing;
    }
  }
  const created = createTransportCache(cacheOrOptions as TransportCacheOptions | undefined);
  return CACHE_STATES.get(created)!;
}

export function withCache(cacheOrOptions?: CacheMiddlewareOptions): FetchMiddleware {
  const state = resolveCacheState(cacheOrOptions);

  return (next) => async (input, init) => {
    const { url, method, headers, signal, credentials } = extractRequestMeta(input, init);

    if (!state.methods.has(method)) {
      return next(input, init);
    }

    if (signal?.aborted) {
      throw createAbortError(url, method, signal.reason);
    }

    const reqCc = state.respectCacheControl
      ? parseCacheControl(headers.get('cache-control'))
      : { noStore: false, noCache: false };

    if (reqCc.noStore) {
      return next(input, init);
    }

    const key = state.keyFn
      ? state.keyFn({ url, method, headers, credentials })
      : `${method}:${url}|cred=${credentials ?? ''}|auth=${headers.get('authorization') ?? ''}|accept=${headers.get('accept') ?? ''}`;

    if (key === null) {
      return next(input, init);
    }

    const bypassRead = reqCc.noCache || reqCc.maxAgeMs === 0;
    const now = state.now();
    const existing = bypassRead ? undefined : state.entries.get(key);

    if (existing && now < existing.meta.expiresAt) {
      touchLru(state.entries, key, existing);
      state.onHit?.({ key, url, stale: false });
      return buildResponseFromRecord(existing);
    }

    if (existing && now < existing.meta.staleUntil) {
      touchLru(state.entries, key, existing);
      state.onHit?.({ key, url, stale: true });
      triggerBackgroundRevalidate(state, next, input, init, key, url, method);
      return buildResponseFromRecord(existing);
    }

    state.onMiss?.({ key, url });
    const requestEpoch = state.epoch;
    const response = await next(input, init);
    await storeResponseIfEligible(state, key, url, method, response, requestEpoch);
    return response;
  };
}
