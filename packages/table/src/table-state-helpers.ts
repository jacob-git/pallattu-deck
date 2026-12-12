import { normalizePivotConfig } from './pivot-panel.js';
import { getTableRowKey } from './row-model.js';
import type {
  TableCalculatedColumn,
  TableCellCoords,
  TableCellRange,
  TableColumn,
  TableColumnFilter,
  TableConditionalFormatRule,
  TableFilterExpression,
  TableOptions,
  TablePivotConfig,
  TableRow,
  TableSort,
  TableState,
} from './types.js';

export interface TableSnapshotInput {
  sorts: TableSort[];
  searchQuery: string;
  columnFilterValues: Map<string, TableColumnFilter>;
  filterExpression: TableFilterExpression | null;
  columnOrder: string[];
  columnWidths: Map<string, number>;
  hiddenColumns: Set<string>;
  pinnedColumns: Map<string, 'left' | 'right'>;
  pinnedRowKeys: Set<string>;
  rowOrder: string[];
  selectedRowKeys: Set<string>;
  calculatedColumns: TableCalculatedColumn[];
  options: TableOptions;
  selectionMode: 'explicit' | 'allMatching';
  excludedRowKeys: Set<string>;
  focusedRowKey: string | null;
  collapsedGroups: Set<string>;
  collapsedColumnGroups?: Set<string>;
  groupBy: string | string[] | undefined;
  pivotConfig: TablePivotConfig | null;
  conditionalFormats?: TableConditionalFormatRule[];
}

/** Builds a serializable TableState snapshot from the controller's live maps and sets. */
export function buildTableStateSnapshot(input: TableSnapshotInput): TableState {
  const columnFilters: Record<string, TableColumnFilter> = {};
  for (const [k, v] of input.columnFilterValues.entries()) {
    columnFilters[k] = v;
  }
  const columnWidths: Record<string, number> = {};
  for (const [k, v] of input.columnWidths.entries()) {
    columnWidths[k] = v;
  }
  const pinnedColumns: Record<string, 'left' | 'right'> = {};
  for (const [k, v] of input.pinnedColumns.entries()) {
    pinnedColumns[k] = v;
  }
  return {
    version: 1,
    sorts: input.sorts.map((s) => ({ ...s })),
    searchQuery: input.searchQuery,
    columnFilters,
    filterExpression: structuredClone(input.filterExpression),
    columnOrder: [...input.columnOrder],
    columnWidths,
    hiddenColumns: [...input.hiddenColumns],
    pinnedColumns,
    pinnedRowKeys: [...input.pinnedRowKeys],
    rowOrder: [...input.rowOrder],
    selectedRowKeys: [...input.selectedRowKeys],
    ...(input.calculatedColumns.length || input.options.editableCalculatedColumns || input.options.calculatedColumns
      ? { calculatedColumns: structuredClone(input.calculatedColumns) }
      : {}),
    ...(input.selectionMode === 'allMatching'
      ? {
          selectionMode: 'allMatching' as const,
          excludedRowKeys: [...input.excludedRowKeys],
        }
      : {}),
    focusedRowKey: input.focusedRowKey,
    collapsedGroups: [...input.collapsedGroups],
    ...(input.collapsedColumnGroups && (input.collapsedColumnGroups.size > 0 || input.options.columnGroups?.length)
      ? { collapsedColumnGroups: [...input.collapsedColumnGroups] }
      : {}),
    ...(input.groupBy !== undefined ? { groupBy: input.groupBy } : {}),
    ...(input.pivotConfig ? { pivot: normalizePivotConfig(input.pivotConfig) } : {}),
    ...(input.conditionalFormats && (input.conditionalFormats.length > 0 || input.options.conditionalFormats)
      ? { conditionalFormats: structuredClone(input.conditionalFormats) }
      : {}),
  };
}

/** Reconciles an explicit columnOrder list with the active column definitions. */
export function mergeColumnOrderKeys(columns: TableColumn[], order: string[]): string[] {
  const valid = new Set(columns.map((c) => c.key));
  const next = order.filter((k) => valid.has(k));
  for (const col of columns) {
    if (!next.includes(col.key)) next.push(col.key);
  }
  return next;
}

