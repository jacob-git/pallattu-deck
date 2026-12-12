import { buildColumnGroupConfigMap } from './column-groups.js';
import { computeTableSelectionSummary } from './cell-range.js';
import { renderDetailTablePanel } from './detail-table.js';
import { buildAndSyncTableControlsBar, syncTablePivotPanelUi, type TableControlsBarDeps } from './table-controls-bar.js';
import type { TableKeyboardContext } from './table-keyboard.js';
import {
  openTableCellContextMenu,
  openTableFilterPopoverForColumn,
  openTableHeaderMenuForColumn,
  syncTableWorkspacePanels,
} from './table-panel-popups.js';
import {
  canMoveTableRows,
  findTableDataRowByKey,
  formatTableCount,
  getTableColumnWidth,
  getTableDisplayRowKey,
  getTableDragColWidth,
  getTableLayoutPins,
  getTableOverscan,
  getTableRemoteLoadedEntries,
  getTableRowHeight,
  getTableRowSelectionMode,
  getTableSelectColWidth,
  getTableShowRowDragHandle,
  getTableTotalMatchingRows,
  getTableTotalWidth,
  getTableVisibleColumns,
  isTablePivotActive,
  isTableRowSelectable,
  runTableCellCleanups,
  type TableCoordinatorHooks,
  type TableRuntime,
} from './table-runtime.js';
import { computeTableActiveColumnWindow } from './table-view-coordinator.js';
import {
  emitTableSelectionChange,
  enforceTableSelectionRules,
  isTableRowSelected,
} from './table-selection-find-coordinator.js';
import {
  findAdjacentEditableTableCell,
  renderTableBodySection,
  renderTableHeaderSection,
} from './table-viewport-wiring.js';
import type { TableColumn, TableRow } from './types.js';

export function getTableControlsBarDeps(rt: TableRuntime, hooks: TableCoordinatorHooks): TableControlsBarDeps {
  return {
    rootEl: rt.dom.rootEl,
    controlsEl: rt.dom.controlsEl,
    pivotPanelEl: rt.dom.pivotPanelEl,
    scrollerEl: rt.dom.scrollerEl,
    countEl: rt.dom.countEl,
    summaryEl: rt.dom.summaryEl,
    rowActionStatus: rt.dom.rowActionStatus,
    getOptions: () => rt.options,
    getMessages: () => rt.messages,
    getSearchQuery: () => rt.searchQuery,
    setSearchQuery: (q) => { rt.searchQuery = q; },
    getFindQuery: () => rt.findQuery,
    getFindIndex: () => rt.findIndex,
    getColumns: () => rt.columns,
    getBaseColumnKeys: () => rt.baseColumns.map((column) => column.key),
    getColumnOrder: () => rt.columnOrder,
    getHiddenColumns: () => rt.hiddenColumns,
    getPinnedColumns: () => rt.pinnedColumns,
    getPinnedRowKeys: () => rt.pinnedRowKeys,
    getFocusedRowKey: () => rt.focusedRowKey,
    hasRemoteModel: () => Boolean(rt.remoteModel),
    getPivotPanelOpen: () => rt.pivotPanelOpen,
    setPivotPanelOpen: (open) => { rt.pivotPanelOpen = open; },
    getPivotConfig: () => rt.pivotConfig,
    getPivotLiveStatus: () => rt.pivotLiveStatus,
    setPivotLiveStatus: (msg) => { rt.pivotLiveStatus = msg; },
    isPivotActive: () => isTablePivotActive(rt),
    getSelectedCount: hooks.getSelectedCount,
    onResetAllMatchingSelection: hooks.resetAllMatchingSelectionOnFilterChange,
    onRecomputeAndRender: () => {
      hooks.recomputeRows();
      hooks.renderHeader();
      hooks.renderVisibleRows();
      hooks.syncPanels();
    },
    onEmitFilterChange: hooks.emitFilterChange,
    onSetFindQuery: (q) => { hooks.setFindQuery(q); },
    onFindNext: () => { hooks.findNext(); },
    onFindPrevious: () => { hooks.findPrevious(); },
    onSetPinnedRowKeys: hooks.setPinnedRowKeys,
    onMoveFocusedRow: hooks.moveFocusedRow,
    onFitColumnsToContent: hooks.fitColumnsToContent,
    onFitColumnsToViewport: hooks.fitColumnsToViewport,
    onSetColumnVisibility: hooks.setColumnVisibility,
    onMoveColumn: hooks.moveColumn,
    onSetColumnPin: hooks.setColumnPin,
    onSetPivotConfig: hooks.setPivotConfig,
    onOpenCalcColumnsHost: hooks.getCalcColumnsHost,
    onAddRow: () => { void hooks.addRow(); },
    onDeleteSelectedRows: () => { void hooks.deleteRows(); },
    onDownloadCsv: hooks.downloadCsv,
    onUpdateFindStatus: hooks.updateFindStatus,
    onUpdateRowActionButtons: hooks.updateRowActionButtons,
  };
}

