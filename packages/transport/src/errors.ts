import type { TransportErrorCode, TransportErrorOptions } from './types.js';

export class TransportError extends Error {
  override readonly name = 'TransportError';
  readonly code: TransportErrorCode;
  readonly status?: number;
  readonly statusText?: string;
  readonly url?: string;
  readonly method?: string;
  readonly response?: Response;
  readonly body?: unknown;
  readonly retryAfterMs?: number;
  override readonly cause?: unknown;

  constructor(message: string, options: TransportErrorOptions) {
    super(message);
    this.code = options.code;
    this.status = options.status;
    this.statusText = options.statusText;
    this.url = options.url;
    this.method = options.method;
    this.response = options.response;
    this.body = options.body;
    this.retryAfterMs = options.retryAfterMs;
    this.cause = options.cause;
  }
}

export function isTransportError(value: unknown): value is TransportError {
  return value instanceof TransportError;
}

export function isAbortError(value: unknown): boolean {
  if (isTransportError(value)) {
    return value.code === 'aborted';
  }
  if (typeof DOMException !== 'undefined' && value instanceof DOMException) {
    return value.name === 'AbortError';
  }
  if (value instanceof Error) {
    return value.name === 'AbortError';
  }
  return false;
}

export function createAbortError(url?: string, method?: string, cause?: unknown): TransportError {
  return new TransportError('Request aborted', {
    code: 'aborted',
    url,
    method,
    cause,
  });
}

export function parseRetryAfterMs(headerValue: string | null, now = Date.now()): number | undefined {
  if (!headerValue) {
    return undefined;
  }
  const trimmed = headerValue.trim();
  if (trimmed === '') {
    return undefined;
  }
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (!Number.isFinite(seconds) || seconds < 0) {
      return undefined;
    }
    return Math.round(seconds * 1000);
  }
  const timestamp = Date.parse(trimmed);
  if (Number.isNaN(timestamp)) {
    return undefined;
  }
  return Math.max(0, timestamp - now);
}
