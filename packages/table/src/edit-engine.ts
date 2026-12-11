import { defaultTableMessages, type TableMessages } from './messages.js';
import { getTableRowKey } from './row-model.js';
import type {
  TableCellChange,
  TableColumn,
  TableEditorType,
  TableOptions,
  TableRow,
  TableSelectionSummary,
} from './types.js';

export function isColumnEditable(
  options: TableOptions,
  column: TableColumn,
  row: TableRow
): boolean {
  if (typeof column.editable === 'function') return column.editable(row);
  if (typeof column.editable === 'boolean') return column.editable;
  return Boolean(options.editable);
}

export function resolveEditorType(column: TableColumn, currentValue: unknown): TableEditorType {
  if (typeof column.editor === 'string') return column.editor;
  if (column.editorOptions && column.editorOptions.length > 0) return 'select';
  if (typeof currentValue === 'boolean') return 'boolean';
  if (typeof currentValue === 'number') return 'number';
  if (column.filterType === 'date') return 'date';
  return 'text';
}

export function parseValueForColumn(
  raw: string,
  column: TableColumn,
  row: TableRow,
  currentValue: unknown,
  messages: TableMessages = defaultTableMessages
): { ok: true; value: unknown } | { ok: false; error: string } {
  if (typeof column.valueParser === 'function') {
    return { ok: true, value: column.valueParser(raw, row, column) };
  }
  const editorType = resolveEditorType(column, currentValue);
  return parseValueForEditor(raw, editorType, column.editorOptions, messages);
}

export function parseValueForEditor(
  raw: string,
  editorType: TableEditorType,
  editorOptions?: TableColumn['editorOptions'],
  messages: TableMessages = defaultTableMessages
): { ok: true; value: unknown } | { ok: false; error: string } {
  const trimmed = raw.trim();

  if (editorType === 'number') {
    if (trimmed === '') return { ok: true, value: null };
    const cleaned = trimmed.replace(/[$,%\s,]/g, '');
    const num = Number(cleaned);
    if (!Number.isFinite(num)) {
      return { ok: false, error: (messages.invalidNumber ?? defaultTableMessages.invalidNumber)(raw) };
    }
    return { ok: true, value: num };
  }

  if (editorType === 'boolean') {
    const lower = trimmed.toLowerCase();
    if (lower === 'true' || lower === '1' || lower === 'yes') return { ok: true, value: true };
    if (lower === 'false' || lower === '0' || lower === 'no' || lower === '') {
      return { ok: true, value: false };
    }
    return { ok: false, error: (messages.invalidBoolean ?? defaultTableMessages.invalidBoolean)(raw) };
  }

  if (editorType === 'date') {
    if (trimmed === '') return { ok: true, value: '' };
    if (!Number.isFinite(Date.parse(trimmed))) {
      return { ok: false, error: (messages.invalidDate ?? defaultTableMessages.invalidDate)(raw) };
    }
    return { ok: true, value: trimmed };
  }

  if ((editorType === 'select' || editorType === 'autocomplete') && editorOptions && editorOptions.length > 0) {
    const allowed = editorOptions.map((opt) => (typeof opt === 'string' ? opt : opt.value));
    if (!allowed.includes(trimmed)) {
      return { ok: false, error: (messages.invalidOption ?? defaultTableMessages.invalidOption)(raw) };
    }
    return { ok: true, value: trimmed };
  }

  if (editorType === 'multiselect') {
    const parts = trimmed === '' ? [] : trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    if (editorOptions && editorOptions.length > 0) {
      const allowed = new Set(editorOptions.map((opt) => (typeof opt === 'string' ? opt : opt.value)));
      const invalid = parts.find((p) => !allowed.has(p));
      if (invalid !== undefined) {
        return { ok: false, error: (messages.invalidOption ?? defaultTableMessages.invalidOption)(invalid) };
      }
    }
    return { ok: true, value: parts };
  }

  return { ok: true, value: raw };
}

function applySingleChange(
  target: TableRow,
  ch: TableCellChange,
  col: TableColumn | undefined
): TableRow {
  if (col && typeof col.valueSetter === 'function') {
    const res = col.valueSetter(target, ch.nextValue, col);
    if (res && typeof res === 'object') return res;
    return target;
  }
  target[ch.columnKey] = ch.nextValue;
  return target;
}

export function applyChangesToRows(
  rows: TableRow[],
  options: TableOptions,
  changes: TableCellChange[],
  mutateRows = false,
  columnsByKey?: ReadonlyMap<string, TableColumn>
): TableRow[] {
  if (changes.length === 0) return rows;
  const byRowKey = new Map<string, TableCellChange[]>();
  for (const ch of changes) {
    const list = byRowKey.get(ch.rowKey) ?? [];
    list.push(ch);
    byRowKey.set(ch.rowKey, list);
  }

  if (mutateRows) {
    rows.forEach((row, idx) => {
      const key = getTableRowKey(options, row, idx);
      const rowChanges = byRowKey.get(key);
      if (!rowChanges) return;
      for (const ch of rowChanges) {
        applySingleChange(row, ch, columnsByKey?.get(ch.columnKey));
      }
    });
    return rows;
  }

  return rows.map((row, idx) => {
    const key = getTableRowKey(options, row, idx);
    const rowChanges = byRowKey.get(key);
    if (!rowChanges) return row;
    let copy: TableRow = { ...row };
    for (const ch of rowChanges) {
      copy = applySingleChange(copy, ch, columnsByKey?.get(ch.columnKey));
    }
    return copy;
  });
}

export function invertChanges(changes: TableCellChange[]): TableCellChange[] {
  return changes.map((ch) => ({
    ...ch,
    previousValue: ch.nextValue,
    nextValue: ch.previousValue,
  }));
}

export function parseTsvClipboard(text: string): string[][] {
  if (!text) return [];
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = normalized.endsWith('\n') ? normalized.slice(0, -1).split('\n') : normalized.split('\n');
  return lines.map((line) => line.split('\t'));
}

export function serializeGridToTsv(grid: unknown[][]): string {
  return grid
    .map((row) => row.map((cell) => (cell === null || cell === undefined ? '' : String(cell))).join('\t'))
    .join('\n');
}

export function computeSelectionSummary(values: unknown[]): TableSelectionSummary {
  let numericCount = 0;
  let sum = 0;
  let min: number | null = null;
  let max: number | null = null;

  for (const val of values) {
    if (typeof val === 'number' && Number.isFinite(val)) {
      numericCount += 1;
      sum += val;
      if (min === null || val < min) min = val;
      if (max === null || val > max) max = val;
    }
  }

  return {
    cellCount: values.length,
    numericCount,
    sum,
    avg: numericCount > 0 ? sum / numericCount : 0,
    min,
    max,
  };
}

/**
 * Dedicated editing undo/redo stack for @pallattu/table,
 * independent from any studio layout history.
 */
export class EditHistoryStack {
  private past: TableCellChange[][] = [];
  private future: TableCellChange[][] = [];
  private maxDepth: number;

  constructor(maxDepth = 100) {
    this.maxDepth = maxDepth;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  push(batch: TableCellChange[]): void {
    if (batch.length === 0) return;
    this.past.push(batch);
    if (this.past.length > this.maxDepth) {
      this.past.shift();
    }
    this.future = [];
  }

  undo(): TableCellChange[] | null {
    const batch = this.past.pop();
    if (!batch) return null;
    this.future.push(batch);
    return invertChanges(batch);
  }

  redo(): TableCellChange[] | null {
    const batch = this.future.pop();
    if (!batch) return null;
    this.past.push(batch);
    return batch;
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }
}