export function buildTableControlsUi(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  const els = buildAndSyncTableControlsBar(getTableControlsBarDeps(rt, hooks));
  rt.searchInputEl = els.searchInputEl;
  rt.findStatusEl = els.findStatusEl;
  rt.rowActionButtons = els.rowActionButtons;
  rt.deleteSelectedBtn = els.deleteSelectedBtn;
}

export function syncTablePivotPanel(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  syncTablePivotPanelUi(getTableControlsBarDeps(rt, hooks));
}

export function syncTablePanelsUi(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  const selectionSummary = computeTableSelectionSummary(
    hooks.getSelectedCellRange(),
    rt.columns,
    (rk) => findTableDataRowByKey(rt, rk)
  );
  syncTableWorkspacePanels({
    options: rt.options,
    messages: rt.messages,
    bodyWrapEl: rt.dom.bodyWrapEl,
    groupPanelEl: rt.dom.groupPanelEl,
    filterChipsEl: rt.dom.filterChipsEl,
    rowEditBarEl: rt.dom.rowEditBarEl,
    sideBarEl: rt.dom.sideBarEl,
    statusBarEl: rt.dom.statusBarEl,
    deleteSelectedBtn: rt.deleteSelectedBtn,
    columns: rt.columns,
    baseColumns: rt.baseColumns,
    columnOrder: rt.columnOrder,
    hiddenColumns: rt.hiddenColumns,
    pinnedColumns: rt.pinnedColumns,
    columnFilters: rt.columnFilterValues,
    groupBy: rt.groupBy,
    filterExpression: rt.filterExpression,
    rowEditSession: rt.rowEditSession,
    sideBarActivePanel: rt.sideBarActivePanel,
    hasRemoteModel: Boolean(rt.remoteModel),
    pivotConfig: rt.pivotConfig,
    pivotLiveStatus: rt.pivotLiveStatus,
    totalRows: rt.remoteModel ? rt.remoteModel.getTotalRows() : rt.options.rows.length,
    filteredRows: getTableTotalMatchingRows(rt),
    selectedRows: hooks.getSelectedCount(),
    selectionSummary,
    formatCount: (c) => formatTableCount(rt, c),
    onSetGroupBy: hooks.setGroupBy,
    onRemoveColumnFilter: (key) => hooks.setColumnFilter(key, null),
    onClearFilterExpression: () => hooks.setFilterExpression(null),
    onClearAllFilters: hooks.clearAllFilters,
    onCommitRowEdit: () => { void hooks.commitRowEdit(); },
    onCancelRowEdit: hooks.cancelRowEdit,
    onSelectSidePanel: hooks.setSideBarPanel,
    onSetColumnVisibility: hooks.setColumnVisibility,
    onMoveColumn: hooks.moveColumn,
    onSetColumnPin: hooks.setColumnPin,
    onFitColumnsToContent: hooks.fitColumnsToContent,
    onFitColumnsToViewport: hooks.fitColumnsToViewport,
    onOpenFilterPopover: hooks.openFilterPopover,
    onPivotChange: (next, announcement) => {
      rt.pivotLiveStatus = announcement;
      hooks.setPivotConfig(next);
    },
  });
}

