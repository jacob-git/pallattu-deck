import {
  TransportError,
  createAbortError,
  isAbortError,
  parseRetryAfterMs,
} from './errors.js';
import { extractRequestMeta, sleep } from './signal.js';
import type {
  ConcurrencyOptions,
  DedupeOptions,
  FetchMiddleware,
  RetryOptions,
} from './types.js';

const DEFAULT_RETRY_METHODS = ['GET', 'HEAD', 'OPTIONS', 'PUT', 'DELETE'] as const;
const DEFAULT_RETRY_STATUSES = [408, 425, 429, 500, 502, 503, 504] as const;
const DEFAULT_DEDUPE_METHODS = ['GET', 'HEAD'] as const;

function computeBackoffDelay(
  attempt: number,
  baseDelayMs: number,
  maxDelayMs: number,
  jitter: boolean,
  random: () => number
): number {
  const exp = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt);
  if (!jitter) {
    return Math.round(exp);
  }
  return Math.round(exp * (0.5 + random() * 0.5));
}

async function cancelDiscardedBody(response: Response): Promise<void> {
  if (!response.body) {
    return;
  }
  try {
    await response.body.cancel();
  } catch (cancelErr) {
    // Discard cleanup failure must not mask the retry decision on an errored stream.
    void cancelErr;
  }
}

export function withRetry(options?: RetryOptions): FetchMiddleware {
  const maxRetries = Math.max(0, Math.floor(options?.maxRetries ?? 2));
  const baseDelayMs = Math.max(0, options?.baseDelayMs ?? 250);
  const maxDelayMs = Math.max(baseDelayMs, options?.maxDelayMs ?? 10_000);
  const maxRetryAfterMs = Math.max(0, options?.maxRetryAfterMs ?? 60_000);
  const jitter = options?.jitter ?? true;
  const retryWithIdempotencyKey = options?.retryWithIdempotencyKey ?? true;
  const respectRetryAfter = options?.respectRetryAfter ?? true;
  const random = options?.random ?? Math.random;
  const eligibleMethods = new Set(
    (options?.methods ?? DEFAULT_RETRY_METHODS).map((m) => m.toUpperCase())
  );
  const retryStatuses = new Set(options?.retryStatuses ?? DEFAULT_RETRY_STATUSES);

  return (next) => async (input, init) => {
    const { url, method, headers, signal: callerSignal } = extractRequestMeta(input, init);
    const eligible =
      eligibleMethods.has(method) || (retryWithIdempotencyKey && headers.has('idempotency-key'));

    if (!eligible || maxRetries === 0) {
      return next(input, init);
    }

    const isReq = typeof Request !== 'undefined' && input instanceof Request;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (callerSignal?.aborted) {
        throw createAbortError(url, method, callerSignal.reason);
      }

      const attemptInput = isReq && attempt < maxRetries ? input.clone() : input;

      try {
        const response = await next(attemptInput, init);
        if (attempt >= maxRetries || !retryStatuses.has(response.status)) {
          return response;
        }

        const retryAfterMs = respectRetryAfter
          ? parseRetryAfterMs(response.headers.get('retry-after'))
          : undefined;
        if (retryAfterMs !== undefined && retryAfterMs > maxRetryAfterMs) {
          return response;
        }

        if (
          options?.shouldRetry &&
          !options.shouldRetry({ attempt, maxRetries, method, url, response })
        ) {
          return response;
        }

        const delayMs =
          retryAfterMs !== undefined
            ? retryAfterMs
            : computeBackoffDelay(attempt, baseDelayMs, maxDelayMs, jitter, random);

        await cancelDiscardedBody(response);
        options?.onRetry?.({
          attempt: attempt + 1,
          maxRetries,
          method,
          url,
          response,
          delayMs,
        });
        await sleep(delayMs, callerSignal);
      } catch (err) {
        if (callerSignal?.aborted || isAbortError(err) || attempt >= maxRetries) {
          throw err;
        }
        if (
          options?.shouldRetry &&
          !options.shouldRetry({ attempt, maxRetries, method, url, error: err })
        ) {
          throw err;
        }

        const delayMs = computeBackoffDelay(attempt, baseDelayMs, maxDelayMs, jitter, random);
        options?.onRetry?.({
          attempt: attempt + 1,
          maxRetries,
          method,
          url,
          error: err,
          delayMs,
        });
        await sleep(delayMs, callerSignal);
      }
    }

    throw new TransportError('Retry attempts exhausted', { code: 'network', url, method });
  };
}

interface DedupeEntry {
  controller: AbortController;
  waiters: number;
  promise: Promise<Response>;
}

