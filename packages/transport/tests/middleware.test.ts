import { describe, expect, it, vi } from 'vitest';
import {
  composeFetch,
  createTransport,
  isAbortError,
  isTransportError,
  parseRetryAfterMs,
  withBaseUrl,
  withConcurrencyLimit,
  withDedupe,
  withHeaders,
  withRetry,
  withTimeout,
  type FetchLike,
  type FetchMiddleware,
} from '../src/index.js';

function jsonRes(data: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}

describe('composeFetch & basic middleware', () => {
  it('executes middleware outer-to-inner on request and inner-to-outer on response', async () => {
    const trace: string[] = [];
    const base: FetchLike = async () => {
      trace.push('base');
      return jsonRes({ ok: true });
    };
    const mw =
      (label: string): FetchMiddleware =>
      (next) =>
      async (input, init) => {
        trace.push(`${label}:in`);
        const res = await next(input, init);
        trace.push(`${label}:out`);
        return res;
      };

    const client = composeFetch(base, mw('A'), mw('B'));
    await client('/items');
    expect(trace).toEqual(['A:in', 'B:in', 'base', 'B:out', 'A:out']);
  });

  it('joins relative paths onto baseUrl while preserving path prefixes and absolute URLs', async () => {
    const seenUrls: string[] = [];
    const base: FetchLike = async (input) => {
      seenUrls.push(String(input));
      return jsonRes({});
    };

    const client = composeFetch(base, withBaseUrl('https://api.example.com/v2/'));
    await client('/orders');
    await client('users/42?active=true');
    await client('?page=2');
    await client('https://cdn.example.com/static.json');

    expect(seenUrls).toEqual([
      'https://api.example.com/v2/orders',
      'https://api.example.com/v2/users/42?active=true',
      'https://api.example.com/v2?page=2',
      'https://cdn.example.com/static.json',
    ]);
  });

  it('resolves static and async headers without overwriting per-request headers', async () => {
    const captured: Headers[] = [];
    const base: FetchLike = async (_input, init) => {
      captured.push(new Headers(init?.headers));
      return jsonRes({});
    };

    let counter = 0;
    const client = composeFetch(
      base,
      withHeaders(async () => {
        counter += 1;
        return { Authorization: `Bearer token-${counter}`, 'X-App': 'pallattu' };
      })
    );

    await client('/a');
    await client('/b', { headers: { Authorization: 'Bearer override' } });

    expect(captured[0]?.get('authorization')).toBe('Bearer token-1');
    expect(captured[0]?.get('x-app')).toBe('pallattu');
    expect(captured[1]?.get('authorization')).toBe('Bearer override');
    expect(captured[1]?.get('x-app')).toBe('pallattu');
  });

  it('createTransport wires baseUrl, headers, dedupe, concurrency, retry, and timeoutMs', async () => {
    let calls = 0;
    const client = createTransport({
      baseUrl: 'https://api.example.com/v1',
      headers: { 'X-Client': 'studio' },
      dedupe: true,
      concurrency: { maxConcurrent: 2 },
      retry: { maxRetries: 1, baseDelayMs: 1, jitter: false },
      timeoutMs: 1000,
      fetch: async (input, init) => {
        calls += 1;
        expect(String(input)).toBe('https://api.example.com/v1/metrics');
        expect(new Headers(init?.headers).get('x-client')).toBe('studio');
        return jsonRes({ calls });
      },
    });

    const [r1, r2] = await Promise.all([client('/metrics'), client('/metrics')]);
    expect(calls).toBe(1);
    expect(await r1.json()).toEqual({ calls: 1 });
    expect(await r2.json()).toEqual({ calls: 1 });
  });
});

describe('withTimeout', () => {
  it('rejects with TransportError(timeout) when request exceeds timeoutMs', async () => {
    const slow: FetchLike = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(init.signal?.reason ?? new DOMException('Aborted', 'AbortError'));
        });
      });

    const client = composeFetch(slow, withTimeout({ timeoutMs: 15, message: 'Too slow' }));
    await expect(client('/slow')).rejects.toSatisfy((err: unknown) => {
      return isTransportError(err) && err.code === 'timeout' && err.message === 'Too slow';
    });
  });

  it('preserves caller abort rather than misreporting timeout', async () => {
    const controller = new AbortController();
    const slow: FetchLike = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('User aborted', 'AbortError'));
        });
      });

    const client = composeFetch(slow, withTimeout(500));
    const p = client('/wait', { signal: controller.signal });
    controller.abort();

    await expect(p).rejects.toSatisfy((err: unknown) => isAbortError(err));
  });
});

