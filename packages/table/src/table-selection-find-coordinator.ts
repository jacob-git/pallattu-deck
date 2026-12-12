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
  getTableRemoteLoadedEntries,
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

export function emitTableSelectionChange(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  enforce = true
): void {
  if (enforce) enforceTableSelectionRules(rt);
  if (rt.options.onSelectionChange) {
    rt.options.onSelectionChange(getTableSelectedRows(rt, false));
  }
  if (rt.options.onSelectionDescriptorChange) {
    rt.options.onSelectionDescriptorChange(getTableSelectionDescriptor(rt, hooks, false));
  }
}

function buildLocalSourceIndexMap(rt: TableRuntime): Map<TableRow, number> {
  const map = new Map<TableRow, number>();
  for (let i = 0; i < rt.options.rows.length; i++) {
    map.set(rt.options.rows[i]!, i);
  }
  return map;
}

function buildRowByKeyIndex(rt: TableRuntime): Map<string, { row: TableRow; index: number }> {
  const byKey = new Map<string, { row: TableRow; index: number }>();
  if (!rt.remoteModel) {
    for (let i = 0; i < rt.options.rows.length; i++) {
      const row = rt.options.rows[i]!;
      const rk = getTableRowKey(rt.options, row, i);
      if (!byKey.has(rk)) byKey.set(rk, { row, index: i });
    }
    return byKey;
  }
  for (const entry of getTableRemoteLoadedEntries(rt)) {
    const rk = getTableRowKey(rt.options, entry.row, entry.index);
    if (!byKey.has(rk)) byKey.set(rk, entry);
  }
  return byKey;
}

function hasUnsafeRemoteEligibility(rt: TableRuntime): boolean {
  return Boolean(rt.remoteModel && rt.options.isRowSelectable && !rt.options.selectionEligibility);
}

function resolveMatchingRowIndex(
  row: TableRow,
  fallbackIdx: number,
  sourceMap: ReadonlyMap<TableRow, number> | null
): number {
  if (!sourceMap) return fallbackIdx;
  return sourceMap.get(row) ?? fallbackIdx;
}

function countLoadedSelectableNonExcluded(rt: TableRuntime): number {
  if (!rt.remoteModel) return 0;
  let count = 0;
  for (const entry of getTableRemoteLoadedEntries(rt)) {
    if (!isTableRowSelectable(rt, entry.row, entry.index)) continue;
    if (!rt.excludedRowKeys.has(getTableRowKey(rt.options, entry.row, entry.index))) {
      count += 1;
    }
  }
  return count;
}

export function enforceTableSelectionRules(rt: TableRuntime): void {
  if (!rt.options.selectable) {
    rt.selectionMode = 'explicit';
    rt.selectedRowKeys.clear();
    rt.excludedRowKeys.clear();
    rt.lastSelectedRowKey = null;
    return;
  }

  const mode = getTableRowSelectionMode(rt.options);
  const needsRowLookup =
    Boolean(rt.options.isRowSelectable) &&
    (rt.selectedRowKeys.size > 0 ||
      Boolean(rt.lastSelectedRowKey) ||
      (rt.remoteModel !== null && rt.selectionMode === 'allMatching' && rt.excludedRowKeys.size > 0));
  const rowByKey = needsRowLookup ? buildRowByKeyIndex(rt) : null;
  const isKeySelectable = (rk: string): boolean => {
    if (!rowByKey) return true;
    const entry = rowByKey.get(rk);
    return entry ? isTableRowSelectable(rt, entry.row, entry.index) : true;
  };

  if (mode === 'single') {
    rt.selectionMode = 'explicit';
    rt.excludedRowKeys.clear();
    let kept: string | null = null;
    for (const rk of rt.selectedRowKeys) {
      if (isKeySelectable(rk)) kept = rk;
    }
    rt.selectedRowKeys.clear();
    if (kept !== null) rt.selectedRowKeys.add(kept);
    rt.lastSelectedRowKey = kept;
    return;
  }

  if (rt.options.isRowSelectable) {
    for (const rk of [...rt.selectedRowKeys]) {
      if (!isKeySelectable(rk)) rt.selectedRowKeys.delete(rk);
    }
    if (rt.lastSelectedRowKey && !isKeySelectable(rt.lastSelectedRowKey)) {
      rt.lastSelectedRowKey = null;
    }
  }

  if (rt.selectionMode === 'allMatching') {
    if (!rt.remoteModel) {
      if (rt.options.isRowSelectable) {
        const sourceMap = buildLocalSourceIndexMap(rt);
        for (let i = 0; i < rt.processedRows.length; i++) {
          const row = rt.processedRows[i]!;
          const dataIndex = resolveMatchingRowIndex(row, i, sourceMap);
          if (!isTableRowSelectable(rt, row, dataIndex)) {
            rt.excludedRowKeys.add(getTableRowKey(rt.options, row, dataIndex));
          }
        }
      }
      return;
    }

    if (hasUnsafeRemoteEligibility(rt)) {
      const priorExclusions = new Set(rt.excludedRowKeys);
      rt.selectionMode = 'explicit';
      rt.selectedRowKeys.clear();
      rt.excludedRowKeys.clear();
      for (const entry of getTableRemoteLoadedEntries(rt)) {
        if (!isTableRowSelectable(rt, entry.row, entry.index)) continue;
        const rk = getTableRowKey(rt.options, entry.row, entry.index);
        if (!priorExclusions.has(rk)) {
          rt.selectedRowKeys.add(rk);
        }
      }
      return;
    }

    if (rt.options.isRowSelectable && rt.excludedRowKeys.size > 0) {
      for (const rk of [...rt.excludedRowKeys]) {
        if (!isKeySelectable(rk)) rt.excludedRowKeys.delete(rk);
      }
    }
  }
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
  if (!rt.options.selectable) return;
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
  if (!rt.options.selectable) {
    clearTableSelection(rt, hooks);
    return;
  }
  rt.selectionMode = 'explicit';
  rt.excludedRowKeys.clear();
  let allowed = keys;
  if (rt.options.isRowSelectable && keys.length > 0) {
    const rowByKey = buildRowByKeyIndex(rt);
    allowed = keys.filter((rk) => {
      const entry = rowByKey.get(rk);
      return entry ? isTableRowSelectable(rt, entry.row, entry.index) : true;
    });
  }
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
  emitTableSelectionChange(rt, hooks, false);
  hooks.emitStateChange();
}

