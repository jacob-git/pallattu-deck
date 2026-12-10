import { createIngestAbortError } from './errors.js';
import type {
  IngestBatchCommitOptions,
  IngestBatchCommitResponse,
  IngestCommitResult,
  IngestValidationIssue,
  IngestValidationResult,
  ValidatedIngestRow,
} from './types.js';
import { summarizeValidationResult } from './validation.js';

function sleepWithSignal(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createIngestAbortError(signal.reason));
  }
  if (ms <= 0) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    let settled = false;
    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(createIngestAbortError(signal?.reason));
    };
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function runBatchCommit<TRow = Record<string, unknown>>(
  rows: readonly ValidatedIngestRow[],
  options: IngestBatchCommitOptions<TRow>
): Promise<IngestCommitResult> {
  const batchSize = Math.max(1, Math.floor(options.batchSize ?? 100));
  const maxConcurrent = Math.max(1, Math.floor(options.maxConcurrent ?? 2));
  const maxRetries = Math.max(0, Math.floor(options.maxRetries ?? 0));
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? 200);
  const stopOnBatchError = options.stopOnBatchError ?? false;
  const signal = options.signal;
  const mapRow = options.mapRow ?? ((row: ValidatedIngestRow) => row.data as unknown as TRow);

  if (rows.length === 0) {
    options.onProgress?.({
      completedBatches: 0,
      totalBatches: 0,
      processedRows: 0,
      totalRows: 0,
      acceptedCount: 0,
      rejectedCount: 0,
      percent: 100,
    });
    return {
      totalRows: 0,
      acceptedRowIndexes: [],
      rejectedRows: {},
      completedBatches: 0,
      failedBatches: 0,
      totalBatches: 0,
      aborted: Boolean(signal?.aborted),
    };
  }

  const batches: Array<{ batchIndex: number; sourceRows: ValidatedIngestRow[] }> = [];
  for (let i = 0; i < rows.length; i += batchSize) {
    batches.push({
      batchIndex: batches.length,
      sourceRows: rows.slice(i, i + batchSize),
    });
  }

  const totalBatches = batches.length;
  const acceptedRowIndexes: number[] = [];
  const rejectedRows: Record<number, string> = {};
  let completedBatches = 0;
  let failedBatches = 0;
  let processedRows = 0;
  let nextQueueIdx = 0;
  let stopScheduling = false;

  const emitProgress = (): void => {
    options.onProgress?.({
      completedBatches,
      totalBatches,
      processedRows,
      totalRows: rows.length,
      acceptedCount: acceptedRowIndexes.length,
      rejectedCount: Object.keys(rejectedRows).length,
      percent: Math.round((processedRows / rows.length) * 100),
    });
  };

  const processBatch = async (batch: {
    batchIndex: number;
    sourceRows: ValidatedIngestRow[];
  }): Promise<void> => {
    const rowIndexes = batch.sourceRows.map((r) => r.rowIndex);
    const mappedRows = batch.sourceRows.map(mapRow);
    let response: IngestBatchCommitResponse | void = undefined;
    let lastError: unknown;
    let succeeded = false;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (signal?.aborted) {
        stopScheduling = true;
        return;
      }
      try {
        response = await options.onBatch({
          batchIndex: batch.batchIndex,
          totalBatches,
          rowIndexes,
          rows: mappedRows,
          signal,
        });
        succeeded = true;
        break;
      } catch (err) {
        if (signal?.aborted) {
          stopScheduling = true;
          return;
        }
        lastError = err;
        options.onBatchError?.(err, { batchIndex: batch.batchIndex, attempt: attempt + 1 });
        if (attempt < maxRetries) {
          const delay = retryDelayMs * 2 ** attempt;
          try {
            await sleepWithSignal(delay, signal);
          } catch {
            stopScheduling = true;
            return;
          }
        }
      }
    }

    if (succeeded) {
      completedBatches += 1;
      const rejectedMap = response?.rejectedRows ?? {};
      for (const [idxStr, msg] of Object.entries(rejectedMap)) {
        const idx = Number(idxStr);
        if (Number.isFinite(idx)) {
          rejectedRows[idx] = msg;
        }
      }
      if (response?.acceptedRowIndexes) {
        for (const idx of response.acceptedRowIndexes) {
          if (!(idx in rejectedRows)) {
            acceptedRowIndexes.push(idx);
          }
        }
      } else {
        for (const idx of rowIndexes) {
          if (!(idx in rejectedRows)) {
            acceptedRowIndexes.push(idx);
          }
        }
      }
    } else {
      failedBatches += 1;
      const errMsg = lastError instanceof Error ? lastError.message : 'Batch commit failed';
      for (const idx of rowIndexes) {
        rejectedRows[idx] = errMsg;
      }
      if (stopOnBatchError) {
        stopScheduling = true;
      }
    }

    processedRows += rowIndexes.length;
    emitProgress();
  };

  const workerCount = Math.min(maxConcurrent, totalBatches);
  const workers = Array.from({ length: workerCount }, async () => {
    while (!stopScheduling && !signal?.aborted) {
      const idx = nextQueueIdx;
      nextQueueIdx += 1;
      const batch = batches[idx];
      if (!batch) break;
      await processBatch(batch);
    }
  });

  await Promise.all(workers);

  return {
    totalRows: rows.length,
    acceptedRowIndexes,
    rejectedRows,
    completedBatches,
    failedBatches,
    totalBatches,
    aborted: Boolean(signal?.aborted),
  };
}

export function mergeServerRejections(
  validation: IngestValidationResult,
  commitResult: IngestCommitResult
): IngestValidationResult {
  const rejected = commitResult.rejectedRows;
  const nextRows: ValidatedIngestRow[] = validation.rows.map((row) => {
    const serverMessage = rejected[row.rowIndex];
    if (serverMessage === undefined) {
      return row;
    }
    const serverIssue: IngestValidationIssue = {
      rowIndex: row.rowIndex,
      fieldKey: '_server',
      code: 'server',
      message: serverMessage,
    };
    return {
      ...row,
      valid: false,
      issues: [...row.issues, serverIssue],
    };
  });

  return summarizeValidationResult(validation.headers, nextRows);
}
