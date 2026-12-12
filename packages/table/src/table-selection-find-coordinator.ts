import {
  buildFillDownChanges,
  buildFillRightChanges,
  buildPasteChanges,
  buildSelectionTsv,
  computeTableSelectionSummary,
  extractSelectedRangeData,
  resolveSelectedCellRange,
} from './cell-range.js';
import { buildSmartFillChanges } from './fill-series.js';
import { collectTreeDescendantRowKeys, getTableRowKey } from './row-model.js';
import { updateTableSelectionSummaryUi } from './table-controls-bar.js';
import { collectClearedCellChanges } from './table-editing-helpers.js';
import { computeTableFindMatches, syncTableFindStatusText } from './table-find.js';
import {
  findTableDataRowByKey,
  formatTableCount,
  getTableRowSelectionMode,
  getTableTotalMatchingRows,
  getTableVisibleColumns,
  isTablePivotActive,
  isTableRowSelectable,
  type TableCoordinatorHooks,
  type TableRuntime,
} from './table-runtime.js';
import type {
  TableCellCoords,
  TableCellRange,
  TableColumnFilter,
  TableRangeData,
  TableRow,
  TableSelectionDescriptor,
  TableSelectionSummary,
} from './types.js';

export function emitTableSelectionChange(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  rt.options.onSelectionChange?.(hooks.getSelectedRows());
  rt.options.onSelectionDescriptorChange?.(getTableSelectionDescriptor(rt, hooks));
}

export function resetTableAllMatchingOnFilter(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  if (rt.selectionMode !== 'allMatching') return;
  rt.selectionMode = 'explicit';
  rt.selectedRowKeys.clear();
  rt.excludedRowKeys.clear();
  hooks.emitSelectionChange();
}

export function toggleTableRowSelectionByKey(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  rowKey: string,
  checked: boolean,
  shiftKey = false
): void {
  const targetEntry = findTableDataRowByKey(rt, rowKey);
  if (targetEntry && !isTableRowSelectable(rt, targetEntry.row, targetEntry.index)) {
    return;
  }

  const mode = getTableRowSelectionMode(rt.options);
  if (mode === 'single') {
    rt.selectionMode = 'explicit';
    rt.excludedRowKeys.clear();
    rt.selectedRowKeys.clear();
    if (checked) rt.selectedRowKeys.add(rowKey);
    rt.lastSelectedRowKey = checked ? rowKey : null;
  } else if (shiftKey && rt.lastSelectedRowKey) {
    const anchorIdx = rt.displayRows.findIndex(
      (e) => e.kind === 'data' && getTableRowKey(rt.options, e.row, e.dataIndex) === rt.lastSelectedRowKey
    );
    const targetIdx = rt.displayRows.findIndex(
      (e) => e.kind === 'data' && getTableRowKey(rt.options, e.row, e.dataIndex) === rowKey
    );
    if (anchorIdx !== -1 && targetIdx !== -1) {
      const start = Math.min(anchorIdx, targetIdx);
      const end = Math.max(anchorIdx, targetIdx);
      for (let i = start; i <= end; i++) {
        const entry = rt.displayRows[i];
        if (!entry || entry.kind !== 'data') continue;
        if (!isTableRowSelectable(rt, entry.row, entry.dataIndex)) continue;
        const rk = getTableRowKey(rt.options, entry.row, entry.dataIndex);
        if (rt.selectionMode === 'allMatching') {
          if (checked) rt.excludedRowKeys.delete(rk);
          else rt.excludedRowKeys.add(rk);
        } else {
          if (checked) rt.selectedRowKeys.add(rk);
          else rt.selectedRowKeys.delete(rk);
        }
      }
      rt.lastSelectedRowKey = rowKey;
    } else {
      if (rt.selectionMode === 'allMatching') {
        if (checked) rt.excludedRowKeys.delete(rowKey);
        else rt.excludedRowKeys.add(rowKey);
      } else {
        if (checked) rt.selectedRowKeys.add(rowKey);
        else rt.selectedRowKeys.delete(rowKey);
      }
      rt.lastSelectedRowKey = rowKey;
    }
  } else if (rt.options.groupSelectsChildren && rt.options.treeData && !rt.remoteModel) {
    const descendantKeys = collectTreeDescendantRowKeys(
      rt.processedRows,
      rt.options.treeData,
      rowKey,
      rt.options
    );
    for (const rk of descendantKeys) {
      const item = findTableDataRowByKey(rt, rk);
      if (item && !isTableRowSelectable(rt, item.row, item.index)) continue;
      if (rt.selectionMode === 'allMatching') {
        if (checked) rt.excludedRowKeys.delete(rk);
        else rt.excludedRowKeys.add(rk);
      } else {
        if (checked) rt.selectedRowKeys.add(rk);
        else rt.selectedRowKeys.delete(rk);
      }
    }
    rt.lastSelectedRowKey = rowKey;
  } else {
    if (rt.selectionMode === 'allMatching') {
      if (checked) rt.excludedRowKeys.delete(rowKey);
      else rt.excludedRowKeys.add(rowKey);
    } else {
      if (checked) rt.selectedRowKeys.add(rowKey);
      else rt.selectedRowKeys.delete(rowKey);
    }
    rt.lastSelectedRowKey = rowKey;
  }
  hooks.updateCountText();
  hooks.renderHeader();
  hooks.renderVisibleRows();
  hooks.syncPanels();
  hooks.emitSelectionChange();
  hooks.emitStateChange();
}