export function selectAllTableMatching(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  if (!rt.options.selectable || getTableRowSelectionMode(rt.options) === 'single') return;
  rt.excludedRowKeys.clear();
  rt.selectedRowKeys.clear();
  if (hasUnsafeRemoteEligibility(rt) && rt.remoteModel) {
    rt.selectionMode = 'explicit';
    for (const entry of getTableRemoteLoadedEntries(rt)) {
      if (!isTableRowSelectable(rt, entry.row, entry.index)) continue;
      rt.selectedRowKeys.add(getTableRowKey(rt.options, entry.row, entry.index));
    }
  } else {
    rt.selectionMode = 'allMatching';
    enforceTableSelectionRules(rt);
  }
  hooks.updateCountText();
  hooks.renderHeader();
  hooks.renderVisibleRows();
  hooks.syncPanels();
  emitTableSelectionChange(rt, hooks, false);
  hooks.emitStateChange();
}

export function clearTableSelection(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  rt.selectionMode = 'explicit';
  rt.selectedRowKeys.clear();
  rt.excludedRowKeys.clear();
  rt.lastSelectedRowKey = null;
  hooks.updateCountText();
  hooks.renderHeader();
  hooks.renderVisibleRows();
  hooks.syncPanels();
  hooks.emitSelectionChange();
  hooks.emitStateChange();
}

export function isTableRowSelected(
  rt: TableRuntime,
  rowKey: string,
  row?: TableRow,
  rowIndex?: number
): boolean {
  if (!rt.options.selectable) return false;
  if (rt.options.isRowSelectable) {
    if (row !== undefined && rowIndex !== undefined) {
      if (!isTableRowSelectable(rt, row, rowIndex)) return false;
    } else {
      const entry = findTableDataRowByKey(rt, rowKey);
      if (entry && !isTableRowSelectable(rt, entry.row, entry.index)) return false;
    }
  }
  if (getTableRowSelectionMode(rt.options) === 'single') {
    return rt.selectedRowKeys.has(rowKey);
  }
  return rt.selectionMode === 'allMatching' ? !rt.excludedRowKeys.has(rowKey) : rt.selectedRowKeys.has(rowKey);
}

export function getTableSelectedRowKeys(rt: TableRuntime): string[] {
  enforceTableSelectionRules(rt);
  return [...rt.selectedRowKeys];
}

