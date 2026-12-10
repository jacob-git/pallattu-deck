import { describe, expect, it, vi } from 'vitest';
import {
  autoMapColumns,
  mergeServerRejections,
  parseDelimitedText,
  runBatchCommit,
  validateIngestRows,
  type IngestSchema,
} from '../src/index.js';

const SCHEMA: IngestSchema = {
  fields: [
    { key: 'id', type: 'string', required: true },
    { key: 'amount', type: 'number', required: true },
  ],
};

async function buildValidRows(count: number) {
  const lines = ['id,amount'];
  for (let i = 1; i <= count; i++) {
    lines.push(`ORD-${i},${i * 100}`);
  }
  const table = parseDelimitedText(lines.join('\n'));
  const mapping = autoMapColumns(table.headers, SCHEMA);
  const validation = await validateIngestRows(table, mapping, SCHEMA);
  return { validation, validRows: validation.validRows };
}

describe('chunked batch commit & server rejection merge (I4)', () => {
  it('commits batches with concurrency, retries transient failures, and reports progress', async () => {
    const { validation, validRows } = await buildValidRows(5);
    const percents: number[] = [];
    const onBatchError = vi.fn();
    let batch1Attempts = 0;

    const result = await runBatchCommit(validRows, {
      batchSize: 2,
      maxConcurrent: 2,
      maxRetries: 1,
      retryDelayMs: 5,
      onBatchError,
      onProgress: (p) => percents.push(p.percent),
      onBatch: async ({ batchIndex, rowIndexes }) => {
        if (batchIndex === 1) {
          batch1Attempts += 1;
          if (batch1Attempts === 1) {
            throw new Error('Temporary 503');
          }
        }
        if (batchIndex === 2) {
          // Server rejects the last row only
          return {
            acceptedRowIndexes: [],
            rejectedRows: { [rowIndexes[0]!]: 'Duplicate order ID in database' },
          };
        }
        return { acceptedRowIndexes: rowIndexes };
      },
    });

    expect(onBatchError).toHaveBeenCalledTimes(1);
    expect(result.totalRows).toBe(5);
    expect(result.totalBatches).toBe(3);
    expect(result.completedBatches).toBe(3);
    expect(result.failedBatches).toBe(0);
    expect(result.acceptedRowIndexes.sort()).toEqual([1, 2, 3, 4]);
    expect(result.rejectedRows).toEqual({ 5: 'Duplicate order ID in database' });
    expect(percents[percents.length - 1]).toBe(100);

    const updated = mergeServerRejections(validation, result);
    expect(updated.validCount).toBe(4);
    expect(updated.invalidCount).toBe(1);
    expect(updated.invalidRows[0]?.issues[0]).toMatchObject({
      code: 'server',
      fieldKey: '_server',
      message: 'Duplicate order ID in database',
    });
  });

  it('honors AbortSignal mid-upload while preserving already-committed batches', async () => {
    const { validRows } = await buildValidRows(6);
    const controller = new AbortController();

    const result = await runBatchCommit(validRows, {
      batchSize: 2,
      maxConcurrent: 1,
      signal: controller.signal,
      onBatch: async ({ rowIndexes, batchIndex }) => {
        if (batchIndex === 1) {
          controller.abort();
        }
        return { acceptedRowIndexes: rowIndexes };
      },
    });

    expect(result.aborted).toBe(true);
    expect(result.completedBatches).toBe(2);
    expect(result.acceptedRowIndexes).toEqual([1, 2, 3, 4]);
  });
});
