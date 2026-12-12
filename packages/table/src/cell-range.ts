import {
  computeSelectionSummary,
  isColumnEditable,
  parseTsvClipboard,
  parseValueForColumn,
  serializeGridToTsv,
} from './edit-engine.js';
import type { ResolvedTableMessages } from './messages.js';
import { getTableCellValue, getTableRowKey, type DisplayRow } from './row-model.js';
import type {
  TableCellChange,
  TableCellCoords,
  TableCellRange,
  TableColumn,
  TableOptions,
  TableRangeData,
  TableRow,
  TableSelectionSummary,
} from './types.js';

export type FindDataRowByKey = (rowKey: string) => { row: TableRow; index: number } | null;

export function resolveFillHandleCorner(
  ranges: TableCellRange[],
  activeCell: TableCellCoords | null,
  visibleCols: TableColumn[],
  displayRows: DisplayRow[],
  options: TableOptions
): { cornerCell: TableCellCoords; sourceRange: TableCellRange } | null {
  const lastRange = ranges.length > 0 ? ranges[ranges.length - 1]! : activeCell ? { start: activeCell, end: activeCell } : null;
  if (!lastRange) return null;

  const colIndexByKey = new Map(visibleCols.map((c, idx) => [c.key, idx]));
  const rowIndexByKey = new Map<string, number>();
  const dataKeys: string[] = [];
  for (const entry of displayRows) {
    if (entry.kind === 'data') {
      const rk = getTableRowKey(options, entry.row, entry.dataIndex);
      rowIndexByKey.set(rk, dataKeys.length);
      dataKeys.push(rk);
    }
  }
  const r1 = rowIndexByKey.get(lastRange.start.rowKey) ?? -1;
  const r2 = rowIndexByKey.get(lastRange.end.rowKey) ?? -1;
  const c1 = colIndexByKey.get(lastRange.start.columnKey) ?? -1;
  const c2 = colIndexByKey.get(lastRange.end.columnKey) ?? -1;
  if (r1 === -1 || r2 === -1 || c1 === -1 || c2 === -1) {
    return activeCell ? { cornerCell: activeCell, sourceRange: lastRange } : null;
  }
  const maxR = Math.max(r1, r2);
  const maxC = Math.max(c1, c2);
  const cornerCell: TableCellCoords = {
    rowKey: dataKeys[maxR]!,
    columnKey: visibleCols[maxC]!.key,
  };
  return { cornerCell, sourceRange: lastRange };
}

export function resolveSelectedCellRange(
  ranges: TableCellRange[],
  activeCell: TableCellCoords | null,
  rangeAnchor: TableCellCoords | null,
  visibleCols: TableColumn[],
  displayRows: DisplayRow[],
  options: TableOptions
): TableCellCoords[] {
  const effectiveRanges: TableCellRange[] =
    ranges.length > 0
      ? ranges
      : activeCell
        ? [{ start: rangeAnchor ?? activeCell, end: activeCell }]
        : [];
  if (effectiveRanges.length === 0) return [];

  const colIndexByKey = new Map(visibleCols.map((c, idx) => [c.key, idx]));
  const rowIndexByKey = new Map<string, number>();
  for (let i = 0; i < displayRows.length; i++) {
    const entry = displayRows[i]!;
    if (entry.kind === 'data') {
      rowIndexByKey.set(getTableRowKey(options, entry.row, entry.dataIndex), i);
    }
  }

  // Union cells across all ranges (overlaps counted once), sorted in display-row then visible-column order
  const selectedByRowCol = new Map<
    string,
    { rowIdx: number; colIdx: number; coords: TableCellCoords }
  >();
  for (const range of effectiveRanges) {
    const colStart = colIndexByKey.get(range.start.columnKey) ?? -1;
    const colEnd = colIndexByKey.get(range.end.columnKey) ?? -1;
    const rowStart = rowIndexByKey.get(range.start.rowKey) ?? -1;
    const rowEnd = rowIndexByKey.get(range.end.rowKey) ?? -1;
    if (colStart === -1 || colEnd === -1 || rowStart === -1 || rowEnd === -1) {
      const key = `${range.end.rowKey}::${range.end.columnKey}`;
      if (!selectedByRowCol.has(key)) {
        selectedByRowCol.set(key, {
          rowIdx: rowEnd === -1 ? Number.MAX_SAFE_INTEGER : rowEnd,
          colIdx: colEnd === -1 ? Number.MAX_SAFE_INTEGER : colEnd,
          coords: range.end,
        });
      }
      continue;
    }
    const rMin = Math.min(rowStart, rowEnd);
    const rMax = Math.max(rowStart, rowEnd);
    const cMin = Math.min(colStart, colEnd);
    const cMax = Math.max(colStart, colEnd);
    for (let r = rMin; r <= rMax; r++) {
      const entry = displayRows[r];
      if (!entry || entry.kind !== 'data') continue;
      const rk = getTableRowKey(options, entry.row, entry.dataIndex);
      for (let c = cMin; c <= cMax; c++) {
        const ck = visibleCols[c]!.key;
        const key = `${rk}::${ck}`;
        if (!selectedByRowCol.has(key)) {
          selectedByRowCol.set(key, {
            rowIdx: r,
            colIdx: c,
            coords: { rowKey: rk, columnKey: ck },
          });
        }
      }
    }
  }

  return Array.from(selectedByRowCol.values())
    .sort((a, b) => (a.rowIdx !== b.rowIdx ? a.rowIdx - b.rowIdx : a.colIdx - b.colIdx))
    .map((item) => item.coords);
}

