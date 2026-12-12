import { formatTableCellValue } from './format.js';
import { clampColumnWidth, getTableCellValue } from './row-model.js';
import type { TableColumn, TableRow } from './types.js';

/** Share remaining pixels among columns (weighted by `col.flex` when present), respecting limits. */
export function fitViewportWidths(
  columns: TableColumn[], current: (column: TableColumn) => number, available: number
): Map<string, number> {
  const widths = new Map(columns.map(col => [col.key, current(col)]));
  let remaining = available - Array.from(widths.values()).reduce((sum, w) => sum + w, 0);
  let active = columns;
  while (active.length && Math.abs(remaining) > 0.01) {
    const passRemaining = remaining;
    const totalWeight = active.reduce((sum, col) => sum + (col.flex && col.flex > 0 ? col.flex : 1), 0);
    const unconstrained: TableColumn[] = [];
    for (const col of active) {
      const weight = col.flex && col.flex > 0 ? col.flex : 1;
      const delta = passRemaining * (weight / totalWeight);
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

/**
 * Computes proportional widths for columns specifying `flex > 0` without an explicit user width override.
 * Returns only the flex-computed column widths.
 */
export function computeFlexColumnWidths(
  visibleCols: TableColumn[],
  explicitWidths: ReadonlyMap<string, number>,
  availableWidth: number
): Map<string, number> {
  const result = new Map<string, number>();
  if (availableWidth <= 0 || visibleCols.length === 0) return result;

  const flexCols = visibleCols.filter(
    (col) => typeof col.flex === 'number' && Number.isFinite(col.flex) && col.flex > 0 && !explicitWidths.has(col.key)
  );
  if (flexCols.length === 0) return result;

  const flexSet = new Set(flexCols.map((c) => c.key));
  let fixedWidth = 0;
  for (const col of visibleCols) {
    if (!flexSet.has(col.key)) {
      fixedWidth += clampColumnWidth(col, explicitWidths.get(col.key) ?? col.width ?? 140);
    }
  }

  let remaining = Math.max(0, availableWidth - fixedWidth);
  let active = [...flexCols];

  while (active.length > 0) {
    const totalFlex = active.reduce((sum, col) => sum + col.flex!, 0);
    if (totalFlex <= 0) break;
    let clampedAny = false;
    const nextActive: TableColumn[] = [];
    for (const col of active) {
      const proposed = remaining * (col.flex! / totalFlex);
      const clamped = clampColumnWidth(col, Math.round(proposed));
      if (clamped !== Math.round(proposed)) {
        result.set(col.key, clamped);
        remaining = Math.max(0, remaining - clamped);
        clampedAny = true;
      } else {
        result.set(col.key, clamped);
        nextActive.push(col);
      }
    }
    if (!clampedAny) break;
    active = nextActive;
  }

  return result;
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