export function getTableSelectedCount(rt: TableRuntime, enforce = true): number {
  if (enforce) enforceTableSelectionRules(rt);
  if (!rt.options.selectable) return 0;
  if (rt.selectionMode === 'allMatching') {
    if (!rt.remoteModel) {
      if (!rt.options.isRowSelectable) {
        return Math.max(0, rt.processedRows.length - rt.excludedRowKeys.size);
      }
      const sourceMap = buildLocalSourceIndexMap(rt);
      let count = 0;
      for (let i = 0; i < rt.processedRows.length; i++) {
        const row = rt.processedRows[i]!;
        const dataIndex = resolveMatchingRowIndex(row, i, sourceMap);
        if (!isTableRowSelectable(rt, row, dataIndex)) continue;
        if (!rt.excludedRowKeys.has(getTableRowKey(rt.options, row, dataIndex))) count += 1;
      }
      return count;
    }
    if (rt.options.isRowSelectable && rt.options.selectionEligibility) {
      const selectableTotal = rt.remoteModel.getSelectableTotalRows();
      if (selectableTotal !== null) {
        return Math.max(0, selectableTotal - rt.excludedRowKeys.size);
      }
      return countLoadedSelectableNonExcluded(rt);
    }
    return Math.max(0, getTableTotalMatchingRows(rt) - rt.excludedRowKeys.size);
  }
  return rt.selectedRowKeys.size;
}

export function getTableSelectionDescriptor(
  rt: TableRuntime,
  _hooks: TableCoordinatorHooks,
  enforce = true
): TableSelectionDescriptor {
  if (enforce) enforceTableSelectionRules(rt);
  const columnFilters: Record<string, TableColumnFilter> = {};
  for (const [k, v] of rt.columnFilterValues.entries()) columnFilters[k] = v;
  const groupKeys = rt.groupBy ? (Array.isArray(rt.groupBy) ? [...rt.groupBy] : [rt.groupBy]) : undefined;
  const remoteEligibility = rt.remoteModel ? rt.options.selectionEligibility : undefined;
  const remoteSelectableTotal =
    rt.remoteModel && remoteEligibility ? rt.remoteModel.getSelectableTotalRows() : null;
  const unsafeRemote = hasUnsafeRemoteEligibility(rt);
  const selectedCountExact =
    rt.selectionMode === 'allMatching' && rt.remoteModel && rt.options.isRowSelectable
      ? remoteSelectableTotal !== null
      : true;
  const selectionScope: 'allMatching' | 'loaded' | undefined = unsafeRemote
    ? 'loaded'
    : rt.selectionMode === 'allMatching'
      ? 'allMatching'
      : undefined;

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
    selectedCount: getTableSelectedCount(rt, false),
    ...(remoteEligibility ? { eligibility: structuredClone(remoteEligibility) } : {}),
    ...(remoteSelectableTotal !== null ? { selectableTotalRows: remoteSelectableTotal } : {}),
    selectedCountExact,
    ...(selectionScope ? { selectionScope } : {}),
  };
}