export function computeTableSelectionSummary(
  coords: TableCellCoords[],
  columns: TableColumn[],
  findDataRowByKey: FindDataRowByKey
): TableSelectionSummary {
  const colByKey = new Map(columns.map((c) => [c.key, c]));
  const values: unknown[] = [];
  for (const c of coords) {
    const entry = findDataRowByKey(c.rowKey);
    if (entry) {
      const col = colByKey.get(c.columnKey);
      values.push(col ? getTableCellValue(entry.row, col) : entry.row[c.columnKey]);
    }
  }
  return computeSelectionSummary(values);
}

export function extractSelectedRangeData(params: {
  coords: TableCellCoords[];
  override?: { rowKeys?: string[]; columnKeys?: string[] };
  visibleCols: TableColumn[];
  processedRows: TableRow[];
  options: TableOptions;
}): TableRangeData {
  const { coords, override, visibleCols, processedRows, options } = params;
  const rowKeySet = new Set(override?.rowKeys ?? coords.map((c) => c.rowKey));
  const colKeySet = new Set(override?.columnKeys ?? coords.map((c) => c.columnKey));
  if (rowKeySet.size === 0 || colKeySet.size === 0) {
    return { rowKeys: [], columnKeys: [], rows: [], categoryField: null, numericFields: [] };
  }
  const selectedCols = visibleCols.filter((c) => colKeySet.has(c.key));
  const colKeys = selectedCols.map((c) => c.key);

  const matchedRows: Array<{ rowKey: string; row: TableRow }> = [];
  for (let i = 0; i < processedRows.length; i++) {
    const row = processedRows[i]!;
    const rk = getTableRowKey(options, row, i);
    if (rowKeySet.has(rk)) {
      matchedRows.push({ rowKey: rk, row });
    }
  }

  const numericFields: string[] = [];
  let categoryField: string | null = null;
  for (const col of selectedCols) {
    let hasNumber = false;
    let hasNonNumber = false;
    for (const item of matchedRows) {
      const val =
        typeof col.valueGetter === 'function' ? col.valueGetter(item.row, col) : item.row[col.key];
      if (val === null || val === undefined || val === '') continue;
      if (typeof val === 'number' && Number.isFinite(val)) hasNumber = true;
      else hasNonNumber = true;
    }
    if (hasNumber && !hasNonNumber) {
      numericFields.push(col.key);
    } else if (!categoryField) {
      categoryField = col.key;
    }
  }

  let fallbackCategoryCol: TableColumn | null = null;
  if (!categoryField && matchedRows.length > 0) {
    fallbackCategoryCol =
      visibleCols.find((c) => !colKeySet.has(c.key) && typeof matchedRows[0]!.row[c.key] === 'string') ??
      null;
    categoryField = fallbackCategoryCol ? fallbackCategoryCol.key : '__rowKey';
  }

  const extractedRows: TableRow[] = matchedRows.map(({ rowKey, row }) => {
    const out: TableRow = {};
    if (categoryField === '__rowKey') {
      out.__rowKey = rowKey;
    } else if (fallbackCategoryCol) {
      out[fallbackCategoryCol.key] = row[fallbackCategoryCol.key];
    }
    for (const col of selectedCols) {
      out[col.key] =
        typeof col.valueGetter === 'function' ? col.valueGetter(row, col) : row[col.key];
    }
    return out;
  });

  return {
    rowKeys: matchedRows.map((m) => m.rowKey),
    columnKeys: colKeys,
    rows: extractedRows,
    categoryField,
    numericFields,
  };
}