describe('withRetry', () => {
  it('retries 503 responses with deterministic jitter and invokes onRetry', async () => {
    let attempts = 0;
    let bodyCancelled = false;
    const onRetry = vi.fn();

    const base: FetchLike = async () => {
      attempts += 1;
      if (attempts < 3) {
        const stream = new ReadableStream({
          cancel() {
            bodyCancelled = true;
          },
        });
        return new Response(stream, { status: 503 });
      }
      return jsonRes({ attempt: attempts });
    };

    const client = composeFetch(
      base,
      withRetry({
        maxRetries: 2,
        baseDelayMs: 2,
        maxDelayMs: 20,
        jitter: true,
        random: () => 0.5,
        onRetry,
      })
    );

    const res = await client('/flaky');
    expect(attempts).toBe(3);
    expect(bodyCancelled).toBe(true);
    expect(await res.json()).toEqual({ attempt: 3 });
    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(onRetry).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ attempt: 1, maxRetries: 2, delayMs: 2 })
    );
    expect(onRetry).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ attempt: 2, maxRetries: 2, delayMs: 3 })
    );
  });

  it('honors Retry-After seconds and respects maxRetryAfterMs cap', async () => {
    expect(parseRetryAfterMs('3')).toBe(3000);
    expect(parseRetryAfterMs('Wed, 21 Oct 2026 07:28:00 GMT', Date.parse('Wed, 21 Oct 2026 07:27:55 GMT'))).toBe(5000);
    expect(parseRetryAfterMs('invalid')).toBeUndefined();

    let calls = 0;
    const base: FetchLike = async () => {
      calls += 1;
      return new Response('rate limited', {
        status: 429,
        headers: { 'Retry-After': '120' },
      });
    };

    const client = composeFetch(
      base,
      withRetry({ maxRetries: 2, maxRetryAfterMs: 1000 })
    );

    const res = await client('/limited');
    expect(calls).toBe(1);
    expect(res.status).toBe(429);
  });

  it('does not retry POST unless Idempotency-Key header is present', async () => {
    let calls = 0;
    const base: FetchLike = async () => {
      calls += 1;
      return new Response('err', { status: 503 });
    };

    const client = composeFetch(base, withRetry({ maxRetries: 2, baseDelayMs: 1, jitter: false }));

    const r1 = await client('/orders', { method: 'POST' });
    expect(r1.status).toBe(503);
    expect(calls).toBe(1);

    calls = 0;
    const r2 = await client('/orders', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'order-123' },
    });
    expect(r2.status).toBe(503);
    expect(calls).toBe(3);
  });

  it('stops immediately on caller abort', async () => {
    let calls = 0;
    const controller = new AbortController();
    const base: FetchLike = async () => {
      calls += 1;
      controller.abort();
      throw new DOMException('Aborted', 'AbortError');
    };

    const client = composeFetch(base, withRetry({ maxRetries: 3, baseDelayMs: 1 }));
    await expect(client('/x', { signal: controller.signal })).rejects.toSatisfy(isAbortError);
    expect(calls).toBe(1);
  });
});

