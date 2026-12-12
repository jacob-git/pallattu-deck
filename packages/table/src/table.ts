import { AsyncTransactionBatcher } from './async-transactions.js';
import { EditHistoryStack } from './edit-engine.js';
import { resolveTableMessages, type ResolvedTableMessages } from './messages.js';
import { attachCellRangeDrag } from './pointer-range.js';
import { normalizePivotConfig } from './pivot-panel.js';
import { RemoteRowModel } from './remote-row-model.js';
import { createTableDomScaffold } from './table-dom-scaffold.js';
import {
  addTableRow,
  applyTableTransaction,
  cancelTableCellEdit,
  cancelTableRowEdit,
  clearTableEditBanner,
  commitTableAsyncTransactionBatch,
  commitTableCellChanges,
  commitTableRowEdit,
  deleteTableRows,
  discardTableDrafts,
  flashTableCells,
  getTableDraftChanges,
  redoTableEdit,
  renderTableDraftBarUi,
  renderTableEditBannerUi,
  retryLastFailedTableEdit,
  saveTableDrafts,
  stageTableDraftChange,
  startTableCellEdit,
  startTableRowEdit,
  undoTableEdit,
} from './table-editing-coordinator.js';
import {
  buildTablePrintHtmlForScope,
  downloadTableCsv,
  downloadTableXlsx,
  exportTableCsv,
  exportTableXlsx,
} from './table-export-helpers.js';
import { handleTableKeyDown, handleTablePaste } from './table-keyboard.js';
import {
  applyTableThemeAndDensity,
  createTableRuntimeState,
  isTablePivotActive,
  recomputeTableFlexWidths,
  runTableCellCleanups,
  type TableCoordinatorHooks,
  type TableRuntime,
} from './table-runtime.js';
import {
  addTableCellRange,
  clearTableSelectedCells,
  clearTableSelection,
  copyTableSelectionToTsv,
  emitTableSelectionChange,
  enforceTableSelectionRules,
  fillTableDown,
  fillTableRange,
  fillTableRight,
  getTableSelectedCellRange,
  getTableSelectedCount,
  getTableSelectedRangeData,
  getTableSelectedRowKeys,
  getTableSelectedRows,
  getTableSelectionDescriptor,
  getTableSelectionSummary,
  isTableRowSelected,
  pasteTableTsv,
  recomputeTableFindMatches,
  resetTableAllMatchingOnFilter,
  selectAllTableMatching,
  setTableCellRange,
  setTableCellRanges,
  setTableFindQuery,
  setTableSelectedRowKeys,
  smartFillTableSelection,
  stepTableFind,
  toggleTableGroupSelection,
  toggleTableRowSelectionByKey,
  updateTableFindStatus,
  updateTableSelectionSummary,
} from './table-selection-find-coordinator.js';
import {
  applyTableStatePatch,
  clearAllTableFilters,
  fitTableColumnToContent,
  fitTableColumnsToContent,
  fitTableColumnsToViewport,
  getTablePaginationInfo,
  getTableStateSnapshot,
  moveTableColumn,
  moveTableFocusedRow,
  moveTableRow,
  moveTableRowTo,
  renderTablePinnedRecordsUi,
  resolveTableColumnsState,
  setTableCalculatedColumns,
  setTableColumnFilter,
  setTableColumnGroupCollapsed,
  setTableColumnOrder,
  setTableColumnPin,
  setTableColumnVisibility,
  setTableColumnWidth,
  setTableConditionalFormats,
  setTableFilterExpression,
  setTableGroupBy,
  setTablePage,
  setTablePageSize,
  setTablePinnedRowKeys,
  setTablePivotConfig,
  setTableSearchQuery,
  setTableSorts,
  toggleTableColumnGroup,
  updateTableRowActionButtons,
} from './table-state-columns-coordinator.js';
import { mergeColumnOrderKeys } from './table-state-helpers.js';
import {
  buildTableControlsUi,
  closeTableContextMenu,
  closeTablePopups,
  getTableKeyboardContext,
  openTableContextMenu,
  openTableFilterPopover,
  openTableHeaderMenu,
  renderTableHeaderUi,
  renderTableVisibleRowsUi,
  syncTablePanelsUi,
  syncTablePivotPanel,
} from './table-ui-wiring-coordinator.js';
import {
  collapseAllTableGroups,
  ensureTableColumnVisible,
  ensureTableRowVisible,
  expandAllTableGroups,
  focusTableDisplayIndex,
  getTableExportContext,
  getTableRemoteQueryParams,
  getTableRemoteStats,
  handleTableScrollEvent,
  rebuildTableDisplayRows,
  rebuildTableRowLayout,
  recomputeTableRows,
  renderTablePaginationUi,
  renderTableTotalsRowUi,
  scrollTableToColumn,
  scrollTableToRow,
  setTableGroupExpanded,
  syncTableFocusedIndexFromKey,
  syncTableRemoteView,
  toggleTableGroup,
  toggleTableRowDetail,
  updateTableCountText,
} from './table-view-coordinator.js';
import type {
  TableAsyncTransactionResult,
  TableCalculatedColumn,
  TableCellChange,
  TableCellCoords,
  TableCellRange,
  TableColumnFilter,
  TableConditionalFormatRule,
  TableCsvExportOptions,
  TableDraftCellChange,
  TableFilterExpression,
  TableOptions,
  TablePaginationInfo,
  TablePinPosition,
  TablePivotConfig,
  TableRangeData,
  TableRow,
  TableRowTransaction,
  TableSelectionDescriptor,
  TableSelectionSummary,
  TableSideBarPanelId,
  TableSort,
  TableState,
  TableXlsxExportOptions,
} from './types.js';