export function buildSelectionTsv(
  coords: TableCellCoords[],
  columns: TableColumn[],
  findDataRowByKey: FindDataRowByKey,
  includeHeaders = false
): string {
  if (coords.length === 0) return '';
  const colByKey = new Map(columns.map((c) => [c.key, c]));
  const byRow = new Map<string, Map<string, unknown>>();
  const rowOrder: string[] = [];
  const colOrder: string[] = [];
  for (const c of coords) {
    if (!byRow.has(c.rowKey)) {
      byRow.set(c.rowKey, new Map());
      rowOrder.push(c.rowKey);
    }
    if (!colOrder.includes(c.columnKey)) colOrder.push(c.columnKey);
    const entry = findDataRowByKey(c.rowKey);
    const col = colByKey.get(c.columnKey);
    const val = entry
      ? col
        ? getTableCellValue(entry.row, col)
        : entry.row[c.columnKey]
      : undefined;
    byRow.get(c.rowKey)!.set(c.columnKey, val);
  }
  const grid: unknown[][] = rowOrder.map((rk) => colOrder.map((ck) => byRow.get(rk)!.get(ck)));
  if (includeHeaders) {
    const headerRow = colOrder.map((ck) => {
      const col = colByKey.get(ck);
      return col?.label ?? ck;
    });
    grid.unshift(headerRow);
  }
  return serializeGridToTsv(grid);
}

export function buildPasteChanges(params: {
  text: string;
  activeCell: TableCellCoords;
  visibleCols: TableColumn[];
  displayRows: DisplayRow[];
  options: TableOptions;
  messages: ResolvedTableMessages;
}): { changes: TableCellChange[]; rejected: string[]; earlyResult?: { applied: number; rejected: string[] } } {
  const { text, activeCell, visibleCols, displayRows, options, messages } = params;
  const matrix = parseTsvClipboard(text);
  if (matrix.length === 0) {
    return { changes: [], rejected: [], earlyResult: { applied: 0, rejected: [] } };
  }

  const startColIdx = visibleCols.findIndex((c) => c.key === activeCell.columnKey);
  const startRowIdx = displayRows.findIndex(
    (e) =>
      e.kind === 'data' &&
      getTableRowKey(options, e.row, e.dataIndex) === activeCell.rowKey
  );
  if (startColIdx === -1 || startRowIdx === -1) {
    return {
      changes: [],
      rejected: ['Active cell is not visible.'],
      earlyResult: { applied: 0, rejected: ['Active cell is not visible.'] },
    };
  }

  const changes: TableCellChange[] = [];
  const rejected: string[] = [];
  let dataOffset = 0;

  for (let r = startRowIdx; r < displayRows.length && dataOffset < matrix.length; r++) {
    const entry = displayRows[r];
    if (!entry || entry.kind !== 'data') continue;
    const line = matrix[dataOffset]!;
    dataOffset += 1;
    const rk = getTableRowKey(options, entry.row, entry.dataIndex);

    for (let cOffset = 0; cOffset < line.length; cOffset++) {
      const col = visibleCols[startColIdx + cOffset];
      if (!col) break;
      if (!isColumnEditable(options, col, entry.row)) {
        rejected.push(`Column "${col.key}" is read-only.`);
        continue;
      }
      const raw = line[cOffset]!;
      const curVal = getTableCellValue(entry.row, col);
      const parsed = parseValueForColumn(raw, col, entry.row, curVal, messages);
      if (!parsed.ok) {
        rejected.push(`Row ${rk} (${col.key}): ${parsed.error}`);
        continue;
      }
      const validationErr = col.validate?.(parsed.value, {
        value: curVal,
        row: entry.row,
        rowKey: rk,
        column: col,
        rowIndex: entry.dataIndex,
      });
      if (validationErr) {
        rejected.push(`Row ${rk} (${col.key}): ${validationErr}`);
        continue;
      }
      if (curVal !== parsed.value) {
        changes.push({
          rowKey: rk,
          columnKey: col.key,
          previousValue: curVal,
          nextValue: parsed.value,
          row: entry.row,
        });
      }
    }
  }

  return { changes, rejected };
}

