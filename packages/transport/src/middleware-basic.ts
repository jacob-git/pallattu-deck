import { TransportError } from './errors.js';
import { combineSignals, extractRequestMeta } from './signal.js';
import type { FetchMiddleware, HeadersProvider, TimeoutOptions } from './types.js';

const ABSOLUTE_URL_RE = /^[a-zA-Z][a-zA-Z\d+\-.]*:/;

function joinBaseUrl(baseUrl: string, path: string): string {
  if (ABSOLUTE_URL_RE.test(path) || path.startsWith('//')) {
    return path;
  }
  if (path === '') {
    return baseUrl;
  }
  const trimmedBase = baseUrl.replace(/\/+$/, '');
  if (path.startsWith('?') || path.startsWith('#')) {
    return `${trimmedBase}${path}`;
  }
  const trimmedPath = path.replace(/^\/+/, '');
  return trimmedBase === '' ? `/${trimmedPath}` : `${trimmedBase}/${trimmedPath}`;
}

export function withBaseUrl(baseUrl: string): FetchMiddleware {
  return (next) => (input, init) => {
    if (typeof input === 'string') {
      return next(joinBaseUrl(baseUrl, input), init);
    }
    return next(input, init);
  };
}

export function withHeaders(provider: HeadersProvider): FetchMiddleware {
  return (next) => async (input, init) => {
    const provided = typeof provider === 'function' ? await provider() : provider;
    const { headers } = extractRequestMeta(input, init);
    const defaults = new Headers(provided);
    defaults.forEach((value, key) => {
      if (!headers.has(key)) {
        headers.set(key, value);
      }
    });
    return next(input, { ...init, headers });
  };
}

export function withTimeout(options: number | TimeoutOptions): FetchMiddleware {
  const timeoutMs = typeof options === 'number' ? options : options.timeoutMs;
  const customMessage = typeof options === 'number' ? undefined : options.message;

  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RangeError('withTimeout requires a positive finite "timeoutMs" value.');
  }

  return (next) => async (input, init) => {
    const { url, method, signal: callerSignal } = extractRequestMeta(input, init);
    const timeoutController = new AbortController();
    const { signal, cleanup } = combineSignals([callerSignal, timeoutController.signal]);

    let timedOut = false;
    const message = customMessage ?? `Request timed out after ${timeoutMs}ms`;
    const timer = setTimeout(() => {
      timedOut = true;
      timeoutController.abort(new TransportError(message, { code: 'timeout', url, method }));
    }, timeoutMs);

    try {
      return await next(input, { ...init, signal });
    } catch (err) {
      if (timedOut && !callerSignal?.aborted) {
        throw new TransportError(message, {
          code: 'timeout',
          url,
          method,
          cause: err,
        });
      }
      throw err;
    } finally {
      clearTimeout(timer);
      cleanup();
    }
  };
}