export function closeTablePopups(rt: TableRuntime): void {
  if (rt.filterPopoverClose) {
    const close = rt.filterPopoverClose;
    rt.filterPopoverClose = null;
    close();
  }
  if (rt.headerMenuClose) {
    const close = rt.headerMenuClose;
    rt.headerMenuClose = null;
    close();
  }
}

export function openTableFilterPopover(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  colKey: string,
  anchorEl: HTMLElement
): void {
  closeTablePopups(rt);
  const remoteDistinct = rt.options.remoteRowSource?.getDistinctValues;
  const loadDistinctValues = remoteDistinct
    ? (filterSearch: string, signal: AbortSignal) => {
        const columnFilters: Record<string, import('./types.js').TableColumnFilter> = {};
        for (const [k, v] of rt.columnFilterValues.entries()) {
          if (k !== colKey) columnFilters[k] = v;
        }
        return remoteDistinct({
          columnKey: colKey,
          searchQuery: rt.searchQuery,
          columnFilters,
          filterExpression: structuredClone(rt.filterExpression),
          filterSearch,
          signal,
        });
      }
    : undefined;
  rt.filterPopoverClose = openTableFilterPopoverForColumn(colKey, anchorEl, {
    columns: rt.columns,
    rows: rt.options.rows,
    processedRows: rt.processedRows,
    currentFilter: rt.columnFilterValues.get(colKey),
    messages: rt.messages,
    locale: rt.options.locale,
    loadDistinctValues,
    onApply: (filter) => hooks.setColumnFilter(colKey, filter),
    onClosed: () => { rt.filterPopoverClose = null; },
  });
}

export function openTableHeaderMenu(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  colKey: string,
  anchorEl: HTMLElement,
  coords?: { x: number; y: number }
): void {
  closeTablePopups(rt);
  rt.headerMenuClose = openTableHeaderMenuForColumn(colKey, anchorEl, coords, {
    columns: rt.columns,
    pinnedColumns: rt.pinnedColumns,
    sorts: rt.sorts,
    groupBy: rt.groupBy,
    canGroup: !rt.remoteModel && !isTablePivotActive(rt),
    canHide: getTableVisibleColumns(rt).length > 1,
    messages: rt.messages,
    filterRowEl: rt.dom.filterRowEl,
    onSort: (direction) => hooks.setSorts(direction ? [{ key: colKey, direction }] : []),
    onPin: (pin) => hooks.setColumnPin(colKey, pin),
    onAutoSizeColumn: () => hooks.fitColumnToContent(colKey),
    onFitAllColumns: hooks.fitColumnsToContent,
    onSetGroupBy: hooks.setGroupBy,
    onOpenFilterPopover: (target) => hooks.openFilterPopover(colKey, target),
    onHideColumn: () => hooks.setColumnVisibility(colKey, false),
    onClosed: () => { rt.headerMenuClose = null; },
  });
}

export function closeTableContextMenu(rt: TableRuntime): void {
  if (rt.contextMenuClose) {
    const close = rt.contextMenuClose;
    rt.contextMenuClose = null;
    close();
  }
}

export function openTableContextMenu(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  ev: MouseEvent,
  row: TableRow,
  rowKey: string,
  column: TableColumn
): void {
  closeTableContextMenu(rt);
  rt.contextMenuClose = openTableCellContextMenu(ev, row, rowKey, column, {
    options: rt.options,
    isDetailExpanded: rt.expandedDetailKeys.has(rowKey),
    onSetColumnFilter: hooks.setColumnFilter,
    onToggleRowDetail: hooks.toggleRowDetail,
    onClosed: () => { rt.contextMenuClose = null; },
  });
}

