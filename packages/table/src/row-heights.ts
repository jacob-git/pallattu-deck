import { getTableCellValue, type DisplayRow } from './row-model.js';
import type { TableColumn, TableRow } from './types.js';

export interface RowHeightLayout {
  variable: boolean;
  totalHeight: number;
  count: number;
  getHeight: (index: number) => number;
  getOffset: (index: number) => number;
  findRange: (scrollTop: number, viewportHeight: number, overscan: number) => {
    startIdx: number;
    endIdx: number;
  };
}

export function estimateWrappedRowHeight(
  row: TableRow,
  columns: TableColumn[],
  getColumnWidth: (col: TableColumn) => number,
  baseRowHeight: number
): number {
  let maxLines = 1;
  for (const col of columns) {
    if (!col.wrapText) continue;
    const raw = getTableCellValue(row, col);
    if (raw === null || raw === undefined) continue;
    const text = String(raw);
    if (!text) continue;
    const widthPx = Math.max(60, getColumnWidth(col) - 20);
    const charsPerLine = Math.max(8, Math.floor(widthPx / 7.2));
    const paragraphs = text.split(/\r?\n/);
    let lines = 0;
    for (const para of paragraphs) {
      lines += Math.max(1, Math.ceil(para.length / charsPerLine));
    }
    if (lines > maxLines) {
      maxLines = lines;
    }
  }
  if (maxLines <= 1) return baseRowHeight;
  return Math.max(baseRowHeight, Math.ceil(maxLines * 19 + 14));
}

export function buildRowHeightLayout(params: {
  displayRows: DisplayRow[];
  columns: TableColumn[];
  getColumnWidth: (col: TableColumn) => number;
  baseRowHeight: number;
  autoRowHeight?: boolean;
  detailRowHeight?: number;
  getRowHeight?: (row: TableRow, rowIndex: number) => number;
}): RowHeightLayout {
  const {
    displayRows,
    columns,
    getColumnWidth,
    baseRowHeight,
    autoRowHeight,
    detailRowHeight,
    getRowHeight,
  } = params;

  const hasWrapCol = columns.some((c) => c.wrapText);
  const variable = Boolean(
    autoRowHeight || getRowHeight || detailRowHeight !== undefined || hasWrapCol
  );
  const count = displayRows.length;

  if (!variable) {
    return {
      variable: false,
      totalHeight: count * baseRowHeight,
      count,
      getHeight: () => baseRowHeight,
      getOffset: (index: number) => index * baseRowHeight,
      findRange: (scrollTop: number, viewportHeight: number, overscan: number) => {
        const startIdx = Math.max(0, Math.floor(scrollTop / baseRowHeight) - overscan);
        const visibleCount = Math.ceil((viewportHeight || 360) / baseRowHeight) + overscan * 2;
        const endIdx = Math.min(count, startIdx + visibleCount);
        return { startIdx, endIdx };
      },
    };
  }

  const heights = new Float64Array(count);
  const offsets = new Float64Array(count + 1);
  const resolvedDetailHeight = detailRowHeight ?? Math.max(baseRowHeight * 2.5, 96);

  let cursor = 0;
  for (let i = 0; i < count; i++) {
    offsets[i] = cursor;
    const entry = displayRows[i]!;
    let h = baseRowHeight;
    if (entry.kind === 'detail') {
      h = resolvedDetailHeight;
    } else if (entry.kind === 'data') {
      if (getRowHeight) {
        const custom = getRowHeight(entry.row, entry.dataIndex);
        if (Number.isFinite(custom) && custom > 0) {
          h = custom;
        }
      } else if (autoRowHeight || hasWrapCol) {
        h = estimateWrappedRowHeight(entry.row, columns, getColumnWidth, baseRowHeight);
      }
    }
    heights[i] = h;
    cursor += h;
  }
  offsets[count] = cursor;

  const findIndexAtOffset = (targetY: number): number => {
    if (count === 0 || targetY <= 0) return 0;
    if (targetY >= cursor) return count - 1;
    let lo = 0;
    let hi = count - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const start = offsets[mid]!;
      const end = offsets[mid + 1]!;
      if (targetY < start) {
        hi = mid - 1;
      } else if (targetY >= end) {
        lo = mid + 1;
      } else {
        return mid;
      }
    }
    return Math.min(count - 1, Math.max(0, lo));
  };

  return {
    variable: true,
    totalHeight: cursor,
    count,
    getHeight: (index: number) => (index >= 0 && index < count ? heights[index]! : baseRowHeight),
    getOffset: (index: number) => (index >= 0 && index <= count ? offsets[index]! : index * baseRowHeight),
    findRange: (scrollTop: number, viewportHeight: number, overscan: number) => {
      if (count === 0) return { startIdx: 0, endIdx: 0 };
      const firstVisible = findIndexAtOffset(scrollTop);
      const lastVisible = findIndexAtOffset(scrollTop + (viewportHeight || 360));
      const startIdx = Math.max(0, firstVisible - overscan);
      const endIdx = Math.min(count, lastVisible + 1 + overscan);
      return { startIdx, endIdx };
    },
  };
}
