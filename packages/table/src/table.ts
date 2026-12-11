import { AsyncTransactionBatcher, diffUpdatedRows } from './async-transactions.js';
import {
  buildFillDownChanges,
  buildFillRightChanges,
  buildPasteChanges,
  buildSelectionTsv,
  computeTableSelectionSummary,
  extractSelectedRangeData,
  resolveSelectedCellRange,
} from './cell-range.js';
import { buildCalculatedColumns } from './calc-columns.js';
import { openCalculatedColumnEditor } from './calc-column-editor.js';
import { fitViewportWidths, measureColumnWidths } from './column-sizing.js';
import {
  prepareConditionalFormatContext,
  type ConditionalFormatContext,
} from './conditional-format.js';
import { withTableLocale } from './format.js';
import { resolveTableMessages, type ResolvedTableMessages } from './messages.js';
import {
  PIVOT_KEY_FIELD,
  computeTablePivot,
  type TablePivotResult,
} from './pivot-engine.js';
import { normalizePivotConfig, renderPivotPanel } from './pivot-panel.js';
import {
  EditHistoryStack,
  applyChangesToRows,
  isColumnEditable,
} from './edit-engine.js';
import {
  collectClearedCellChanges,
  type CellCommitTrack,
} from './table-editing-helpers.js';
import {
  buildTableStateSnapshot,
  computeDirectionalRowMove,
  computeTargetRowMove,
  mergeColumnOrderKeys,
  orderLocalRowsByKeys,
  pruneRemovedColumnsFromState,
} from './table-state-helpers.js';
import {
  RemoteRowModel,
  applyRowTransaction,
  computeColumnWindow,
  type ColumnWindow,
  type RemoteQueryParams,
} from './remote-row-model.js';
import {
  buildRemoteDisplayRows,
  buildRemoteQueryParams,
  renderRemoteErrorBanner,
  type RemoteExpandedGroupSpan,
} from './remote-view.js';
import {
  buildRowEditChanges,
  createRowEditSession,
  validateRowEditSession,
  type RowEditSession,
} from './row-editing.js';
import { buildRowHeightLayout, type RowHeightLayout } from './row-heights.js';
import {
  buildDisplayRows,
  clampColumnWidth,
  getTableRowKey,
  processTableRows,
  resolveTableColumns,
  type DisplayRow,
} from './row-model.js';
import {
  renderTableControls,
  renderTablePagination,
} from './table-controls.js';
import { createTableDomScaffold } from './table-dom-scaffold.js';
import {
  buildTablePrintHtmlForScope,
  downloadTableCsv,
  downloadTableXlsx,
  exportTableCsv,
  exportTableXlsx,
  type TableExportContext,
} from './table-export-helpers.js';
import {
  computeTableFindMatches,
  syncTableFindStatusText,
  type TableFindMatch,
} from './table-find.js';
import {
  executeTableCellCommitBatch,
  executeTableRowAdd,
  executeTableRowDelete,
} from './table-edit-commits.js';
import {
  openTableCellContextMenu,
  openTableFilterPopoverForColumn,
  openTableHeaderMenuForColumn,
  renderTableTotalsAndPinnedBottom,
  syncTableWorkspacePanels,
} from './table-panel-popups.js';
import {
  computeColumnScrollLeft,
  findAdjacentEditableTableCell,
  renderTableBodySection,
  renderTableHeaderSection,
} from './table-viewport-wiring.js';
import { commitDraftChanges, stageDraftCellChange } from './table-drafts.js';
import { handleTableKeyDown, handleTablePaste, type TableKeyboardContext } from './table-keyboard.js';
import {
  renderTableDraftBar,
  renderTableEditBanner,
  renderTablePinnedRecords,
} from './table-overlays.js';
import type {
  TableAsyncTransactionResult,
  TableCalculatedColumn,
  TableCellChange,
  TableCellCoords,
  TableCellRange,
  TableColumn,
  TableColumnFilter,
  TableConditionalFormatRule,
  TableFilterExpression,
  TableCsvExportOptions,
  TableDraftCellChange,
  TableOptions,
  TablePaginationInfo,
  TablePinPosition,
  TablePivotConfig,
  TableRangeData,
  TableRow,
  TableRowTransaction,
  TableSelectionDescriptor,
  TableSelectionMode,
  TableSelectionSummary,
  TableSideBarPanelId,
  TableSort,
  TableState,
  TableXlsxExportOptions,
} from './types.js';

export class PallattuTable {
  private container: HTMLElement;
  private options: TableOptions;
  private messages: ResolvedTableMessages;
  private columns: TableColumn[] = [];
  private baseColumns: TableColumn[] = [];
  private calculatedColumns: TableCalculatedColumn[] = [];
  private calculatedColumnErrors = new Map<string, string>();
  private conditionalFormats: TableConditionalFormatRule[] = [];
  private conditionalFormatCtx: ConditionalFormatContext | null = null;
  private columnOrder: string[] = [];
  private columnWidths = new Map<string, number>();
  private columnMaxValues = new Map<string, number>();
  private hiddenColumns = new Set<string>();
  private pinnedRowKeys = new Set<string>();
  private rowOrder: string[] = [];
  private pinnedRecordsEl: HTMLElement;
  private rowActionStatus: HTMLElement;
  private rowActionButtons: HTMLButtonElement[] = [];
  private pinnedRecordsSignature = '';
  private pinnedColumns = new Map<string, 'left' | 'right'>();
  private columnFilterValues = new Map<string, TableColumnFilter>();
  private selectedRowKeys = new Set<string>();
  private selectionMode: TableSelectionMode = 'explicit';
  private excludedRowKeys = new Set<string>();
  private focusedRowKey: string | null = null;
  private focusedDisplayIndex = -1;
  private activeCell: TableCellCoords | null = null;
  private rangeAnchor: TableCellCoords | null = null;
  private cellRanges: TableCellRange[] = [];
  private editingCell: TableCellCoords | null = null;
  private editingInitialChar: string | undefined;
  private rowEditSession: RowEditSession | null = null;
  private editHistory = new EditHistoryStack();
  private draftChanges = new Map<string, TableDraftCellChange>();
  private lastDraftStatusText: string | null = null;
  private savingDrafts = false;
  private lastFailedBatch: TableCellChange[] | null = null;
  private lastEditError: string | null = null;
  private activeCellCleanups: Array<() => void> = [];
  private sorts: TableSort[] = [];
  private searchQuery = '';
  private filterExpression: TableFilterExpression | null = null;
  private groupBy: string | string[] | undefined;
  private processedRows: TableRow[] = [];
  private displayRows: DisplayRow[] = [];
  private collapsedGroups = new Set<string>();
  private expandedGroups = new Set<string>();
  private expandedDetailKeys = new Set<string>();
  private totalsEl: HTMLElement;
  private pinnedBottomEl: HTMLElement;
  private contextMenuClose: (() => void) | null = null;
  private filterPopoverClose: (() => void) | null = null;
  private headerMenuClose: (() => void) | null = null;

  private rootEl: HTMLElement;
  private controlsEl: HTMLElement;
  private groupPanelEl: HTMLElement;
  private filterChipsEl: HTMLElement;
  private pivotPanelEl: HTMLElement;
  private rowEditBarEl: HTMLElement;
  private bodyWrapEl: HTMLElement;
  private sideBarEl: HTMLElement;
  private statusBarEl: HTMLElement;
  private sideBarActivePanel: TableSideBarPanelId | null = null;
  private deleteSelectedBtn: HTMLButtonElement | null = null;
  private flashedCells = new Map<string, 'up' | 'down' | 'neutral'>();
  private flashTimer: ReturnType<typeof setTimeout> | null = null;
  private asyncBatcher: AsyncTransactionBatcher;
  private pivotConfig: TablePivotConfig | null = null;
  private pivotPanelOpen = false;
  private pivotResult: TablePivotResult | null = null;
  private filteredSourceRows: TableRow[] = [];
  private pivotLiveStatus = '';
  private searchInputEl: HTMLInputElement | null = null;
  private findQuery = '';
  private findMatches: TableFindMatch[] = [];
  private findIndex = -1;
  private findDirty = false;
  private findStatusEl: HTMLElement | null = null;
  private countEl: HTMLElement;
  private summaryEl: HTMLElement;
  private editBannerEl: HTMLElement;
  private draftBarEl: HTMLElement;
  private scrollerEl: HTMLElement;
  private headerWrapEl: HTMLElement;
  private groupHeaderEl: HTMLElement;
  private headerEl: HTMLElement;
  private filterRowEl: HTMLElement;
  private spacerEl: HTMLElement;
  private viewportEl: HTMLElement;
  private paginationEl: HTMLElement;
  private remoteBannerEl: HTMLElement;
  private resizeObserver: ResizeObserver | null = null;
  private lastObservedWidth = -1;
  private lastObservedHeight = -1;
  private destroyed = false;
  private dataEpoch = 0;
  private commitSeq = 0;
  private currentPage = 0;
  private pageSize = 50;
  private lastScrollLeft = 0;
  private remoteModel: RemoteRowModel | null = null;
  private expandedRemoteGroups = new Set<string>();
  private remoteExpandedGroupSpans: RemoteExpandedGroupSpan[] = [];
  private rowLayout: RowHeightLayout | null = null;
  private appliedThemeProps: string[] = [];
  private cellCommitTracks = new Map<string, CellCommitTrack>();
  private stateListeners = new Set<(state: TableState) => void>();

