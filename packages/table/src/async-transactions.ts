import { getTableCellValue } from './row-model.js';
import type {
  TableAsyncTransactionResult,
  TableColumn,
  TableOptions,
  TableRow,
  TableRowTransaction,
} from './types.js';

export interface CellFlashEntry {
  rowKey: string;
  columnKey: string;
  direction: 'up' | 'down' | 'neutral';
}

export function diffUpdatedRows(
  prevRows: TableRow[],
  updatedRows: TableRow[],
  getRowKey: (row: TableRow, idx: number) => string,
  columns: TableColumn[],
  options: TableOptions
): CellFlashEntry[] {
  const globalFlash = Boolean(options.enableCellChangeFlash);
  const flashCols = columns.filter((c) => c.enableCellChangeFlash ?? globalFlash);
  if (flashCols.length === 0 || updatedRows.length === 0) return [];

  const prevByKey = new Map<string, TableRow>();
  prevRows.forEach((row, idx) => {
    prevByKey.set(getRowKey(row, idx), row);
  });

  const changes: CellFlashEntry[] = [];
  updatedRows.forEach((nextRow, idx) => {
    const rk = getRowKey(nextRow, idx);
    const prevRow = prevByKey.get(rk);
    if (!prevRow) return;
    for (const col of flashCols) {
      const prevVal = getTableCellValue(prevRow, col);
      const nextVal = getTableCellValue(nextRow, col);
      if (prevVal === nextVal) continue;
      let direction: 'up' | 'down' | 'neutral' = 'neutral';
      if (typeof prevVal === 'number' && typeof nextVal === 'number') {
        if (nextVal > prevVal) direction = 'up';
        else if (nextVal < prevVal) direction = 'down';
      }
      changes.push({ rowKey: rk, columnKey: col.key, direction });
    }
  });
  return changes;
}

export class AsyncTransactionBatcher {
  private pendingTxs: TableRowTransaction[] = [];
  private waiters: Array<{
    resolve: (result: TableAsyncTransactionResult) => void;
    reject: (err: unknown) => void;
  }> = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private getWaitMs: () => number;
  private onFlush: (merged: TableRowTransaction) => TableAsyncTransactionResult;

  constructor(
    getWaitMs: () => number,
    onFlush: (merged: TableRowTransaction) => TableAsyncTransactionResult
  ) {
    this.getWaitMs = getWaitMs;
    this.onFlush = onFlush;
  }

  enqueue(tx: TableRowTransaction): Promise<TableAsyncTransactionResult> {
    this.pendingTxs.push(tx);
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject });
      if (this.timer === null) {
        const waitMs = Math.max(0, this.getWaitMs());
        this.timer = setTimeout(() => {
          this.flush();
        }, waitMs);
      }
    });
  }

  flush(): TableAsyncTransactionResult | null {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.pendingTxs.length === 0) return null;

    const merged: TableRowTransaction = { add: [], update: [], remove: [] };
    for (const tx of this.pendingTxs) {
      if (tx.add?.length) merged.add!.push(...tx.add);
      if (tx.update?.length) merged.update!.push(...tx.update);
      if (tx.remove?.length) merged.remove!.push(...tx.remove);
      if (tx.addIndex !== undefined && merged.addIndex === undefined) {
        merged.addIndex = tx.addIndex;
      }
    }

    const waiters = this.waiters;
    this.pendingTxs = [];
    this.waiters = [];

    try {
      const result = this.onFlush(merged);
      for (const w of waiters) w.resolve(result);
      return result;
    } catch (err) {
      for (const w of waiters) w.reject(err);
      return null;
    }
  }

  destroy(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const waiters = this.waiters;
    this.pendingTxs = [];
    this.waiters = [];
    for (const w of waiters) {
      w.resolve({ add: [], update: [], remove: [], changedCells: [] });
    }
  }
}
