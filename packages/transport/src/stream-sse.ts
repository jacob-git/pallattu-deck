import {
  TransportError,
  createAbortError,
  isAbortError,
  isTransportError,
} from './errors.js';
import { sleep } from './signal.js';
import {
  type LineSplitterState,
  cancelBody,
  openStreamResponse,
  readChunkWithTimeout,
  releaseReader,
  splitLinesIncremental,
} from './stream-common.js';
import type {
  FetchLike,
  SseEvent,
  SseParseOptions,
  SseStreamOptions,
  StreamReconnectOptions,
} from './types.js';

const DEFAULT_RECONNECT_STATUSES = [408, 425, 429, 500, 502, 503, 504] as const;

export async function* parseSseStream(
  stream: ReadableStream<Uint8Array>,
  options?: SseParseOptions
): AsyncGenerator<SseEvent<string>> {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8');
  const lineState: LineSplitterState = { buffer: '', trailingCr: false, bomChecked: false };

  let eventType = 'message';
  let dataLines: string[] = [];
  let lastEventId: string | undefined;
  let hasId = false;
  let retryMs: number | undefined;

  const processLine = (line: string): SseEvent<string> | undefined => {
    if (line === '') {
      if (dataLines.length === 0) {
        eventType = 'message';
        retryMs = undefined;
        return undefined;
      }
      const event: SseEvent<string> = {
        event: eventType || 'message',
        data: dataLines.join('\n'),
        ...(hasId ? { id: lastEventId } : {}),
        ...(retryMs !== undefined ? { retryMs } : {}),
      };
      eventType = 'message';
      dataLines = [];
      retryMs = undefined;
      return event;
    }

    if (line.startsWith(':')) {
      return undefined;
    }

    const colonIdx = line.indexOf(':');
    const field = colonIdx === -1 ? line : line.slice(0, colonIdx);
    let value = colonIdx === -1 ? '' : line.slice(colonIdx + 1);
    if (value.startsWith(' ')) {
      value = value.slice(1);
    }

    switch (field) {
      case 'event':
        eventType = value;
        break;
      case 'data':
        dataLines.push(value);
        break;
      case 'id':
        if (!value.includes('\0')) {
          lastEventId = value;
          hasId = true;
        }
        break;
      case 'retry':
        if (/^\d+$/.test(value)) {
          retryMs = Number(value);
        }
        break;
      default:
        break;
    }
    return undefined;
  };

  try {
    while (true) {
      const { done, value } = await readChunkWithTimeout(
        reader,
        options?.heartbeatTimeoutMs,
        options?.signal
      );

      if (done) {
        const tail = decoder.decode();
        const tailLines = splitLinesIncremental(tail, lineState);
        for (const line of tailLines) {
          const ev = processLine(line);
          if (ev) yield ev;
        }
        if (lineState.buffer !== '') {
          processLine(lineState.buffer);
        }
        break;
      }

      const decoded = decoder.decode(value, { stream: true });
      const lines = splitLinesIncremental(decoded, lineState);
      for (const line of lines) {
        const ev = processLine(line);
        if (ev) yield ev;
      }
    }
  } finally {
    await releaseReader(reader);
  }
}

function computeReconnectDelay(
  attempt: number,
  serverRetryMs: number | undefined,
  err: unknown,
  opts: StreamReconnectOptions
): number {
  if (isTransportError(err) && err.retryAfterMs !== undefined) {
    return err.retryAfterMs;
  }
  if (serverRetryMs !== undefined) {
    return serverRetryMs;
  }
  const base = Math.max(0, opts.baseDelayMs ?? 1000);
  const max = Math.max(base, opts.maxDelayMs ?? 30_000);
  const exp = Math.min(max, base * 2 ** attempt);
  if (opts.jitter === false) {
    return Math.round(exp);
  }
  const random = opts.random ?? Math.random;
  return Math.round(exp * (0.5 + random() * 0.5));
}

