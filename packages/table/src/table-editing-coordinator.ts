import { diffUpdatedRows } from './async-transactions.js';
import { applyChangesToRows, isColumnEditable } from './edit-engine.js';
import { applyRowTransaction } from './remote-row-model.js';
import { buildRowEditChanges, createRowEditSession, validateRowEditSession } from './row-editing.js';
import { getTableRowKey } from './row-model.js';
import { commitDraftChanges, stageDraftCellChange } from './table-drafts.js';
import { executeTableCellCommitBatch, executeTableRowAdd, executeTableRowDelete } from './table-edit-commits.js';
import { renderTableDraftBar, renderTableEditBanner } from './table-overlays.js';
import {
  findTableDataRowByKey,
  formatTableCount,
  getTableDisplayRowKey,
  getTableVisibleColumns,
  isTablePivotActive,
  type TableCoordinatorHooks,
  type TableRuntime,
} from './table-runtime.js';
import { findAdjacentEditableTableCell } from './table-viewport-wiring.js';
import type {
  TableAsyncTransactionResult,
  TableCellChange,
  TableCellCoords,
  TableRow,
  TableRowTransaction,
} from './types.js';

export function applyTableTransaction(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  tx: TableRowTransaction
): { added: number; updated: number; removed: number } {
  const result = applyRowTransaction(rt.options.rows, rt.options, tx);
  rt.dataEpoch += 1;
  rt.cellCommitTracks.clear();
  rt.editingCell = null;
  rt.rowEditSession = null;
  rt.options = { ...rt.options, rows: result.rows };
  hooks.resolveColumns();
  hooks.syncColumnOrderWithColumns();
  hooks.recomputeRows();
  hooks.renderHeader();
  hooks.renderVisibleRows();
  hooks.syncPanels();
  return { added: result.added, updated: result.updated, removed: result.removed };
}

export function commitTableAsyncTransactionBatch(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  merged: TableRowTransaction
): TableAsyncTransactionResult {
  const prevRows = rt.options.rows;
  const result = applyRowTransaction(prevRows, rt.options, merged);
  const changedCells = diffUpdatedRows(
    prevRows,
    merged.update ?? [],
    (row, idx) => getTableRowKey(rt.options, row, idx),
    rt.columns,
    rt.options
  );
  rt.dataEpoch += 1;
  rt.cellCommitTracks.clear();
  rt.editingCell = null;
  rt.rowEditSession = null;
  rt.options = { ...rt.options, rows: result.rows };
  hooks.resolveColumns();
  hooks.syncColumnOrderWithColumns();
  hooks.recomputeRows();
  hooks.renderHeader();
  hooks.renderVisibleRows();
  hooks.syncPanels();
  if (changedCells.length > 0) flashTableCells(rt, hooks, changedCells);
  return {
    add: merged.add ?? [],
    update: merged.update ?? [],
    remove: merged.remove ?? [],
    changedCells,
  };
}

export function flashTableCells(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  cells: Array<{ rowKey: string; columnKey: string; direction?: 'up' | 'down' | 'neutral' }>,
  durationMs = 900
): void {
  if (rt.flashTimer !== null) {
    clearTimeout(rt.flashTimer);
    rt.flashTimer = null;
  }
  rt.flashedCells.clear();
  for (const c of cells) rt.flashedCells.set(`${c.rowKey}::${c.columnKey}`, c.direction ?? 'neutral');
  hooks.renderVisibleRows(false);
  if (rt.flashedCells.size > 0 && durationMs > 0) {
    rt.flashTimer = setTimeout(() => {
      rt.flashTimer = null;
      if (rt.destroyed) return;
      rt.flashedCells.clear();
      hooks.renderVisibleRows(false);
    }, durationMs);
  }
}

export function getTableDraftChanges(rt: TableRuntime) {
  return Array.from(rt.draftChanges.values()).map((d) => ({ ...d }));
}

export function discardTableDrafts(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  rt.draftChanges.clear();
  rt.lastDraftStatusText = null;
  rt.editingCell = null;
  hooks.renderDraftBar();
  hooks.renderVisibleRows();
  rt.options.onDraftsChange?.([]);
}

export function stageTableDraftChange(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  rowKey: string,
  columnKey: string,
  nextValue: unknown
): void {
  const entry = findTableDataRowByKey(rt, rowKey);
  const col = rt.columns.find((c) => c.key === columnKey);
  if (!stageDraftCellChange(rt.draftChanges, entry, col, rowKey, nextValue)) return;
  rt.lastDraftStatusText = null;
  rt.editingCell = null;
  hooks.renderDraftBar();
  hooks.renderVisibleRows();
  rt.options.onDraftsChange?.(getTableDraftChanges(rt));
}