/** Prunes removed computed/calculated column keys from sorts, filters, widths, pins, selection, and pivot state. */
export function pruneRemovedColumnsFromState(
  removed: Set<string>,
  state: {
    sorts: TableSort[];
    columnFilterValues: Map<string, TableColumnFilter>;
    columnWidths: Map<string, number>;
    hiddenColumns: Set<string>;
    pinnedColumns: Map<string, 'left' | 'right'>;
    filterExpression: TableFilterExpression | null;
    activeCell: TableCellCoords | null;
    rangeAnchor: TableCellCoords | null;
    cellRanges: TableCellRange[];
    pivotConfig: TablePivotConfig | null;
  }
): {
  sorts: TableSort[];
  filterExpression: TableFilterExpression | null;
  activeCell: TableCellCoords | null;
  rangeAnchor: TableCellCoords | null;
  cellRanges: TableCellRange[];
  pivotConfig: TablePivotConfig | null;
} {
  for (const key of removed) {
    state.columnFilterValues.delete(key);
    state.columnWidths.delete(key);
    state.hiddenColumns.delete(key);
    state.pinnedColumns.delete(key);
  }
  const prune = (expression: TableFilterExpression): TableFilterExpression | null => {
    if (!('join' in expression)) return removed.has(expression.field) ? null : expression;
    const conditions = expression.conditions.map(prune).filter((condition) => condition !== null);
    return conditions.length ? { ...expression, conditions } : null;
  };
  return {
    sorts: state.sorts.filter((sort) => !removed.has(sort.key)),
    filterExpression: state.filterExpression ? prune(state.filterExpression) : null,
    activeCell: state.activeCell && removed.has(state.activeCell.columnKey) ? null : state.activeCell,
    rangeAnchor: state.rangeAnchor && removed.has(state.rangeAnchor.columnKey) ? null : state.rangeAnchor,
    cellRanges: state.cellRanges.filter(
      (range) => !removed.has(range.start.columnKey) && !removed.has(range.end.columnKey)
    ),
    pivotConfig: state.pivotConfig
      ? {
          ...state.pivotConfig,
          rowFields: state.pivotConfig.rowFields.filter((key) => !removed.has(key)),
          columnFields: state.pivotConfig.columnFields.filter((key) => !removed.has(key)),
          values: state.pivotConfig.values.filter((v) => !removed.has(v.field)),
        }
      : null,
  };
}

/** Sorts base source rows according to an explicit manual rowOrder key list. */
export function orderLocalRowsByKeys(
  rows: TableRow[],
  rowOrder: string[],
  options: TableOptions
): TableRow[] {
  if (!rowOrder.length) return rows;
  const rank = new Map(rowOrder.map((key, index) => [key, index]));
  const ranked = rows.map((row, index) => ({
    row,
    rank: rank.get(getTableRowKey(options, row, index)) ?? Infinity,
  }));
  ranked.sort((a, b) => (a.rank === b.rank ? 0 : a.rank - b.rank));
  return ranked.map((entry) => entry.row);
}

/** Computes a new rowOrder array when moving a row up or down among visible rows. */
export function computeDirectionalRowMove(
  rows: TableRow[],
  orderedRows: TableRow[],
  visibleRows: TableRow[],
  rowKey: string,
  direction: 'up' | 'down',
  options: TableOptions
): string[] | null {
  const sourceIndices = new Map(rows.map((row, index) => [row, index]));
  const keys = orderedRows.map((row) => {
    const index = sourceIndices.get(row)!;
    const field = options.rowKey;
    if (typeof field !== 'function') {
      const value = row[field ?? 'id'];
      if (value === undefined || value === null || value === '') return null;
    }
    return getTableRowKey(options, row, index);
  });
  if (new Set(keys).size !== keys.length || keys.includes(null)) return null;
  const visible = visibleRows.map((row) => getTableRowKey(options, row, sourceIndices.get(row)!));
  const position = visible.indexOf(rowKey);
  if (position < 0) return null;
  const neighbor = visible[position + (direction === 'up' ? -1 : 1)];
  if (neighbor === undefined) return null;
  const from = keys.indexOf(rowKey);
  const to = keys.indexOf(neighbor);
  [keys[from], keys[to]] = [keys[to]!, keys[from]!];
  return keys.filter((key): key is string => key !== null);
}

/** Computes a new rowOrder array when dragging a row onto another row key. */
export function computeTargetRowMove(
  rows: TableRow[],
  orderedRows: TableRow[],
  sourceRowKey: string,
  targetRowKey: string,
  options: TableOptions
): string[] | null {
  const sourceIndices = new Map(rows.map((row, index) => [row, index]));
  const keys = orderedRows.map((row) => getTableRowKey(options, row, sourceIndices.get(row)!));
  const fromIdx = keys.indexOf(sourceRowKey);
  const toIdx = keys.indexOf(targetRowKey);
  if (fromIdx === -1 || toIdx === -1) return null;
  const [moved] = keys.splice(fromIdx, 1);
  keys.splice(toIdx, 0, moved!);
  return keys;
}
