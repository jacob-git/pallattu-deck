import { createAbortError } from './errors.js';
import type { QueryParams } from './types.js';

export interface CombinedSignalResult {
  signal: AbortSignal | undefined;
  cleanup: () => void;
}

export function combineSignals(
  signals: ReadonlyArray<AbortSignal | null | undefined>
): CombinedSignalResult {
  const active: AbortSignal[] = [];
  for (const sig of signals) {
    if (sig) {
      active.push(sig);
    }
  }

  if (active.length === 0) {
    return { signal: undefined, cleanup: () => {} };
  }

  if (active.length === 1) {
    return { signal: active[0], cleanup: () => {} };
  }

  const controller = new AbortController();
  for (const sig of active) {
    if (sig.aborted) {
      controller.abort(sig.reason);
      return { signal: controller.signal, cleanup: () => {} };
    }
  }

  const listeners: Array<{ sig: AbortSignal; fn: () => void }> = [];
  const cleanup = (): void => {
    for (const entry of listeners) {
      entry.sig.removeEventListener('abort', entry.fn);
    }
    listeners.length = 0;
  };

  for (const sig of active) {
    const fn = (): void => {
      cleanup();
      controller.abort(sig.reason);
    };
    listeners.push({ sig, fn });
    sig.addEventListener('abort', fn, { once: true });
  }

  return { signal: controller.signal, cleanup };
}

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError(undefined, undefined, signal.reason));
  }
  if (ms <= 0) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(createAbortError(undefined, undefined, signal?.reason));
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface RequestMeta {
  url: string;
  method: string;
  headers: Headers;
  signal: AbortSignal | undefined;
  credentials: RequestCredentials | undefined;
}

export function extractRequestMeta(input: RequestInfo | URL, init?: RequestInit): RequestMeta {
  const isReq = typeof Request !== 'undefined' && input instanceof Request;
  const url = isReq ? input.url : input instanceof URL ? input.toString() : String(input);
  const method = (init?.method ?? (isReq ? input.method : 'GET')).toUpperCase();
  const headers = new Headers(init?.headers ?? (isReq ? input.headers : undefined));
  const rawSignal = init?.signal ?? (isReq ? input.signal : undefined);
  const signal = rawSignal ?? undefined;
  const credentials = init?.credentials ?? (isReq ? input.credentials : undefined);
  return { url, method, headers, signal, credentials };
}

export function appendQueryParams(url: string, query?: QueryParams): string {
  if (!query) {
    return url;
  }

  const hashIdx = url.indexOf('#');
  const hash = hashIdx >= 0 ? url.slice(hashIdx) : '';
  const withoutHash = hashIdx >= 0 ? url.slice(0, hashIdx) : url;

  const queryIdx = withoutHash.indexOf('?');
  const base = queryIdx >= 0 ? withoutHash.slice(0, queryIdx) : withoutHash;
  const params = new URLSearchParams(queryIdx >= 0 ? withoutHash.slice(queryIdx + 1) : '');

  for (const [key, rawValue] of Object.entries(query)) {
    if (Array.isArray(rawValue)) {
      for (const item of rawValue) {
        if (item !== null && item !== undefined) {
          params.append(key, String(item));
        }
      }
    } else if (rawValue !== null && rawValue !== undefined) {
      params.append(key, String(rawValue));
    }
  }

  const serialized = params.toString();
  return serialized ? `${base}?${serialized}${hash}` : `${base}${hash}`;
}