export async function saveTableDrafts(rt: TableRuntime, hooks: TableCoordinatorHooks) {
  return commitDraftChanges({
    allDrafts: getTableDraftChanges(rt),
    draftChanges: rt.draftChanges,
    editHistory: rt.editHistory,
    messages: rt.messages,
    getOptions: () => rt.options,
    setOptions: (next) => { rt.options = next; },
    getDataEpoch: () => rt.dataEpoch,
    isDestroyed: () => rt.destroyed,
    isSaving: () => rt.savingDrafts,
    setSaving: (saving) => { rt.savingDrafts = saving; },
    setStatusText: (text) => { rt.lastDraftStatusText = text; },
    findDataRowByKey: (rk) => findTableDataRowByKey(rt, rk),
    recomputeRows: hooks.recomputeRows,
    renderDraftBar: hooks.renderDraftBar,
    renderVisibleRows: () => hooks.renderVisibleRows(),
    getDraftChangesSnapshot: () => getTableDraftChanges(rt),
  });
}

export function renderTableDraftBarUi(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  renderTableDraftBar(
    rt.dom.draftBarEl,
    { drafts: getTableDraftChanges(rt), lastDraftStatusText: rt.lastDraftStatusText, savingDrafts: rt.savingDrafts },
    rt.messages,
    {
      onSaveDrafts: () => { void hooks.saveDrafts(); },
      onDiscardDrafts: () => hooks.discardDrafts(),
      onDismissStatus: () => {
        rt.lastDraftStatusText = null;
        hooks.renderDraftBar();
      },
    }
  );
}

export function startTableCellEdit(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  rowKey: string,
  columnKey: string,
  initialChar?: string
): boolean {
  if (isTablePivotActive(rt)) return false;
  if (rt.options.editMode === 'row') return hooks.startRowEdit(rowKey, columnKey);
  const col = rt.columns.find((c) => c.key === columnKey);
  const rowEntry = findTableDataRowByKey(rt, rowKey);
  if (!col || !rowEntry || !isColumnEditable(rt.options, col, rowEntry.row)) return false;
  rt.activeCell = { rowKey, columnKey };
  rt.rangeAnchor = { rowKey, columnKey };
  rt.editingCell = { rowKey, columnKey };
  rt.editingInitialChar = initialChar;
  hooks.renderVisibleRows();
  return true;
}

export function cancelTableCellEdit(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  if (!rt.editingCell) return;
  rt.editingCell = null;
  rt.editingInitialChar = undefined;
  hooks.renderVisibleRows();
  rt.dom.scrollerEl.focus();
}

export function startTableRowEdit(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  rowKey: string,
  columnKey?: string
): boolean {
  if (isTablePivotActive(rt) || rt.remoteModel) return false;
  const entry = findTableDataRowByKey(rt, rowKey);
  if (!entry) return false;
  if (!rt.columns.some((col) => isColumnEditable(rt.options, col, entry.row))) return false;
  rt.editingCell = null;
  rt.rowEditSession = createRowEditSession(rowKey, entry.row, entry.index, rt.columns, rt.options);
  const focusCol = columnKey ?? getTableVisibleColumns(rt).find((col) => isColumnEditable(rt.options, col, entry.row))?.key;
  if (focusCol) {
    rt.activeCell = { rowKey, columnKey: focusCol };
    rt.rangeAnchor = { rowKey, columnKey: focusCol };
  }
  hooks.syncPanels();
  hooks.renderVisibleRows();
  return true;
}

export function cancelTableRowEdit(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  if (!rt.rowEditSession) return;
  rt.rowEditSession = null;
  hooks.syncPanels();
  hooks.renderVisibleRows();
  rt.dom.scrollerEl.focus();
}

export async function commitTableRowEdit(rt: TableRuntime, hooks: TableCoordinatorHooks): Promise<boolean> {
  const session = rt.rowEditSession;
  if (!session || session.saving) return false;
  if (!validateRowEditSession(session, rt.columns, rt.options)) {
    hooks.syncPanels();
    hooks.renderVisibleRows();
    return false;
  }
  const changes = buildRowEditChanges(session, rt.columns);
  if (changes.length === 0) {
    hooks.cancelRowEdit();
    return true;
  }
  if (rt.options.onRowEditCommit) {
    session.saving = true;
    hooks.syncPanels();
    try {
      const colByKey = new Map(rt.columns.map((c) => [c.key, c]));
      const nextRow = applyChangesToRows([session.originalRow], rt.options, changes, false, colByKey)[0]!;
      const allowed = await rt.options.onRowEditCommit(session.rowKey, changes, nextRow);
      if (allowed === false) throw new Error(rt.messages.editRejected);
    } catch (err) {
      session.saving = false;
      rt.lastEditError = err instanceof Error ? err.message : String(err);
      hooks.renderEditBanner();
      hooks.syncPanels();
      return false;
    }
  }
  rt.rowEditSession = null;
  hooks.syncPanels();
  return hooks.commitCellChanges(changes, true);
}

