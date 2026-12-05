import { formatTableCellValue } from './format.js';
import { clampColumnWidth, getTableCellValue } from './row-model.js';
import type { TableColumn, TableRow } from './types.js';

/** Share remaining pixels equally, removing columns from consideration at their limits. */
export function fitViewportWidths(
  columns: TableColumn[], current: (column: TableColumn) => number, available: number
): Map<string, number> {
  const widths = new Map(columns.map(col => [col.key, current(col)]));
  let remaining = available - Array.from(widths.values()).reduce((sum, w) => sum + w, 0);
  let active = columns;
  while (active.length && Math.abs(remaining) > 0.01) {
    const delta = remaining / active.length;
    const unconstrained: TableColumn[] = [];
    for (const col of active) {
      const previous = widths.get(col.key)!;
      const proposed = previous + delta;
      const width = clampColumnWidth(col, proposed);
      widths.set(col.key, width);
      remaining -= width - previous;
      if (width === proposed) unconstrained.push(col);
    }
    active = unconstrained;
  }
  return widths;
}

export function measureColumnWidths(columns: TableColumn[], rows: TableRow[], font: CSSStyleDeclaration): Map<string, number> {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) throw new Error('Column measurement requires a canvas text context.');
  const widths = new Map<string, number>();
  for (const col of columns) {
    context.font = '600 ' + font.fontSize + ' ' + font.fontFamily;
    let width = context.measureText(col.label ?? col.key).width + 36;
    context.font = font.fontWeight + ' ' + font.fontSize + ' ' + font.fontFamily;
    for (const row of rows) {
      if (width >= (col.maxWidth ?? Infinity)) break;
      const value = getTableCellValue(row, col);
      const text = col.format ? col.format(value, row)
        : col.valueFormat ? formatTableCellValue(value, col.valueFormat) : String(value ?? '');
      for (const line of text.split(/\r?\n/)) width = Math.max(width, context.measureText(line).width + 22);
    }
    widths.set(col.key, clampColumnWidth(col, Math.ceil(width)));
  }
  return widths;
}

export function trailingColumnFlex(layout: {
  visibleCols: TableColumn[];
  leftOffsets: Map<string, number>;
  rightOffsets: Map<string, number>;
}): string {
  const col = layout.visibleCols[layout.visibleCols.length - 1];
  const canGrow = col && col.maxWidth === undefined &&
    !layout.leftOffsets.has(col.key) && !layout.rightOffsets.has(col.key);
  return canGrow ? '1 0 auto' : '0 0 auto';
}