export function toggleTableGroupSelection(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  groupRows: TableRow[],
  checked: boolean
): void {
  if (getTableRowSelectionMode(rt.options) === 'single') return;
  const sourceIndexMap = new Map<TableRow, number>();
  rt.options.rows.forEach((r, idx) => sourceIndexMap.set(r, idx));
  for (let i = 0; i < groupRows.length; i++) {
    const row = groupRows[i]!;
    const dataIndex = sourceIndexMap.get(row) ?? i;
    if (!isTableRowSelectable(rt, row, dataIndex)) continue;
    const rk = getTableRowKey(rt.options, row, dataIndex);
    if (rt.selectionMode === 'allMatching') {
      if (checked) rt.excludedRowKeys.delete(rk);
      else rt.excludedRowKeys.add(rk);
    } else {
      if (checked) rt.selectedRowKeys.add(rk);
      else rt.selectedRowKeys.delete(rk);
    }
  }
  hooks.updateCountText();
  hooks.renderHeader();
  hooks.renderVisibleRows();
  hooks.syncPanels();
  hooks.emitSelectionChange();
  hooks.emitStateChange();
}

export function setTableSelectedRowKeys(rt: TableRuntime, hooks: TableCoordinatorHooks, keys: string[]): void {
  rt.selectionMode = 'explicit';
  rt.excludedRowKeys.clear();
  const allowed = keys.filter((rk) => {
    const entry = findTableDataRowByKey(rt, rk);
    return !entry || isTableRowSelectable(rt, entry.row, entry.index);
  });
  if (getTableRowSelectionMode(rt.options) === 'single') {
    const last = allowed[allowed.length - 1];
    rt.selectedRowKeys = last !== undefined ? new Set([last]) : new Set();
    rt.lastSelectedRowKey = last ?? null;
  } else {
    rt.selectedRowKeys = new Set(allowed);
    rt.lastSelectedRowKey = allowed[allowed.length - 1] ?? null;
  }
  hooks.updateCountText();
  hooks.renderHeader();
  hooks.renderVisibleRows();
  hooks.syncPanels();
  hooks.emitSelectionChange();
  hooks.emitStateChange();
}

export function selectAllTableMatching(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  if (getTableRowSelectionMode(rt.options) === 'single') return;
  rt.selectionMode = 'allMatching';
  rt.selectedRowKeys.clear();
  rt.excludedRowKeys.clear();
  hooks.updateCountText();
  hooks.renderHeader();
  hooks.renderVisibleRows();
  hooks.syncPanels();
  hooks.emitSelectionChange();
  hooks.emitStateChange();
}

export function clearTableSelection(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  rt.selectionMode = 'explicit';
  rt.selectedRowKeys.clear();
  rt.excludedRowKeys.clear();
  hooks.updateCountText();
  hooks.renderHeader();
  hooks.renderVisibleRows();
  hooks.syncPanels();
  hooks.emitSelectionChange();
  hooks.emitStateChange();
}

export function isTableRowSelected(rt: TableRuntime, rowKey: string): boolean {
  return rt.selectionMode === 'allMatching' ? !rt.excludedRowKeys.has(rowKey) : rt.selectedRowKeys.has(rowKey);
}

export function getTableSelectedCount(rt: TableRuntime): number {
  return rt.selectionMode === 'allMatching'
    ? Math.max(0, getTableTotalMatchingRows(rt) - rt.excludedRowKeys.size)
    : rt.selectedRowKeys.size;
}