  constructor(container: HTMLElement, options: TableOptions) {
    this.container = container;
    this.options = options;
    this.messages = resolveTableMessages(options.messages);
    this.groupBy = options.groupBy;
    this.calculatedColumns = structuredClone(options.calculatedColumns ?? []);
    this.conditionalFormats = structuredClone(options.conditionalFormats ?? []);
    if (options.pivot) {
      this.pivotConfig = normalizePivotConfig(options.pivot);
    }
    if (typeof options.sideBar === 'object' && options.sideBar?.defaultPanel) {
      this.sideBarActivePanel = options.sideBar.defaultPanel;
    }
    this.asyncBatcher = new AsyncTransactionBatcher(
      () => this.options.asyncTransactionWaitMs ?? 50,
      (merged) => this.commitAsyncTransactionBatch(merged)
    );
    this.resolveColumns();
    this.columnOrder = this.columns.map((c) => c.key);
    for (const col of this.columns) {
      if (col.hidden) this.hiddenColumns.add(col.key);
      if (col.pinned === 'left' || col.pinned === 'right') {
        this.pinnedColumns.set(col.key, col.pinned);
      }
    }

    if (options.initialState) {
      this.applyStatePatch(options.initialState, false);
    }
    if (options.state) {
      this.applyStatePatch(options.state, false);
    }

    const scaffold = createTableDomScaffold(this.messages);
    this.rootEl = scaffold.rootEl;
    this.controlsEl = scaffold.controlsEl;
    this.groupPanelEl = scaffold.groupPanelEl;
    this.filterChipsEl = scaffold.filterChipsEl;
    this.pivotPanelEl = scaffold.pivotPanelEl;
    this.rowEditBarEl = scaffold.rowEditBarEl;
    this.countEl = scaffold.countEl;
    this.summaryEl = scaffold.summaryEl;
    this.editBannerEl = scaffold.editBannerEl;
    this.draftBarEl = scaffold.draftBarEl;
    this.scrollerEl = scaffold.scrollerEl;
    this.headerWrapEl = scaffold.headerWrapEl;
    this.groupHeaderEl = scaffold.groupHeaderEl;
    this.headerEl = scaffold.headerEl;
    this.filterRowEl = scaffold.filterRowEl;
    this.spacerEl = scaffold.spacerEl;
    this.viewportEl = scaffold.viewportEl;
    this.pinnedBottomEl = scaffold.pinnedBottomEl;
    this.totalsEl = scaffold.totalsEl;
    this.bodyWrapEl = scaffold.bodyWrapEl;
    this.sideBarEl = scaffold.sideBarEl;
    this.statusBarEl = scaffold.statusBarEl;
    this.remoteBannerEl = scaffold.remoteBannerEl;
    this.paginationEl = scaffold.paginationEl;
    this.pinnedRecordsEl = scaffold.pinnedRecordsEl;
    this.rowActionStatus = scaffold.rowActionStatus;
    this.applyThemeAndDensity();

    if (typeof options.pagination === 'object' && options.pagination !== null) {
      if (typeof options.pagination.pageSize === 'number' && options.pagination.pageSize > 0) {
        this.pageSize = Math.floor(options.pagination.pageSize);
      }
      if (typeof options.pagination.currentPage === 'number' && options.pagination.currentPage >= 0) {
        this.currentPage = Math.floor(options.pagination.currentPage);
      }
    }

    if (options.remoteRowSource) {
      this.remoteModel = new RemoteRowModel(options.remoteRowSource, () => {
        if (this.destroyed) return;
        this.syncRemoteView();
      });
    }

    this.container.appendChild(this.rootEl);

    this.scrollerEl.addEventListener('scroll', this.handleScroll, { passive: true });
    this.scrollerEl.addEventListener('keydown', this.handleKeyDown);
    this.scrollerEl.addEventListener('paste', this.handlePaste);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        const w = this.scrollerEl.clientWidth;
        const h = this.scrollerEl.clientHeight;
        if (w === this.lastObservedWidth && h === this.lastObservedHeight) return;
        const widthChanged = w !== this.lastObservedWidth;
        this.lastObservedWidth = w;
        this.lastObservedHeight = h;
        if (widthChanged) this.renderHeader();
        this.renderVisibleRows();
      });
      this.resizeObserver.observe(this.scrollerEl);
    }

    this.buildControls();
    if (this.remoteModel) {
      this.remoteModel.invalidateAndReset(this.getRemoteQueryParams());
      this.syncRemoteView();
    } else {
      this.recomputeRows();
      this.renderHeader();
      this.renderVisibleRows();
    }
    this.syncPanels();
  }

  update(nextOptions: TableOptions): void {
    const rowsChanged = nextOptions.rows !== this.options.rows;
    if (nextOptions.groupBy !== this.options.groupBy) this.groupBy = nextOptions.groupBy;
    if (nextOptions.calculatedColumns !== this.options.calculatedColumns) {
      this.calculatedColumns = structuredClone(nextOptions.calculatedColumns ?? []);
    }
    if (nextOptions.conditionalFormats !== this.options.conditionalFormats) {
      this.conditionalFormats = structuredClone(nextOptions.conditionalFormats ?? []);
    }
    if (nextOptions.pivot !== this.options.pivot) {
      this.pivotConfig = nextOptions.pivot ? normalizePivotConfig(nextOptions.pivot) : null;
    }
    if (typeof nextOptions.sideBar === 'object' && nextOptions.sideBar?.defaultPanel !== undefined && !this.sideBarActivePanel) {
      this.sideBarActivePanel = nextOptions.sideBar.defaultPanel ?? null;
    }
    this.options = nextOptions;
    this.messages = resolveTableMessages(nextOptions.messages);
    this.scrollerEl.setAttribute('aria-label', this.messages.gridLabel);
    this.pinnedRecordsEl.setAttribute('aria-label', this.messages.pinnedRecords);
    if (rowsChanged) {
      this.dataEpoch += 1;
      this.cellCommitTracks.clear();
      this.editingCell = null;
      this.rowEditSession = null;
    }
    this.resolveColumns();
    this.syncColumnOrderWithColumns();
    if (nextOptions.columns && !nextOptions.state?.hiddenColumns) {
      for (const col of this.columns) {
        if (col.hidden === true) this.hiddenColumns.add(col.key);
        else if (col.hidden === false) this.hiddenColumns.delete(col.key);
      }
    }
    if (nextOptions.state) {
      this.applyStatePatch(nextOptions.state, false);
    }
    this.applyThemeAndDensity();
    this.buildControls();
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.renderTotalsRow();
    this.syncPanels();
  }

  setRows(rows: TableRow[]): void {
    this.dataEpoch += 1;
    this.cellCommitTracks.clear();
    this.draftChanges.clear();
    this.lastDraftStatusText = null;
    this.editingCell = null;
    this.rowEditSession = null;
    this.options = { ...this.options, rows };
    this.resolveColumns();
    this.syncColumnOrderWithColumns();
    this.recomputeRows();
    this.renderDraftBar();
    this.renderHeader();
    this.renderVisibleRows();
    this.renderTotalsRow();
    this.syncPanels();
  }

  applyTransaction(tx: TableRowTransaction): {
    added: number;
    updated: number;
    removed: number;
  } {
    const result = applyRowTransaction(this.options.rows, this.options, tx);
    this.dataEpoch += 1;
    this.cellCommitTracks.clear();
    this.editingCell = null;
    this.rowEditSession = null;
    this.options = { ...this.options, rows: result.rows };
    this.resolveColumns();
    this.syncColumnOrderWithColumns();
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.syncPanels();
    return { added: result.added, updated: result.updated, removed: result.removed };
  }

  applyTransactionAsync(tx: TableRowTransaction): Promise<TableAsyncTransactionResult> {
    return this.asyncBatcher.enqueue(tx);
  }

  flushAsyncTransactions(): TableAsyncTransactionResult | null {
    return this.asyncBatcher.flush();
  }

  private commitAsyncTransactionBatch(merged: TableRowTransaction): TableAsyncTransactionResult {
    const prevRows = this.options.rows;
    const result = applyRowTransaction(prevRows, this.options, merged);
    const changedCells = diffUpdatedRows(
      prevRows,
      merged.update ?? [],
      (row, idx) => getTableRowKey(this.options, row, idx),
      this.columns,
      this.options
    );
    this.dataEpoch += 1;
    this.cellCommitTracks.clear();
    this.editingCell = null;
    this.rowEditSession = null;
    this.options = { ...this.options, rows: result.rows };
    this.resolveColumns();
    this.syncColumnOrderWithColumns();
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.syncPanels();
    if (changedCells.length > 0) {
      this.flashCells(changedCells);
    }
    return {
      add: merged.add ?? [],
      update: merged.update ?? [],
      remove: merged.remove ?? [],
      changedCells,
    };
  }

  flashCells(
    cells: Array<{ rowKey: string; columnKey: string; direction?: 'up' | 'down' | 'neutral' }>,
    durationMs = 900
  ): void {
    if (this.flashTimer !== null) {
      clearTimeout(this.flashTimer);
      this.flashTimer = null;
    }
    this.flashedCells.clear();
    for (const c of cells) {
      this.flashedCells.set(`${c.rowKey}::${c.columnKey}`, c.direction ?? 'neutral');
    }
    this.renderVisibleRows(false);
    if (this.flashedCells.size > 0 && durationMs > 0) {
      this.flashTimer = setTimeout(() => {
        this.flashTimer = null;
        if (this.destroyed) return;
        this.flashedCells.clear();
        this.renderVisibleRows(false);
      }, durationMs);
    }
  }

  setPage(page: number): void {
    const info = this.getPaginationInfo();
    const clamped = Math.max(0, Math.min(Math.max(0, info.totalPages - 1), Math.floor(page)));
    if (clamped === this.currentPage) return;
    this.currentPage = clamped;
    this.scrollerEl.scrollTop = 0;
    this.rebuildDisplayRows();
    this.renderPagination();
    this.renderVisibleRows();
  }

  setPageSize(pageSize: number): void {
    const next = Math.max(1, Math.floor(pageSize));
    if (next === this.pageSize) return;
    this.pageSize = next;
    this.currentPage = 0;
    this.scrollerEl.scrollTop = 0;
    this.rebuildDisplayRows();
    this.renderPagination();
    this.renderVisibleRows();
  }

  getPaginationInfo(): TablePaginationInfo {
    const enabled = Boolean(this.options.pagination) && !this.remoteModel;
    const totalRows = this.processedRows.length;
    const totalPages = enabled ? Math.max(1, Math.ceil(totalRows / this.pageSize)) : 1;
    const page = enabled ? Math.max(0, Math.min(totalPages - 1, this.currentPage)) : 0;
    return {
      enabled,
      page,
      pageSize: this.pageSize,
      totalRows,
      totalPages,
    };
  }

  refreshRemote(): void {
    if (!this.remoteModel) return;
    this.scrollerEl.scrollTop = 0;
    this.remoteModel.invalidateAndReset(this.getRemoteQueryParams());
    this.syncRemoteView();
  }

  retryRemote(): void {
    if (!this.remoteModel) return;
    this.remoteModel.retryFailed(this.getRemoteQueryParams());
    this.syncRemoteView();
  }

  getRemoteStats(): {
    totalRows: number;
    cachedBlocks: number;
    loading: boolean;
    error: string | null;
  } | null {
    if (!this.remoteModel) return null;
    return {
      totalRows: this.remoteModel.getTotalRows(),
      cachedBlocks: this.remoteModel.getCachedBlockCount(),
      loading: this.remoteModel.isLoading(),
      error: this.remoteModel.getLastError(),
    };
  }

  getState(): TableState {
    return buildTableStateSnapshot({
      sorts: this.sorts,
      searchQuery: this.searchQuery,
      columnFilterValues: this.columnFilterValues,
      filterExpression: this.filterExpression,
      columnOrder: this.columnOrder,
      columnWidths: this.columnWidths,
      hiddenColumns: this.hiddenColumns,
      pinnedColumns: this.pinnedColumns,
      pinnedRowKeys: this.pinnedRowKeys,
      rowOrder: this.rowOrder,
      selectedRowKeys: this.selectedRowKeys,
      calculatedColumns: this.calculatedColumns,
      options: this.options,
      selectionMode: this.selectionMode,
      excludedRowKeys: this.excludedRowKeys,
      focusedRowKey: this.focusedRowKey,
      collapsedGroups: this.collapsedGroups,
      groupBy: this.groupBy,
      pivotConfig: this.pivotConfig,
      conditionalFormats: this.conditionalFormats,
    });
  }

  getPivotConfig(): TablePivotConfig | null {
    return this.pivotConfig ? normalizePivotConfig(this.pivotConfig) : null;
  }

  isPivotActive(): boolean {
    return Boolean(!this.remoteModel && this.pivotConfig?.enabled);
  }

  setPivotConfig(config: TablePivotConfig | null): void {
    const next = config ? normalizePivotConfig(config) : null;
    this.pivotConfig = next;
    if (!next?.enabled) {
      this.pivotResult = null;
    }
    this.currentPage = 0;
    this.scrollerEl.scrollTop = 0;
    this.buildControls();
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.renderTotalsRow();
    this.options.onPivotChange?.(next ? normalizePivotConfig(next) : null);
    this.emitStateChange();
  }

  setState(patch: Partial<TableState>): void {
    this.applyStatePatch(patch, true);
    this.buildControls();
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.renderTotalsRow();
  }

  getCalculatedColumns(): TableCalculatedColumn[] {
    return structuredClone(this.calculatedColumns);
  }

  getConditionalFormats(): TableConditionalFormatRule[] {
    return structuredClone(this.conditionalFormats);
  }

  setConditionalFormats(rules: TableConditionalFormatRule[]): void {
    this.conditionalFormats = structuredClone(rules);
    this.conditionalFormatCtx = this.conditionalFormats.length
      ? prepareConditionalFormatContext(this.processedRows, this.columns, this.conditionalFormats)
      : null;
    this.renderVisibleRows();
    this.emitStateChange();
  }

  getMessages(): Readonly<ResolvedTableMessages> {
    return { ...this.messages };
  }

  getCalculatedColumnErrors(): ReadonlyMap<string, string> {
    return new Map(this.calculatedColumnErrors);
  }

  /** Replace formulas atomically. An entry in the returned map indicates a rejected change. */
  setCalculatedColumns(definitions: TableCalculatedColumn[]): ReadonlyMap<string, string> {
    if (this.options.remoteRowSource && definitions.length) {
      return new Map([['', this.messages.calculationsRequireLocalRows]]);
    }
    const { errors } = buildCalculatedColumns(definitions, this.baseColumns, this.messages);
    if (errors.size === 0) this.setState({ calculatedColumns: definitions });
    return errors;
  }

  setSorts(sorts: TableSort[]): void {
    this.sorts = sorts.map((s) => ({ ...s }));
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.options.onSortChange?.(this.sorts.map((s) => ({ ...s })));
    this.emitStateChange();
  }

  setSearchQuery(query: string): void {
    this.searchQuery = query.trim().toLowerCase();
    if (this.searchInputEl && this.searchInputEl.value !== query) {
      this.searchInputEl.value = query;
    }
    this.resetAllMatchingSelectionOnFilterChange();
    this.scrollerEl.scrollTop = 0;
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.emitFilterChange();
  }

  setFilterExpression(expression: TableFilterExpression | null): void {
    this.filterExpression = structuredClone(expression);
    this.resetAllMatchingSelectionOnFilterChange();
    this.currentPage = 0;
    this.scrollerEl.scrollTop = 0;
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.emitFilterChange();
  }

  setGroupBy(groupBy: string | string[] | undefined): void {
    const normalized = Array.isArray(groupBy) ? groupBy.filter(Boolean) : groupBy;
    this.groupBy = Array.isArray(normalized) && normalized.length === 0 ? undefined : normalized;
    this.collapsedGroups.clear();
    this.expandedGroups.clear();
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.syncPanels();
    this.emitStateChange();
  }

  setSideBarPanel(panel: TableSideBarPanelId | null): void {
    this.sideBarActivePanel = panel;
    this.syncPanels();
  }

  clearAllFilters(): void {
    this.columnFilterValues.clear();
    this.filterExpression = null;
    this.searchQuery = '';
    if (this.searchInputEl) this.searchInputEl.value = '';
    this.resetAllMatchingSelectionOnFilterChange();
    this.currentPage = 0;
    this.scrollerEl.scrollTop = 0;
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.syncPanels();
    this.emitFilterChange();
  }

  setColumnFilter(key: string, filter: TableColumnFilter | null): void {
    if (filter === null || (typeof filter === 'string' && filter.trim() === '')) {
      this.columnFilterValues.delete(key);
    } else {
      this.columnFilterValues.set(key, filter);
    }
    this.resetAllMatchingSelectionOnFilterChange();
    this.scrollerEl.scrollTop = 0;
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.syncPanels();
    this.emitFilterChange();
  }

  setColumnOrder(order: string[]): void {
    this.columnOrder = mergeColumnOrderKeys(this.columns, order);
    this.buildControls();
    this.renderHeader();
    this.renderVisibleRows();
    this.options.onColumnOrderChange?.([...this.columnOrder]);
    this.emitStateChange();
  }

  moveColumn(key: string, toIndex: number): void {
    const currentIdx = this.columnOrder.indexOf(key);
    if (currentIdx === -1) return;
    const clamped = Math.max(0, Math.min(this.columnOrder.length - 1, toIndex));
    if (clamped === currentIdx) return;
    const next = [...this.columnOrder];
    next.splice(currentIdx, 1);
    next.splice(clamped, 0, key);
    this.setColumnOrder(next);
  }

  setColumnWidth(key: string, width: number): void {
    const col = this.columns.find((c) => c.key === key);
    if (!col) return;
    const clamped = clampColumnWidth(col, width);
    this.applyColumnWidths(new Map([[key, clamped]]));
  }

  fitColumnsToContent(): void {
    this.applyColumnWidths(measureColumnWidths(this.getVisibleColumns(), this.processedRows, getComputedStyle(this.rootEl)));
  }

  fitColumnToContent(key: string): void {
    const col = this.columns.find((c) => c.key === key);
    if (!col) return;
    this.applyColumnWidths(measureColumnWidths([col], this.processedRows, getComputedStyle(this.rootEl)));
  }

  fitColumnsToViewport(): void {
    if (!this.scrollerEl.clientWidth) return;
    const visible = this.getVisibleColumns();
    const fixed = visible.filter(col => this.pinnedColumns.has(col.key));
    const available = fixed.reduce((width, col) => width - this.getColumnWidth(col),
      this.scrollerEl.clientWidth - this.selectColWidth);
    const activePins = this.getLayoutPins();
    this.applyColumnWidths(fitViewportWidths(visible.filter(col => !activePins.has(col.key)),
      col => this.getColumnWidth(col), available));
  }

  private applyColumnWidths(widths: Map<string, number>): void {
    if (!widths.size) return;
    for (const [key, width] of widths) this.columnWidths.set(key, width);
    this.spacerEl.style.minWidth = Math.max(this.getTotalWidth(), this.scrollerEl.clientWidth) + 'px';
    this.rebuildRowLayout();
    this.renderHeader();
    this.renderVisibleRows();
    this.renderTotalsRow();
    for (const [key, width] of widths) this.options.onColumnResize?.(key, width);
    this.emitStateChange();
  }

  setPinnedRowKeys(keys: string[]): void {
    this.pinnedRowKeys = new Set(keys);
    this.renderPinnedRecords();
    this.updateRowActionButtons();
    this.emitStateChange();
  }

  moveRow(rowKey: string, direction: 'up' | 'down'): boolean {
    if (!this.canMoveRows()) return false;
    const nextOrder = computeDirectionalRowMove(
      this.options.rows,
      this.getOrderedLocalRows(),
      this.processedRows,
      rowKey,
      direction,
      this.options
    );
    if (!nextOrder) return false;
    this.rowOrder = nextOrder;
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.emitStateChange();
    return true;
  }

  moveRowTo(sourceRowKey: string, targetRowKey: string): boolean {
    if (!this.canMoveRows() || sourceRowKey === targetRowKey) return false;
    const nextOrder = computeTargetRowMove(
      this.options.rows,
      this.getOrderedLocalRows(),
      sourceRowKey,
      targetRowKey,
      this.options
    );
    if (!nextOrder) return false;
    this.rowOrder = nextOrder;
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.emitStateChange();
    return true;
  }

  private canMoveRows(): boolean {
    return !this.remoteModel && !this.sorts.length && !this.groupBy?.length && !this.options.treeData;
  }

  private getOrderedLocalRows(): TableRow[] {
    return orderLocalRowsByKeys(this.options.rows, this.rowOrder, this.options);
  }

  private renderPinnedRecords(): void {
    this.pinnedRecordsSignature = renderTablePinnedRecords(this.pinnedRecordsEl, {
      columns: this.getVisibleColumns(),
      hasRemoteModel: Boolean(this.remoteModel),
      pinnedRowKeys: this.pinnedRowKeys,
      findDataRowByKey: (key) => this.findDataRowByKey(key),
      messages: this.messages,
      currentSignature: this.pinnedRecordsSignature,
    });
  }

  private moveFocusedRow(direction: 'up' | 'down'): void {
    const key = this.focusedRowKey;
    const moved = key !== null && this.moveRow(key, direction);
    if (moved && this.focusedDisplayIndex >= 0) this.ensureRowVisible(this.focusedDisplayIndex);
    this.rowActionStatus.textContent = moved
      ? direction === 'up' ? this.messages.rowMovedUp : this.messages.rowMovedDown
      : this.messages.rowCannotMove;
  }

  private updateRowActionButtons(): void {
    const [pin, up, down, clear] = this.rowActionButtons;
    if (!pin || !up || !down || !clear) return;
    const key = this.focusedRowKey;
    const pinned = key !== null && this.pinnedRowKeys.has(key);
    pin.textContent = pinned ? this.messages.unpinRow : this.messages.pinRow;
    pin.disabled = key === null || this.focusedDisplayIndex < 0;
    clear.disabled = !this.pinnedRowKeys.size;
    up.disabled = down.disabled = pin.disabled || !this.canMoveRows();
  }

  setColumnVisibility(key: string, visible: boolean): void {
    if (visible) {
      this.hiddenColumns.delete(key);
    } else if (this.getVisibleColumns().length > 1) {
      this.hiddenColumns.add(key);
    } else {
      return;
    }
    this.buildControls();
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    this.options.onColumnVisibilityChange?.([...this.hiddenColumns]);
    this.emitStateChange();
  }

  setColumnPin(key: string, pin: TablePinPosition): void {
    if (pin === 'left' || pin === 'right') {
      this.pinnedColumns.set(key, pin);
    } else {
      this.pinnedColumns.delete(key);
    }
    this.buildControls();
    this.renderHeader();
    this.renderVisibleRows();
    const record: Record<string, 'left' | 'right'> = {};
    for (const [k, v] of this.pinnedColumns.entries()) record[k] = v;
    this.options.onColumnPinChange?.(record);
    this.emitStateChange();
  }

  setSelectedRowKeys(keys: string[]): void {
    this.selectionMode = 'explicit';
    this.excludedRowKeys.clear();
    this.selectedRowKeys = new Set(keys);
    this.updateCountText();
    this.renderHeader();
    this.renderVisibleRows();
    this.syncPanels();
    this.emitSelectionChange();
    this.emitStateChange();
  }

  getSelectedRowKeys(): string[] {
    return [...this.selectedRowKeys];
  }

  selectAllMatching(): void {
    this.selectionMode = 'allMatching';
    this.selectedRowKeys.clear();
    this.excludedRowKeys.clear();
    this.updateCountText();
    this.renderHeader();
    this.renderVisibleRows();
    this.syncPanels();
    this.emitSelectionChange();
    this.emitStateChange();
  }

  clearSelection(): void {
    this.selectionMode = 'explicit';
    this.selectedRowKeys.clear();
    this.excludedRowKeys.clear();
    this.updateCountText();
    this.renderHeader();
    this.renderVisibleRows();
    this.syncPanels();
    this.emitSelectionChange();
    this.emitStateChange();
  }

  isRowSelected(rowKey: string): boolean {
    if (this.selectionMode === 'allMatching') {
      return !this.excludedRowKeys.has(rowKey);
    }
    return this.selectedRowKeys.has(rowKey);
  }

  getSelectedCount(): number {
    if (this.selectionMode === 'allMatching') {
      const totalMatching = this.getTotalMatchingRows();
      return Math.max(0, totalMatching - this.excludedRowKeys.size);
    }
    return this.selectedRowKeys.size;
  }

  getSelectionDescriptor(): TableSelectionDescriptor {
    const columnFilters: Record<string, TableColumnFilter> = {};
    for (const [k, v] of this.columnFilterValues.entries()) {
      columnFilters[k] = v;
    }
    const groupKeys = this.groupBy
      ? Array.isArray(this.groupBy)
        ? [...this.groupBy]
        : [this.groupBy]
      : undefined;
    const totalMatchingRows = this.getTotalMatchingRows();
    const selectedCount = this.getSelectedCount();
    return {
      mode: this.selectionMode,
      includedRowKeys: this.selectionMode === 'explicit' ? [...this.selectedRowKeys] : [],
      excludedRowKeys: this.selectionMode === 'allMatching' ? [...this.excludedRowKeys] : [],
      query: {
        sorts: this.sorts.map((s) => ({ ...s })),
        searchQuery: this.searchQuery,
        columnFilters,
        filterExpression: structuredClone(this.filterExpression),
        ...(groupKeys && groupKeys.length > 0 ? { groupKeys } : {}),
      },
      totalMatchingRows,
      selectedCount,
    };
  }

  setFocusedRowKey(key: string | null): void {
    this.focusedRowKey = key;
    this.syncFocusedIndexFromKey();
    if (this.focusedDisplayIndex >= 0) {
      this.ensureRowVisible(this.focusedDisplayIndex);
    }
    this.renderVisibleRows();
    this.emitStateChange();
  }

  subscribeState(listener: (state: TableState) => void): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  getFocusedRowKey(): string | null {
    return this.focusedRowKey;
  }

  toggleRowDetail(rowKey: string): boolean {
    if (this.expandedDetailKeys.has(rowKey)) {
      this.expandedDetailKeys.delete(rowKey);
    } else {
      this.expandedDetailKeys.add(rowKey);
    }
    this.rebuildDisplayRows();
    this.renderVisibleRows();
    return this.expandedDetailKeys.has(rowKey);
  }

  private getExportContext(): TableExportContext {
    return {
      getOptions: () => this.options,
      getMessages: () => this.messages,
      getVisibleColumns: () => this.getVisibleColumns(),
      getSelectedRows: () => this.getSelectedRows(),
      getProcessedRows: () => this.processedRows,
      isPivotActive: () => this.isPivotActive(),
      getConditionalFormats: () => this.getConditionalFormats(),
    };
  }

  exportCsv(options?: TableCsvExportOptions): string {
    return exportTableCsv(this.getExportContext(), options);
  }

  exportXlsx(options?: TableXlsxExportOptions): Uint8Array {
    return exportTableXlsx(this.getExportContext(), options);
  }

  downloadXlsx(filename = 'pallattu-table.xlsx', options?: TableXlsxExportOptions): Uint8Array {
    return downloadTableXlsx(this.getExportContext(), filename, options);
  }

  buildPrintHtml(title = this.messages.exportTitle, scope: 'filtered' | 'selected' | 'all' = 'filtered'): string {
    return buildTablePrintHtmlForScope(this.getExportContext(), title, scope);
  }

  resize(): void {
    this.renderVisibleRows();
  }

  destroy(): void {
    this.closeContextMenu();
    this.closePopups();
    if (this.flashTimer !== null) {
      clearTimeout(this.flashTimer);
      this.flashTimer = null;
    }
    this.asyncBatcher.destroy();
    this.stateListeners.clear();
    this.destroyed = true;
    this.dataEpoch += 1;
    this.cellCommitTracks.clear();
    this.remoteModel?.destroy();
    this.remoteModel = null;
    this.runCellCleanups();
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.scrollerEl.removeEventListener('scroll', this.handleScroll);
    this.scrollerEl.removeEventListener('keydown', this.handleKeyDown);
    this.scrollerEl.removeEventListener('paste', this.handlePaste);
    this.rootEl.remove();
  }

  getRows(): TableRow[] {
    return this.options.rows;
  }

  get canUndoEdit(): boolean {
    return this.editHistory.canUndo;
  }

  get canRedoEdit(): boolean {
    return this.editHistory.canRedo;
  }

  getDraftChanges(): TableDraftCellChange[] {
    return Array.from(this.draftChanges.values()).map((d) => ({ ...d }));
  }

  hasDraftChanges(): boolean {
    return this.draftChanges.size > 0;
  }

  discardDrafts(): void {
    this.draftChanges.clear();
    this.lastDraftStatusText = null;
    this.editingCell = null;
    this.renderDraftBar();
    this.renderVisibleRows();
    this.options.onDraftsChange?.([]);
  }

  private stageDraftChange(rowKey: string, columnKey: string, nextValue: unknown): void {
    const entry = this.findDataRowByKey(rowKey);
    const col = this.columns.find((c) => c.key === columnKey);
    if (!stageDraftCellChange(this.draftChanges, entry, col, rowKey, nextValue)) return;
    this.lastDraftStatusText = null;
    this.editingCell = null;
    this.renderDraftBar();
    this.renderVisibleRows();
    this.options.onDraftsChange?.(this.getDraftChanges());
  }

  async saveDrafts(): Promise<{
    savedRowKeys: string[];
    rejectedRows: Record<string, string>;
    validationErrors: number;
  }> {
    return commitDraftChanges({
      allDrafts: this.getDraftChanges(),
      draftChanges: this.draftChanges,
      editHistory: this.editHistory,
      messages: this.messages,
      getOptions: () => this.options,
      setOptions: (next) => {
        this.options = next;
      },
      getDataEpoch: () => this.dataEpoch,
      isDestroyed: () => this.destroyed,
      isSaving: () => this.savingDrafts,
      setSaving: (saving) => {
        this.savingDrafts = saving;
      },
      setStatusText: (text) => {
        this.lastDraftStatusText = text;
      },
      findDataRowByKey: (rk) => this.findDataRowByKey(rk),
      recomputeRows: () => this.recomputeRows(),
      renderDraftBar: () => this.renderDraftBar(),
      renderVisibleRows: () => this.renderVisibleRows(),
      getDraftChangesSnapshot: () => this.getDraftChanges(),
    });
  }

  private renderDraftBar(): void {
    renderTableDraftBar(
      this.draftBarEl,
      {
        drafts: this.getDraftChanges(),
        lastDraftStatusText: this.lastDraftStatusText,
        savingDrafts: this.savingDrafts,
      },
      this.messages,
      {
        onSaveDrafts: () => {
          void this.saveDrafts();
        },
        onDiscardDrafts: () => this.discardDrafts(),
        onDismissStatus: () => {
          this.lastDraftStatusText = null;
          this.renderDraftBar();
        },
      }
    );
  }

  startCellEdit(rowKey: string, columnKey: string, initialChar?: string): boolean {
    if (this.isPivotActive()) return false;
    if (this.options.editMode === 'row') {
      return this.startRowEdit(rowKey, columnKey);
    }
    const col = this.columns.find((c) => c.key === columnKey);
    const rowEntry = this.findDataRowByKey(rowKey);
    if (!col || !rowEntry) return false;
    if (!isColumnEditable(this.options, col, rowEntry.row)) return false;
    this.activeCell = { rowKey, columnKey };
    this.rangeAnchor = { rowKey, columnKey };
    this.editingCell = { rowKey, columnKey };
    this.editingInitialChar = initialChar;
    this.renderVisibleRows();
    return true;
  }

  cancelCellEdit(): void {
    if (!this.editingCell) return;
    this.editingCell = null;
    this.editingInitialChar = undefined;
    this.renderVisibleRows();
    this.scrollerEl.focus();
  }

  getEditingRowKey(): string | null {
    return this.rowEditSession?.rowKey ?? null;
  }

  startRowEdit(rowKey: string, columnKey?: string): boolean {
    if (this.isPivotActive() || this.remoteModel) return false;
    const entry = this.findDataRowByKey(rowKey);
    if (!entry) return false;
    const hasEditable = this.columns.some((col) => isColumnEditable(this.options, col, entry.row));
    if (!hasEditable) return false;
    this.editingCell = null;
    this.rowEditSession = createRowEditSession(rowKey, entry.row, entry.index, this.columns, this.options);
    const focusCol =
      columnKey ??
      this.getVisibleColumns().find((col) => isColumnEditable(this.options, col, entry.row))?.key;
    if (focusCol) {
      this.activeCell = { rowKey, columnKey: focusCol };
      this.rangeAnchor = { rowKey, columnKey: focusCol };
    }
    this.syncPanels();
    this.renderVisibleRows();
    return true;
  }

  cancelRowEdit(): void {
    if (!this.rowEditSession) return;
    this.rowEditSession = null;
    this.syncPanels();
    this.renderVisibleRows();
    this.scrollerEl.focus();
  }

  async commitRowEdit(): Promise<boolean> {
    const session = this.rowEditSession;
    if (!session || session.saving) return false;
    const valid = validateRowEditSession(session, this.columns, this.options);
    if (!valid) {
      this.syncPanels();
      this.renderVisibleRows();
      return false;
    }
    const changes = buildRowEditChanges(session, this.columns);
    if (changes.length === 0) {
      this.cancelRowEdit();
      return true;
    }
    if (this.options.onRowEditCommit) {
      session.saving = true;
      this.syncPanels();
      try {
        const colByKey = new Map(this.columns.map((c) => [c.key, c]));
        const nextRow = applyChangesToRows([session.originalRow], this.options, changes, false, colByKey)[0]!;
        const allowed = await this.options.onRowEditCommit(session.rowKey, changes, nextRow);
        if (allowed === false) {
          throw new Error(this.messages.editRejected);
        }
      } catch (err) {
        session.saving = false;
        const msg = err instanceof Error ? err.message : String(err);
        this.lastEditError = msg;
        this.renderEditBanner();
        this.syncPanels();
        return false;
      }
    }
    this.rowEditSession = null;
    this.syncPanels();
    return this.commitCellChanges(changes, true);
  }

  private getRowMutationDeps() {
    return {
      getOptions: () => this.options,
      getColumns: () => this.columns,
      getMessages: () => this.messages,
      hasRemoteModel: () => Boolean(this.remoteModel),
      isPivotActive: () => this.isPivotActive(),
      setRows: (rows: TableRow[]) => this.setRows(rows),
      getVisibleColumns: () => this.getVisibleColumns(),
      setFocusedRowKey: (key: string | null) => this.setFocusedRowKey(key),
      setCellRange: (anchor: TableCellCoords, focus: TableCellCoords) =>
        this.setCellRange(anchor, focus),
      setRowActionStatus: (text: string) => {
        this.rowActionStatus.textContent = text;
      },
      startRowEdit: (rowKey: string) => this.startRowEdit(rowKey),
      getSelectedRowKeys: () => this.getSelectedRowKeys(),
      deleteRowSelectionsAndPins: (keys: string[]) => {
        for (const rk of keys) {
          this.selectedRowKeys.delete(rk);
          this.pinnedRowKeys.delete(rk);
        }
      },
      clearFocusedIfInSet: (keySet: Set<string>) => {
        if (this.focusedRowKey && keySet.has(this.focusedRowKey)) {
          this.focusedRowKey = null;
          this.focusedDisplayIndex = -1;
        }
      },
      formatCount: (count: number) => this.formatCount(count),
      emitSelectionChange: () => this.emitSelectionChange(),
    };
  }

  async addRow(row?: TableRow): Promise<TableRow | null> {
    return executeTableRowAdd(row, this.getRowMutationDeps());
  }

  async deleteRows(rowKeys?: string[]): Promise<number> {
    return executeTableRowDelete(rowKeys, this.getRowMutationDeps());
  }

  async commitCellChanges(
    changes: TableCellChange[],
    recordHistory = true
  ): Promise<boolean> {
    return executeTableCellCommitBatch(changes, recordHistory, {
      getOptions: () => this.options,
      setOptions: (next) => {
        this.options = next;
      },
      getColumns: () => this.columns,
      getMessages: () => this.messages,
      isDestroyed: () => this.destroyed,
      getDataEpoch: () => this.dataEpoch,
      nextCommitSeq: () => ++this.commitSeq,
      getCellCommitTracks: () => this.cellCommitTracks,
      getEditHistory: () => this.editHistory,
      clearEditingCell: () => {
        this.editingCell = null;
        this.editingInitialChar = undefined;
      },
      clearEditBanner: () => this.clearEditBanner(),
      setLastFailedEdit: (batch, errorMsg) => {
        this.lastFailedBatch = batch;
        this.lastEditError = errorMsg;
      },
      findDataRowByKey: (rk) => this.findDataRowByKey(rk),
      recomputeAndRender: () => {
        this.recomputeRows();
        this.renderVisibleRows();
      },
      renderEditBanner: () => this.renderEditBanner(),
      updateSelectionSummary: () => this.updateSelectionSummary(),
    });
  }

  async retryLastFailedEdit(): Promise<boolean> {
    if (!this.lastFailedBatch) return false;
    const batch = this.lastFailedBatch;
    this.lastFailedBatch = null;
    return this.commitCellChanges(batch, true);
  }

  async undoEdit(): Promise<boolean> {
    const inverse = this.editHistory.undo();
    if (!inverse) return false;
    const ok = await this.commitCellChanges(inverse, false);
    if (!ok) {
      // Restore stack position if host rejected undo
      this.editHistory.redo();
    }
    return ok;
  }

  async redoEdit(): Promise<boolean> {
    const batch = this.editHistory.redo();
    if (!batch) return false;
    const ok = await this.commitCellChanges(batch, false);
    if (!ok) {
      this.editHistory.undo();
    }
    return ok;
  }

  setCellRange(anchor: TableCellCoords, focus: TableCellCoords): void {
    this.rangeAnchor = anchor;
    this.activeCell = focus;
    this.cellRanges = [{ start: anchor, end: focus }];
    this.focusedRowKey = focus.rowKey;
    this.syncFocusedIndexFromKey();
    this.updateSelectionSummary();
    this.renderVisibleRows();
  }

  addCellRange(anchor: TableCellCoords, focus: TableCellCoords): void {
    this.rangeAnchor = anchor;
    this.activeCell = focus;
    this.cellRanges = [...this.cellRanges, { start: anchor, end: focus }];
    this.focusedRowKey = focus.rowKey;
    this.syncFocusedIndexFromKey();
    this.updateSelectionSummary();
    this.renderVisibleRows();
  }

  setCellRanges(ranges: TableCellRange[]): void {
    this.cellRanges = ranges.map((r) => ({ start: { ...r.start }, end: { ...r.end } }));
    const last = this.cellRanges[this.cellRanges.length - 1];
    this.rangeAnchor = last ? { ...last.start } : null;
    this.activeCell = last ? { ...last.end } : null;
    this.focusedRowKey = this.activeCell?.rowKey ?? null;
    this.syncFocusedIndexFromKey();
    this.updateSelectionSummary();
    this.renderVisibleRows();
  }

  getCellRanges(): TableCellRange[] {
    return this.cellRanges.map((r) => ({ start: { ...r.start }, end: { ...r.end } }));
  }

  getSelectedCellRange(): TableCellCoords[] {
    return resolveSelectedCellRange(
      this.cellRanges,
      this.activeCell,
      this.rangeAnchor,
      this.getVisibleColumns(),
      this.displayRows,
      this.options
    );
  }

  getSelectionSummary(): TableSelectionSummary {
    return computeTableSelectionSummary(
      this.getSelectedCellRange(),
      this.columns,
      (rk) => this.findDataRowByKey(rk)
    );
  }

  getSelectedRangeData(override?: { rowKeys?: string[]; columnKeys?: string[] }): TableRangeData {
    const coords = override?.rowKeys && override?.columnKeys ? [] : this.getSelectedCellRange();
    return extractSelectedRangeData({
      coords,
      override,
      visibleCols: this.getVisibleColumns(),
      processedRows: this.processedRows,
      options: this.options,
    });
  }

  copySelectionToTsv(includeHeaders = false): string {
    return buildSelectionTsv(
      this.getSelectedCellRange(),
      this.columns,
      (rk) => this.findDataRowByKey(rk),
      includeHeaders
    );
  }

  async clearSelectedCells(): Promise<boolean> {
    if (this.isPivotActive()) return false;
    const coords = this.getSelectedCellRange();
    if (coords.length === 0) return false;
    const changes = collectClearedCellChanges(
      coords,
      this.columns,
      this.options,
      (rk) => this.findDataRowByKey(rk),
      (rk, ck, nextVal) => this.stageDraftChange(rk, ck, nextVal)
    );
    if (changes.length === 0) return this.options.editMode === 'batch';
    return this.commitCellChanges(changes, true);
  }

  async pasteTsv(text: string): Promise<{ applied: number; rejected: string[] }> {
    if (!this.activeCell) return { applied: 0, rejected: ['No active cell selected.'] };
    const built = buildPasteChanges({
      text,
      activeCell: this.activeCell,
      visibleCols: this.getVisibleColumns(),
      displayRows: this.displayRows,
      options: this.options,
      messages: this.messages,
    });
    if (built.earlyResult) return built.earlyResult;
    if (built.changes.length === 0) {
      return { applied: 0, rejected: built.rejected };
    }
    const ok = await this.commitCellChanges(built.changes, true);
    return { applied: ok ? built.changes.length : 0, rejected: built.rejected };
  }

  async fillDown(): Promise<boolean> {
    const changes = buildFillDownChanges(
      this.getSelectedCellRange(),
      this.columns,
      this.options,
      (rk) => this.findDataRowByKey(rk)
    );
    if (changes.length === 0) return false;
    return this.commitCellChanges(changes, true);
  }

  async fillRight(): Promise<boolean> {
    const changes = buildFillRightChanges(
      this.getSelectedCellRange(),
      this.columns,
      this.options,
      (rk) => this.findDataRowByKey(rk)
    );
    if (changes.length === 0) return false;
    return this.commitCellChanges(changes, true);
  }

  getSelectedRows(): TableRow[] {
    if (!this.options.selectable) return [];
    if (this.selectionMode === 'allMatching') {
      const sourceRows = this.remoteModel ? this.processedRows : this.processedRows;
      return sourceRows.filter((row, idx) => !this.excludedRowKeys.has(getTableRowKey(this.options, row, idx)));
    }
    if (this.selectedRowKeys.size === 0) return [];
    const pool = this.remoteModel ? this.processedRows : this.options.rows;
    return pool.filter((row, idx) =>
      this.selectedRowKeys.has(getTableRowKey(this.options, row, idx))
    );
  }

  getSearchQuery(): string {
    return this.searchInputEl?.value ?? this.searchQuery;
  }

  /** Sets the find-in-results query (case-insensitive, matches formatted cell text) and jumps to the first match. */
  setFindQuery(query: string): number {
    this.findQuery = query.trim().toLowerCase();
    this.recomputeFindMatches(true);
    if (this.findMatches.length > 0) this.goToFindMatch(0);
    else this.renderVisibleRows();
    return this.findMatches.length;
  }

  findNext(): boolean {
    return this.stepFind(1);
  }

  findPrevious(): boolean {
    return this.stepFind(-1);
  }

  getFindState(): { query: string; matchCount: number; activeIndex: number } {
    if (this.findQuery && this.findDirty) this.recomputeFindMatches(false);
    return { query: this.findQuery, matchCount: this.findMatches.length, activeIndex: this.findIndex };
  }

  private stepFind(delta: 1 | -1): boolean {
    if (!this.findQuery) return false;
    if (this.findDirty) this.recomputeFindMatches(false);
    const n = this.findMatches.length;
    if (n === 0) return false;
    const next = this.findIndex < 0 ? (delta === 1 ? 0 : n - 1) : (this.findIndex + delta + n) % n;
    this.goToFindMatch(next);
    return true;
  }

  private recomputeFindMatches(announce: boolean): void {
    this.findDirty = false;
    const prev = this.findMatches[this.findIndex];
    this.findMatches = computeTableFindMatches(
      this.findQuery,
      this.displayRows,
      this.getVisibleColumns(),
      this.options
    );
    this.findIndex = prev
      ? this.findMatches.findIndex(
          (m) => m.rowKey === prev.rowKey && m.columnKey === prev.columnKey
        )
      : -1;
    if (announce) this.updateFindStatus();
  }

  private goToFindMatch(index: number): void {
    const m = this.findMatches[index];
    if (!m) return;
    this.findIndex = index;
    this.focusedDisplayIndex = m.displayIndex;
    this.focusedRowKey = m.rowKey;
    const cell = { rowKey: m.rowKey, columnKey: m.columnKey };
    this.rangeAnchor = cell;
    this.activeCell = cell;
    this.cellRanges = [{ start: cell, end: cell }];
    this.ensureRowVisible(m.displayIndex);
    this.updateFindStatus();
    this.renderVisibleRows();
  }

  private updateFindStatus(): void {
    syncTableFindStatusText(
      this.findStatusEl,
      this.findQuery,
      this.findMatches.length,
      this.findIndex,
      this.messages,
      (count) => this.formatCount(count)
    );
  }

  private formatCount(count: number): string {
    return count.toLocaleString(this.options.locale);
  }

  private applyStatePatch(patch: Partial<TableState>, notify: boolean): void {
    if (Array.isArray(patch.calculatedColumns)) {
      this.calculatedColumns = structuredClone(patch.calculatedColumns);
      this.resolveColumns();
      this.syncColumnOrderWithColumns();
    }
    if (Array.isArray(patch.conditionalFormats)) {
      this.conditionalFormats = structuredClone(patch.conditionalFormats);
    }
    if (patch.pinnedRowKeys) this.pinnedRowKeys = new Set(patch.pinnedRowKeys);
    if (patch.rowOrder) this.rowOrder = [...new Set(patch.rowOrder)];
    if ('filterExpression' in patch) this.filterExpression = structuredClone(patch.filterExpression ?? null);
    if (patch.sorts) this.sorts = patch.sorts.map((s) => ({ ...s }));
    if (patch.searchQuery !== undefined) this.searchQuery = patch.searchQuery.trim().toLowerCase();
    if (patch.columnFilters) {
      this.columnFilterValues = new Map(Object.entries(patch.columnFilters));
    }
    if (patch.columnOrder) {
      this.columnOrder = [...patch.columnOrder];
      this.syncColumnOrderWithColumns();
    }
    if (patch.columnWidths) {
      this.columnWidths = new Map(Object.entries(patch.columnWidths));
    }
    if (patch.hiddenColumns) {
      this.hiddenColumns = new Set(patch.hiddenColumns);
    }
    if (patch.pinnedColumns) {
      this.pinnedColumns = new Map(Object.entries(patch.pinnedColumns));
    }
    if (patch.selectedRowKeys) {
      this.selectedRowKeys = new Set(patch.selectedRowKeys);
    }
    if (patch.selectionMode !== undefined) {
      this.selectionMode = patch.selectionMode;
    } else if (patch.selectedRowKeys) {
      this.selectionMode = 'explicit';
    }
    if (patch.excludedRowKeys) {
      this.excludedRowKeys = new Set(patch.excludedRowKeys);
    } else if (patch.selectionMode === 'explicit') {
      this.excludedRowKeys.clear();
    }
    if (patch.focusedRowKey !== undefined) {
      this.focusedRowKey = patch.focusedRowKey;
    }
    if (patch.collapsedGroups) {
      this.collapsedGroups = new Set(patch.collapsedGroups);
    }
    if ('groupBy' in patch) {
      this.groupBy = patch.groupBy;
    }
    if ('pivot' in patch) {
      this.pivotConfig = patch.pivot ? normalizePivotConfig(patch.pivot) : null;
      if (!this.pivotConfig?.enabled) {
        this.pivotResult = null;
      }
    }
    if (notify) {
      this.emitStateChange();
    }
  }

  private resolveColumns(): void {
    const previousKeys = this.columns.map((column) => column.key);
    const previousBaseKeys = new Set(this.baseColumns.map((column) => column.key));
    this.baseColumns = resolveTableColumns(this.options);
    const definitions = this.options.remoteRowSource ? [] : this.calculatedColumns;
    const { columns, errors } = buildCalculatedColumns(definitions, this.baseColumns, this.messages);
    this.columns = [...this.baseColumns, ...columns.map(column => ({
      ...column,
      valueFormat: withTableLocale(column.valueFormat, this.options.locale),
    }))];
    this.calculatedColumnErrors = errors;
    if (this.options.remoteRowSource && this.calculatedColumns.length) {
      this.calculatedColumnErrors.set('', this.messages.calculationsRequireLocalRows);
    }
    const keys = new Set(this.columns.map((column) => column.key));
    const removed = new Set(previousKeys.filter((key) => !keys.has(key) && !previousBaseKeys.has(key)));
    if (!removed.size) return;

    const nextState = pruneRemovedColumnsFromState(removed, {
      sorts: this.sorts,
      columnFilterValues: this.columnFilterValues,
      columnWidths: this.columnWidths,
      hiddenColumns: this.hiddenColumns,
      pinnedColumns: this.pinnedColumns,
      filterExpression: this.filterExpression,
      activeCell: this.activeCell,
      rangeAnchor: this.rangeAnchor,
      cellRanges: this.cellRanges,
      pivotConfig: this.pivotConfig,
    });
    this.sorts = nextState.sorts;
    this.filterExpression = nextState.filterExpression;
    this.activeCell = nextState.activeCell;
    this.rangeAnchor = nextState.rangeAnchor;
    this.cellRanges = nextState.cellRanges;
    this.pivotConfig = nextState.pivotConfig;
  }

  private syncColumnOrderWithColumns(): void {
    this.columnOrder = mergeColumnOrderKeys(this.columns, this.columnOrder);
  }

  private getTotalMatchingRows(): number {
    return this.remoteModel ? this.remoteModel.getTotalRows() : this.processedRows.length;
  }

  private emitSelectionChange(): void {
    this.options.onSelectionChange?.(this.getSelectedRows());
    this.options.onSelectionDescriptorChange?.(this.getSelectionDescriptor());
  }

  private resetAllMatchingSelectionOnFilterChange(): void {
    if (this.selectionMode !== 'allMatching') return;
    this.selectionMode = 'explicit';
    this.selectedRowKeys.clear();
    this.excludedRowKeys.clear();
    this.emitSelectionChange();
  }

  private toggleRowSelectionByKey(rowKey: string, checked: boolean): void {
    if (this.selectionMode === 'allMatching') {
      if (checked) this.excludedRowKeys.delete(rowKey);
      else this.excludedRowKeys.add(rowKey);
    } else {
      if (checked) this.selectedRowKeys.add(rowKey);
      else this.selectedRowKeys.delete(rowKey);
    }
    this.updateCountText();
    this.renderHeader();
    this.renderVisibleRows();
    this.syncPanels();
    this.emitSelectionChange();
    this.emitStateChange();
  }

  private emitStateChange(): void {
    const snapshot = this.getState();
    this.options.onStateChange?.(snapshot);
    for (const listener of this.stateListeners) {
      listener(snapshot);
    }
  }

  private emitFilterChange(): void {
    const filters: Record<string, TableColumnFilter> = {};
    for (const [k, v] of this.columnFilterValues.entries()) filters[k] = v;
    this.options.onFilterChange?.(filters, this.searchQuery);
    this.emitStateChange();
  }

  private get showRowDragHandle(): boolean {
    return Boolean(this.options.rowDragReorder && !this.remoteModel && !this.isPivotActive());
  }

  private get dragColWidth(): number {
    return this.showRowDragHandle ? 28 : 0;
  }

  private get selectColWidth(): number {
    return this.options.selectable ? 36 : 0;
  }

  private applyThemeAndDensity(): void {
    for (const prop of this.appliedThemeProps) {
      this.rootEl.style.removeProperty(prop);
    }
    this.appliedThemeProps = [];

    const density = this.options.density ?? 'comfortable';
    this.rootEl.dataset.density = density;
    this.rootEl.style.fontSize =
      density === 'compact' ? '12px' : density === 'spacious' ? '14px' : '13px';
    if (this.options.dir) {
      this.rootEl.setAttribute('dir', this.options.dir);
    } else {
      this.rootEl.removeAttribute('dir');
    }

    const t = this.options.theme;
    if (!t) return;

    const setProp = (prop: string, value: string | undefined): void => {
      if (!value) return;
      this.rootEl.style.setProperty(prop, value);
      this.appliedThemeProps.push(prop);
    };

    setProp('--pd-font-family', t.fontFamily);
    setProp('--pd-bg', t.bg);
    setProp('--pd-surface', t.surface);
    setProp('--pd-surface-subtle', t.surfaceSubtle);
    setProp('--pd-border', t.border);
    setProp('--pd-text', t.text);
    setProp('--pd-text-muted', t.textMuted);
    setProp('--pd-accent', t.accent);
    setProp('--pd-accent-hover', t.accentHover);
    setProp('--pd-accent-text', t.accentText);
    setProp('--pd-radius', t.radius);
    setProp('--pd-shadow', t.shadow);
  }

  private get rowHeight(): number {
    const densityDefault =
      this.options.density === 'compact'
        ? 30
        : this.options.density === 'spacious'
          ? 44
          : 36;
    return Math.max(24, this.options.rowHeight ?? densityDefault);
  }

  private get overscan(): number {
    return Math.max(2, this.options.overscan ?? 8);
  }

  private getDisplayRowKey(row: TableRow, fallbackIndex: number): string {
    if (this.isPivotActive() && typeof row[PIVOT_KEY_FIELD] === 'string') {
      return row[PIVOT_KEY_FIELD] as string;
    }
    return getTableRowKey(this.options, row, fallbackIndex);
  }

  private getVisibleColumns(): TableColumn[] {
    if (this.isPivotActive() && this.pivotResult) {
      return this.options.dir === 'rtl'
        ? [
            ...this.pivotResult.columns.filter((c) => c.pinned === 'right').reverse(),
            ...this.pivotResult.columns.filter((c) => !c.pinned),
            ...this.pivotResult.columns.filter((c) => c.pinned === 'left').reverse(),
          ]
        : this.pivotResult.columns;
    }
    const byKey = new Map(this.columns.map((c) => [c.key, c]));
    const ordered: TableColumn[] = [];
    for (const key of this.columnOrder) {
      const col = byKey.get(key);
      if (col && !this.hiddenColumns.has(col.key)) {
        ordered.push(col);
      }
    }
    const left = ordered.filter((c) => this.pinnedColumns.get(c.key) === 'left');
    const center = ordered.filter((c) => !this.pinnedColumns.has(c.key));
    const right = ordered.filter((c) => this.pinnedColumns.get(c.key) === 'right');
    return this.options.dir === 'rtl'
      ? [...right.reverse(), ...center, ...left.reverse()]
      : [...left, ...center, ...right];
  }

  private getLayoutPins(): ReadonlyMap<string, 'left' | 'right'> {
    if (this.isPivotActive() && this.pivotResult) {
      const pins = new Map<string, 'left' | 'right'>();
      for (const col of this.pivotResult.columns) {
        if (col.pinned === 'left' || col.pinned === 'right') {
          const resolved =
            this.options.dir === 'rtl'
              ? col.pinned === 'left'
                ? 'right'
                : 'left'
              : col.pinned;
          pins.set(col.key, resolved);
        }
      }
      return pins;
    }
    if (this.options.dir !== 'rtl') return this.pinnedColumns;
    return new Map([...this.pinnedColumns].map(([key, pin]) => [key, pin === 'left' ? 'right' : 'left']));
  }

  private getColumnWidth(col: TableColumn): number {
    const raw = this.columnWidths.get(col.key) ?? col.width ?? 140;
    return clampColumnWidth(col, raw);
  }

  private getTotalWidth(): number {
    return (
      this.dragColWidth +
      this.selectColWidth +
      this.getVisibleColumns().reduce((sum, col) => sum + this.getColumnWidth(col), 0)
    );
  }

  private buildControls(): void {
    const els = renderTableControls(
      this.controlsEl,
      {
        options: this.options,
        messages: this.messages,
        searchQuery: this.searchQuery,
        findQuery: this.findQuery,
        columns: this.columns,
        columnOrder: this.columnOrder,
        hiddenColumns: this.hiddenColumns,
        pinnedColumns: this.pinnedColumns,
        pinnedRowKeys: this.pinnedRowKeys,
        hasRemoteModel: Boolean(this.remoteModel),
        pivotPanelOpen: this.pivotPanelOpen,
        pivotActive: this.isPivotActive(),
        countEl: this.countEl,
        summaryEl: this.summaryEl,
        rowActionStatus: this.rowActionStatus,
        selectedCount: this.getSelectedCount(),
      },
      {
        onSearchInput: (query) => {
          this.searchQuery = query;
          this.resetAllMatchingSelectionOnFilterChange();
          this.scrollerEl.scrollTop = 0;
          this.recomputeRows();
          this.renderHeader();
          this.renderVisibleRows();
          this.syncPanels();
          this.emitFilterChange();
        },
        onFindQueryChange: (query) => {
          this.setFindQuery(query);
        },
        getFindIndex: () => this.findIndex,
        onFindNext: () => {
          this.findNext();
        },
        onFindPrevious: () => {
          this.findPrevious();
        },
        onFocusScroller: () => {
          this.scrollerEl.focus();
        },
        onToggleFocusedRowPin: () => {
          const key = this.focusedRowKey;
          if (key === null) return;
          const keys = new Set(this.pinnedRowKeys);
          const pinned = keys.delete(key);
          if (!pinned) keys.add(key);
          this.setPinnedRowKeys([...keys]);
          this.rowActionStatus.textContent = pinned
            ? this.messages.rowUnpinned
            : this.messages.rowPinned;
        },
        onMoveFocusedRow: (dir) => this.moveFocusedRow(dir),
        onClearPinnedRows: () => {
          this.setPinnedRowKeys([]);
          this.scrollerEl.focus();
          this.rowActionStatus.textContent = this.messages.pinsCleared;
        },
        onFitColumnsToContent: () => this.fitColumnsToContent(),
        onFitColumnsToViewport: () => this.fitColumnsToViewport(),
        onSetColumnVisibility: (key, visible) => this.setColumnVisibility(key, visible),
        onMoveColumn: (key, toIndex) => this.moveColumn(key, toIndex),
        onSetColumnPin: (key, pin) => this.setColumnPin(key, pin),
        onTogglePivotPanel: () => {
          this.pivotPanelOpen = !this.pivotPanelOpen;
          this.syncPivotPanel();
          return this.pivotPanelOpen;
        },
        onOpenCalculatedColumns: () =>
          openCalculatedColumnEditor(
            this.rootEl,
            this,
            this.baseColumns.map((column) => column.key)
          ),
        onAddRow: () => {
          void this.addRow();
        },
        onDeleteSelectedRows: () => {
          void this.deleteRows();
        },
        onDownloadCsv: () => {
          this.downloadCsv();
        },
      }
    );
    this.searchInputEl = els.searchInputEl;
    this.findStatusEl = els.findStatusEl;
    this.rowActionButtons = els.rowActionButtons;
    this.deleteSelectedBtn = els.deleteSelectedBtn;
    if (this.findStatusEl) {
      this.updateFindStatus();
    }
    if (this.rowActionButtons.length > 0) {
      this.updateRowActionButtons();
    }
    this.syncPivotPanel();
  }

  private syncPivotPanel(): void {
    if (!this.options.pivotable || this.remoteModel || !this.pivotPanelOpen) {
      this.pivotPanelEl.style.display = 'none';
      return;
    }
    const current = this.pivotConfig ?? {
      enabled: false,
      rowFields: [],
      columnFields: [],
      values: [],
      showRowTotals: true,
      showGrandTotals: true,
    };
    renderPivotPanel({
      container: this.pivotPanelEl,
      sourceColumns: this.columns,
      config: current,
      messages: this.messages,
      statusText: this.pivotLiveStatus,
      onChange: (next, announcement) => {
        this.pivotLiveStatus = announcement;
        this.setPivotConfig(next);
      },
    });
  }

  private downloadCsv(): void {
    downloadTableCsv(this.getExportContext());
  }

  private getRemoteQueryParams(): RemoteQueryParams {
    return buildRemoteQueryParams({
      columnFilterValues: this.columnFilterValues,
      groupBy: this.groupBy,
      columns: this.columns,
      sorts: this.sorts,
      searchQuery: this.searchQuery,
      filterExpression: this.filterExpression,
    });
  }

  private computeActiveColumnWindow(
    visibleCols: TableColumn[],
    pins = this.getLayoutPins()
  ): ColumnWindow {
    return computeColumnWindow(
      visibleCols,
      pins,
      (col) => this.getColumnWidth(col),
      this.rootEl.dir === 'rtl' ? -this.scrollerEl.scrollLeft : this.scrollerEl.scrollLeft,
      this.scrollerEl.clientWidth || 600,
      {
        virtualizeColumns: this.options.virtualizeColumns,
        columnOverscan: this.options.columnOverscan,
      }
    );
  }

  private syncRemoteView(): void {
    this.findDirty = true;
    if (!this.remoteModel) return;
    const projected = buildRemoteDisplayRows(this.remoteModel, this.expandedRemoteGroups);
    this.remoteExpandedGroupSpans = projected.expandedGroupSpans;
    this.displayRows = projected.displayRows;
    this.processedRows = projected.loadedRows;
    this.conditionalFormatCtx = this.conditionalFormats.length
      ? prepareConditionalFormatContext(this.processedRows, this.columns, this.conditionalFormats)
      : null;
    this.rebuildRowLayout();
    const totalWidth = Math.max(this.getTotalWidth(), this.scrollerEl.clientWidth);
    this.headerWrapEl.style.minWidth = `${totalWidth}px`;
    this.groupHeaderEl.style.minWidth = `${totalWidth}px`;
    this.headerEl.style.minWidth = `${totalWidth}px`;
    this.filterRowEl.style.minWidth = `${totalWidth}px`;
    this.spacerEl.style.minWidth = `${totalWidth}px`;

    const colCount = this.getVisibleColumns().length + (this.options.selectable ? 1 : 0);
    this.scrollerEl.setAttribute('aria-rowcount', String(this.displayRows.length + 1));
    this.scrollerEl.setAttribute('aria-colcount', String(colCount));

    renderRemoteErrorBanner(
      this.remoteBannerEl,
      this.remoteModel.getLastError(),
      this.messages,
      () => {
        this.retryRemote();
        this.scrollerEl.focus();
      }
    );

    this.updateCountText();

    this.renderHeader();
    this.renderVisibleRows();
    this.renderTotalsRow();
    if (this.remoteModel.isGrouped() && this.remoteExpandedGroupSpans.length > 0) {
      this.ensureVisibleRemoteBlocks();
    }
  }

  private renderPagination(): void {
    renderTablePagination(
      this.paginationEl,
      this.getPaginationInfo(),
      this.options,
      this.messages,
      (count) => this.formatCount(count),
      {
        onSetPage: (page) => this.setPage(page),
        onSetPageSize: (pageSize) => this.setPageSize(pageSize),
      }
    );
  }

  private recomputeRows(): void {
    if (this.remoteModel) {
      this.expandedRemoteGroups.clear();
      this.remoteModel.invalidateAndReset(this.getRemoteQueryParams());
      this.syncRemoteView();
      return;
    }
    if (this.isPivotActive() && this.pivotConfig) {
      const filtered = processTableRows(
        this.getOrderedLocalRows(),
        this.columns,
        this.searchQuery,
        this.columnFilterValues,
        [],
        this.filterExpression
      );
      this.filteredSourceRows = filtered.processedRows;
      this.pivotResult = computeTablePivot(
        this.filteredSourceRows,
        this.columns,
        this.pivotConfig,
        this.sorts,
        this.messages,
        this.options.locale
      );
      this.processedRows = this.pivotResult.rows;
      this.columnMaxValues = new Map();
      this.pivotLiveStatus = this.messages.pivotStatusEnabled(
        this.pivotResult.dataRowCount,
        this.pivotResult.columns.length
      );
      if (this.pivotPanelOpen) this.syncPivotPanel();
    } else {
      this.pivotResult = null;
      const { processedRows, columnMaxValues } = processTableRows(
        this.getOrderedLocalRows(),
        this.columns,
        this.searchQuery,
        this.columnFilterValues,
        this.sorts,
        this.filterExpression
      );
      this.filteredSourceRows = processedRows;
      this.processedRows = processedRows;
      this.columnMaxValues = columnMaxValues;
    }
    this.conditionalFormatCtx = this.conditionalFormats.length
      ? prepareConditionalFormatContext(this.processedRows, this.columns, this.conditionalFormats)
      : null;
    this.rebuildDisplayRows();
    this.syncFocusedIndexFromKey();
    this.updateCountText();
    this.renderPagination();

    const totalWidth = Math.max(this.getTotalWidth(), this.scrollerEl.clientWidth);
    this.headerWrapEl.style.minWidth = `${totalWidth}px`;
    this.groupHeaderEl.style.minWidth = `${totalWidth}px`;
    this.headerEl.style.minWidth = `${totalWidth}px`;
    this.filterRowEl.style.minWidth = `${totalWidth}px`;
    this.spacerEl.style.minWidth = `${totalWidth}px`;
    this.rebuildRowLayout();
  }

  private syncFocusedIndexFromKey(): void {
    if (this.focusedRowKey === null) {
      if (this.focusedDisplayIndex >= this.displayRows.length) {
        this.focusedDisplayIndex = this.displayRows.length - 1;
      }
      return;
    }
    const idx = this.displayRows.findIndex(
      (entry) =>
        entry.kind === 'data' &&
        this.getDisplayRowKey(entry.row, entry.dataIndex) === this.focusedRowKey
    );
    this.focusedDisplayIndex = idx;
  }

  private updateCountText(): void {
    const baseText = this.remoteModel
      ? this.messages.rowCount(this.formatCount(this.remoteModel.getTotalRows()))
      : this.isPivotActive()
        ? this.messages.rowCount(this.formatCount(this.pivotResult?.dataRowCount ?? this.processedRows.length))
        : this.processedRows.length === this.options.rows.length
          ? this.messages.rowCount(this.formatCount(this.processedRows.length))
          : this.messages.filteredRowCount(this.formatCount(this.processedRows.length), this.formatCount(this.options.rows.length));
    const selectedCount = this.getSelectedCount();
    if (this.options.selectable && selectedCount > 0) {
      if (this.selectionMode === 'allMatching' && this.excludedRowKeys.size > 0) {
        this.countEl.textContent = this.messages.selectedAndExcludedRows(
          baseText, this.formatCount(selectedCount), this.formatCount(this.excludedRowKeys.size)
        );
      } else {
        this.countEl.textContent = this.messages.selectedRows(baseText, this.formatCount(selectedCount));
      }
    } else {
      this.countEl.textContent = baseText;
    }
  }

  private rebuildDisplayRows(): void {
    this.findDirty = true;
    const sourceIndexMap = new Map<TableRow, number>();
    for (let i = 0; i < this.options.rows.length; i++) {
      sourceIndexMap.set(this.options.rows[i]!, i);
    }
    const pageInfo = this.getPaginationInfo();
    const rowsForDisplay = pageInfo.enabled
      ? this.processedRows.slice(
          pageInfo.page * pageInfo.pageSize,
          (pageInfo.page + 1) * pageInfo.pageSize
        )
      : this.processedRows;

    this.displayRows = buildDisplayRows(
      rowsForDisplay,
      this.getVisibleColumns(),
      this.isPivotActive() ? undefined : this.groupBy,
      this.collapsedGroups,
      sourceIndexMap,
      {
        treeData: this.isPivotActive() ? undefined : this.options.treeData,
        expandedDetailKeys: this.expandedDetailKeys,
        getRowKey: (row, idx) => this.getDisplayRowKey(row, idx),
        emptyGroupLabel: this.messages.emptyGroup,
        groupIncludeFooter: this.options.groupIncludeFooter,
        groupDefaultExpanded: this.options.groupDefaultExpanded,
        expandedGroups: this.expandedGroups,
      }
    );
    this.rebuildRowLayout();
    const colCount =
      this.getVisibleColumns().length +
      (this.options.selectable ? 1 : 0) +
      (this.showRowDragHandle ? 1 : 0);
    this.scrollerEl.setAttribute('aria-rowcount', String(this.displayRows.length + 1));
    this.scrollerEl.setAttribute('aria-colcount', String(colCount));
    this.renderTotalsRow();
  }

  private rebuildRowLayout(): void {
    this.rowLayout = buildRowHeightLayout({
      displayRows: this.displayRows,
      columns: this.getVisibleColumns(),
      getColumnWidth: (col) => this.getColumnWidth(col),
      baseRowHeight: this.rowHeight,
      autoRowHeight: this.options.autoRowHeight,
      detailRowHeight: this.options.detailRowHeight,
      getRowHeight: this.options.getRowHeight,
    });
    this.spacerEl.style.height = `${this.rowLayout.totalHeight}px`;
  }

  private renderTotalsRow(): void {
    renderTableTotalsAndPinnedBottom({
      pinnedBottomEl: this.pinnedBottomEl,
      totalsEl: this.totalsEl,
      options: this.options,
      messages: this.messages,
      visibleCols: this.getVisibleColumns(),
      pins: this.getLayoutPins(),
      pivotActive: this.isPivotActive(),
      pivotConfig: this.pivotConfig,
      pivotResult: this.pivotResult,
      hasRemoteModel: Boolean(this.remoteModel),
      remoteAggs: this.remoteModel ? this.remoteModel.getGrandAggregates() : null,
      remoteTotalRows: this.remoteModel ? this.remoteModel.getTotalRows() : 0,
      processedRows: this.processedRows,
      selectColWidth: this.selectColWidth,
      dragColWidth: this.dragColWidth,
      showRowDragHandle: this.showRowDragHandle,
      totalWidth: this.getTotalWidth(),
      scrollerClientWidth: this.scrollerEl.clientWidth,
      getColumnWidth: (col) => this.getColumnWidth(col),
      formatCount: (count) => this.formatCount(count),
    });
  }

  private syncPanels(): void {
    syncTableWorkspacePanels({
      options: this.options,
      messages: this.messages,
      bodyWrapEl: this.bodyWrapEl,
      groupPanelEl: this.groupPanelEl,
      filterChipsEl: this.filterChipsEl,
      rowEditBarEl: this.rowEditBarEl,
      sideBarEl: this.sideBarEl,
      statusBarEl: this.statusBarEl,
      deleteSelectedBtn: this.deleteSelectedBtn,
      columns: this.columns,
      baseColumns: this.baseColumns,
      columnOrder: this.columnOrder,
      hiddenColumns: this.hiddenColumns,
      pinnedColumns: this.pinnedColumns,
      columnFilters: this.columnFilterValues,
      groupBy: this.groupBy,
      filterExpression: this.filterExpression,
      rowEditSession: this.rowEditSession,
      sideBarActivePanel: this.sideBarActivePanel,
      hasRemoteModel: Boolean(this.remoteModel),
      pivotConfig: this.pivotConfig,
      pivotLiveStatus: this.pivotLiveStatus,
      totalRows: this.remoteModel ? this.remoteModel.getTotalRows() : this.options.rows.length,
      filteredRows: this.getTotalMatchingRows(),
      selectedRows: this.getSelectedCount(),
      selectionSummary: this.getSelectionSummary(),
      formatCount: (c) => this.formatCount(c),
      onSetGroupBy: (fields) => this.setGroupBy(fields),
      onRemoveColumnFilter: (key) => this.setColumnFilter(key, null),
      onClearFilterExpression: () => this.setFilterExpression(null),
      onClearAllFilters: () => this.clearAllFilters(),
      onCommitRowEdit: () => {
        void this.commitRowEdit();
      },
      onCancelRowEdit: () => this.cancelRowEdit(),
      onSelectSidePanel: (panel) => this.setSideBarPanel(panel),
      onSetColumnVisibility: (key, visible) => this.setColumnVisibility(key, visible),
      onMoveColumn: (key, toIndex) => this.moveColumn(key, toIndex),
      onSetColumnPin: (key, pin) => this.setColumnPin(key, pin),
      onFitColumnsToContent: () => this.fitColumnsToContent(),
      onFitColumnsToViewport: () => this.fitColumnsToViewport(),
      onOpenFilterPopover: (colKey, anchorEl) => this.openFilterPopover(colKey, anchorEl),
      onPivotChange: (next, announcement) => {
        this.pivotLiveStatus = announcement;
        this.setPivotConfig(next);
      },
    });
  }

  private closePopups(): void {
    if (this.filterPopoverClose) {
      const close = this.filterPopoverClose;
      this.filterPopoverClose = null;
      close();
    }
    if (this.headerMenuClose) {
      const close = this.headerMenuClose;
      this.headerMenuClose = null;
      close();
    }
  }

  private openFilterPopover(colKey: string, anchorEl: HTMLElement): void {
    this.closePopups();
    this.filterPopoverClose = openTableFilterPopoverForColumn(colKey, anchorEl, {
      columns: this.columns,
      rows: this.options.rows,
      processedRows: this.processedRows,
      currentFilter: this.columnFilterValues.get(colKey),
      messages: this.messages,
      locale: this.options.locale,
      onApply: (filter) => this.setColumnFilter(colKey, filter),
      onClosed: () => {
        this.filterPopoverClose = null;
      },
    });
  }

  private openHeaderMenu(colKey: string, anchorEl: HTMLElement, coords?: { x: number; y: number }): void {
    this.closePopups();
    this.headerMenuClose = openTableHeaderMenuForColumn(colKey, anchorEl, coords, {
      columns: this.columns,
      pinnedColumns: this.pinnedColumns,
      sorts: this.sorts,
      groupBy: this.groupBy,
      canGroup: !this.remoteModel && !this.isPivotActive(),
      canHide: this.getVisibleColumns().length > 1,
      messages: this.messages,
      filterRowEl: this.filterRowEl,
      onSort: (direction) => {
        this.setSorts(direction ? [{ key: colKey, direction }] : []);
      },
      onPin: (pin) => this.setColumnPin(colKey, pin),
      onAutoSizeColumn: () => this.fitColumnToContent(colKey),
      onFitAllColumns: () => this.fitColumnsToContent(),
      onSetGroupBy: (fields) => this.setGroupBy(fields),
      onOpenFilterPopover: (target) => this.openFilterPopover(colKey, target),
      onHideColumn: () => this.setColumnVisibility(colKey, false),
      onClosed: () => {
        this.headerMenuClose = null;
      },
    });
  }

  private closeContextMenu(): void {
    if (this.contextMenuClose) {
      const close = this.contextMenuClose;
      this.contextMenuClose = null;
      close();
    }
  }

  private openContextMenu(
    ev: MouseEvent,
    row: TableRow,
    rowKey: string,
    column: TableColumn
  ): void {
    this.closeContextMenu();
    this.contextMenuClose = openTableCellContextMenu(ev, row, rowKey, column, {
      options: this.options,
      isDetailExpanded: this.expandedDetailKeys.has(rowKey),
      onSetColumnFilter: (key, filter) => this.setColumnFilter(key, filter),
      onToggleRowDetail: (rk) => this.toggleRowDetail(rk),
      onClosed: () => {
        this.contextMenuClose = null;
      },
    });
  }

  private renderHeader(): void {
    this.lastObservedWidth = this.scrollerEl.clientWidth;
    this.lastObservedHeight = this.scrollerEl.clientHeight;
    const visibleCols = this.getVisibleColumns();
    const pins = this.getLayoutPins();
    renderTableHeaderSection({
      options: this.options,
      messages: this.messages,
      headerWrapEl: this.headerWrapEl,
      groupHeaderEl: this.groupHeaderEl,
      headerEl: this.headerEl,
      filterRowEl: this.filterRowEl,
      visibleCols,
      pins,
      columnOrder: this.columnOrder,
      columnWindow: this.computeActiveColumnWindow(visibleCols, pins),
      totalWidth: this.getTotalWidth(),
      scrollerClientWidth: this.scrollerEl.clientWidth,
      selectColWidth: this.selectColWidth,
      dragColWidth: this.dragColWidth,
      showRowDragHandle: this.showRowDragHandle,
      processedRows: this.processedRows,
      totalMatchingRows: this.getTotalMatchingRows(),
      selectedRowKeys: this.selectedRowKeys,
      selectionMode: this.selectionMode,
      excludedRowKeys: this.excludedRowKeys,
      sorts: this.sorts,
      columnFilterValues: this.columnFilterValues,
      pivotActive: this.isPivotActive(),
      hasRemoteModel: Boolean(this.remoteModel),
      groupBy: this.groupBy,
      getColumnWidth: (col) => this.getColumnWidth(col),
      getDisplayRowKey: (row, idx) => this.getDisplayRowKey(row, idx),
      registerCleanup: (fn) => this.activeCellCleanups.push(fn),
      onColumnResize: (colKey, nextWidth) => this.setColumnWidth(colKey, nextWidth),
      onAutoSizeColumn: (colKey) => this.fitColumnToContent(colKey),
      onMoveColumn: (colKey, toIdx) => this.moveColumn(colKey, toIdx),
      onSetGroupBy: (nextGroupBy) => this.setGroupBy(nextGroupBy),
      onOpenHeaderMenu: (colKey, anchorEl, coords) => this.openHeaderMenu(colKey, anchorEl, coords),
      onOpenFilterPopover: (colKey, anchorEl) => this.openFilterPopover(colKey, anchorEl),
      onSelectAllMatching: () => this.selectAllMatching(),
      onClearSelection: () => this.clearSelection(),
      onLocalSelectAllChanged: () => {
        this.selectionMode = 'explicit';
        this.updateCountText();
        this.renderHeader();
        this.renderVisibleRows();
        this.syncPanels();
        this.emitSelectionChange();
        this.emitStateChange();
      },
      onSortsUpdated: (nextSorts) => {
        this.sorts = nextSorts;
        this.recomputeRows();
        this.renderHeader();
        this.renderVisibleRows();
        this.options.onSortChange?.(this.sorts.map((s) => ({ ...s })));
        this.emitStateChange();
      },
      onColumnFilterUpdated: (colKey, value) => {
        if (value === '') this.columnFilterValues.delete(colKey);
        else this.columnFilterValues.set(colKey, value);
        this.resetAllMatchingSelectionOnFilterChange();
        this.scrollerEl.scrollTop = 0;
        this.recomputeRows();
        this.renderHeader();
        this.renderVisibleRows();
        this.syncPanels();
        this.emitFilterChange();
      },
    });
  }

  private ensureVisibleRemoteBlocks(): void {
    if (!this.remoteModel) return;
    const viewH = this.scrollerEl.clientHeight || 360;
    const { startIdx, endIdx } = this.rowLayout
      ? this.rowLayout.findRange(this.scrollerEl.scrollTop, viewH, this.overscan)
      : {
          startIdx: Math.max(0, Math.floor(this.scrollerEl.scrollTop / this.rowHeight) - this.overscan),
          endIdx:
            Math.max(0, Math.floor(this.scrollerEl.scrollTop / this.rowHeight) - this.overscan) +
            Math.ceil(viewH / this.rowHeight) +
            this.overscan * 2,
        };
    const params = this.getRemoteQueryParams();
    if (this.remoteModel.isGrouped()) {
      for (const span of this.remoteExpandedGroupSpans) {
        const spanEnd = span.startDisplayIndex + span.count - 1;
        if (endIdx < span.startDisplayIndex || startIdx > spanEnd) continue;
        const localStart = Math.max(0, startIdx - span.startDisplayIndex);
        const localEnd = Math.min(span.count - 1, endIdx - span.startDisplayIndex);
        this.remoteModel.ensureGroupChildren(span.path, params, span.firstChildIndex + localStart, span.firstChildIndex + localEnd);
      }
    } else {
      this.remoteModel.ensureRange(startIdx, endIdx, params);
    }
  }

  private handleScroll = (): void => {
    const scrollLeft = this.scrollerEl.scrollLeft;
    if (scrollLeft !== this.lastScrollLeft) {
      this.lastScrollLeft = scrollLeft;
      const win = this.computeActiveColumnWindow(this.getVisibleColumns());
      if (win.virtualized) {
        this.renderHeader();
      }
    }
    this.ensureVisibleRemoteBlocks();
    this.renderVisibleRows(false);
  };

  private focusDisplayIndex(index: number, extendRange = false): void {
    this.focusedDisplayIndex = index;
    const entry = this.displayRows[index];
    this.focusedRowKey =
      entry && entry.kind === 'data'
        ? getTableRowKey(this.options, entry.row, entry.dataIndex)
        : null;
    if (this.focusedRowKey) {
      const colKey = this.activeCell?.columnKey ?? this.getVisibleColumns()[0]?.key;
      if (colKey) {
        const nextCell = { rowKey: this.focusedRowKey, columnKey: colKey };
        if (extendRange && this.rangeAnchor) {
          this.activeCell = nextCell;
          if (this.cellRanges.length > 0) {
            this.cellRanges = [
              ...this.cellRanges.slice(0, -1),
              { start: this.rangeAnchor, end: nextCell },
            ];
          } else {
            this.cellRanges = [{ start: this.rangeAnchor, end: nextCell }];
          }
        } else {
          this.rangeAnchor = nextCell;
          this.activeCell = nextCell;
          this.cellRanges = [{ start: nextCell, end: nextCell }];
        }
        this.updateSelectionSummary();
      }
    }
    this.ensureRowVisible(index);
    this.renderVisibleRows();
  }

  private getKeyboardContext(): TableKeyboardContext {
    const viewH = this.scrollerEl.clientHeight || 240;
    const pageJumpCount = Math.max(1, Math.floor(viewH / this.rowHeight));
    return {
      displayRows: this.displayRows,
      editingCell: this.editingCell,
      editingRowKey: this.rowEditSession?.rowKey ?? null,
      activeCell: this.activeCell,
      rangeAnchor: this.rangeAnchor,
      focusedDisplayIndex: this.focusedDisplayIndex,
      pageJumpCount,
      options: this.options,
      isRtl: this.rootEl.dir === 'rtl',
      getVisibleColumns: () => this.getVisibleColumns(),
      copySelectionToTsv: (includeHeaders) => this.copySelectionToTsv(includeHeaders),
      pasteTsv: (text) => this.pasteTsv(text),
      clearSelectedCells: () => this.clearSelectedCells(),
      undoEdit: () => this.undoEdit(),
      redoEdit: () => this.redoEdit(),
      fillDown: () => this.fillDown(),
      fillRight: () => this.fillRight(),
      startCellEdit: (rk, ck, ch) => this.startCellEdit(rk, ck, ch),
      ensureColumnVisible: (key, cols) => this.ensureColumnVisible(key, cols),
      setCellRange: (anchor, focus) => this.setCellRange(anchor, focus),
      focusDisplayIndex: (index, extendRange) => this.focusDisplayIndex(index, extendRange),
      toggleGroup: (groupKey) => this.toggleGroup(groupKey),
      isRowSelected: (rowKey) => this.isRowSelected(rowKey),
      toggleRowSelectionByKey: (rowKey, checked) => this.toggleRowSelectionByKey(rowKey, checked),
    };
  }

  private handlePaste = (event: ClipboardEvent): void => {
    handleTablePaste(event, this.getKeyboardContext());
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    handleTableKeyDown(event, this.getKeyboardContext());
  };

  private toggleGroup(groupKey: string): void {
    if (this.remoteModel && this.remoteModel.isGrouped()) {
      if (this.expandedRemoteGroups.has(groupKey)) {
        this.expandedRemoteGroups.delete(groupKey);
      } else {
        this.expandedRemoteGroups.add(groupKey);
        const targetGroup = this.remoteModel.findGroupByKey(groupKey);
        if (
          targetGroup &&
          targetGroup.childCount === undefined &&
          !this.remoteModel.hasLoadedGroupChildren(targetGroup.path)
        ) {
          this.remoteModel.ensureGroupChildren(
            targetGroup.path,
            this.getRemoteQueryParams(),
            0,
            0
          );
        }
      }
      this.syncRemoteView();
      return;
    }
    const defaultExpanded = this.options.groupDefaultExpanded;
    const entry = this.displayRows.find((r) => r.kind === 'group' && r.groupKey === groupKey);
    if (
      defaultExpanded !== undefined &&
      defaultExpanded !== -1 &&
      entry &&
      entry.kind === 'group' &&
      entry.depth >= defaultExpanded
    ) {
      if (this.expandedGroups.has(groupKey)) this.expandedGroups.delete(groupKey);
      else this.expandedGroups.add(groupKey);
    } else if (this.collapsedGroups.has(groupKey)) {
      this.collapsedGroups.delete(groupKey);
    } else {
      this.collapsedGroups.add(groupKey);
    }
    this.rebuildDisplayRows();
    this.renderVisibleRows();
    this.emitStateChange();
  }

  private ensureRowVisible(index: number): void {
    const top = this.rowLayout ? this.rowLayout.getOffset(index) : index * this.rowHeight;
    const height = this.rowLayout ? this.rowLayout.getHeight(index) : this.rowHeight;
    const bottom = top + height;
    const headerOffset = this.headerWrapEl.offsetHeight || 36;
    const visibleBodyHeight = Math.max(height, this.scrollerEl.clientHeight - headerOffset);
    if (top < this.scrollerEl.scrollTop) {
      this.scrollerEl.scrollTop = top;
    } else if (bottom > this.scrollerEl.scrollTop + visibleBodyHeight) {
      this.scrollerEl.scrollTop = bottom - visibleBodyHeight;
    }
  }

  private ensureColumnVisible(key: string, columns: TableColumn[]): void {
    const nextLeft = computeColumnScrollLeft(
      key,
      columns,
      this.pinnedColumns,
      this.selectColWidth,
      this.scrollerEl.scrollLeft,
      this.scrollerEl.clientWidth,
      this.options.dir,
      (col) => this.getColumnWidth(col)
    );
    if (nextLeft !== null) {
      this.scrollerEl.scrollLeft = nextLeft;
    }
  }

  private findDataRowByKey(rowKey: string): { row: TableRow; index: number } | null {
    for (let i = 0; i < this.options.rows.length; i++) {
      const row = this.options.rows[i]!;
      if (getTableRowKey(this.options, row, i) === rowKey) {
        return { row, index: i };
      }
    }
    for (const entry of this.displayRows) {
      if (entry.kind === 'data' && getTableRowKey(this.options, entry.row, entry.dataIndex) === rowKey) {
        return { row: entry.row, index: entry.dataIndex };
      }
    }
    return null;
  }

  private runCellCleanups(): void {
    for (const fn of this.activeCellCleanups) {
      try {
        fn();
      } catch {
        // Ignore cleanup errors during teardown
      }
    }
    this.activeCellCleanups = [];
  }

  private updateSelectionSummary(): void {
    const range = this.getSelectedCellRange();
    const summary = this.getSelectionSummary();
    if (range.length >= 2) {
      this.summaryEl.style.display = 'inline';
      this.summaryEl.textContent =
        summary.numericCount > 0
          ? this.messages.numericCellSelection(
              this.formatCount(summary.cellCount), this.formatCount(summary.sum),
              summary.avg.toLocaleString(this.options.locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
            )
          : this.messages.cellSelection(this.formatCount(summary.cellCount));
    } else {
      this.summaryEl.style.display = 'none';
      this.summaryEl.textContent = '';
    }
    this.options.onCellSelectionChange?.(summary, range);
    this.syncPanels();
  }

  private clearEditBanner(): void {
    this.editBannerEl.style.display = 'none';
    this.editBannerEl.innerHTML = '';
  }

  private renderEditBanner(): void {
    renderTableEditBanner(
      this.editBannerEl,
      this.lastEditError,
      Boolean(this.lastFailedBatch),
      this.messages,
      {
        onRetry: () => {
          this.scrollerEl.focus();
          void this.retryLastFailedEdit();
        },
        onDismiss: () => {
          this.lastFailedBatch = null;
          this.lastEditError = null;
          this.clearEditBanner();
          this.scrollerEl.focus();
        },
      }
    );
  }

  private findAdjacentEditableCell(
    rowKey: string,
    columnKey: string,
    move: 'nextCol' | 'prevCol' | 'nextRow' | 'prevRow'
  ): TableCellCoords | null {
    return findAdjacentEditableTableCell(
      rowKey,
      columnKey,
      move,
      this.displayRows,
      this.getVisibleColumns(),
      this.options,
      (row, idx) => this.getDisplayRowKey(row, idx)
    );
  }

  private renderVisibleRows(updatePins = true): void {
    if (updatePins && (this.pinnedRowKeys.size || this.pinnedRecordsSignature)) this.renderPinnedRecords();
    this.updateRowActionButtons();
    this.runCellCleanups();
    const visibleCols = this.getVisibleColumns();
    const pins = this.getLayoutPins();
    const columnWindow = this.computeActiveColumnWindow(visibleCols, pins);
    const selectedCellKeys = new Set(
      this.getSelectedCellRange().map((c) => `${c.rowKey}::${c.columnKey}`)
    );
    if (this.findQuery && this.findDirty) this.recomputeFindMatches(false);

    renderTableBodySection({
      getOptions: () => this.options,
      getColumns: () => this.columns,
      getMessages: () => this.messages,
      isDestroyed: () => this.destroyed,
      loading: this.remoteModel?.isLoading() ?? false,
      loadFailed: Boolean(this.remoteModel?.getLastError()),
      scrollerEl: this.scrollerEl,
      viewportEl: this.viewportEl,
      rowEditBarEl: this.rowEditBarEl,
      displayRows: this.displayRows,
      visibleCols,
      pins,
      columnWindow,
      columnMaxValues: this.columnMaxValues,
      selectedRowKeys: this.selectedRowKeys,
      isRowSelected: (rowKey) => this.isRowSelected(rowKey),
      focusedDisplayIndex: this.focusedDisplayIndex,
      activeCell: this.activeCell,
      editingCell: this.editingCell,
      editingInitialChar: this.editingInitialChar,
      rowEditSession: this.rowEditSession,
      selectedCellKeys,
      findMatches: this.findMatches,
      findIndex: this.findIndex,
      draftChanges: this.draftChanges,
      flashedCells: this.flashedCells,
      conditionalFormats: this.conditionalFormats,
      conditionalFormatCtx: this.conditionalFormatCtx,
      rowHeight: this.rowHeight,
      rowLayout: this.rowLayout ?? undefined,
      overscan: this.overscan,
      selectColWidth: this.selectColWidth,
      dragColWidth: this.dragColWidth,
      showRowDragHandle: this.showRowDragHandle,
      canMoveRows: this.canMoveRows(),
      getColumnWidth: (col) => this.getColumnWidth(col),
      getDisplayRowKey: (row, idx) => this.getDisplayRowKey(row, idx),
      registerCleanup: (fn) => this.activeCellCleanups.push(fn),
      onToggleGroup: (groupKey) => this.toggleGroup(groupKey),
      onToggleRowSelect: (rowKey, checked) => this.toggleRowSelectionByKey(rowKey, checked),
      onMoveRowTo: (sourceRowKey, targetRowKey) => this.moveRowTo(sourceRowKey, targetRowKey),
      onCommitRowEdit: () => this.commitRowEdit(),
      onCancelRowEdit: () => this.cancelRowEdit(),
      onRowActivated: (displayIndex, row, dataIndex) => {
        this.focusedDisplayIndex = displayIndex;
        this.focusedRowKey = this.getDisplayRowKey(row, dataIndex);
        this.options.onRowClick?.(row, dataIndex);
        this.renderVisibleRows();
        this.emitStateChange();
      },
      setFocusLocation: (displayIndex, rowKey) => {
        this.focusedDisplayIndex = displayIndex;
        this.focusedRowKey = rowKey;
      },
      getCellRanges: () => this.cellRanges,
      getRangeAnchor: () => this.rangeAnchor,
      setCellRange: (anchor, focus) => this.setCellRange(anchor, focus),
      addCellRange: (anchor, focus) => this.addCellRange(anchor, focus),
      setCellRanges: (ranges) => this.setCellRanges(ranges),
      startCellEdit: (rowKey, columnKey) => this.startCellEdit(rowKey, columnKey),
      cancelCellEdit: () => this.cancelCellEdit(),
      fillRight: () => this.fillRight(),
      fillDown: () => this.fillDown(),
      openContextMenu: (ev, row, rowKey, col) => this.openContextMenu(ev, row, rowKey, col),
      findDataRowByKey: (rowKey) => this.findDataRowByKey(rowKey),
      findAdjacentEditableCell: (rowKey, columnKey, move) =>
        this.findAdjacentEditableCell(rowKey, columnKey, move),
      stageDraftChange: (rowKey, columnKey, nextValue) =>
        this.stageDraftChange(rowKey, columnKey, nextValue),
      commitCellChanges: (changes, recordHistory) => this.commitCellChanges(changes, recordHistory),
    });
  }
}
