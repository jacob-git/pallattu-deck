import { describe, expect, it } from 'vitest';
import {
  isAbortError,
  isTransportError,
  parseNdjsonStream,
  parseSseStream,
  streamNdjson,
  streamSse,
  type FetchLike,
  type SseEvent,
} from '../src/index.js';

function streamFromChunks(chunks: Array<string | Uint8Array>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      }
      controller.close();
    },
  });
}

describe('parseSseStream', () => {
  it('parses chunk-split UTF-8, BOM, CRLF/CR/LF, comments, multi-line data, id, and retry', async () => {
    const encoder = new TextEncoder();
    const multiByte = encoder.encode('data: café ☕\r');
    const part1 = multiByte.slice(0, 9);
    const part2 = multiByte.slice(9);

    const stream = streamFromChunks([
      '\uFEFF: heartbeat comment\r\n',
      'event: metric\n',
      'id: ev-1\n',
      'retry: 2500\n',
      'data: first line\r\n',
      'data: second line\n\n',
      part1,
      part2,
      '\n\n',
      'id: bad\0id\n',
      'data: after-null-id\n\n',
    ]);

    const events: Array<SseEvent<string>> = [];
    for await (const ev of parseSseStream(stream)) {
      events.push(ev);
    }

    expect(events).toEqual([
      {
        event: 'metric',
        id: 'ev-1',
        retryMs: 2500,
        data: 'first line\nsecond line',
      },
      {
        event: 'message',
        id: 'ev-1',
        data: 'café ☕',
      },
      {
        event: 'message',
        id: 'ev-1',
        data: 'after-null-id',
      },
    ]);
  });

  it('cancels underlying reader when consumer breaks early', async () => {
    let cancelled = false;
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: one\n\ndata: two\n\n'));
      },
      cancel() {
        cancelled = true;
      },
    });

    for await (const ev of parseSseStream(stream)) {
      expect(ev.data).toBe('one');
      break;
    }

    expect(cancelled).toBe(true);
  });
});

describe('streamSse', () => {
  it('supports POST with JSON body, parseData, and Last-Event-ID reconnection', async () => {
    const requests: Array<{ method: string; lastEventId: string | null; body: unknown }> = [];
    const encoder = new TextEncoder();
    let call = 0;

    const mockFetch: FetchLike = async (_input, init) => {
      call += 1;
      const headers = new Headers(init?.headers);
      requests.push({
        method: init?.method ?? 'GET',
        lastEventId: headers.get('last-event-id'),
        body: init?.body,
      });

      if (call === 1) {
        let sentFirst = false;
        const stream = new ReadableStream<Uint8Array>({
          pull(controller) {
            if (!sentFirst) {
              sentFirst = true;
              controller.enqueue(encoder.encode('id: 10\nretry: 5\ndata: {"v":1}\n\n'));
              return;
            }
            controller.error(new Error('socket reset'));
          },
        });
        return new Response(stream, { status: 200 });
      }

      return new Response(streamFromChunks(['id: 11\ndata: {"v":2}\n\n']), { status: 200 });
    };

    const received: Array<SseEvent<{ v: number }>> = [];
    for await (const ev of streamSse<{ v: number }>(mockFetch, '/api/stream', {
      method: 'POST',
      body: { topic: 'revenue' },
      parseData: (raw) => JSON.parse(raw) as { v: number },
      reconnect: { maxRetries: 2, baseDelayMs: 2, jitter: false },
    })) {
      received.push(ev);
    }

    expect(received).toEqual([
      { event: 'message', id: '10', retryMs: 5, data: { v: 1 } },
      { event: 'message', id: '11', data: { v: 2 } },
    ]);
    expect(requests).toHaveLength(2);
    expect(requests[0]?.method).toBe('POST');
    expect(requests[0]?.body).toBe('{"topic":"revenue"}');
    expect(requests[0]?.lastEventId).toBeNull();
    expect(requests[1]?.lastEventId).toBe('10');
  });

  it('stops cleanly on 204 and does not reconnect on 401', async () => {
    const fetch204: FetchLike = async () => new Response(null, { status: 204 });
    const items: SseEvent[] = [];
    for await (const ev of streamSse(fetch204, '/sse', { reconnect: true })) {
      items.push(ev);
    }
    expect(items).toEqual([]);

    let calls401 = 0;
    const fetch401: FetchLike = async () => {
      calls401 += 1;
      return new Response('Unauthorized', { status: 401 });
    };

    await expect(
      (async () => {
        for await (const ev of streamSse(fetch401, '/sse', {
          reconnect: { maxRetries: 3, baseDelayMs: 1 },
        })) {
          void ev;
        }
      })()
    ).rejects.toSatisfy(
      (err: unknown) => isTransportError(err) && err.code === 'http' && err.status === 401
    );
    expect(calls401).toBe(1);
  });

  it('detects heartbeat stall timeouts and supports AbortSignal cancellation', async () => {
    const stallStream = new ReadableStream<Uint8Array>({
      start() {
        // Never enqueue or close to simulate a stalled stream.
      },
    });
    const fetchStall: FetchLike = async () => new Response(stallStream, { status: 200 });

    await expect(
      (async () => {
        for await (const ev of streamSse(fetchStall, '/stall', { heartbeatTimeoutMs: 20 })) {
          void ev;
        }
      })()
    ).rejects.toSatisfy((err: unknown) => isTransportError(err) && err.code === 'timeout');

    const controller = new AbortController();
    const abortableStream = new ReadableStream<Uint8Array>({
      start() {
        // Keep open until aborted.
      },
    });
    const fetchAbort: FetchLike = async () => new Response(abortableStream, { status: 200 });
    const task = (async () => {
      for await (const ev of streamSse(fetchAbort, '/abort', { signal: controller.signal })) {
        void ev;
      }
    })();
    controller.abort();
    await expect(task).rejects.toSatisfy(isAbortError);
  });
});

describe('parseNdjsonStream & streamNdjson', () => {
  it('parses split chunks, skips empty lines, handles trailing line without newline', async () => {
    const stream = streamFromChunks([
      '{"id":1,"v":10}\n\n{"id":',
      '2,"v":20}\r\n{"id":3,"v":30}',
    ]);

    const rows: Array<{ id: number; v: number }> = [];
    for await (const row of parseNdjsonStream<{ id: number; v: number }>(stream)) {
      rows.push(row);
    }

    expect(rows).toEqual([
      { id: 1, v: 10 },
      { id: 2, v: 20 },
      { id: 3, v: 30 },
    ]);
  });

  it('handles parse errors via onParseError or throws TransportError(parse)', async () => {
    const badStream = streamFromChunks(['{"ok":1}\nbad-json\n{"ok":2}\n']);
    const errors: number[] = [];
    const recovered: Array<{ ok: number }> = [];

    for await (const row of parseNdjsonStream<{ ok: number }>(badStream, {
      onParseError: (_err, _line, lineNumber) => errors.push(lineNumber),
    })) {
      recovered.push(row);
    }
    expect(errors).toEqual([2]);
    expect(recovered).toEqual([{ ok: 1 }, { ok: 2 }]);

    const mockFetch: FetchLike = async () =>
      new Response(streamFromChunks(['{"ok":1}\nbad-json\n']), { status: 200 });

    await expect(
      (async () => {
        for await (const row of streamNdjson(mockFetch, '/ndjson')) {
          void row;
        }
      })()
    ).rejects.toSatisfy((err: unknown) => isTransportError(err) && err.code === 'parse');
  });
});