export function getTableSelectionDescriptor(rt: TableRuntime, hooks: TableCoordinatorHooks): TableSelectionDescriptor {
  const columnFilters: Record<string, TableColumnFilter> = {};
  for (const [k, v] of rt.columnFilterValues.entries()) columnFilters[k] = v;
  const groupKeys = rt.groupBy ? (Array.isArray(rt.groupBy) ? [...rt.groupBy] : [rt.groupBy]) : undefined;
  return {
    mode: rt.selectionMode,
    includedRowKeys: rt.selectionMode === 'explicit' ? [...rt.selectedRowKeys] : [],
    excludedRowKeys: rt.selectionMode === 'allMatching' ? [...rt.excludedRowKeys] : [],
    query: {
      sorts: rt.sorts.map((s) => ({ ...s })),
      searchQuery: rt.searchQuery,
      columnFilters,
      filterExpression: structuredClone(rt.filterExpression),
      ...(groupKeys && groupKeys.length > 0 ? { groupKeys } : {}),
    },
    totalMatchingRows: getTableTotalMatchingRows(rt),
    selectedCount: hooks.getSelectedCount(),
  };
}

export function getTableSelectedRows(rt: TableRuntime): TableRow[] {
  if (!rt.options.selectable) return [];
  if (rt.selectionMode === 'allMatching') {
    return rt.processedRows.filter((row, idx) => !rt.excludedRowKeys.has(getTableRowKey(rt.options, row, idx)));
  }
  if (rt.selectedRowKeys.size === 0) return [];
  const pool = rt.remoteModel ? rt.processedRows : rt.options.rows;
  return pool.filter((row, idx) => rt.selectedRowKeys.has(getTableRowKey(rt.options, row, idx)));
}

export function setTableCellRange(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  anchor: TableCellCoords,
  focus: TableCellCoords
): void {
  rt.rangeAnchor = anchor;
  rt.activeCell = focus;
  rt.cellRanges = [{ start: anchor, end: focus }];
  rt.focusedRowKey = focus.rowKey;
  hooks.syncFocusedIndexFromKey();
  hooks.updateSelectionSummary();
  hooks.renderVisibleRows();
}

export function addTableCellRange(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  anchor: TableCellCoords,
  focus: TableCellCoords
): void {
  rt.rangeAnchor = anchor;
  rt.activeCell = focus;
  rt.cellRanges = [...rt.cellRanges, { start: anchor, end: focus }];
  rt.focusedRowKey = focus.rowKey;
  hooks.syncFocusedIndexFromKey();
  hooks.updateSelectionSummary();
  hooks.renderVisibleRows();
}

export function setTableCellRanges(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  ranges: TableCellRange[]
): void {
  rt.cellRanges = ranges.map((r) => ({ start: { ...r.start }, end: { ...r.end } }));
  const last = rt.cellRanges[rt.cellRanges.length - 1];
  rt.rangeAnchor = last ? { ...last.start } : null;
  rt.activeCell = last ? { ...last.end } : null;
  rt.focusedRowKey = rt.activeCell?.rowKey ?? null;
  hooks.syncFocusedIndexFromKey();
  hooks.updateSelectionSummary();
  hooks.renderVisibleRows();
}

export function getTableSelectedCellRange(rt: TableRuntime): TableCellCoords[] {
  return resolveSelectedCellRange(
    rt.cellRanges,
    rt.activeCell,
    rt.rangeAnchor,
    getTableVisibleColumns(rt),
    rt.displayRows,
    rt.options
  );
}

export function getTableSelectionSummary(rt: TableRuntime, hooks: TableCoordinatorHooks): TableSelectionSummary {
  return computeTableSelectionSummary(hooks.getSelectedCellRange(), rt.columns, (rk) => findTableDataRowByKey(rt, rk));
}

export function getTableSelectedRangeData(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  override?: { rowKeys?: string[]; columnKeys?: string[] }
): TableRangeData {
  const coords = override?.rowKeys && override?.columnKeys ? [] : hooks.getSelectedCellRange();
  return extractSelectedRangeData({
    coords,
    override,
    visibleCols: getTableVisibleColumns(rt),
    processedRows: rt.processedRows,
    options: rt.options,
  });
}

export function copyTableSelectionToTsv(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  includeHeaders = false
): string {
  return buildSelectionTsv(
    hooks.getSelectedCellRange(),
    rt.columns,
    (rk) => findTableDataRowByKey(rt, rk),
    includeHeaders
  );
}

export async function clearTableSelectedCells(rt: TableRuntime, hooks: TableCoordinatorHooks): Promise<boolean> {
  if (isTablePivotActive(rt)) return false;
  const coords = hooks.getSelectedCellRange();
  if (coords.length === 0) return false;
  const changes = collectClearedCellChanges(
    coords,
    rt.columns,
    rt.options,
    (rk) => findTableDataRowByKey(rt, rk),
    hooks.stageDraftChange
  );
  if (changes.length === 0) return rt.options.editMode === 'batch';
  return hooks.commitCellChanges(changes, true);
}

