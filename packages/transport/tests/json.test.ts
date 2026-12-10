import { describe, expect, it } from 'vitest';
import { fetchJson, isTransportError, type FetchLike } from '../src/index.js';

describe('fetchJson', () => {
  it('serializes JSON bodies, appends query params preserving hashes, and parses JSON', async () => {
    let seenUrl = '';
    let seenMethod = '';
    let seenHeaders: Headers | undefined;
    let seenBody: BodyInit | null | undefined;

    const mockFetch: FetchLike = async (input, init) => {
      seenUrl = String(input);
      seenMethod = init?.method ?? 'GET';
      seenHeaders = new Headers(init?.headers);
      seenBody = init?.body;
      return new Response(JSON.stringify({ id: 9, ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    const result = await fetchJson<{ id: number; ok: boolean }>(
      mockFetch,
      '/api/orders?view=summary#top',
      {
        method: 'POST',
        query: { region: ['NA', 'EMEA'], limit: 50, ignore: undefined },
        body: { status: 'open' },
      }
    );

    expect(result).toEqual({ id: 9, ok: true });
    expect(seenUrl).toBe('/api/orders?view=summary&region=NA&region=EMEA&limit=50#top');
    expect(seenMethod).toBe('POST');
    expect(seenHeaders?.get('content-type')).toBe('application/json');
    expect(seenHeaders?.get('accept')).toBe('application/json');
    expect(seenBody).toBe('{"status":"open"}');
  });

  it('handles 204 No Content and empty response bodies', async () => {
    const mockFetch: FetchLike = async () => new Response(null, { status: 204 });
    const res = await fetchJson(mockFetch, '/api/ping', { method: 'DELETE' });
    expect(res).toBeUndefined();
  });

  it('throws TransportError(http) with parsed JSON or text error body and Retry-After', async () => {
    const jsonErrFetch: FetchLike = async () =>
      new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
        status: 429,
        statusText: 'Too Many Requests',
        headers: {
          'content-type': 'application/json',
          'retry-after': '5',
        },
      });

    await expect(fetchJson(jsonErrFetch, '/api/query')).rejects.toSatisfy((err: unknown) => {
      return (
        isTransportError(err) &&
        err.code === 'http' &&
        err.status === 429 &&
        err.retryAfterMs === 5000 &&
        typeof err.body === 'object' &&
        (err.body as { error: string }).error === 'Rate limit exceeded'
      );
    });

    const textErrFetch: FetchLike = async () =>
      new Response('Bad gateway', { status: 502, statusText: 'Bad Gateway' });

    await expect(fetchJson(textErrFetch, '/api/query')).rejects.toSatisfy((err: unknown) => {
      return isTransportError(err) && err.code === 'http' && err.status === 502 && err.body === 'Bad gateway';
    });
  });

  it('throws TransportError(parse) on invalid JSON or failed validator', async () => {
    const badJsonFetch: FetchLike = async () =>
      new Response('{not-json', { status: 200, headers: { 'content-type': 'application/json' } });

    await expect(fetchJson(badJsonFetch, '/api/bad')).rejects.toSatisfy(
      (err: unknown) => isTransportError(err) && err.code === 'parse'
    );

    const validJsonFetch: FetchLike = async () =>
      new Response(JSON.stringify({ count: 'wrong' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });

    await expect(
      fetchJson(validJsonFetch, '/api/check', {
        validate: (data) => {
          const obj = data as { count: unknown };
          if (typeof obj.count !== 'number') {
            throw new Error('Expected numeric count');
          }
          return obj as { count: number };
        },
      })
    ).rejects.toSatisfy(
      (err: unknown) =>
        isTransportError(err) &&
        err.code === 'parse' &&
        err.message === 'Expected numeric count'
    );
  });
});