export function renderTableHeaderUi(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  rt.lastObservedWidth = rt.dom.scrollerEl.clientWidth;
  rt.lastObservedHeight = rt.dom.scrollerEl.clientHeight;
  const visibleCols = getTableVisibleColumns(rt);
  const pins = getTableLayoutPins(rt);
  let sourceIndexMap: Map<TableRow, number> | null = null;
  if (rt.options.selectable) {
    sourceIndexMap = rt.remoteModel
      ? new Map(getTableRemoteLoadedEntries(rt).map((entry) => [entry.row, entry.index] as const))
      : new Map(rt.options.rows.map((row, idx) => [row, idx] as const));
  }
  renderTableHeaderSection({
    options: rt.options,
    messages: rt.messages,
    headerWrapEl: rt.dom.headerWrapEl,
    groupHeaderEl: rt.dom.groupHeaderEl,
    headerEl: rt.dom.headerEl,
    filterRowEl: rt.dom.filterRowEl,
    visibleCols,
    pins,
    columnOrder: rt.columnOrder,
    columnWindow: computeTableActiveColumnWindow(rt, visibleCols, pins),
    totalWidth: getTableTotalWidth(rt),
    scrollerClientWidth: rt.dom.scrollerEl.clientWidth,
    selectColWidth: getTableSelectColWidth(rt),
    dragColWidth: getTableDragColWidth(rt),
    showRowDragHandle: getTableShowRowDragHandle(rt),
    processedRows: rt.processedRows,
    totalMatchingRows: getTableTotalMatchingRows(rt),
    selectedRowKeys: rt.selectedRowKeys,
    selectionMode: rt.selectionMode,
    rowSelectionMode: getTableRowSelectionMode(rt.options),
    isRowSelectable: rt.options.isRowSelectable
      ? (row, idx) => isTableRowSelectable(rt, row, sourceIndexMap?.get(row) ?? idx)
      : undefined,
    excludedRowKeys: rt.excludedRowKeys,
    sorts: rt.sorts,
    columnFilterValues: rt.columnFilterValues,
    pivotActive: isTablePivotActive(rt),
    hasRemoteModel: Boolean(rt.remoteModel),
    hasSelectionEligibility: Boolean(rt.options.selectionEligibility),
    selectableTotalRows: rt.remoteModel ? rt.remoteModel.getSelectableTotalRows() : null,
    groupBy: rt.groupBy,
    collapsedColumnGroups: rt.collapsedColumnGroups,
    columnGroupConfigs: buildColumnGroupConfigMap(rt.options.columnGroups),
    getColumnWidth: (col) => getTableColumnWidth(rt, col),
    getDisplayRowKey: (row, idx) => getTableDisplayRowKey(rt, row, sourceIndexMap?.get(row) ?? idx),
    registerCleanup: (fn) => rt.activeCellCleanups.push(fn),
    onColumnResize: hooks.setColumnWidth,
    onAutoSizeColumn: hooks.fitColumnToContent,
    onMoveColumn: hooks.moveColumn,
    onSetGroupBy: hooks.setGroupBy,
    onToggleColumnGroup: hooks.toggleColumnGroup,
    onOpenHeaderMenu: hooks.openHeaderMenu,
    onOpenFilterPopover: hooks.openFilterPopover,
    onSelectAllMatching: hooks.selectAllMatching,
    onClearSelection: hooks.clearSelection,
    onLocalSelectAllChanged: () => {
      rt.selectionMode = 'explicit';
      enforceTableSelectionRules(rt);
      hooks.updateCountText();
      hooks.renderHeader();
      hooks.renderVisibleRows();
      hooks.syncPanels();
      emitTableSelectionChange(rt, hooks, false);
      hooks.emitStateChange();
    },
    onSortsUpdated: (nextSorts) => {
      rt.sorts = nextSorts;
      hooks.recomputeRows();
      hooks.renderHeader();
      hooks.renderVisibleRows();
      rt.options.onSortChange?.(rt.sorts.map((s) => ({ ...s })));
      hooks.emitStateChange();
    },
    onColumnFilterUpdated: (colKey, value) => {
      if (value === '') rt.columnFilterValues.delete(colKey);
      else rt.columnFilterValues.set(colKey, value);
      hooks.resetAllMatchingSelectionOnFilterChange();
      rt.dom.scrollerEl.scrollTop = 0;
      hooks.recomputeRows();
      hooks.renderHeader();
      hooks.renderVisibleRows();
      hooks.syncPanels();
      hooks.emitFilterChange();
    },
  });
}

