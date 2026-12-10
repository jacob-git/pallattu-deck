import { describe, expect, it, vi } from 'vitest';
import {
  composeFetch,
  createTransport,
  createTransportCache,
  withCache,
  type FetchLike,
} from '../src/index.js';

function jsonRes(data: unknown, init?: ResponseInit): Response {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { 'content-type': 'application/json' },
    ...init,
  });
}

describe('createTransportCache & withCache', () => {
  it('serves fresh TTL hits without network calls and allows independent body reads', async () => {
    let clock = 1000;
    let calls = 0;
    const onHit = vi.fn();
    const onMiss = vi.fn();

    const base: FetchLike = async () => {
      calls += 1;
      return jsonRes({ calls });
    };

    const cache = createTransportCache({
      ttlMs: 5000,
      now: () => clock,
      onHit,
      onMiss,
    });
    const client = composeFetch(base, withCache(cache));

    const r1 = await client('/summary');
    const r2 = await client('/summary');
    const r3 = await client('/summary');

    expect(calls).toBe(1);
    expect(await r1.json()).toEqual({ calls: 1 });
    expect(await r2.json()).toEqual({ calls: 1 });
    expect(await r3.json()).toEqual({ calls: 1 });
    expect(onMiss).toHaveBeenCalledTimes(1);
    expect(onHit).toHaveBeenCalledTimes(2);
    expect(onHit).toHaveBeenLastCalledWith({
      key: expect.stringContaining('GET:/summary'),
      url: '/summary',
      stale: false,
    });

    // Advance past TTL -> fresh fetch
    clock += 6000;
    const r4 = await client('/summary');
    expect(calls).toBe(2);
    expect(await r4.json()).toEqual({ calls: 2 });
  });

  it('supports stale-while-revalidate with deduplicated background refresh and error hook', async () => {
    let clock = 1000;
    let calls = 0;
    let releaseRefresh!: () => void;
    const onHit = vi.fn();
    const onRevalidateError = vi.fn();

    const base: FetchLike = async () => {
      calls += 1;
      if (calls === 1) {
        return jsonRes({ version: 1 });
      }
      if (calls === 2) {
        return new Promise<Response>((resolve) => {
          releaseRefresh = () => resolve(jsonRes({ version: 2 }));
        });
      }
      throw new Error('background boom');
    };

    const cache = createTransportCache({
      ttlMs: 1000,
      staleWhileRevalidateMs: 5000,
      now: () => clock,
      onHit,
      onRevalidateError,
    });
    const client = composeFetch(base, withCache(cache));

    expect(await (await client('/feed')).json()).toEqual({ version: 1 });
    expect(calls).toBe(1);

    // Move into stale window -> two rapid reads should both get version 1 immediately and trigger 1 refresh
    clock += 2000;
    const [s1, s2] = await Promise.all([client('/feed'), client('/feed')]);
    expect(await s1.json()).toEqual({ version: 1 });
    expect(await s2.json()).toEqual({ version: 1 });
    expect(calls).toBe(2);
    expect(onHit).toHaveBeenCalledWith(expect.objectContaining({ stale: true }));

    releaseRefresh();
    await new Promise((r) => setTimeout(r, 10));

    // Next read gets the refreshed version 2
    const fresh = await client('/feed');
    expect(await fresh.json()).toEqual({ version: 2 });
    expect(calls).toBe(2);

    // Move into stale window again and let background refresh fail safely via onRevalidateError
    clock += 2000;
    const staleFallback = await client('/feed');
    expect(await staleFallback.json()).toEqual({ version: 2 });
    await new Promise((r) => setTimeout(r, 10));
    expect(onRevalidateError).toHaveBeenCalledTimes(1);
    expect(onRevalidateError.mock.calls[0]?.[0]).toBeInstanceOf(Error);
  });

  it('respects Cache-Control directives on requests and responses', async () => {
    let clock = 1000;
    let calls = 0;
    const base: FetchLike = async (input) => {
      calls += 1;
      const url = String(input);
      if (url === '/secret') {
        return jsonRes({ calls }, { headers: { 'cache-control': 'no-store' } });
      }
      if (url === '/short') {
        return jsonRes({ calls }, { headers: { 'cache-control': 'max-age=1' } });
      }
      return jsonRes({ calls });
    };

    const client = composeFetch(
      base,
      withCache({ ttlMs: 60_000, now: () => clock })
    );

    // Response no-store is never cached
    await client('/secret');
    await client('/secret');
    expect(calls).toBe(2);

    // Response max-age=1 overrides default 60s TTL
    await client('/short');
    await client('/short');
    expect(calls).toBe(3);
    clock += 1500;
    await client('/short');
    expect(calls).toBe(4);

    // Request no-cache bypasses read but updates cache
    await client('/item');
    await client('/item', { headers: { 'cache-control': 'no-cache' } });
    expect(calls).toBe(6);
    const cachedAfterNoCache = await client('/item');
    expect(calls).toBe(6);
    expect(await cachedAfterNoCache.json()).toEqual({ calls: 6 });

    // Request no-store bypasses both read and write
    await client('/nostore', { headers: { 'cache-control': 'no-store' } });
    await client('/nostore');
    expect(calls).toBe(8);
  });

  it('isolates cache keys by Authorization and bypasses non-GET methods', async () => {
    let calls = 0;
    const base: FetchLike = async (_input, init) => {
      calls += 1;
      return jsonRes({ auth: new Headers(init?.headers).get('authorization'), calls });
    };

    const client = composeFetch(base, withCache({ ttlMs: 10_000 }));

    const a1 = await client('/me', { headers: { Authorization: 'Bearer A' } });
    const a2 = await client('/me', { headers: { Authorization: 'Bearer A' } });
    const b1 = await client('/me', { headers: { Authorization: 'Bearer B' } });

    expect(calls).toBe(2);
    expect(await a1.json()).toMatchObject({ auth: 'Bearer A', calls: 1 });
    expect(await a2.json()).toMatchObject({ auth: 'Bearer A', calls: 1 });
    expect(await b1.json()).toMatchObject({ auth: 'Bearer B', calls: 2 });

    await client('/me', { method: 'POST' });
    await client('/me', { method: 'POST' });
    expect(calls).toBe(4);
  });

  it('evicts least-recently-used entries when maxEntries is reached', async () => {
    let calls = 0;
    const base: FetchLike = async (input) => {
      calls += 1;
      return jsonRes({ url: String(input), calls });
    };

    const cache = createTransportCache({ maxEntries: 2, ttlMs: 60_000 });
    const client = composeFetch(base, withCache(cache));

    await client('/1');
    await client('/2');
    expect(cache.size()).toBe(2);

    // Touch /1 so /2 becomes LRU
    await client('/1');
    expect(calls).toBe(2);

    // Adding /3 evicts /2, keeping /1 and /3
    await client('/3');
    expect(cache.size()).toBe(2);
    await client('/1');
    expect(calls).toBe(3);
    await client('/2');
    expect(calls).toBe(4);
  });

  it('skips oversized payloads above maxBodyBytes and caches 204 cleanly', async () => {
    let calls = 0;
    const base: FetchLike = async (input) => {
      calls += 1;
      if (String(input) === '/empty') {
        return new Response(null, { status: 204 });
      }
      return jsonRes({ payload: '12345678901234567890' });
    };

    const cache = createTransportCache({ maxBodyBytes: 10, ttlMs: 10_000 });
    const client = composeFetch(base, withCache(cache));

    const empty1 = await client('/empty');
    const empty2 = await client('/empty');
    expect(empty1.status).toBe(204);
    expect(empty2.status).toBe(204);
    expect(calls).toBe(1);

    const big1 = await client('/big');
    const big2 = await client('/big');
    expect((await big1.json()).payload).toBe('12345678901234567890');
    expect((await big2.json()).payload).toBe('12345678901234567890');
    expect(calls).toBe(3);
  });

  it('invalidates by string, RegExp, or predicate and prevents stale writes across invalidation epoch', async () => {
    let clock = 1000;
    let calls = 0;

    const base: FetchLike = async (input) => {
      calls += 1;
      return jsonRes({ url: String(input), v: calls });
    };

    const cache = createTransportCache({
      ttlMs: 1000,
      staleWhileRevalidateMs: 5000,
      now: () => clock,
    });
    const client = composeFetch(base, withCache(cache));

    await client('/orders/1');
    await client('/orders/2');
    await client('/users/1');
    expect(cache.size()).toBe(3);

    expect(cache.invalidate('/orders')).toBe(2);
    expect(cache.size()).toBe(1);

    expect(cache.invalidate(/users/)).toBe(1);
    expect(cache.size()).toBe(0);

    // Verify epoch guard prevents an in-flight background revalidation from repopulating after clear()
    let resolveDelayed!: () => void;
    let delayedCalls = 0;
    const delayedFetch: FetchLike = async () => {
      delayedCalls += 1;
      if (delayedCalls === 1) {
        return jsonRes({ v: 1 });
      }
      return new Promise<Response>((resolve) => {
        resolveDelayed = () => resolve(jsonRes({ v: 2 }));
      });
    };

    let epochClock = 1000;
    const epochCache = createTransportCache({
      ttlMs: 1000,
      staleWhileRevalidateMs: 5000,
      now: () => epochClock,
    });
    const epochClient = composeFetch(delayedFetch, withCache(epochCache));

    await epochClient('/orders');
    epochClock += 2000;
    await epochClient('/orders'); // triggers background revalidation #2
    epochCache.clear(); // invalidates while revalidation #2 is in-flight
    resolveDelayed();
    await new Promise((r) => setTimeout(r, 10));

    // Cache must remain empty instead of storing pre-invalidation response
    expect(epochCache.size()).toBe(0);
  });

  it('integrates cache + dedupe inside createTransport()', async () => {
    let calls = 0;
    const cache = createTransportCache({ ttlMs: 10_000 });
    const client = createTransport({
      cache,
      dedupe: true,
      fetch: async () => {
        calls += 1;
        await new Promise((r) => setTimeout(r, 10));
        return jsonRes({ calls });
      },
    });

    // Concurrent misses coalesce via dedupe -> 1 call
    await Promise.all([client('/metrics'), client('/metrics')]);
    expect(calls).toBe(1);

    // Subsequent call hits cache -> still 1 call
    const cached = await client('/metrics');
    expect(calls).toBe(1);
    expect(await cached.json()).toEqual({ calls: 1 });

    cache.invalidate((meta) => meta.url.endsWith('/metrics'));
    await client('/metrics');
    expect(calls).toBe(2);
  });
});
