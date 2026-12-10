import {
  TransportError,
  createAbortError,
  isAbortError,
  isTransportError,
  parseRetryAfterMs,
} from './errors.js';
import { resolveRequestTarget, serializeRequestInit } from './json.js';
import type { FetchLike, QueryParams } from './types.js';

export async function readChunkWithTimeout(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  heartbeatTimeoutMs?: number,
  signal?: AbortSignal
): Promise<ReadableStreamReadResult<Uint8Array>> {
  if (signal?.aborted) {
    throw createAbortError(undefined, undefined, signal.reason);
  }

  const hasTimeout = heartbeatTimeoutMs !== undefined && heartbeatTimeoutMs > 0;
  if (!hasTimeout && !signal) {
    return reader.read();
  }

  return new Promise<ReadableStreamReadResult<Uint8Array>>((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = (): void => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createAbortError(undefined, undefined, signal?.reason));
    };

    signal?.addEventListener('abort', onAbort, { once: true });

    if (hasTimeout) {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(
          new TransportError(`Stream stalled for ${heartbeatTimeoutMs}ms`, {
            code: 'timeout',
          })
        );
      }, heartbeatTimeoutMs);
    }

    reader.read().then(
      (result) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }
    );
  });
}

export async function releaseReader(
  reader: ReadableStreamDefaultReader<Uint8Array>
): Promise<void> {
  try {
    await reader.cancel();
  } catch (cancelErr) {
    // Cleanup cancellation failure must not mask the primary stream error.
    void cancelErr;
  }
  reader.releaseLock();
}

export async function cancelBody(response: Response): Promise<void> {
  if (!response.body) {
    return;
  }
  try {
    await response.body.cancel();
  } catch (cancelErr) {
    // Cleanup cancellation failure must not mask HTTP error reporting.
    void cancelErr;
  }
}

export interface LineSplitterState {
  buffer: string;
  trailingCr: boolean;
  bomChecked: boolean;
}

export function splitLinesIncremental(chunkText: string, state: LineSplitterState): string[] {
  let text = chunkText;
  if (!state.bomChecked) {
    state.bomChecked = true;
    if (text.startsWith('\uFEFF')) {
      text = text.slice(1);
    }
  }

  if (state.trailingCr) {
    state.trailingCr = false;
    if (text.startsWith('\n')) {
      text = text.slice(1);
    }
  }

  const combined = state.buffer + text;
  const lines: string[] = [];
  let lineStart = 0;

  for (let i = 0; i < combined.length; i++) {
    const ch = combined[i];
    if (ch === '\r') {
      lines.push(combined.slice(lineStart, i));
      if (i + 1 < combined.length) {
        if (combined[i + 1] === '\n') {
          i += 1;
        }
        lineStart = i + 1;
      } else {
        state.trailingCr = true;
        lineStart = i + 1;
      }
    } else if (ch === '\n') {
      lines.push(combined.slice(lineStart, i));
      lineStart = i + 1;
    }
  }

  state.buffer = combined.slice(lineStart);
  return lines;
}

export async function openStreamResponse(
  fetchImpl: FetchLike,
  input: RequestInfo | URL,
  requestOptions: Omit<RequestInit, 'body'> & { body?: unknown },
  query: QueryParams | undefined,
  defaultAccept: string,
  extraHeaders?: Record<string, string>
): Promise<{ response: Response; url: string; method: string }> {
  const target = resolveRequestTarget(input, query);
  const { init, url, method } = serializeRequestInit(target, requestOptions, defaultAccept);
  if (extraHeaders) {
    const headers = new Headers(init.headers);
    for (const [key, val] of Object.entries(extraHeaders)) {
      if (!headers.has(key)) {
        headers.set(key, val);
      }
    }
    init.headers = headers;
  }

  let response: Response;
  try {
    response = await fetchImpl(target, init);
  } catch (err) {
    if (isAbortError(err) || isTransportError(err)) {
      throw err;
    }
    throw new TransportError(
      err instanceof Error ? err.message : 'Stream connection failed',
      { code: 'network', url, method, cause: err }
    );
  }

  if (!response.ok) {
    const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
    await cancelBody(response);
    throw new TransportError(
      `HTTP ${response.status} ${response.statusText || 'Error'}`.trim(),
      {
        code: 'http',
        status: response.status,
        statusText: response.statusText,
        url: response.url || url,
        method,
        response,
        retryAfterMs,
      }
    );
  }

  return { response, url: response.url || url, method };
}