function isReconnectableError(err: unknown, retryStatuses: Set<number>): boolean {
  if (isAbortError(err)) {
    return false;
  }
  if (!isTransportError(err)) {
    return true;
  }
  if (err.code === 'parse') {
    return false;
  }
  if (err.code === 'http') {
    return err.status !== undefined && retryStatuses.has(err.status);
  }
  return err.code === 'network' || err.code === 'timeout' || err.code === 'stream';
}

function mapSseEvent<T>(
  rawEvent: SseEvent<string>,
  parseData: ((raw: string, event: SseEvent<string>) => T) | undefined,
  url: string,
  method: string
): SseEvent<T> {
  if (!parseData) {
    return rawEvent as unknown as SseEvent<T>;
  }
  try {
    const parsed = parseData(rawEvent.data, rawEvent);
    return {
      event: rawEvent.event,
      data: parsed,
      ...(rawEvent.id !== undefined ? { id: rawEvent.id } : {}),
      ...(rawEvent.retryMs !== undefined ? { retryMs: rawEvent.retryMs } : {}),
    };
  } catch (err) {
    if (isTransportError(err)) {
      throw err;
    }
    throw new TransportError(
      err instanceof Error ? err.message : 'Failed to parse SSE event data',
      { code: 'parse', url, method, body: rawEvent.data, cause: err }
    );
  }
}

export async function* streamSse<T = string>(
  fetchImpl: FetchLike,
  input: RequestInfo | URL,
  options?: SseStreamOptions<T>
): AsyncGenerator<SseEvent<T>> {
  const {
    query,
    parseData,
    heartbeatTimeoutMs,
    reconnect,
    lastEventId: initialLastEventId,
    ...requestOptions
  } = options ?? {};

  const signal = requestOptions.signal ?? undefined;
  const reconnectOpts: StreamReconnectOptions | undefined =
    reconnect === true ? {} : reconnect || undefined;
  const maxRetries = reconnectOpts ? Math.max(0, Math.floor(reconnectOpts.maxRetries ?? 5)) : 0;
  const retryStatuses = new Set(reconnectOpts?.retryStatuses ?? DEFAULT_RECONNECT_STATUSES);

  let lastEventId = initialLastEventId;
  let serverRetryMs: number | undefined;
  let attempt = 0;

  while (true) {
    if (signal?.aborted) {
      throw createAbortError(undefined, undefined, signal.reason);
    }

    const extraHeaders: Record<string, string> = { 'cache-control': 'no-cache' };
    if (lastEventId !== undefined) {
      extraHeaders['last-event-id'] = lastEventId;
    }

    try {
      const { response, url, method } = await openStreamResponse(
        fetchImpl,
        input,
        requestOptions,
        query,
        'text/event-stream',
        extraHeaders
      );

      if (response.status === 204) {
        await cancelBody(response);
        return;
      }

      if (!response.body) {
        throw new TransportError('SSE response has no body stream', {
          code: 'stream',
          status: response.status,
          url,
          method,
          response,
        });
      }

      for await (const rawEvent of parseSseStream(response.body, { signal, heartbeatTimeoutMs })) {
        attempt = 0;
        if (rawEvent.id !== undefined) {
          lastEventId = rawEvent.id;
        }
        if (rawEvent.retryMs !== undefined) {
          serverRetryMs = rawEvent.retryMs;
        }
        yield mapSseEvent(rawEvent, parseData, url, method);
      }

      return;
    } catch (err) {
      if (!reconnectOpts || attempt >= maxRetries || !isReconnectableError(err, retryStatuses)) {
        throw err;
      }
      const delayMs = computeReconnectDelay(attempt, serverRetryMs, err, reconnectOpts);
      attempt += 1;
      reconnectOpts.onReconnect?.({
        attempt,
        delayMs,
        ...(lastEventId !== undefined ? { lastEventId } : {}),
        error: err,
      });
      await sleep(delayMs, signal);
    }
  }
}