export function renderTableVisibleRowsUi(rt: TableRuntime, hooks: TableCoordinatorHooks, updatePins = true): void {
  if (updatePins && (rt.pinnedRowKeys.size || rt.pinnedRecordsSignature)) hooks.renderPinnedRecords();
  hooks.updateRowActionButtons();
  runTableCellCleanups(rt);
  const visibleCols = getTableVisibleColumns(rt);
  const pins = getTableLayoutPins(rt);
  const selectedCellKeys = new Set(hooks.getSelectedCellRange().map((c) => `${c.rowKey}::${c.columnKey}`));
  if (rt.findQuery && rt.findDirty) hooks.recomputeFindMatches(false);

  renderTableBodySection({
    getOptions: () => rt.options,
    getColumns: () => rt.columns,
    getMessages: () => rt.messages,
    isDestroyed: () => rt.destroyed,
    loading: rt.remoteModel?.isLoading() ?? false,
    loadFailed: Boolean(rt.remoteModel?.getLastError()),
    scrollerEl: rt.dom.scrollerEl,
    viewportEl: rt.dom.viewportEl,
    rowEditBarEl: rt.dom.rowEditBarEl,
    displayRows: rt.displayRows,
    visibleCols,
    pins,
    columnWindow: computeTableActiveColumnWindow(rt, visibleCols, pins),
    columnMaxValues: rt.columnMaxValues,
    selectedRowKeys: rt.selectedRowKeys,
    isRowSelected: (rk, row, idx) => isTableRowSelected(rt, rk, row, idx),
    rowSelectionMode: getTableRowSelectionMode(rt.options),
    isRowSelectable: rt.options.isRowSelectable ? (row, idx) => isTableRowSelectable(rt, row, idx) : undefined,
    focusedDisplayIndex: rt.focusedDisplayIndex,
    activeCell: rt.activeCell,
    cellRanges: rt.cellRanges,
    editingCell: rt.editingCell,
    editingInitialChar: rt.editingInitialChar,
    rowEditSession: rt.rowEditSession,
    selectedCellKeys,
    fillPreviewCellKeys: rt.fillPreviewCellKeys,
    shouldSuppressCellClick: rt.shouldSuppressCellClick,
    findMatches: rt.findMatches,
    findIndex: rt.findIndex,
    draftChanges: rt.draftChanges,
    flashedCells: rt.flashedCells,
    conditionalFormats: rt.conditionalFormats,
    conditionalFormatCtx: rt.conditionalFormatCtx,
    rowHeight: getTableRowHeight(rt),
    rowLayout: rt.rowLayout ?? undefined,
    overscan: getTableOverscan(rt),
    selectColWidth: getTableSelectColWidth(rt),
    dragColWidth: getTableDragColWidth(rt),
    showRowDragHandle: getTableShowRowDragHandle(rt),
    canMoveRows: canMoveTableRows(rt),
    getColumnWidth: (col) => getTableColumnWidth(rt, col),
    getDisplayRowKey: (row, idx) => getTableDisplayRowKey(rt, row, idx),
    registerCleanup: (fn) => rt.activeCellCleanups.push(fn),
    expandedDetailKeys: rt.expandedDetailKeys,
    onToggleRowDetail: hooks.toggleRowDetail,
    renderDetailTable: rt.options.detailTable
      ? (row, rowKey) =>
          renderDetailTablePanel({
            parentRow: row,
            parentRowKey: rowKey,
            config: rt.options.detailTable!,
            theme: rt.options.theme,
            dir: rt.options.dir,
            locale: rt.options.locale,
            createChildTable: (container, opts) => hooks.createChildTable(container, opts),
          })
      : undefined,
    onToggleGroup: hooks.toggleGroup,
    onToggleRowSelect: hooks.toggleRowSelectionByKey,
    onToggleGroupSelect: hooks.toggleGroupSelection,
    onMoveRowTo: hooks.moveRowTo,
    onCommitRowEdit: hooks.commitRowEdit,
    onCancelRowEdit: hooks.cancelRowEdit,
    onRowActivated: (displayIndex, row, dataIndex) => {
      rt.focusedDisplayIndex = displayIndex;
      rt.focusedRowKey = getTableDisplayRowKey(rt, row, dataIndex);
      rt.options.onRowClick?.(row, dataIndex);
      hooks.renderVisibleRows();
      hooks.emitStateChange();
    },
    setFocusLocation: (displayIndex, rowKey) => {
      rt.focusedDisplayIndex = displayIndex;
      rt.focusedRowKey = rowKey;
    },
    getCellRanges: () => rt.cellRanges,
    getRangeAnchor: () => rt.rangeAnchor,
    setCellRange: hooks.setCellRange,
    addCellRange: hooks.addCellRange,
    setCellRanges: hooks.setCellRanges,
    startCellEdit: hooks.startCellEdit,
    cancelCellEdit: hooks.cancelCellEdit,
    fillRight: hooks.fillRight,
    fillDown: hooks.fillDown,
    fillRange: hooks.fillRange,
    setActiveFillDragCleanup: (fn) => {
      if (fn && rt.fillDragCleanup && rt.fillDragCleanup !== fn) {
        rt.fillDragCleanup();
      }
      rt.fillDragCleanup = fn;
    },
    openContextMenu: hooks.openContextMenu,
    findDataRowByKey: (rowKey) => findTableDataRowByKey(rt, rowKey),
    findAdjacentEditableCell: (rowKey, columnKey, move) =>
      findAdjacentEditableTableCell(
        rowKey,
        columnKey,
        move,
        rt.displayRows,
        getTableVisibleColumns(rt),
        rt.options,
        (row, idx) => getTableDisplayRowKey(rt, row, idx)
      ),
    stageDraftChange: hooks.stageDraftChange,
    commitCellChanges: hooks.commitCellChanges,
  });
}

