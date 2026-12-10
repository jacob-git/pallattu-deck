import { isAbortError } from './errors.js';
import { fetchJson } from './json.js';
import { combineSignals } from './signal.js';
import type {
  FetchLike,
  HttpAsyncQueryAdapter,
  HttpAsyncQueryAdapterOptions,
  HttpAsyncQueryContext,
  HttpRemoteRowSource,
  HttpRemoteRowSourceOptions,
  HttpRemoteRowSourceRequest,
  HttpRemoteRowSourceResult,
  JsonRequestOptions,
  StreamSinkOptions,
  StreamSubscription,
} from './types.js';

function defaultFetch(): FetchLike {
  return (input, init) => globalThis.fetch(input, init);
}

export function createHttpRemoteRowSource<
  TReq extends HttpRemoteRowSourceRequest = HttpRemoteRowSourceRequest,
  TRes = HttpRemoteRowSourceResult,
>(options: HttpRemoteRowSourceOptions<TReq, TRes>): HttpRemoteRowSource<TReq, TRes> {
  const fetchImpl = options.fetch ?? defaultFetch();
  const method = options.method ?? 'POST';

  return {
    ...(options.blockSize !== undefined ? { blockSize: options.blockSize } : {}),
    ...(options.maxCachedBlocks !== undefined
      ? { maxCachedBlocks: options.maxCachedBlocks }
      : {}),
    getRows: async (request: TReq): Promise<TRes> => {
      const { signal, ...payload } = request;
      const cleanPayload = payload as Omit<TReq, 'signal'>;
      const custom = options.buildRequest?.(cleanPayload);
      const targetUrl = custom?.url ?? options.url;

      const init: JsonRequestOptions = custom?.init
        ? {
            ...custom.init,
            ...(options.headers && !custom.init.headers ? { headers: options.headers } : {}),
            signal: custom.init.signal ?? signal,
          }
        : method === 'GET'
          ? {
              method: 'GET',
              headers: options.headers,
              query: { payload: JSON.stringify(cleanPayload) },
              signal,
            }
          : {
              method: 'POST',
              headers: options.headers,
              body: cleanPayload,
              signal,
            };

      const raw = await fetchJson<unknown>(fetchImpl, targetUrl, init);
      return options.mapResponse ? options.mapResponse(raw, cleanPayload) : (raw as TRes);
    },
  };
}

export function createHttpAsyncQueryAdapter<
  TSpec = Record<string, unknown>,
  TFilter = unknown,
  TResult = Record<string, unknown>,
>(
  options: HttpAsyncQueryAdapterOptions<TSpec, TFilter, TResult>
): HttpAsyncQueryAdapter<TSpec, TFilter, TResult> {
  const fetchImpl = options.fetch ?? defaultFetch();
  const method = options.method ?? 'POST';

  return async (
    spec: TSpec,
    globalFilters: TFilter[],
    context?: HttpAsyncQueryContext
  ): Promise<TResult> => {
    const custom = options.buildRequest?.(spec, globalFilters);
    const targetUrl = custom?.url ?? options.url;

    const init: JsonRequestOptions = custom?.init
      ? {
          ...custom.init,
          ...(options.headers && !custom.init.headers ? { headers: options.headers } : {}),
          signal: custom.init.signal ?? context?.signal,
        }
      : method === 'GET'
        ? {
            method: 'GET',
            headers: options.headers,
            query: {
              spec: JSON.stringify(spec),
              globalFilters: JSON.stringify(globalFilters),
            },
            signal: context?.signal,
          }
        : {
            method: 'POST',
            headers: options.headers,
            body: { spec, globalFilters },
            signal: context?.signal,
          };

    const raw = await fetchJson<unknown>(fetchImpl, targetUrl, init);
    return options.mapResponse ? options.mapResponse(raw) : (raw as TResult);
  };
}

export function connectStreamToSink<T>(
  streamSource: AsyncIterable<T> | ((signal: AbortSignal) => AsyncIterable<T>),
  options: StreamSinkOptions<T>
): StreamSubscription {
  const controller = new AbortController();
  const { signal, cleanup } = combineSignals([options.signal, controller.signal]);
  const effectiveSignal = signal ?? controller.signal;

  let active = !effectiveSignal.aborted;
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  let batch: T[] = [];

  const clearFlushTimer = (): void => {
    if (flushTimer !== undefined) {
      clearTimeout(flushTimer);
      flushTimer = undefined;
    }
  };

  const flushBatch = (): void => {
    clearFlushTimer();
    if (batch.length === 0) {
      return;
    }
    const items = batch;
    batch = [];
    options.onBatch?.(items);
  };

  const scheduleFlush = (): void => {
    const windowMs = options.batchWindowMs ?? 0;
    if (windowMs <= 0) {
      flushBatch();
      return;
    }
    if (flushTimer === undefined) {
      flushTimer = setTimeout(() => {
        flushTimer = undefined;
        if (active) {
          flushBatch();
        }
      }, windowMs);
    }
  };

  const stop = (): void => {
    if (!active && controller.signal.aborted) {
      return;
    }
    active = false;
    batch = [];
    clearFlushTimer();
    controller.abort();
  };

  const done = (async () => {
    if (effectiveSignal.aborted) {
      active = false;
      cleanup();
      return;
    }

    try {
      const iterable =
        typeof streamSource === 'function' ? streamSource(effectiveSignal) : streamSource;

      for await (const item of iterable) {
        if (!active || effectiveSignal.aborted) {
          break;
        }
        options.onItem?.(item);
        if (options.onBatch) {
          batch.push(item);
          if (
            options.maxBatchSize !== undefined &&
            options.maxBatchSize > 0 &&
            batch.length >= options.maxBatchSize
          ) {
            flushBatch();
          } else {
            scheduleFlush();
          }
        }
      }

      if (active && !effectiveSignal.aborted) {
        flushBatch();
        active = false;
        options.onComplete?.();
      }
    } catch (err) {
      const wasAborted = !active || effectiveSignal.aborted || isAbortError(err);
      active = false;
      batch = [];
      clearFlushTimer();
      if (!wasAborted) {
        options.onError?.(err);
      }
    } finally {
      active = false;
      clearFlushTimer();
      cleanup();
    }
  })();

  return {
    stop,
    done,
    isActive: () => active,
  };
}