export class PallattuTable {
  private rt: TableRuntime;
  private resizeObserver: ResizeObserver | null = null;
  private hooks: TableCoordinatorHooks;

  constructor(container: HTMLElement, options: TableOptions) {
    const messages = resolveTableMessages(options.messages);
    const scaffold = createTableDomScaffold(messages);
    const asyncBatcher = new AsyncTransactionBatcher(
      () => this.rt.options.asyncTransactionWaitMs ?? 50,
      (merged) => commitTableAsyncTransactionBatch(this.rt, this.hooks, merged)
    );
    this.rt = createTableRuntimeState(container, options, scaffold, asyncBatcher, new EditHistoryStack());
    this.rt.messages = messages;
    this.hooks = this.createHooks();

    this.hooks.resolveColumns();
    this.rt.columnOrder = this.rt.columns.map((c) => c.key);
    for (const col of this.rt.columns) {
      if (col.hidden) this.rt.hiddenColumns.add(col.key);
      if (col.pinned === 'left' || col.pinned === 'right') this.rt.pinnedColumns.set(col.key, col.pinned);
    }
    if (options.initialState) applyTableStatePatch(this.rt, this.hooks, options.initialState, false);
    if (options.state) applyTableStatePatch(this.rt, this.hooks, options.state, false);

    applyTableThemeAndDensity(this.rt);
    if (options.remoteRowSource) {
      this.rt.remoteModel = new RemoteRowModel(options.remoteRowSource, () => {
        if (!this.rt.destroyed) this.hooks.syncRemoteView();
      });
    }
    container.appendChild(this.rt.dom.rootEl);
    this.rt.dom.scrollerEl.addEventListener('scroll', this.handleScroll, { passive: true });
    this.rt.dom.scrollerEl.addEventListener('keydown', this.handleKeyDown);
    this.rt.dom.scrollerEl.addEventListener('paste', this.handlePaste);

    const dragHandle = attachCellRangeDrag({
      viewportEl: this.rt.dom.viewportEl,
      scrollerEl: this.rt.dom.scrollerEl,
      headerWrapEl: this.rt.dom.headerWrapEl,
      isEditing: () => Boolean(this.rt.editingCell || this.rt.rowEditSession),
      onDragRange: (start, current, additive) => {
        if (additive) {
          if (start.rowKey === current.rowKey && start.columnKey === current.columnKey) {
            this.addCellRange(start, current);
          } else {
            const existing = this.rt.cellRanges;
            if (existing.length > 0) {
              this.setCellRanges([...existing.slice(0, -1), { start, end: current }]);
            } else {
              this.addCellRange(start, current);
            }
          }
        } else {
          this.setCellRange(start, current);
        }
      },
    });
    this.rt.shouldSuppressCellClick = dragHandle.shouldSuppressClick;
    this.rt.dragControllerCleanup = dragHandle.destroy;

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        const w = this.rt.dom.scrollerEl.clientWidth;
        const h = this.rt.dom.scrollerEl.clientHeight;
        if (w === this.rt.lastObservedWidth && h === this.rt.lastObservedHeight) return;
        const widthChanged = w !== this.rt.lastObservedWidth;
        this.rt.lastObservedWidth = w;
        this.rt.lastObservedHeight = h;
        if (widthChanged) {
          recomputeTableFlexWidths(this.rt);
          this.hooks.renderHeader();
          this.hooks.renderTotalsRow();
        }
        this.hooks.renderVisibleRows();
      });
      this.resizeObserver.observe(this.rt.dom.scrollerEl);
    }

    this.hooks.buildControls();
    if (this.rt.remoteModel) {
      this.rt.remoteModel.invalidateAndReset(getTableRemoteQueryParams(this.rt));
      this.hooks.syncRemoteView();
    } else {
      this.hooks.recomputeRows();
      this.hooks.renderHeader();
      this.hooks.renderVisibleRows();
    }
    this.hooks.syncPanels();
  }

  private createHooks(): TableCoordinatorHooks {
    return {
      getState: () => this.getState(),
      getPaginationInfo: () => this.getPaginationInfo(),
      setPage: (p) => this.setPage(p),
      setPageSize: (ps) => this.setPageSize(ps),
      retryRemote: () => this.retryRemote(),
      resolveColumns: () => resolveTableColumnsState(this.rt),
      syncColumnOrderWithColumns: () => {
        this.rt.columnOrder = mergeColumnOrderKeys(this.rt.columns, this.rt.columnOrder);
      },
      recomputeRows: () => recomputeTableRows(this.rt, this.hooks),
      rebuildDisplayRows: () => rebuildTableDisplayRows(this.rt, this.hooks),
      rebuildRowLayout: () => rebuildTableRowLayout(this.rt),
      renderHeader: () => renderTableHeaderUi(this.rt, this.hooks),
      renderVisibleRows: (updatePins = true) => renderTableVisibleRowsUi(this.rt, this.hooks, updatePins),
      renderTotalsRow: () => renderTableTotalsRowUi(this.rt),
      renderPagination: () => renderTablePaginationUi(this.rt, this.hooks),
      renderEditBanner: () => renderTableEditBannerUi(this.rt, this.hooks),
      clearEditBanner: () => clearTableEditBanner(this.rt),
      renderDraftBar: () => renderTableDraftBarUi(this.rt, this.hooks),
      renderPinnedRecords: () => renderTablePinnedRecordsUi(this.rt),
      syncPanels: () => syncTablePanelsUi(this.rt, this.hooks),
      syncPivotPanel: () => syncTablePivotPanel(this.rt, this.hooks),
      syncRemoteView: () => syncTableRemoteView(this.rt, this.hooks),
      syncFocusedIndexFromKey: () => syncTableFocusedIndexFromKey(this.rt),
      buildControls: () => buildTableControlsUi(this.rt, this.hooks),
      closePopups: () => closeTablePopups(this.rt),
      emitStateChange: () => {
        const snapshot = this.getState();
        this.rt.options.onStateChange?.(snapshot);
        for (const listener of this.rt.stateListeners) listener(snapshot);
      },
      emitSelectionChange: () => emitTableSelectionChange(this.rt, this.hooks),
      emitFilterChange: () => {
        const filters: Record<string, TableColumnFilter> = {};
        for (const [k, v] of this.rt.columnFilterValues.entries()) filters[k] = v;
        this.rt.options.onFilterChange?.(filters, this.rt.searchQuery);
        this.hooks.emitStateChange();
      },
      updateSelectionSummary: () => updateTableSelectionSummary(this.rt, this.hooks),
      updateRowActionButtons: () => updateTableRowActionButtons(this.rt),
      updateCountText: () => updateTableCountText(this.rt, this.hooks),
      updateFindStatus: () => updateTableFindStatus(this.rt),
      recomputeFindMatches: (ann) => recomputeTableFindMatches(this.rt, this.hooks, ann),
      setFindQuery: (q) => this.setFindQuery(q),
      findNext: () => this.findNext(),
      findPrevious: () => this.findPrevious(),
      resetAllMatchingSelectionOnFilterChange: () => resetTableAllMatchingOnFilter(this.rt, this.hooks),
      setRows: (rows) => this.setRows(rows),
      setSorts: (sorts) => this.setSorts(sorts),
      setGroupBy: (gb) => this.setGroupBy(gb),
      setColumnFilter: (k, f) => this.setColumnFilter(k, f),
      setFilterExpression: (ex) => this.setFilterExpression(ex),
      clearAllFilters: () => this.clearAllFilters(),
      setSideBarPanel: (p) => this.setSideBarPanel(p),
      setPivotConfig: (cfg) => this.setPivotConfig(cfg),
      setColumnWidth: (k, w) => this.setColumnWidth(k, w),
      fitColumnToContent: (k) => this.fitColumnToContent(k),
      fitColumnsToContent: () => this.fitColumnsToContent(),
      fitColumnsToViewport: () => this.fitColumnsToViewport(),
      setColumnVisibility: (k, v) => this.setColumnVisibility(k, v),
      moveColumn: (k, i) => this.moveColumn(k, i),
      setColumnPin: (k, p) => this.setColumnPin(k, p),
      setPinnedRowKeys: (keys) => this.setPinnedRowKeys(keys),
      selectAllMatching: () => this.selectAllMatching(),
      clearSelection: () => this.clearSelection(),
      getSelectedCount: () => this.getSelectedCount(),
      getSelectedRows: () => this.getSelectedRows(),
      getSelectedRowKeys: () => this.getSelectedRowKeys(),
      isRowSelected: (rk) => this.isRowSelected(rk),
      setFocusedRowKey: (rk) => this.setFocusedRowKey(rk),
      setCellRange: (a, f) => this.setCellRange(a, f),
      addCellRange: (a, f) => this.addCellRange(a, f),
      setCellRanges: (r) => this.setCellRanges(r),
      getSelectedCellRange: () => this.getSelectedCellRange(),
      commitCellChanges: (c, rec = true) => this.commitCellChanges(c, rec),
      retryLastFailedEdit: () => this.retryLastFailedEdit(),
      undoEdit: () => this.undoEdit(),
      redoEdit: () => this.redoEdit(),
      clearSelectedCells: () => this.clearSelectedCells(),
      copySelectionToTsv: (inc) => this.copySelectionToTsv(inc),
      pasteTsv: (t) => this.pasteTsv(t),
      fillDown: () => this.fillDown(),
      fillRight: () => this.fillRight(),
      smartFillDown: () => this.smartFill('down'),
      smartFillRight: () => this.smartFill('right'),
      fillRange: (src, tgt) => fillTableRange(this.rt, this.hooks, src, tgt),
      stageDraftChange: (rk, ck, val) => stageTableDraftChange(this.rt, this.hooks, rk, ck, val),
      saveDrafts: () => this.saveDrafts(),
      discardDrafts: () => this.discardDrafts(),
      startCellEdit: (rk, ck, ch) => this.startCellEdit(rk, ck, ch),
      cancelCellEdit: () => this.cancelCellEdit(),
      startRowEdit: (rk, ck) => this.startRowEdit(rk, ck),
      cancelRowEdit: () => this.cancelRowEdit(),
      commitRowEdit: () => this.commitRowEdit(),
      addRow: (r) => this.addRow(r),
      deleteRows: (keys) => this.deleteRows(keys),
      focusDisplayIndex: (i, ext) => focusTableDisplayIndex(this.rt, this.hooks, i, ext),
      ensureRowVisible: (i) => ensureTableRowVisible(this.rt, i),
      ensureColumnVisible: (k, cols) => ensureTableColumnVisible(this.rt, k, cols),
      toggleGroup: (gk) => toggleTableGroup(this.rt, this.hooks, gk),
      toggleColumnGroup: (gid) => this.toggleColumnGroup(gid),
      expandAllGroups: (opts) => this.expandAllGroups(opts),
      collapseAllGroups: () => this.collapseAllGroups(),
      setGroupExpanded: (gk, exp) => this.setGroupExpanded(gk, exp),
      toggleRowDetail: (rk) => this.toggleRowDetail(rk),
      toggleRowSelectionByKey: (rk, chk, shift) => toggleTableRowSelectionByKey(this.rt, this.hooks, rk, chk, shift),
      toggleGroupSelection: (rows, chk) => toggleTableGroupSelection(this.rt, this.hooks, rows, chk),
      moveFocusedRow: (dir) => moveTableFocusedRow(this.rt, this.hooks, dir),
      moveRowTo: (s, t) => this.moveRowTo(s, t),
      openFilterPopover: (ck, el) => openTableFilterPopover(this.rt, this.hooks, ck, el),
      openHeaderMenu: (ck, el, coords) => openTableHeaderMenu(this.rt, this.hooks, ck, el, coords),
      openContextMenu: (ev, row, rk, col) => openTableContextMenu(this.rt, this.hooks, ev, row, rk, col),
      downloadCsv: () => downloadTableCsv(this.getExportContext()),
      getCalcColumnsHost: () => this,
      createChildTable: (childContainer, opts) => new PallattuTable(childContainer, opts),
    };
  }

  update(nextOptions: TableOptions): void {
    const rowsChanged = nextOptions.rows !== this.rt.options.rows;
    if (nextOptions.groupBy !== this.rt.options.groupBy) this.rt.groupBy = nextOptions.groupBy;
    if (nextOptions.calculatedColumns !== this.rt.options.calculatedColumns) {
      this.rt.calculatedColumns = structuredClone(nextOptions.calculatedColumns ?? []);
    }
    if (nextOptions.conditionalFormats !== this.rt.options.conditionalFormats) {
      this.rt.conditionalFormats = structuredClone(nextOptions.conditionalFormats ?? []);
    }
    if (nextOptions.pivot !== this.rt.options.pivot) {
      this.rt.pivotConfig = nextOptions.pivot ? normalizePivotConfig(nextOptions.pivot) : null;
    }
    if (typeof nextOptions.sideBar === 'object' && nextOptions.sideBar?.defaultPanel !== undefined && !this.rt.sideBarActivePanel) {
      this.rt.sideBarActivePanel = nextOptions.sideBar.defaultPanel ?? null;
    }
    this.rt.options = nextOptions;
    this.rt.messages = resolveTableMessages(nextOptions.messages);
    this.rt.dom.scrollerEl.setAttribute('aria-label', this.rt.messages.gridLabel);
    this.rt.dom.pinnedRecordsEl.setAttribute('aria-label', this.rt.messages.pinnedRecords);
    if (rowsChanged) {
      this.rt.fillDragCleanup?.();
    this.rt.fillDragCleanup = null;
    this.rt.dataEpoch += 1;
      this.rt.cellCommitTracks.clear();
      this.rt.editingCell = null;
      this.rt.rowEditSession = null;
    }
    this.hooks.resolveColumns();
    this.hooks.syncColumnOrderWithColumns();
    if (nextOptions.columns && !nextOptions.state?.hiddenColumns) {
      for (const col of this.rt.columns) {
        if (col.hidden === true) this.rt.hiddenColumns.add(col.key);
        else if (col.hidden === false) this.rt.hiddenColumns.delete(col.key);
      }
    }
    if (nextOptions.state) applyTableStatePatch(this.rt, this.hooks, nextOptions.state, false);
    enforceTableSelectionRules(this.rt);
    applyTableThemeAndDensity(this.rt);
    this.hooks.buildControls();
    this.hooks.recomputeRows();
    this.hooks.renderHeader();
    this.hooks.renderVisibleRows();
    this.hooks.renderTotalsRow();
    this.hooks.syncPanels();
  }

  setRows(rows: TableRow[]): void {
    this.rt.fillDragCleanup?.();
    this.rt.fillDragCleanup = null;
    this.rt.dataEpoch += 1;
    this.rt.cellCommitTracks.clear();
    this.rt.draftChanges.clear();
    this.rt.lastDraftStatusText = null;
    this.rt.editingCell = null;
    this.rt.rowEditSession = null;
    this.rt.options = { ...this.rt.options, rows };
    this.hooks.resolveColumns();
    this.hooks.syncColumnOrderWithColumns();
    enforceTableSelectionRules(this.rt);
    this.hooks.recomputeRows();
    this.hooks.renderDraftBar();
    this.hooks.renderHeader();
    this.hooks.renderVisibleRows();
    this.hooks.renderTotalsRow();
    this.hooks.syncPanels();
  }

  applyTransaction(tx: TableRowTransaction): { added: number; updated: number; removed: number } {
    return applyTableTransaction(this.rt, this.hooks, tx);
  }
  applyTransactionAsync(tx: TableRowTransaction): Promise<TableAsyncTransactionResult> {
    return this.rt.asyncBatcher.enqueue(tx);
  }
  flushAsyncTransactions(): TableAsyncTransactionResult | null { return this.rt.asyncBatcher.flush(); }
  flashCells(
    cells: Array<{ rowKey: string; columnKey: string; direction?: 'up' | 'down' | 'neutral' }>,
    durationMs = 900
  ): void {
    flashTableCells(this.rt, this.hooks, cells, durationMs);
  }

  setPage(page: number): void { setTablePage(this.rt, this.hooks, page); }
  setPageSize(pageSize: number): void { setTablePageSize(this.rt, this.hooks, pageSize); }
  getPaginationInfo(): TablePaginationInfo { return getTablePaginationInfo(this.rt); }
  refreshRemote(): void {
    if (!this.rt.remoteModel) return;
    this.rt.dom.scrollerEl.scrollTop = 0;
    this.rt.remoteModel.invalidateAndReset(getTableRemoteQueryParams(this.rt));
    this.hooks.syncRemoteView();
  }
  retryRemote(): void {
    if (!this.rt.remoteModel) return;
    this.rt.remoteModel.retryFailed(getTableRemoteQueryParams(this.rt));
    this.hooks.syncRemoteView();
  }
  getRemoteStats() { return getTableRemoteStats(this.rt); }
  getState(): TableState { return getTableStateSnapshot(this.rt); }
  getPivotConfig(): TablePivotConfig | null { return this.rt.pivotConfig ? normalizePivotConfig(this.rt.pivotConfig) : null; }
  isPivotActive(): boolean { return isTablePivotActive(this.rt); }
  setPivotConfig(config: TablePivotConfig | null): void { setTablePivotConfig(this.rt, this.hooks, config); }

  setState(patch: Partial<TableState>): void {
    applyTableStatePatch(this.rt, this.hooks, patch, true);
    this.hooks.buildControls();
    this.hooks.recomputeRows();
    this.hooks.renderHeader();
    this.hooks.renderVisibleRows();
    this.hooks.renderTotalsRow();
  }

  getCalculatedColumns(): TableCalculatedColumn[] { return structuredClone(this.rt.calculatedColumns); }
  getConditionalFormats(): TableConditionalFormatRule[] { return structuredClone(this.rt.conditionalFormats); }
  setConditionalFormats(rules: TableConditionalFormatRule[]): void { setTableConditionalFormats(this.rt, this.hooks, rules); }
  getMessages(): Readonly<ResolvedTableMessages> { return { ...this.rt.messages }; }
  getCalculatedColumnErrors(): ReadonlyMap<string, string> { return new Map(this.rt.calculatedColumnErrors); }

  /** Replace formulas atomically. An entry in the returned map indicates a rejected change. */
  setCalculatedColumns(definitions: TableCalculatedColumn[]): ReadonlyMap<string, string> {
    return setTableCalculatedColumns(this.rt, definitions, (patch) => this.setState(patch));
  }

  setSorts(sorts: TableSort[]): void { setTableSorts(this.rt, this.hooks, sorts); }
  setSearchQuery(query: string): void { setTableSearchQuery(this.rt, this.hooks, query); }
  setFilterExpression(expression: TableFilterExpression | null): void { setTableFilterExpression(this.rt, this.hooks, expression); }
  setGroupBy(groupBy: string | string[] | undefined): void { setTableGroupBy(this.rt, this.hooks, groupBy); }
  setSideBarPanel(panel: TableSideBarPanelId | null): void {
    this.rt.sideBarActivePanel = panel;
    this.hooks.syncPanels();
  }
  clearAllFilters(): void { clearAllTableFilters(this.rt, this.hooks); }
  setColumnFilter(key: string, filter: TableColumnFilter | null): void { setTableColumnFilter(this.rt, this.hooks, key, filter); }
  setColumnOrder(order: string[]): void { setTableColumnOrder(this.rt, this.hooks, order); }
  moveColumn(key: string, toIndex: number): void { moveTableColumn(this.rt, this.hooks, key, toIndex); }
  setColumnWidth(key: string, width: number): void { setTableColumnWidth(this.rt, this.hooks, key, width); }
  fitColumnsToContent(): void { fitTableColumnsToContent(this.rt, this.hooks); }
  fitColumnToContent(key: string): void { fitTableColumnToContent(this.rt, this.hooks, key); }
  fitColumnsToViewport(): void { fitTableColumnsToViewport(this.rt, this.hooks); }
  setPinnedRowKeys(keys: string[]): void { setTablePinnedRowKeys(this.rt, this.hooks, keys); }
  moveRow(rowKey: string, direction: 'up' | 'down'): boolean { return moveTableRow(this.rt, this.hooks, rowKey, direction); }
  moveRowTo(sourceRowKey: string, targetRowKey: string): boolean { return moveTableRowTo(this.rt, this.hooks, sourceRowKey, targetRowKey); }
  setColumnVisibility(key: string, visible: boolean): void { setTableColumnVisibility(this.rt, this.hooks, key, visible); }
  setColumnPin(key: string, pin: TablePinPosition): void { setTableColumnPin(this.rt, this.hooks, key, pin); }
  toggleColumnGroup(groupId: string): boolean { return toggleTableColumnGroup(this.rt, this.hooks, groupId); }
  setColumnGroupCollapsed(groupId: string, collapsed: boolean): void { setTableColumnGroupCollapsed(this.rt, this.hooks, groupId, collapsed); }
  scrollToRow(rowKey: string, align: 'auto' | 'top' | 'center' | 'bottom' = 'auto'): boolean {
    return scrollTableToRow(this.rt, this.hooks, rowKey, align);
  }
  scrollToColumn(columnKey: string): boolean {
    return scrollTableToColumn(this.rt, this.hooks, columnKey);
  }
  expandAllGroups(options?: { maxDepth?: number }): void { expandAllTableGroups(this.rt, this.hooks, options); }
  collapseAllGroups(): void { collapseAllTableGroups(this.rt, this.hooks); }
  setGroupExpanded(groupKey: string, expanded: boolean): void { setTableGroupExpanded(this.rt, this.hooks, groupKey, expanded); }

  setSelectedRowKeys(keys: string[]): void { setTableSelectedRowKeys(this.rt, this.hooks, keys); }
  getSelectedRowKeys(): string[] { return getTableSelectedRowKeys(this.rt); }
  selectAllMatching(): void { selectAllTableMatching(this.rt, this.hooks); }
  clearSelection(): void { clearTableSelection(this.rt, this.hooks); }
  isRowSelected(rowKey: string): boolean { return isTableRowSelected(this.rt, rowKey); }
  getSelectedCount(): number { return getTableSelectedCount(this.rt); }
  getSelectionDescriptor(): TableSelectionDescriptor { return getTableSelectionDescriptor(this.rt, this.hooks); }
  setFocusedRowKey(key: string | null): void {
    this.rt.focusedRowKey = key;
    this.hooks.syncFocusedIndexFromKey();
    if (this.rt.focusedDisplayIndex >= 0) this.hooks.ensureRowVisible(this.rt.focusedDisplayIndex);
    this.hooks.renderVisibleRows();
    this.hooks.emitStateChange();
  }
  subscribeState(listener: (state: TableState) => void): () => void {
    this.rt.stateListeners.add(listener);
    return () => this.rt.stateListeners.delete(listener);
  }
  getFocusedRowKey(): string | null { return this.rt.focusedRowKey; }
  toggleRowDetail(rowKey: string): boolean { return toggleTableRowDetail(this.rt, this.hooks, rowKey); }

  private getExportContext() {
    return getTableExportContext(this.rt, this.hooks, () => this.getConditionalFormats());
  }
  exportCsv(options?: TableCsvExportOptions): string { return exportTableCsv(this.getExportContext(), options); }
  exportXlsx(options?: TableXlsxExportOptions): Uint8Array { return exportTableXlsx(this.getExportContext(), options); }
  downloadXlsx(filename = 'pallattu-table.xlsx', options?: TableXlsxExportOptions): Uint8Array {
    return downloadTableXlsx(this.getExportContext(), filename, options);
  }
  buildPrintHtml(title = this.rt.messages.exportTitle, scope: 'filtered' | 'selected' | 'all' = 'filtered'): string {
    return buildTablePrintHtmlForScope(this.getExportContext(), title, scope);
  }

  resize(): void { this.hooks.renderVisibleRows(); }

  destroy(): void {
    closeTableContextMenu(this.rt);
    closeTablePopups(this.rt);
    if (this.rt.flashTimer !== null) {
      clearTimeout(this.rt.flashTimer);
      this.rt.flashTimer = null;
    }
    this.rt.asyncBatcher.destroy();
    this.rt.stateListeners.clear();
    this.rt.destroyed = true;
    this.rt.dataEpoch += 1;
    this.rt.cellCommitTracks.clear();
    this.rt.remoteModel?.destroy();
    this.rt.remoteModel = null;
    this.rt.fillDragCleanup?.();
    this.rt.fillDragCleanup = null;
    runTableCellCleanups(this.rt);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.rt.dragControllerCleanup?.();
    this.rt.dragControllerCleanup = null;
    this.rt.dom.scrollerEl.removeEventListener('scroll', this.handleScroll);
    this.rt.dom.scrollerEl.removeEventListener('keydown', this.handleKeyDown);
    this.rt.dom.scrollerEl.removeEventListener('paste', this.handlePaste);
    this.rt.dom.rootEl.remove();
  }

  getRows(): TableRow[] { return this.rt.options.rows; }
  get canUndoEdit(): boolean { return this.rt.editHistory.canUndo; }
  get canRedoEdit(): boolean { return this.rt.editHistory.canRedo; }
  getDraftChanges(): TableDraftCellChange[] { return getTableDraftChanges(this.rt); }
  hasDraftChanges(): boolean { return this.rt.draftChanges.size > 0; }
  discardDrafts(): void { discardTableDrafts(this.rt, this.hooks); }
  async saveDrafts() { return saveTableDrafts(this.rt, this.hooks); }
  startCellEdit(rowKey: string, columnKey: string, initialChar?: string): boolean {
    return startTableCellEdit(this.rt, this.hooks, rowKey, columnKey, initialChar);
  }
  cancelCellEdit(): void { cancelTableCellEdit(this.rt, this.hooks); }
  getEditingRowKey(): string | null { return this.rt.rowEditSession?.rowKey ?? null; }
  startRowEdit(rowKey: string, columnKey?: string): boolean {
    return startTableRowEdit(this.rt, this.hooks, rowKey, columnKey);
  }
  cancelRowEdit(): void { cancelTableRowEdit(this.rt, this.hooks); }
  async commitRowEdit(): Promise<boolean> { return commitTableRowEdit(this.rt, this.hooks); }
  async addRow(row?: TableRow): Promise<TableRow | null> { return addTableRow(this.rt, this.hooks, row); }
  async deleteRows(rowKeys?: string[]): Promise<number> { return deleteTableRows(this.rt, this.hooks, rowKeys); }
  async commitCellChanges(changes: TableCellChange[], recordHistory = true): Promise<boolean> {
    return commitTableCellChanges(this.rt, this.hooks, changes, recordHistory);
  }
  async retryLastFailedEdit(): Promise<boolean> { return retryLastFailedTableEdit(this.rt, this.hooks); }
  async undoEdit(): Promise<boolean> { return undoTableEdit(this.rt, this.hooks); }
  async redoEdit(): Promise<boolean> { return redoTableEdit(this.rt, this.hooks); }

  setCellRange(anchor: TableCellCoords, focus: TableCellCoords): void { setTableCellRange(this.rt, this.hooks, anchor, focus); }
  addCellRange(anchor: TableCellCoords, focus: TableCellCoords): void { addTableCellRange(this.rt, this.hooks, anchor, focus); }
  setCellRanges(ranges: TableCellRange[]): void { setTableCellRanges(this.rt, this.hooks, ranges); }
  getCellRanges(): TableCellRange[] { return this.rt.cellRanges.map((r) => ({ start: { ...r.start }, end: { ...r.end } })); }
  getSelectedCellRange(): TableCellCoords[] { return getTableSelectedCellRange(this.rt); }
  getSelectionSummary(): TableSelectionSummary { return getTableSelectionSummary(this.rt, this.hooks); }
  getSelectedRangeData(override?: { rowKeys?: string[]; columnKeys?: string[] }): TableRangeData {
    return getTableSelectedRangeData(this.rt, this.hooks, override);
  }
  copySelectionToTsv(includeHeaders = false): string { return copyTableSelectionToTsv(this.rt, this.hooks, includeHeaders); }
  async clearSelectedCells(): Promise<boolean> { return clearTableSelectedCells(this.rt, this.hooks); }
  async pasteTsv(text: string): Promise<{ applied: number; rejected: string[] }> { return pasteTableTsv(this.rt, this.hooks, text); }
  async fillDown(): Promise<boolean> { return fillTableDown(this.rt, this.hooks); }
  async fillRight(): Promise<boolean> { return fillTableRight(this.rt, this.hooks); }
  async smartFill(direction: 'down' | 'right' = 'down'): Promise<boolean> {
    return smartFillTableSelection(this.rt, this.hooks, direction);
  }
  async smartFillDown(): Promise<boolean> { return smartFillTableSelection(this.rt, this.hooks, 'down'); }
  async smartFillRight(): Promise<boolean> { return smartFillTableSelection(this.rt, this.hooks, 'right'); }
  getSelectedRows(): TableRow[] { return getTableSelectedRows(this.rt); }

  getSearchQuery(): string { return this.rt.searchInputEl?.value ?? this.rt.searchQuery; }
  /** Sets the find-in-results query (case-insensitive, matches formatted cell text) and jumps to the first match. */
  setFindQuery(query: string): number { return setTableFindQuery(this.rt, this.hooks, query); }
  findNext(): boolean { return stepTableFind(this.rt, this.hooks, 1); }
  findPrevious(): boolean { return stepTableFind(this.rt, this.hooks, -1); }
  getFindState(): { query: string; matchCount: number; activeIndex: number } {
    if (this.rt.findQuery && this.rt.findDirty) recomputeTableFindMatches(this.rt, this.hooks, false);
    return { query: this.rt.findQuery, matchCount: this.rt.findMatches.length, activeIndex: this.rt.findIndex };
  }

  private handleScroll = (): void => { handleTableScrollEvent(this.rt, this.hooks); };
  private handlePaste = (event: ClipboardEvent): void => { handleTablePaste(event, getTableKeyboardContext(this.rt, this.hooks)); };
  private handleKeyDown = (event: KeyboardEvent): void => { handleTableKeyDown(event, getTableKeyboardContext(this.rt, this.hooks)); };
}
