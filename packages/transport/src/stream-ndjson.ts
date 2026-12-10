import { TransportError, isTransportError } from './errors.js';
import {
  type LineSplitterState,
  openStreamResponse,
  readChunkWithTimeout,
  releaseReader,
  splitLinesIncremental,
} from './stream-common.js';
import type { FetchLike, NdjsonParseOptions, NdjsonStreamOptions } from './types.js';

export async function* parseNdjsonStream<T = unknown>(
  stream: ReadableStream<Uint8Array>,
  options?: NdjsonParseOptions<T>
): AsyncGenerator<T> {
  const reader = stream.getReader();
  const decoder = new TextDecoder('utf-8');
  const lineState: LineSplitterState = { buffer: '', trailingCr: false, bomChecked: false };
  let lineNumber = 0;

  const parseSingleLine = (rawLine: string): { ok: true; value: T } | { ok: false } => {
    lineNumber += 1;
    let parsed: unknown;
    try {
      parsed = options?.parseLine
        ? options.parseLine(rawLine, lineNumber)
        : (JSON.parse(rawLine) as unknown);
      if (options?.validate) {
        parsed = options.validate(parsed, lineNumber);
      }
      return { ok: true, value: parsed as T };
    } catch (err) {
      const transportErr = isTransportError(err)
        ? err
        : new TransportError(`Failed to parse NDJSON line ${lineNumber}`, {
            code: 'parse',
            body: rawLine,
            cause: err,
          });
      if (options?.onParseError) {
        options.onParseError(transportErr, rawLine, lineNumber);
        return { ok: false };
      }
      throw transportErr;
    }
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
        const lines = splitLinesIncremental(tail, lineState);
        for (const line of lines) {
          if (line.trim() === '') continue;
          const res = parseSingleLine(line);
          if (res.ok) yield res.value;
        }
        if (lineState.buffer.trim() !== '') {
          const res = parseSingleLine(lineState.buffer);
          if (res.ok) yield res.value;
        }
        break;
      }

      const decoded = decoder.decode(value, { stream: true });
      const lines = splitLinesIncremental(decoded, lineState);
      for (const line of lines) {
        if (line.trim() === '') continue;
        const res = parseSingleLine(line);
        if (res.ok) yield res.value;
      }
    }
  } finally {
    await releaseReader(reader);
  }
}

export async function* streamNdjson<T = unknown>(
  fetchImpl: FetchLike,
  input: RequestInfo | URL,
  options?: NdjsonStreamOptions<T>
): AsyncGenerator<T> {
  const { query, heartbeatTimeoutMs, parseLine, validate, onParseError, ...requestOptions } =
    options ?? {};

  const { response, url, method } = await openStreamResponse(
    fetchImpl,
    input,
    requestOptions,
    query,
    'application/x-ndjson, application/ndjson'
  );

  if (!response.body) {
    throw new TransportError('NDJSON response has no body stream', {
      code: 'stream',
      status: response.status,
      url,
      method,
      response,
    });
  }

  yield* parseNdjsonStream(response.body, {
    signal: requestOptions.signal ?? undefined,
    heartbeatTimeoutMs,
    parseLine,
    validate,
    onParseError,
  });
}
