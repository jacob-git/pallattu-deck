import {
  TransportError,
  isAbortError,
  isTransportError,
  parseRetryAfterMs,
} from './errors.js';
import { appendQueryParams, extractRequestMeta } from './signal.js';
import type { FetchLike, JsonRequestOptions, QueryParams } from './types.js';

export function isBodyInitLike(value: unknown): value is BodyInit {
  if (typeof value === 'string') return true;
  if (typeof Blob !== 'undefined' && value instanceof Blob) return true;
  if (value instanceof ArrayBuffer || ArrayBuffer.isView(value)) return true;
  if (typeof FormData !== 'undefined' && value instanceof FormData) return true;
  if (typeof URLSearchParams !== 'undefined' && value instanceof URLSearchParams) return true;
  if (typeof ReadableStream !== 'undefined' && value instanceof ReadableStream) return true;
  return false;
}

export function resolveRequestTarget(
  input: RequestInfo | URL,
  query?: QueryParams
): RequestInfo | URL {
  if (!query) {
    return input;
  }
  if (typeof input === 'string') {
    return appendQueryParams(input, query);
  }
  if (input instanceof URL) {
    return appendQueryParams(input.toString(), query);
  }
  return input;
}

export function serializeRequestInit(
  input: RequestInfo | URL,
  options?: Omit<RequestInit, 'body'> & { body?: unknown },
  defaultAccept?: string
): { init: RequestInit; url: string; method: string } {
  const { body, headers: rawHeaders, ...rest } = options ?? {};
  const { url, method, headers } = extractRequestMeta(input, { ...rest, headers: rawHeaders });

  let serializedBody: BodyInit | undefined;
  if (body !== undefined && body !== null) {
    if (isBodyInitLike(body)) {
      serializedBody = body;
    } else {
      serializedBody = JSON.stringify(body);
      if (!headers.has('content-type')) {
        headers.set('content-type', 'application/json');
      }
    }
  }

  if (defaultAccept && !headers.has('accept')) {
    headers.set('accept', defaultAccept);
  }

  const init: RequestInit = {
    ...rest,
    headers,
    ...(serializedBody !== undefined ? { body: serializedBody } : {}),
  };

  return { init, url, method };
}

async function readErrorBody(response: Response): Promise<unknown> {
  let text: string;
  try {
    text = await response.text();
  } catch (readErr) {
    return { readError: readErr instanceof Error ? readErr.message : String(readErr) };
  }

  if (text === '') {
    return undefined;
  }

  const contentType = response.headers.get('content-type') ?? '';
  const trimmed = text.trim();
  const looksJson =
    contentType.includes('application/json') ||
    contentType.includes('+json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');

  if (looksJson) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      return text;
    }
  }

  return text;
}

export async function fetchJson<T = unknown>(
  fetchImpl: FetchLike,
  input: RequestInfo | URL,
  options?: JsonRequestOptions<T>
): Promise<T> {
  const { query, validate, parseErrorBody = true, ...requestOptions } = options ?? {};
  const target = resolveRequestTarget(input, query);
  const { init, url, method } = serializeRequestInit(target, requestOptions, 'application/json');

  let response: Response;
  try {
    response = await fetchImpl(target, init);
  } catch (err) {
    if (isAbortError(err) || isTransportError(err)) {
      throw err;
    }
    throw new TransportError(
      err instanceof Error ? err.message : 'Network request failed',
      {
        code: 'network',
        url,
        method,
        cause: err,
      }
    );
  }

  if (!response.ok) {
    const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
    const body = parseErrorBody ? await readErrorBody(response) : undefined;
    throw new TransportError(
      `HTTP ${response.status} ${response.statusText || 'Error'}`.trim(),
      {
        code: 'http',
        status: response.status,
        statusText: response.statusText,
        url: response.url || url,
        method,
        response,
        body,
        retryAfterMs,
      }
    );
  }

  if (response.status === 204 || response.status === 205) {
    return validate ? validate(undefined) : (undefined as T);
  }

  const text = await response.text();
  if (text.trim() === '') {
    return validate ? validate(undefined) : (undefined as T);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch (err) {
    throw new TransportError('Failed to parse JSON response body', {
      code: 'parse',
      status: response.status,
      statusText: response.statusText,
      url: response.url || url,
      method,
      response,
      body: text,
      cause: err,
    });
  }

  if (!validate) {
    return parsed as T;
  }

  try {
    return validate(parsed);
  } catch (err) {
    if (isTransportError(err)) {
      throw err;
    }
    throw new TransportError(
      err instanceof Error ? err.message : 'Response validation failed',
      {
        code: 'parse',
        status: response.status,
        statusText: response.statusText,
        url: response.url || url,
        method,
        response,
        body: parsed,
        cause: err,
      }
    );
  }
}