export function getTableKeyboardContext(rt: TableRuntime, hooks: TableCoordinatorHooks): TableKeyboardContext {
  const viewH = rt.dom.scrollerEl.clientHeight || 240;
  return {
    displayRows: rt.displayRows,
    editingCell: rt.editingCell,
    editingRowKey: rt.rowEditSession?.rowKey ?? null,
    activeCell: rt.activeCell,
    rangeAnchor: rt.rangeAnchor,
    focusedDisplayIndex: rt.focusedDisplayIndex,
    pageJumpCount: Math.max(1, Math.floor(viewH / getTableRowHeight(rt))),
    options: rt.options,
    isRtl: rt.dom.rootEl.dir === 'rtl',
    getVisibleColumns: () => getTableVisibleColumns(rt),
    copySelectionToTsv: hooks.copySelectionToTsv,
    pasteTsv: hooks.pasteTsv,
    clearSelectedCells: hooks.clearSelectedCells,
    undoEdit: hooks.undoEdit,
    redoEdit: hooks.redoEdit,
    fillDown: hooks.fillDown,
    fillRight: hooks.fillRight,
    smartFillDown: hooks.smartFillDown,
    smartFillRight: hooks.smartFillRight,
    startCellEdit: hooks.startCellEdit,
    ensureColumnVisible: hooks.ensureColumnVisible,
    setCellRange: hooks.setCellRange,
    focusDisplayIndex: hooks.focusDisplayIndex,
    toggleGroup: hooks.toggleGroup,
    isRowSelected: hooks.isRowSelected,
    toggleRowSelectionByKey: hooks.toggleRowSelectionByKey,
  };
}
