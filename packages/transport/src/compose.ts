import { withCache } from './cache.js';
import {
  withBaseUrl,
  withHeaders,
  withTimeout,
} from './middleware-basic.js';
import {
  withConcurrencyLimit,
  withDedupe,
  withRetry,
} from './middleware-traffic.js';
import type { CreateTransportOptions, FetchLike, FetchMiddleware } from './types.js';

export function composeFetch(baseFetch: FetchLike, ...middlewares: FetchMiddleware[]): FetchLike {
  return middlewares.reduceRight<FetchLike>((next, middleware) => middleware(next), baseFetch);
}

export function createTransport(options?: CreateTransportOptions): FetchLike {
  const baseFetch: FetchLike =
    options?.fetch ?? ((input, init) => globalThis.fetch(input, init));

  const middlewares: FetchMiddleware[] = [];

  if (options?.baseUrl) {
    middlewares.push(withBaseUrl(options.baseUrl));
  }
  if (options?.headers) {
    middlewares.push(withHeaders(options.headers));
  }
  if (options?.cache) {
    middlewares.push(withCache(options.cache === true ? undefined : options.cache));
  }
  if (options?.dedupe) {
    middlewares.push(withDedupe(options.dedupe === true ? undefined : options.dedupe));
  }
  if (options?.concurrency) {
    middlewares.push(withConcurrencyLimit(options.concurrency));
  }
  if (options?.retry) {
    middlewares.push(withRetry(options.retry === true ? undefined : options.retry));
  }
  if (options?.timeoutMs !== undefined) {
    middlewares.push(withTimeout(options.timeoutMs));
  }
  if (options?.middleware && options.middleware.length > 0) {
    middlewares.push(...options.middleware);
  }

  return composeFetch(baseFetch, ...middlewares);
}
