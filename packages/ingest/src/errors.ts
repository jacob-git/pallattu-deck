import type { IngestErrorCode } from './types.js';

export class IngestError extends Error {
  override readonly name = 'IngestError';
  readonly code: IngestErrorCode;
  override readonly cause?: unknown;

  constructor(message: string, code: IngestErrorCode, cause?: unknown) {
    super(message);
    this.code = code;
    this.cause = cause;
  }
}

export function isIngestError(value: unknown): value is IngestError {
  return value instanceof IngestError;
}

export function createIngestAbortError(cause?: unknown): IngestError {
  return new IngestError('Ingestion aborted', 'aborted', cause);
}

export function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createIngestAbortError(signal.reason);
  }
}