export function getTableSelectedRows(rt: TableRuntime, enforce = true): TableRow[] {
  if (enforce) enforceTableSelectionRules(rt);
  if (!rt.options.selectable) return [];
  if (rt.selectionMode === 'allMatching') {
    if (rt.remoteModel) {
      const selected: TableRow[] = [];
      const seenKeys = new Set<string>();
      for (const entry of getTableRemoteLoadedEntries(rt)) {
        if (!isTableRowSelectable(rt, entry.row, entry.index)) continue;
        const rk = getTableRowKey(rt.options, entry.row, entry.index);
        if (!rt.excludedRowKeys.has(rk)) {
          selected.push(entry.row);
          seenKeys.add(rk);
        }
      }
      if (rt.remoteModel.isGrouped()) {
        for (const entry of rt.remoteModel.getLoadedRowEntries()) {
          const rk = getTableRowKey(rt.options, entry.row, entry.index);
          if (seenKeys.has(rk)) continue;
          if (!isTableRowSelectable(rt, entry.row, entry.index)) continue;
          if (!rt.excludedRowKeys.has(rk)) {
            selected.push(entry.row);
            seenKeys.add(rk);
          }
        }
      }
      return selected;
    }
    const sourceMap = buildLocalSourceIndexMap(rt);
    return rt.processedRows.filter((row, idx) => {
      const dataIndex = resolveMatchingRowIndex(row, idx, sourceMap);
      if (!isTableRowSelectable(rt, row, dataIndex)) return false;
      return !rt.excludedRowKeys.has(getTableRowKey(rt.options, row, dataIndex));
    });
  }
  if (rt.selectedRowKeys.size === 0) return [];
  if (rt.remoteModel) {
    const selected: TableRow[] = [];
    const seenKeys = new Set<string>();
    for (const entry of getTableRemoteLoadedEntries(rt)) {
      if (!isTableRowSelectable(rt, entry.row, entry.index)) continue;
      const rk = getTableRowKey(rt.options, entry.row, entry.index);
      if (rt.selectedRowKeys.has(rk)) {
        selected.push(entry.row);
        seenKeys.add(rk);
      }
    }
    if (rt.remoteModel.isGrouped() && selected.length < rt.selectedRowKeys.size) {
      for (const entry of rt.remoteModel.getLoadedRowEntries()) {
        const rk = getTableRowKey(rt.options, entry.row, entry.index);
        if (seenKeys.has(rk)) continue;
        if (rt.selectedRowKeys.has(rk)) {
          selected.push(entry.row);
          seenKeys.add(rk);
        }
      }
    }
    return selected;
  }
  return rt.options.rows.filter((row, idx) => {
    if (!isTableRowSelectable(rt, row, idx)) return false;
    return rt.selectedRowKeys.has(getTableRowKey(rt.options, row, idx));
  });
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

export async function smartFillTableSelection(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  direction: 'down' | 'right' = 'down'
): Promise<boolean> {
  if (isTablePivotActive(rt)) return false;
  const activeRange =
    rt.cellRanges[0] ?? (rt.activeCell ? { start: rt.activeCell, end: rt.activeCell } : null);
  if (!activeRange) return false;

  const visibleCols = getTableVisibleColumns(rt);
  const dataRowKeys: string[] = [];
  const rowIndexByKey = new Map<string, number>();
  for (const entry of rt.displayRows) {
    if (entry.kind === 'data') {
      const rk = getTableRowKey(rt.options, entry.row, entry.dataIndex);
      rowIndexByKey.set(rk, dataRowKeys.length);
      dataRowKeys.push(rk);
    }
  }
  const colIndexByKey = new Map(visibleCols.map((c, idx) => [c.key, idx]));

  const r1 = rowIndexByKey.get(activeRange.start.rowKey) ?? -1;
  const r2 = rowIndexByKey.get(activeRange.end.rowKey) ?? -1;
  const c1 = colIndexByKey.get(activeRange.start.columnKey) ?? -1;
  const c2 = colIndexByKey.get(activeRange.end.columnKey) ?? -1;
  if (r1 === -1 || r2 === -1 || c1 === -1 || c2 === -1) return false;

  const rMin = Math.min(r1, r2);
  const rMax = Math.max(r1, r2);
  const cMin = Math.min(c1, c2);
  const cMax = Math.max(c1, c2);

  const isCellEmpty = (rIdx: number, cIdx: number): boolean => {
    const rk = dataRowKeys[rIdx]!;
    const ck = visibleCols[cIdx]!.key;
    const entry = findTableDataRowByKey(rt, rk);
    const val = entry?.row[ck];
    return val === null || val === undefined || val === '';
  };

  if (direction === 'down') {
    if (rMax <= rMin) return false;
    let firstEmptyRow = -1;
    for (let r = rMin; r <= rMax; r++) {
      let rowEmpty = true;
      for (let c = cMin; c <= cMax; c++) {
        if (!isCellEmpty(r, c)) {
          rowEmpty = false;
          break;
        }
      }
      if (rowEmpty) {
        firstEmptyRow = r;
        break;
      }
    }
    const seedEnd =
      firstEmptyRow > rMin
        ? firstEmptyRow - 1
        : rMax - rMin + 1 >= 3
          ? rMin + 1
          : rMin;
    const sourceRange: TableCellRange = {
      start: { rowKey: dataRowKeys[rMin]!, columnKey: visibleCols[cMin]!.key },
      end: { rowKey: dataRowKeys[seedEnd]!, columnKey: visibleCols[cMax]!.key },
    };
    const targetRange: TableCellRange = {
      start: { rowKey: dataRowKeys[rMin]!, columnKey: visibleCols[cMin]!.key },
      end: { rowKey: dataRowKeys[rMax]!, columnKey: visibleCols[cMax]!.key },
    };
    return fillTableRange(rt, hooks, sourceRange, targetRange);
  }

  if (cMax <= cMin) return false;
  let firstEmptyCol = -1;
  for (let c = cMin; c <= cMax; c++) {
    let colEmpty = true;
    for (let r = rMin; r <= rMax; r++) {
      if (!isCellEmpty(r, c)) {
        colEmpty = false;
        break;
      }
    }
    if (colEmpty) {
      firstEmptyCol = c;
      break;
    }
  }
  const seedEndCol =
    firstEmptyCol > cMin
      ? firstEmptyCol - 1
      : cMax - cMin + 1 >= 3
        ? cMin + 1
        : cMin;
  const sourceRange: TableCellRange = {
    start: { rowKey: dataRowKeys[rMin]!, columnKey: visibleCols[cMin]!.key },
    end: { rowKey: dataRowKeys[rMax]!, columnKey: visibleCols[seedEndCol]!.key },
  };
  const targetRange: TableCellRange = {
    start: { rowKey: dataRowKeys[rMin]!, columnKey: visibleCols[cMin]!.key },
    end: { rowKey: dataRowKeys[rMax]!, columnKey: visibleCols[cMax]!.key },
  };
  return fillTableRange(rt, hooks, sourceRange, targetRange);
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