export function withDedupe(options?: DedupeOptions): FetchMiddleware {
  const eligibleMethods = new Set(
    (options?.methods ?? DEFAULT_DEDUPE_METHODS).map((m) => m.toUpperCase())
  );
  const inFlight = new Map<string, DedupeEntry>();

  return (next) => (input, init) => {
    const { url, method, headers, signal: callerSignal, credentials } = extractRequestMeta(
      input,
      init
    );

    if (!eligibleMethods.has(method)) {
      return next(input, init);
    }

    const key = options?.key
      ? options.key({ url, method, headers, credentials })
      : `${method}:${url}|cred=${credentials ?? ''}|auth=${headers.get('authorization') ?? ''}|accept=${headers.get('accept') ?? ''}`;

    if (key === null) {
      return next(input, init);
    }

    if (callerSignal?.aborted) {
      return Promise.reject(createAbortError(url, method, callerSignal.reason));
    }

    let entry = inFlight.get(key);
    if (!entry) {
      const controller = new AbortController();
      let created: DedupeEntry | undefined;
      const promise = (async () => {
        try {
          return await next(input, { ...init, signal: controller.signal });
        } finally {
          if (created && inFlight.get(key) === created) {
            inFlight.delete(key);
          }
        }
      })();
      created = { controller, waiters: 0, promise };
      inFlight.set(key, created);
      entry = created;
    }

    const activeEntry = entry;
    activeEntry.waiters += 1;

    return new Promise<Response>((resolve, reject) => {
      let settled = false;

      const onAbort = (): void => {
        if (settled) return;
        settled = true;
        activeEntry.waiters = Math.max(0, activeEntry.waiters - 1);
        if (activeEntry.waiters === 0) {
          if (inFlight.get(key) === activeEntry) {
            inFlight.delete(key);
          }
          activeEntry.controller.abort(callerSignal?.reason);
        }
        reject(createAbortError(url, method, callerSignal?.reason));
      };

      callerSignal?.addEventListener('abort', onAbort, { once: true });

      activeEntry.promise.then(
        (response) => {
          if (settled) return;
          settled = true;
          callerSignal?.removeEventListener('abort', onAbort);
          activeEntry.waiters = Math.max(0, activeEntry.waiters - 1);
          resolve(activeEntry.waiters > 0 ? response.clone() : response);
        },
        (err) => {
          if (settled) return;
          settled = true;
          callerSignal?.removeEventListener('abort', onAbort);
          activeEntry.waiters = Math.max(0, activeEntry.waiters - 1);
          reject(err);
        }
      );
    });
  };
}

interface QueueWaiter {
  grant: () => void;
  cancel: (err: unknown) => void;
}

export function withConcurrencyLimit(options: ConcurrencyOptions): FetchMiddleware {
  if (!Number.isFinite(options.maxConcurrent) || options.maxConcurrent < 1) {
    throw new RangeError('withConcurrencyLimit requires "maxConcurrent" >= 1.');
  }

  const maxConcurrent = Math.floor(options.maxConcurrent);
  const maxQueue = options.maxQueue;
  const queueTimeoutMs = options.queueTimeoutMs;

  let active = 0;
  const queue: QueueWaiter[] = [];

  const releaseSlot = (): void => {
    const nextWaiter = queue.shift();
    if (nextWaiter) {
      nextWaiter.grant();
      return;
    }
    active = Math.max(0, active - 1);
  };

  const acquireSlot = (
    url: string,
    method: string,
    callerSignal?: AbortSignal
  ): Promise<void> => {
    if (callerSignal?.aborted) {
      return Promise.reject(createAbortError(url, method, callerSignal.reason));
    }
    if (active < maxConcurrent) {
      active += 1;
      return Promise.resolve();
    }
    if (maxQueue !== undefined && queue.length >= maxQueue) {
      return Promise.reject(
        new TransportError(`Request queue limit (${maxQueue}) exceeded`, {
          code: 'network',
          url,
          method,
        })
      );
    }

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      const removeFromQueue = (): void => {
        const idx = queue.indexOf(waiter);
        if (idx >= 0) {
          queue.splice(idx, 1);
        }
      };

      const cleanup = (): void => {
        if (timer !== undefined) {
          clearTimeout(timer);
          timer = undefined;
        }
        callerSignal?.removeEventListener('abort', onAbort);
      };

      const onAbort = (): void => {
        if (settled) return;
        settled = true;
        removeFromQueue();
        cleanup();
        reject(createAbortError(url, method, callerSignal?.reason));
      };

      const waiter: QueueWaiter = {
        grant: () => {
          if (settled) {
            releaseSlot();
            return;
          }
          settled = true;
          cleanup();
          resolve();
        },
        cancel: (err: unknown) => {
          if (settled) return;
          settled = true;
          removeFromQueue();
          cleanup();
          reject(err);
        },
      };

      queue.push(waiter);
      callerSignal?.addEventListener('abort', onAbort, { once: true });

      if (queueTimeoutMs !== undefined && Number.isFinite(queueTimeoutMs) && queueTimeoutMs > 0) {
        timer = setTimeout(() => {
          waiter.cancel(
            new TransportError(`Queued request timed out after ${queueTimeoutMs}ms`, {
              code: 'timeout',
              url,
              method,
            })
          );
        }, queueTimeoutMs);
      }
    });
  };

  return (next) => async (input, init) => {
    const { url, method, signal: callerSignal } = extractRequestMeta(input, init);
    await acquireSlot(url, method, callerSignal);
    try {
      return await next(input, init);
    } finally {
      releaseSlot();
    }
  };
}