describe('withDedupe', () => {
  it('coalesces concurrent identical GETs and clones responses cleanly per caller', async () => {
    let calls = 0;
    const base: FetchLike = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 10));
      return jsonRes({ value: 42 });
    };

    const client = composeFetch(base, withDedupe());
    const [r1, r2, r3] = await Promise.all([
      client('/data'),
      client('/data'),
      client('/data'),
    ]);

    expect(calls).toBe(1);
    expect(await r1.json()).toEqual({ value: 42 });
    expect(await r2.json()).toEqual({ value: 42 });
    expect(await r3.json()).toEqual({ value: 42 });
  });

  it('isolates cache keys by Authorization header and bypasses POST', async () => {
    let calls = 0;
    const base: FetchLike = async (_input, init) => {
      calls += 1;
      return jsonRes({ auth: new Headers(init?.headers).get('authorization'), calls });
    };

    const client = composeFetch(base, withDedupe());
    const [a, b] = await Promise.all([
      client('/me', { headers: { Authorization: 'Bearer A' } }),
      client('/me', { headers: { Authorization: 'Bearer B' } }),
    ]);

    expect(calls).toBe(2);
    expect(await a.json()).toMatchObject({ auth: 'Bearer A' });
    expect(await b.json()).toMatchObject({ auth: 'Bearer B' });

    await Promise.all([
      client('/submit', { method: 'POST' }),
      client('/submit', { method: 'POST' }),
    ]);
    expect(calls).toBe(4);
  });

  it('keeps upstream alive when one waiter aborts, and aborts upstream when all waiters abort', async () => {
    let upstreamAborted = false;
    let releaseUpstream!: () => void;

    const base: FetchLike = (_input, init) =>
      new Promise((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          upstreamAborted = true;
          reject(new DOMException('Upstream aborted', 'AbortError'));
        });
        releaseUpstream = () => resolve(jsonRes({ ok: true }));
      });

    const client = composeFetch(base, withDedupe());
    const c1 = new AbortController();
    const c2 = new AbortController();

    const p1 = client('/shared', { signal: c1.signal });
    const p2 = client('/shared', { signal: c2.signal });

    c1.abort();
    await expect(p1).rejects.toSatisfy(isAbortError);
    expect(upstreamAborted).toBe(false);

    releaseUpstream();
    const r2 = await p2;
    expect(await r2.json()).toEqual({ ok: true });

    // Now test aborting all waiters aborts upstream
    upstreamAborted = false;
    const c3 = new AbortController();
    const c4 = new AbortController();
    const p3 = client('/shared2', { signal: c3.signal });
    const p4 = client('/shared2', { signal: c4.signal });

    c3.abort();
    expect(upstreamAborted).toBe(false);
    c4.abort();
    await expect(p3).rejects.toSatisfy(isAbortError);
    await expect(p4).rejects.toSatisfy(isAbortError);
    expect(upstreamAborted).toBe(true);
  });
});

describe('withConcurrencyLimit', () => {
  it('caps in-flight requests in FIFO order and skips aborted queued waiters', async () => {
    let active = 0;
    let maxObserved = 0;
    const started: string[] = [];
    const resolvers = new Map<string, () => void>();

    const base: FetchLike = (input) => {
      const url = String(input);
      started.push(url);
      active += 1;
      maxObserved = Math.max(maxObserved, active);
      return new Promise<Response>((resolve) => {
        resolvers.set(url, () => {
          active -= 1;
          resolve(jsonRes({ url }));
        });
      });
    };

    const client = composeFetch(base, withConcurrencyLimit({ maxConcurrent: 2 }));

    const abortSecond = new AbortController();
    const p1 = client('/1');
    const p2 = client('/2');
    const p3 = client('/3', { signal: abortSecond.signal });
    const p4 = client('/4');

    await Promise.resolve();
    expect(started).toEqual(['/1', '/2']);
    expect(maxObserved).toBe(2);

    abortSecond.abort();
    await expect(p3).rejects.toSatisfy(isAbortError);

    resolvers.get('/1')?.();
    await p1;
    await Promise.resolve();
    expect(started).toEqual(['/1', '/2', '/4']);

    resolvers.get('/2')?.();
    resolvers.get('/4')?.();
    await Promise.all([p2, p4]);
    expect(maxObserved).toBe(2);
  });

  it('rejects when maxQueue or queueTimeoutMs is exceeded', async () => {
    let releaseFirst!: () => void;
    const base: FetchLike = () =>
      new Promise<Response>((resolve) => {
        releaseFirst = () => resolve(jsonRes({ ok: true }));
      });

    const client = composeFetch(
      base,
      withConcurrencyLimit({ maxConcurrent: 1, maxQueue: 1, queueTimeoutMs: 25 })
    );

    const p1 = client('/1');
    const p2 = client('/2');
    const p3 = client('/3');

    await expect(p3).rejects.toSatisfy(
      (err: unknown) => isTransportError(err) && err.code === 'network'
    );
    await expect(p2).rejects.toSatisfy(
      (err: unknown) => isTransportError(err) && err.code === 'timeout'
    );

    releaseFirst();
    await p1;
  });
});