export async function pasteTableTsv(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  text: string
): Promise<{ applied: number; rejected: string[] }> {
  if (!rt.activeCell) return { applied: 0, rejected: ['No active cell selected.'] };
  const built = buildPasteChanges({
    text,
    activeCell: rt.activeCell,
    visibleCols: getTableVisibleColumns(rt),
    displayRows: rt.displayRows,
    options: rt.options,
    messages: rt.messages,
  });
  if (built.earlyResult) return built.earlyResult;
  if (built.changes.length === 0) return { applied: 0, rejected: built.rejected };
  const ok = await hooks.commitCellChanges(built.changes, true);
  return { applied: ok ? built.changes.length : 0, rejected: built.rejected };
}

export async function fillTableDown(rt: TableRuntime, hooks: TableCoordinatorHooks): Promise<boolean> {
  const changes = buildFillDownChanges(
    hooks.getSelectedCellRange(),
    rt.columns,
    rt.options,
    (rk) => findTableDataRowByKey(rt, rk)
  );
  return changes.length > 0 ? hooks.commitCellChanges(changes, true) : false;
}

export async function fillTableRight(rt: TableRuntime, hooks: TableCoordinatorHooks): Promise<boolean> {
  const changes = buildFillRightChanges(
    hooks.getSelectedCellRange(),
    rt.columns,
    rt.options,
    (rk) => findTableDataRowByKey(rt, rk)
  );
  return changes.length > 0 ? hooks.commitCellChanges(changes, true) : false;
}

export async function fillTableRange(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  sourceRange: TableCellRange,
  targetRange: TableCellRange
): Promise<boolean> {
  if (isTablePivotActive(rt)) return false;
  hooks.setCellRange(targetRange.start, targetRange.end);
  const changes = buildSmartFillChanges({
    sourceRange,
    targetRange,
    visibleCols: getTableVisibleColumns(rt),
    displayRows: rt.displayRows,
    options: rt.options,
    findDataRowByKey: (rk) => findTableDataRowByKey(rt, rk),
  });
  return changes.length > 0 ? hooks.commitCellChanges(changes, true) : false;
}

export function updateTableSelectionSummary(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  updateTableSelectionSummaryUi({
    summaryEl: rt.dom.summaryEl,
    range: hooks.getSelectedCellRange(),
    summary: getTableSelectionSummary(rt, hooks),
    messages: rt.messages,
    locale: rt.options.locale,
    formatCount: (count) => formatTableCount(rt, count),
    onCellSelectionChange: rt.options.onCellSelectionChange,
    onSyncPanels: hooks.syncPanels,
  });
}

export function setTableFindQuery(rt: TableRuntime, hooks: TableCoordinatorHooks, query: string): number {
  rt.findQuery = query.trim().toLowerCase();
  recomputeTableFindMatches(rt, hooks, true);
  if (rt.findMatches.length > 0) goToTableFindMatch(rt, hooks, 0);
  else hooks.renderVisibleRows();
  return rt.findMatches.length;
}

export function stepTableFind(rt: TableRuntime, hooks: TableCoordinatorHooks, delta: 1 | -1): boolean {
  if (!rt.findQuery) return false;
  if (rt.findDirty) recomputeTableFindMatches(rt, hooks, false);
  const n = rt.findMatches.length;
  if (n === 0) return false;
  const next = rt.findIndex < 0 ? (delta === 1 ? 0 : n - 1) : (rt.findIndex + delta + n) % n;
  goToTableFindMatch(rt, hooks, next);
  return true;
}

export function recomputeTableFindMatches(rt: TableRuntime, hooks: TableCoordinatorHooks, announce: boolean): void {
  rt.findDirty = false;
  const prev = rt.findMatches[rt.findIndex];
  rt.findMatches = computeTableFindMatches(rt.findQuery, rt.displayRows, getTableVisibleColumns(rt), rt.options);
  rt.findIndex = prev
    ? rt.findMatches.findIndex((m) => m.rowKey === prev.rowKey && m.columnKey === prev.columnKey)
    : -1;
  if (announce) hooks.updateFindStatus();
}

export function goToTableFindMatch(rt: TableRuntime, hooks: TableCoordinatorHooks, index: number): void {
  const m = rt.findMatches[index];
  if (!m) return;
  rt.findIndex = index;
  rt.focusedDisplayIndex = m.displayIndex;
  rt.focusedRowKey = m.rowKey;
  const cell = { rowKey: m.rowKey, columnKey: m.columnKey };
  rt.rangeAnchor = cell;
  rt.activeCell = cell;
  rt.cellRanges = [{ start: cell, end: cell }];
  hooks.ensureRowVisible(m.displayIndex);
  hooks.updateFindStatus();
  hooks.renderVisibleRows();
}

export function updateTableFindStatus(rt: TableRuntime): void {
  syncTableFindStatusText(
    rt.findStatusEl,
    rt.findQuery,
    rt.findMatches.length,
    rt.findIndex,
    rt.messages,
    (count) => formatTableCount(rt, count)
  );
}