function getRowMutationDeps(rt: TableRuntime, hooks: TableCoordinatorHooks) {
  return {
    getOptions: () => rt.options,
    getColumns: () => rt.columns,
    getMessages: () => rt.messages,
    hasRemoteModel: () => Boolean(rt.remoteModel),
    isPivotActive: () => isTablePivotActive(rt),
    setRows: hooks.setRows,
    getVisibleColumns: () => getTableVisibleColumns(rt),
    setFocusedRowKey: hooks.setFocusedRowKey,
    setCellRange: hooks.setCellRange,
    setRowActionStatus: (text: string) => { rt.dom.rowActionStatus.textContent = text; },
    startRowEdit: hooks.startRowEdit,
    getSelectedRowKeys: hooks.getSelectedRowKeys,
    deleteRowSelectionsAndPins: (keys: string[]) => {
      for (const rk of keys) {
        rt.selectedRowKeys.delete(rk);
        rt.pinnedRowKeys.delete(rk);
      }
    },
    clearFocusedIfInSet: (keySet: Set<string>) => {
      if (rt.focusedRowKey && keySet.has(rt.focusedRowKey)) {
        rt.focusedRowKey = null;
        rt.focusedDisplayIndex = -1;
      }
    },
    formatCount: (count: number) => formatTableCount(rt, count),
    emitSelectionChange: hooks.emitSelectionChange,
  };
}

export async function addTableRow(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  row?: TableRow
): Promise<TableRow | null> {
  return executeTableRowAdd(row, getRowMutationDeps(rt, hooks));
}

export async function deleteTableRows(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  rowKeys?: string[]
): Promise<number> {
  return executeTableRowDelete(rowKeys, getRowMutationDeps(rt, hooks));
}

export async function commitTableCellChanges(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  changes: TableCellChange[],
  recordHistory = true
): Promise<boolean> {
  return executeTableCellCommitBatch(changes, recordHistory, {
    getOptions: () => rt.options,
    setOptions: (next) => { rt.options = next; },
    getColumns: () => rt.columns,
    getMessages: () => rt.messages,
    isDestroyed: () => rt.destroyed,
    getDataEpoch: () => rt.dataEpoch,
    nextCommitSeq: () => ++rt.commitSeq,
    getCellCommitTracks: () => rt.cellCommitTracks,
    getEditHistory: () => rt.editHistory,
    clearEditingCell: () => {
      rt.editingCell = null;
      rt.editingInitialChar = undefined;
    },
    clearEditBanner: hooks.clearEditBanner,
    setLastFailedEdit: (batch, errorMsg) => {
      rt.lastFailedBatch = batch;
      rt.lastEditError = errorMsg;
    },
    findDataRowByKey: (rk) => findTableDataRowByKey(rt, rk),
    recomputeAndRender: () => {
      hooks.recomputeRows();
      hooks.renderVisibleRows();
    },
    renderEditBanner: hooks.renderEditBanner,
    updateSelectionSummary: hooks.updateSelectionSummary,
  });
}

export async function retryLastFailedTableEdit(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks
): Promise<boolean> {
  if (!rt.lastFailedBatch) return false;
  const batch = rt.lastFailedBatch;
  rt.lastFailedBatch = null;
  return hooks.commitCellChanges(batch, true);
}

export async function undoTableEdit(rt: TableRuntime, hooks: TableCoordinatorHooks): Promise<boolean> {
  const inverse = rt.editHistory.undo();
  if (!inverse) return false;
  const ok = await hooks.commitCellChanges(inverse, false);
  if (!ok) rt.editHistory.redo();
  return ok;
}

export async function redoTableEdit(rt: TableRuntime, hooks: TableCoordinatorHooks): Promise<boolean> {
  const batch = rt.editHistory.redo();
  if (!batch) return false;
  const ok = await hooks.commitCellChanges(batch, false);
  if (!ok) rt.editHistory.undo();
  return ok;
}

export function clearTableEditBanner(rt: TableRuntime): void {
  rt.dom.editBannerEl.style.display = 'none';
  rt.dom.editBannerEl.innerHTML = '';
}

export function renderTableEditBannerUi(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  renderTableEditBanner(rt.dom.editBannerEl, rt.lastEditError, Boolean(rt.lastFailedBatch), rt.messages, {
    onRetry: () => {
      rt.dom.scrollerEl.focus();
      void hooks.retryLastFailedEdit();
    },
    onDismiss: () => {
      rt.lastFailedBatch = null;
      rt.lastEditError = null;
      hooks.clearEditBanner();
      rt.dom.scrollerEl.focus();
    },
  });
}

export function findAdjacentEditableCellForTable(
  rt: TableRuntime,
  rowKey: string,
  columnKey: string,
  move: 'nextCol' | 'prevCol' | 'nextRow' | 'prevRow'
): TableCellCoords | null {
  return findAdjacentEditableTableCell(
    rowKey,
    columnKey,
    move,
    rt.displayRows,
    getTableVisibleColumns(rt),
    rt.options,
    (row, idx) => getTableDisplayRowKey(rt, row, idx)
  );
}