export function buildFillDownChanges(
  coords: TableCellCoords[],
  columns: TableColumn[],
  options: TableOptions,
  findDataRowByKey: FindDataRowByKey
): TableCellChange[] {
  if (coords.length < 2) return [];
  const byCol = new Map<string, TableCellCoords[]>();
  for (const c of coords) {
    const list = byCol.get(c.columnKey) ?? [];
    list.push(c);
    byCol.set(c.columnKey, list);
  }

  const changes: TableCellChange[] = [];
  for (const [colKey, colCells] of byCol.entries()) {
    if (colCells.length < 2) continue;
    const col = columns.find((c) => c.key === colKey);
    const sourceEntry = findDataRowByKey(colCells[0]!.rowKey);
    if (!col || !sourceEntry) continue;
    const sourceVal = sourceEntry.row[colKey];

    for (let i = 1; i < colCells.length; i++) {
      const target = colCells[i]!;
      const targetEntry = findDataRowByKey(target.rowKey);
      if (!targetEntry || !isColumnEditable(options, col, targetEntry.row)) continue;
      const validationErr = col.validate?.(sourceVal, {
        value: targetEntry.row[colKey],
        row: targetEntry.row,
        rowKey: target.rowKey,
        column: col,
        rowIndex: targetEntry.index,
      });
      if (validationErr) continue;
      if (targetEntry.row[colKey] !== sourceVal) {
        changes.push({
          rowKey: target.rowKey,
          columnKey: colKey,
          previousValue: targetEntry.row[colKey],
          nextValue: sourceVal,
          row: targetEntry.row,
        });
      }
    }
  }

  return changes;
}

export function buildFillRightChanges(
  coords: TableCellCoords[],
  columns: TableColumn[],
  options: TableOptions,
  findDataRowByKey: FindDataRowByKey
): TableCellChange[] {
  if (coords.length < 2) return [];
  const byRow = new Map<string, TableCellCoords[]>();
  for (const c of coords) {
    const list = byRow.get(c.rowKey) ?? [];
    list.push(c);
    byRow.set(c.rowKey, list);
  }

  const colByKey = new Map(columns.map((c) => [c.key, c]));
  const changes: TableCellChange[] = [];
  for (const [rowKey, rowCells] of byRow.entries()) {
    if (rowCells.length < 2) continue;
    const rowEntry = findDataRowByKey(rowKey);
    if (!rowEntry) continue;
    const sourceColKey = rowCells[0]!.columnKey;
    const sourceCol = colByKey.get(sourceColKey);
    const sourceVal = sourceCol
      ? getTableCellValue(rowEntry.row, sourceCol)
      : rowEntry.row[sourceColKey];

    for (let i = 1; i < rowCells.length; i++) {
      const target = rowCells[i]!;
      const targetCol = colByKey.get(target.columnKey);
      if (!targetCol || !isColumnEditable(options, targetCol, rowEntry.row)) continue;
      const validationErr = targetCol.validate?.(sourceVal, {
        value: rowEntry.row[target.columnKey],
        row: rowEntry.row,
        rowKey,
        column: targetCol,
        rowIndex: rowEntry.index,
      });
      if (validationErr) continue;
      if (rowEntry.row[target.columnKey] !== sourceVal) {
        changes.push({
          rowKey,
          columnKey: target.columnKey,
          previousValue: rowEntry.row[target.columnKey],
          nextValue: sourceVal,
          row: rowEntry.row,
        });
      }
    }
  }

  return changes;
}
