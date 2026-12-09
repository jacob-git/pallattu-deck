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
import { buildTablePrintHtml, toCsv } from './csv.js';
import { toXlsx } from './xlsx.js';
import { formatTableCellValue, withTableLocale } from './format.js';
import { resolveTableMessages, type ResolvedTableMessages } from './messages.js';
import {
  PIVOT_KEY_FIELD,
  PIVOT_SUBTOTAL_FIELD,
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
import { renderTableViewport } from './render-body.js';
import { renderTableHeader } from './render-header.js';
import { buildRowHeightLayout, type RowHeightLayout } from './row-heights.js';
import {
  buildDisplayRows,
  clampColumnWidth,
  computePinnedOffsets,
  getTableCellValue,
  getTableRowKey,
  processTableRows,
  resolveTableColumns,
  type DisplayRow,
} from './row-model.js';
import {
  renderTableControls,
  renderTablePagination,
  renderTableTotalsRow,
} from './table-controls.js';
import { commitDraftChanges, stageDraftCellChange } from './table-drafts.js';
import { handleTableKeyDown, handleTablePaste, type TableKeyboardContext } from './table-keyboard.js';
import {
  openTableContextMenu,
  renderTableDraftBar,
  renderTableEditBanner,
  renderTablePinnedRecords,
} from './table-overlays.js';
import type {
  TableCalculatedColumn,
  TableCellChange,
  TableCellCoords,
  TableCellRange,
  TableColumn,
  TableColumnFilter,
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
  TableSort,
  TableState,
  TableXlsxExportOptions,
} from './types.js';

let nextViewportId = 0;

export class PallattuTable {
  private container: HTMLElement;
  private options: TableOptions;
  private messages: ResolvedTableMessages;
  private columns: TableColumn[] = [];
  private baseColumns: TableColumn[] = [];
  private calculatedColumns: TableCalculatedColumn[] = [];
  private calculatedColumnErrors = new Map<string, string>();
  private columnOrder: string[] = [];
  private columnWidths = new Map<string, number>();
  private columnMaxValues = new Map<string, number>();
  private hiddenColumns = new Set<string>();
  private pinnedRowKeys = new Set<string>();
  private rowOrder: string[] = [];
  private pinnedRecordsEl = document.createElement('div');
  private rowActionStatus = document.createElement('span');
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
  private expandedDetailKeys = new Set<string>();
  private totalsEl: HTMLElement;
  private contextMenuClose: (() => void) | null = null;

  private rootEl: HTMLElement;
  private controlsEl: HTMLElement;
  private pivotPanelEl: HTMLElement;
  private pivotConfig: TablePivotConfig | null = null;
  private pivotPanelOpen = false;
  private pivotResult: TablePivotResult | null = null;
  private filteredSourceRows: TableRow[] = [];
  private pivotLiveStatus = '';
  private searchInputEl: HTMLInputElement | null = null;
  private findQuery = '';
  private findMatches: Array<{ rowKey: string; columnKey: string; displayIndex: number }> = [];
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
  private cellCommitTracks = new Map<
    string,
    {
      acceptedValue: unknown;
      acceptedCommitId: number;
      pending: Array<{ commitId: number; nextValue: unknown }>;
    }
  >();

  constructor(container: HTMLElement, options: TableOptions) {
    this.container = container;
    this.options = options;
    this.messages = resolveTableMessages(options.messages);
    this.groupBy = options.groupBy;
    this.calculatedColumns = structuredClone(options.calculatedColumns ?? []);
    if (options.pivot) {
      this.pivotConfig = normalizePivotConfig(options.pivot);
    }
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

    this.rootEl = document.createElement('div');
    this.rootEl.className = 'pt-table-root';
    this.rootEl.style.display = 'flex';
    this.rootEl.style.flexDirection = 'column';
    this.rootEl.style.width = '100%';
    this.rootEl.style.height = '100%';
    this.rootEl.style.minHeight = '0';
    this.rootEl.style.fontFamily = 'var(--pd-font-family, inherit)';
    this.rootEl.style.color = 'var(--pd-text, #0f172a)';
    this.applyThemeAndDensity();

    this.controlsEl = document.createElement('div');
    this.controlsEl.style.display = 'flex';
    this.controlsEl.style.alignItems = 'center';
    this.controlsEl.style.justifyContent = 'space-between';
    this.controlsEl.style.flexWrap = 'wrap';
    this.controlsEl.style.gap = '8px';
    this.controlsEl.style.paddingBottom = '8px';

    this.pivotPanelEl = document.createElement('div');
    this.pivotPanelEl.style.display = 'none';

    this.countEl = document.createElement('span');
    this.countEl.style.fontSize = '12px';
    this.countEl.style.color = 'var(--pd-text-muted, #64748b)';

    this.summaryEl = document.createElement('span');
    this.summaryEl.className = 'pt-table-selection-summary';
    this.summaryEl.style.fontSize = '12px';
    this.summaryEl.style.color = 'var(--pd-accent, #2563eb)';
    this.summaryEl.style.display = 'none';

    this.editBannerEl = document.createElement('div');
    this.editBannerEl.className = 'pt-table-edit-banner';
    this.editBannerEl.setAttribute('role', 'alert');
    this.editBannerEl.style.display = 'none';
    this.editBannerEl.style.alignItems = 'center';
    this.editBannerEl.style.justifyContent = 'space-between';
    this.editBannerEl.style.flexWrap = 'wrap';
    this.editBannerEl.style.gap = '8px';
    this.editBannerEl.style.padding = '6px 10px';
    this.editBannerEl.style.marginBottom = '6px';
    this.editBannerEl.style.borderRadius = '6px';
    this.editBannerEl.style.fontSize = '12px';
    this.editBannerEl.style.color = 'var(--pd-text, #0f172a)';
    this.editBannerEl.style.border = '1px solid rgba(220, 38, 38, 0.35)';
    this.editBannerEl.style.background = 'rgba(220, 38, 38, 0.08)';

    this.draftBarEl = document.createElement('div');
    this.draftBarEl.className = 'pt-table-draft-bar';
    this.draftBarEl.setAttribute('data-pt-draft-bar', 'true');
    this.draftBarEl.setAttribute('role', 'status');
    this.draftBarEl.setAttribute('aria-live', 'polite');
    this.draftBarEl.style.display = 'none';
    this.draftBarEl.style.alignItems = 'center';
    this.draftBarEl.style.justifyContent = 'space-between';
    this.draftBarEl.style.flexWrap = 'wrap';
    this.draftBarEl.style.gap = '8px';
    this.draftBarEl.style.padding = '6px 10px';
    this.draftBarEl.style.marginBottom = '6px';
    this.draftBarEl.style.borderRadius = '6px';
    this.draftBarEl.style.fontSize = '12px';
    this.draftBarEl.style.border = '1px solid rgba(217, 119, 6, 0.35)';
    this.draftBarEl.style.background = 'rgba(245, 158, 11, 0.1)';
    this.draftBarEl.style.color = 'var(--pd-text, #0f172a)';

    this.scrollerEl = document.createElement('div');
    this.scrollerEl.className = 'pt-table-scroller';
    this.scrollerEl.tabIndex = 0;
    this.scrollerEl.setAttribute('role', 'grid');
    this.scrollerEl.setAttribute('aria-label', this.messages.gridLabel);
    this.scrollerEl.style.flex = '1';
    this.scrollerEl.style.minHeight = '0';
    this.scrollerEl.style.overflow = 'auto';
    this.scrollerEl.style.position = 'relative';
    this.scrollerEl.style.border = '1px solid var(--pd-border, #e2e8f0)';
    this.scrollerEl.style.borderRadius = '6px';
    this.scrollerEl.style.outline = 'none';

    this.headerWrapEl = document.createElement('div');
    this.headerWrapEl.setAttribute('role', 'rowgroup');
    this.headerWrapEl.style.position = 'sticky';
    this.headerWrapEl.style.top = '0';
    this.headerWrapEl.style.zIndex = '4';
    this.headerWrapEl.style.background = 'var(--pd-surface-subtle, #f1f5f9)';

    this.groupHeaderEl = document.createElement('div');
    this.groupHeaderEl.className = 'pt-table-group-header';
    this.groupHeaderEl.style.display = 'none';
    this.groupHeaderEl.style.background = 'var(--pd-surface-subtle, #f1f5f9)';

    this.headerEl = document.createElement('div');
    this.headerEl.className = 'pt-table-header';
    this.headerEl.setAttribute('role', 'row');
    this.headerEl.setAttribute('aria-rowindex', '1');
    this.headerEl.style.display = 'flex';
    this.headerEl.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
    this.headerEl.style.borderBottom = '1px solid var(--pd-border, #e2e8f0)';
    this.headerEl.style.fontWeight = '600';

    this.filterRowEl = document.createElement('div');
    this.filterRowEl.className = 'pt-table-filter-row';
    this.filterRowEl.style.display = 'none';
    this.filterRowEl.style.background = 'var(--pd-surface, #ffffff)';
    this.filterRowEl.style.borderBottom = '1px solid var(--pd-border, #e2e8f0)';

    this.headerWrapEl.append(this.groupHeaderEl, this.headerEl, this.filterRowEl);

    this.spacerEl = document.createElement('div');
    this.spacerEl.setAttribute('role', 'rowgroup');
    this.spacerEl.style.position = 'relative';

    this.viewportEl = document.createElement('div');
    this.viewportEl.id = 'pt-viewport-' + ++nextViewportId;
    this.viewportEl.className = 'pt-table-viewport';
    this.viewportEl.style.position = 'absolute';
    this.viewportEl.style.left = '0';
    this.viewportEl.style.right = '0';
    this.viewportEl.style.top = '0';

    this.totalsEl = document.createElement('div');
    this.totalsEl.setAttribute('data-pt-totals-row', 'true');
    this.totalsEl.setAttribute('role', 'row');
    this.totalsEl.style.display = 'none';
    this.totalsEl.style.alignItems = 'center';
    this.totalsEl.style.fontWeight = '600';
    this.totalsEl.style.fontSize = '12px';
    this.totalsEl.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
    this.totalsEl.style.borderTop = '1px solid var(--pd-border, #cbd5e1)';
    this.totalsEl.style.position = 'sticky';
    this.totalsEl.style.bottom = '0';
    this.totalsEl.style.zIndex = '3';
    this.totalsEl.style.height = '34px';

    this.spacerEl.appendChild(this.viewportEl);
    this.scrollerEl.append(this.headerWrapEl, this.spacerEl, this.totalsEl);

    this.remoteBannerEl = document.createElement('div');
    this.remoteBannerEl.setAttribute('data-pt-remote-banner', 'true');
    this.remoteBannerEl.setAttribute('role', 'status');
    this.remoteBannerEl.style.display = 'none';
    this.remoteBannerEl.style.alignItems = 'center';
    this.remoteBannerEl.style.justifyContent = 'space-between';
    this.remoteBannerEl.style.gap = '8px';
    this.remoteBannerEl.style.padding = '6px 10px';
    this.remoteBannerEl.style.marginBottom = '6px';
    this.remoteBannerEl.style.borderRadius = '6px';
    this.remoteBannerEl.style.fontSize = '12px';
    this.remoteBannerEl.style.background = 'rgba(239, 68, 68, 0.1)';
    this.remoteBannerEl.style.border = '1px solid rgba(239, 68, 68, 0.35)';
    this.remoteBannerEl.style.color = '#b91c1c';

    this.paginationEl = document.createElement('div');
    this.paginationEl.setAttribute('data-pt-pagination', 'true');
    this.paginationEl.style.display = 'none';
    this.paginationEl.style.alignItems = 'center';
    this.paginationEl.style.justifyContent = 'space-between';
    this.paginationEl.style.gap = '10px';
    this.paginationEl.style.paddingTop = '8px';
    this.paginationEl.style.fontSize = '12px';
    this.paginationEl.style.color = 'var(--pd-text-muted, #64748b)';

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

    this.pinnedRecordsEl.style.cssText = 'overflow:auto;max-height:30%;flex-shrink:0';
    this.pinnedRecordsEl.setAttribute('role', 'region');
    this.pinnedRecordsEl.setAttribute('aria-label', this.messages.pinnedRecords);
    this.pinnedRecordsEl.tabIndex = 0;
    this.pinnedRecordsEl.hidden = true;
    this.rowActionStatus.setAttribute('role', 'status');
    this.pinnedRecordsEl.style.cssText = 'max-height:35%;overflow:auto';
    this.rootEl.append(
      this.controlsEl,
      this.pivotPanelEl,
      this.draftBarEl,
      this.editBannerEl,
      this.remoteBannerEl,
      this.pinnedRecordsEl,
      this.scrollerEl,
      this.paginationEl
    );
    this.container.appendChild(this.rootEl);

    this.scrollerEl.addEventListener('scroll', this.handleScroll, { passive: true });
    this.scrollerEl.addEventListener('keydown', this.handleKeyDown);
    this.scrollerEl.addEventListener('paste', this.handlePaste);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.renderHeader();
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
  }

  update(nextOptions: TableOptions): void {
    const rowsChanged = nextOptions.rows !== this.options.rows;
    if (nextOptions.groupBy !== this.options.groupBy) this.groupBy = nextOptions.groupBy;
    if (nextOptions.calculatedColumns !== this.options.calculatedColumns) {
      this.calculatedColumns = structuredClone(nextOptions.calculatedColumns ?? []);
    }
    if (nextOptions.pivot !== this.options.pivot) {
      this.pivotConfig = nextOptions.pivot ? normalizePivotConfig(nextOptions.pivot) : null;
    }
    this.options = nextOptions;
    this.messages = resolveTableMessages(nextOptions.messages);
    this.scrollerEl.setAttribute('aria-label', this.messages.gridLabel);
    this.pinnedRecordsEl.setAttribute('aria-label', this.messages.pinnedRecords);
    if (rowsChanged) {
      this.dataEpoch += 1;
      this.cellCommitTracks.clear();
      this.editingCell = null;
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
  }

  setRows(rows: TableRow[]): void {
    this.dataEpoch += 1;
    this.cellCommitTracks.clear();
    this.draftChanges.clear();
    this.lastDraftStatusText = null;
    this.editingCell = null;
    this.options = { ...this.options, rows };
    this.resolveColumns();
    this.syncColumnOrderWithColumns();
    this.recomputeRows();
    this.renderDraftBar();
    this.renderHeader();
    this.renderVisibleRows();
    this.renderTotalsRow();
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
    this.options = { ...this.options, rows: result.rows };
    this.resolveColumns();
    this.syncColumnOrderWithColumns();
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
    return { added: result.added, updated: result.updated, removed: result.removed };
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
    const columnFilters: Record<string, TableColumnFilter> = {};
    for (const [k, v] of this.columnFilterValues.entries()) {
      columnFilters[k] = v;
    }
    const columnWidths: Record<string, number> = {};
    for (const [k, v] of this.columnWidths.entries()) {
      columnWidths[k] = v;
    }
    const pinnedColumns: Record<string, 'left' | 'right'> = {};
    for (const [k, v] of this.pinnedColumns.entries()) {
      pinnedColumns[k] = v;
    }
    return {
      version: 1,
      sorts: this.sorts.map((s) => ({ ...s })),
      searchQuery: this.searchQuery,
      columnFilters,
      filterExpression: structuredClone(this.filterExpression),
      columnOrder: [...this.columnOrder],
      columnWidths,
      hiddenColumns: [...this.hiddenColumns],
      pinnedColumns,
      pinnedRowKeys: [...this.pinnedRowKeys],
      rowOrder: [...this.rowOrder],
      selectedRowKeys: [...this.selectedRowKeys],
      ...(this.calculatedColumns.length || this.options.editableCalculatedColumns || this.options.calculatedColumns
        ? { calculatedColumns: this.getCalculatedColumns() }
        : {}),
      ...(this.selectionMode === 'allMatching'
        ? {
            selectionMode: 'allMatching' as const,
            excludedRowKeys: [...this.excludedRowKeys],
          }
        : {}),
      focusedRowKey: this.focusedRowKey,
      collapsedGroups: [...this.collapsedGroups],
      ...(this.groupBy !== undefined ? { groupBy: this.groupBy } : {}),
      ...(this.pivotConfig ? { pivot: normalizePivotConfig(this.pivotConfig) } : {}),
    };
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
    this.emitFilterChange();
  }

  setColumnOrder(order: string[]): void {
    const valid = new Set(this.columns.map((c) => c.key));
    const next = order.filter((k) => valid.has(k));
    for (const col of this.columns) {
      if (!next.includes(col.key)) next.push(col.key);
    }
    this.columnOrder = next;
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
    const ordered = this.getOrderedLocalRows();
    const sourceIndices = new Map(this.options.rows.map((row, index) => [row, index]));
    const keys = ordered.map(row => {
      const index = sourceIndices.get(row)!;
      const field = this.options.rowKey;
      if (typeof field !== 'function') {
        const value = row[field ?? 'id'];
        if (value === undefined || value === null || value === '') return null;
      }
      return getTableRowKey(this.options, row, index);
    });
    if (new Set(keys).size !== keys.length || keys.includes(null)) return false;
    const visible = this.processedRows.map(row => getTableRowKey(this.options, row, sourceIndices.get(row)!));
    const position = visible.indexOf(rowKey);
    if (position < 0) return false;
    const neighbor = visible[position + (direction === 'up' ? -1 : 1)];
    if (neighbor === undefined) return false;
    const from = keys.indexOf(rowKey);
    const to = keys.indexOf(neighbor);
    [keys[from], keys[to]] = [keys[to]!, keys[from]!];
    this.rowOrder = keys.filter((key): key is string => key !== null);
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
    if (!this.rowOrder.length) return this.options.rows;
    const rank = new Map(this.rowOrder.map((key, index) => [key, index]));
    const ranked = this.options.rows.map((row, index) => ({
      row,
      rank: rank.get(getTableRowKey(this.options, row, index)) ?? Infinity,
    }));
    ranked.sort((a, b) => a.rank === b.rank ? 0 : a.rank - b.rank);
    return ranked.map(entry => entry.row);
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

  exportCsv(options?: TableCsvExportOptions): string {
    const scope = options?.scope ?? 'filtered';
    const rows =
      scope === 'selected'
        ? this.getSelectedRows()
        : scope === 'all'
          ? this.options.rows
          : this.processedRows;
    return toCsv(rows, this.getVisibleColumns(), {
      escapeFormulas: options?.escapeFormulas ?? true,
    });
  }

  exportXlsx(options?: TableXlsxExportOptions): Uint8Array {
    const scope = options?.scope ?? 'filtered';
    const baseRows =
      scope === 'selected'
        ? this.getSelectedRows()
        : scope === 'all'
          ? this.options.rows
          : this.processedRows;
    const rows = this.isPivotActive()
      ? baseRows.filter((row) => !row[PIVOT_SUBTOTAL_FIELD])
      : baseRows;
    return toXlsx(rows, this.getVisibleColumns(), {
      sheetName: options?.sheetName ?? this.messages.exportTitle,
      includeTotals: options?.includeTotals ?? Boolean(this.options.pinnedTotals),
      escapeFormulas: options?.escapeFormulas ?? true,
    });
  }

  downloadXlsx(filename = 'pallattu-table.xlsx', options?: TableXlsxExportOptions): Uint8Array {
    const bytes = this.exportXlsx(options);
    if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.click();
      URL.revokeObjectURL(url);
    }
    return bytes;
  }

  buildPrintHtml(title = this.messages.exportTitle, scope: 'filtered' | 'selected' | 'all' = 'filtered'): string {
    const rows =
      scope === 'selected'
        ? this.getSelectedRows()
        : scope === 'all'
          ? this.options.rows
          : this.processedRows;
    return buildTablePrintHtml(rows, this.getVisibleColumns(), title);
  }

  resize(): void {
    this.renderVisibleRows();
  }

  destroy(): void {
    this.closeContextMenu();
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

  startCellEdit(rowKey: string, columnKey: string): boolean {
    if (this.isPivotActive()) return false;
    const col = this.columns.find((c) => c.key === columnKey);
    const rowEntry = this.findDataRowByKey(rowKey);
    if (!col || !rowEntry) return false;
    if (!isColumnEditable(this.options, col, rowEntry.row)) return false;
    this.activeCell = { rowKey, columnKey };
    this.rangeAnchor = { rowKey, columnKey };
    this.editingCell = { rowKey, columnKey };
    this.renderVisibleRows();
    return true;
  }

  cancelCellEdit(): void {
    if (!this.editingCell) return;
    this.editingCell = null;
    this.renderVisibleRows();
    this.scrollerEl.focus();
  }

  private getEffectiveCellValue(track: {
    acceptedValue: unknown;
    acceptedCommitId: number;
    pending: Array<{ commitId: number; nextValue: unknown }>;
  }): unknown {
    for (let i = track.pending.length - 1; i >= 0; i--) {
      const entry = track.pending[i]!;
      if (entry.commitId > track.acceptedCommitId) {
        return entry.nextValue;
      }
    }
    return track.acceptedValue;
  }

  async commitCellChanges(
    changes: TableCellChange[],
    recordHistory = true
  ): Promise<boolean> {
    if (changes.length === 0 || this.destroyed) return true;
    const commitId = ++this.commitSeq;
    const epoch = this.dataEpoch;
    const mutate = Boolean(this.options.mutateRows);

    for (const ch of changes) {
      const key = `${ch.rowKey}\0${ch.columnKey}`;
      let track = this.cellCommitTracks.get(key);
      if (!track) {
        const currentEntry = this.findDataRowByKey(ch.rowKey);
        const currentVal = currentEntry ? currentEntry.row[ch.columnKey] : ch.previousValue;
        track = {
          acceptedValue: currentVal,
          acceptedCommitId: 0,
          pending: [],
        };
        this.cellCommitTracks.set(key, track);
      }
      track.pending.push({ commitId, nextValue: ch.nextValue });
    }

    const nextRows = applyChangesToRows(this.options.rows, this.options, changes, mutate);

    this.options = { ...this.options, rows: nextRows };
    this.editingCell = null;
    this.clearEditBanner();
    this.recomputeRows();
    this.renderVisibleRows();

    if (this.options.onBeforeEditCommit) {
      try {
        const allowed = await this.options.onBeforeEditCommit(changes);
        if (this.destroyed || epoch !== this.dataEpoch) {
          return false;
        }
        if (allowed === false) {
          throw new Error(this.messages.editRejected);
        }
      } catch (err) {
        if (this.destroyed || epoch !== this.dataEpoch) {
          return false;
        }
        const error = err instanceof Error ? err : new Error(String(err));
        const reconciliationChanges: TableCellChange[] = [];

        for (const ch of changes) {
          const key = `${ch.rowKey}\0${ch.columnKey}`;
          const track = this.cellCommitTracks.get(key);
          if (!track) continue;
          track.pending = track.pending.filter((p) => p.commitId !== commitId);
          const desiredValue = this.getEffectiveCellValue(track);
          if (track.pending.length === 0) {
            this.cellCommitTracks.delete(key);
          }
          const currentEntry = this.findDataRowByKey(ch.rowKey);
          const currentVal = currentEntry ? currentEntry.row[ch.columnKey] : ch.nextValue;
          if (currentVal !== desiredValue) {
            reconciliationChanges.push({
              ...ch,
              previousValue: currentVal,
              nextValue: desiredValue,
            });
          }
        }

        if (reconciliationChanges.length > 0) {
          const rolledBack = applyChangesToRows(
            this.options.rows,
            this.options,
            reconciliationChanges,
            mutate
          );
          this.options = { ...this.options, rows: rolledBack };
        }
        this.lastFailedBatch = changes;
        this.lastEditError = error.message;
        this.recomputeRows();
        this.renderVisibleRows();
        this.renderEditBanner();
        this.options.onEditError?.(error, changes);
        return false;
      }
    }

    if (this.destroyed || epoch !== this.dataEpoch) {
      return false;
    }

    const acceptedChanges: TableCellChange[] = [];
    const displayUpdates: TableCellChange[] = [];

    for (const ch of changes) {
      const key = `${ch.rowKey}\0${ch.columnKey}`;
      const track = this.cellCommitTracks.get(key);
      if (!track) {
        acceptedChanges.push(ch);
        continue;
      }
      track.pending = track.pending.filter((p) => p.commitId !== commitId);
      if (commitId > track.acceptedCommitId) {
        const prevAccepted = track.acceptedValue;
        track.acceptedValue = ch.nextValue;
        track.acceptedCommitId = commitId;
        acceptedChanges.push({
          ...ch,
          previousValue: prevAccepted,
          nextValue: ch.nextValue,
        });
      }
      const desiredValue = this.getEffectiveCellValue(track);
      if (track.pending.length === 0) {
        this.cellCommitTracks.delete(key);
      }
      const currentEntry = this.findDataRowByKey(ch.rowKey);
      const currentVal = currentEntry ? currentEntry.row[ch.columnKey] : ch.nextValue;
      if (currentVal !== desiredValue) {
        displayUpdates.push({
          ...ch,
          previousValue: currentVal,
          nextValue: desiredValue,
        });
      }
    }

    if (displayUpdates.length > 0) {
      this.options = {
        ...this.options,
        rows: applyChangesToRows(this.options.rows, this.options, displayUpdates, mutate),
      };
      this.recomputeRows();
      this.renderVisibleRows();
    }

    this.lastFailedBatch = null;
    this.lastEditError = null;
    if (recordHistory && acceptedChanges.length > 0) {
      this.editHistory.push(acceptedChanges);
    }
    if (acceptedChanges.length > 0) {
      this.options.onCellEdit?.(acceptedChanges);
    }
    this.updateSelectionSummary();
    return true;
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

  copySelectionToTsv(): string {
    return buildSelectionTsv(
      this.getSelectedCellRange(),
      this.columns,
      (rk) => this.findDataRowByKey(rk)
    );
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
    this.findMatches = [];
    this.findIndex = -1;
    if (this.findQuery) {
      const cols = this.getVisibleColumns();
      this.displayRows.forEach((entry, displayIndex) => {
        if (entry.kind !== 'data') return;
        const rowKey = getTableRowKey(this.options, entry.row, entry.dataIndex);
        for (const col of cols) {
          const raw = getTableCellValue(entry.row, col);
          const text = col.format
            ? col.format(raw, entry.row)
            : col.valueFormat
              ? formatTableCellValue(raw, col.valueFormat)
              : raw === null || raw === undefined
                ? ''
                : String(raw);
          if (text.toLowerCase().includes(this.findQuery)) {
            this.findMatches.push({ rowKey, columnKey: col.key, displayIndex });
          }
        }
      });
      if (prev) {
        this.findIndex = this.findMatches.findIndex(
          (m) => m.rowKey === prev.rowKey && m.columnKey === prev.columnKey
        );
      }
    }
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
    if (!this.findStatusEl) return;
    const n = this.findMatches.length;
    this.findStatusEl.textContent = !this.findQuery
      ? ''
      : n === 0
        ? this.messages.findNoMatches
        : this.messages.findPosition(this.formatCount(this.findIndex + 1), this.formatCount(n));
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

    this.sorts = this.sorts.filter((sort) => !removed.has(sort.key));
    for (const key of removed) {
      this.columnFilterValues.delete(key);
      this.columnWidths.delete(key);
      this.hiddenColumns.delete(key);
      this.pinnedColumns.delete(key);
    }
    const prune = (expression: TableFilterExpression): TableFilterExpression | null => {
      if (!('join' in expression)) return removed.has(expression.field) ? null : expression;
      const conditions = expression.conditions.map(prune).filter((condition) => condition !== null);
      return conditions.length ? { ...expression, conditions } : null;
    };
    if (this.filterExpression) this.filterExpression = prune(this.filterExpression);
    if (this.activeCell && removed.has(this.activeCell.columnKey)) this.activeCell = null;
    if (this.rangeAnchor && removed.has(this.rangeAnchor.columnKey)) this.rangeAnchor = null;
    this.cellRanges = this.cellRanges.filter((range) => !removed.has(range.start.columnKey) && !removed.has(range.end.columnKey));
    if (this.pivotConfig) {
      this.pivotConfig = {
        ...this.pivotConfig,
        rowFields: this.pivotConfig.rowFields.filter((key) => !removed.has(key)),
        columnFields: this.pivotConfig.columnFields.filter((key) => !removed.has(key)),
        values: this.pivotConfig.values.filter((v) => !removed.has(v.field)),
      };
    }
  }

  private syncColumnOrderWithColumns(): void {
    const valid = new Set(this.columns.map((c) => c.key));
    const filtered = this.columnOrder.filter((k) => valid.has(k));
    for (const col of this.columns) {
      if (!filtered.includes(col.key)) filtered.push(col.key);
    }
    this.columnOrder = filtered;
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
    this.emitSelectionChange();
    this.emitStateChange();
  }

  private emitStateChange(): void {
    this.options.onStateChange?.(this.getState());
  }

  private emitFilterChange(): void {
    const filters: Record<string, TableColumnFilter> = {};
    for (const [k, v] of this.columnFilterValues.entries()) filters[k] = v;
    this.options.onFilterChange?.(filters, this.searchQuery);
    this.emitStateChange();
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
      },
      {
        onSearchInput: (query) => {
          this.searchQuery = query;
          this.resetAllMatchingSelectionOnFilterChange();
          this.scrollerEl.scrollTop = 0;
          this.recomputeRows();
          this.renderHeader();
          this.renderVisibleRows();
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
        onDownloadCsv: () => {
          this.downloadCsv();
        },
      }
    );
    this.searchInputEl = els.searchInputEl;
    this.findStatusEl = els.findStatusEl;
    this.rowActionButtons = els.rowActionButtons;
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
    const csv = this.exportCsv();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = this.options.exportFilename ?? 'pallattu-table.csv';
    link.click();
    URL.revokeObjectURL(url);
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
      }
    );
    this.rebuildRowLayout();
    const colCount = this.getVisibleColumns().length + (this.options.selectable ? 1 : 0);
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
    renderTableTotalsRow(this.totalsEl, {
      pivotActive: this.isPivotActive(),
      pivotConfig: this.pivotConfig,
      pivotResult: this.pivotResult,
      pinnedTotals: Boolean(this.options.pinnedTotals),
      hasRemoteModel: Boolean(this.remoteModel),
      remoteAggs: this.remoteModel ? this.remoteModel.getGrandAggregates() : null,
      remoteTotalRows: this.remoteModel ? this.remoteModel.getTotalRows() : 0,
      processedRows: this.processedRows,
      visibleCols: this.getVisibleColumns(),
      activePins: this.getLayoutPins(),
      selectable: Boolean(this.options.selectable),
      selectColWidth: this.selectColWidth,
      totalWidth: this.getTotalWidth(),
      scrollerClientWidth: this.scrollerEl.clientWidth,
      getColumnWidth: (col) => this.getColumnWidth(col),
      formatCount: (count) => this.formatCount(count),
      messages: this.messages,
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
    const opened = openTableContextMenu(ev, row, rowKey, column, {
      options: this.options,
      isDetailExpanded: this.expandedDetailKeys.has(rowKey),
      onSetColumnFilter: (key, filter) => this.setColumnFilter(key, filter),
      onToggleRowDetail: (rk) => this.toggleRowDetail(rk),
      onClosed: () => {
        this.contextMenuClose = null;
      },
    });
    if (opened) {
      this.contextMenuClose = opened.close;
    }
  }

  private renderHeader(): void {
    const visibleCols = this.getVisibleColumns();
    const pins = this.getLayoutPins();
    const columnWindow = this.computeActiveColumnWindow(visibleCols, pins);
    const { leftOffsets, rightOffsets } = computePinnedOffsets(
      visibleCols,
      pins,
      this.selectColWidth,
      (col) => this.getColumnWidth(col)
    );
    const totalWidth = Math.max(this.getTotalWidth(), this.scrollerEl.clientWidth);

    renderTableHeader({
      options: this.options,
      messages: this.messages,
      headerWrapEl: this.headerWrapEl,
      groupHeaderEl: this.groupHeaderEl,
      headerEl: this.headerEl,
      filterRowEl: this.filterRowEl,
      visibleCols,
      columnWindow,
      leftOffsets,
      rightOffsets,
      totalWidth,
      selectColWidth: this.selectColWidth,
      processedRows: this.processedRows,
      totalMatchingRows: this.getTotalMatchingRows(),
      selectedRowKeys: this.selectedRowKeys,
      selectionMode: this.selectionMode,
      excludedRowKeys: this.excludedRowKeys,
      sorts: this.sorts,
      columnFilterValues: this.columnFilterValues,
      pivotActive: this.isPivotActive(),
      getColumnWidth: (col) => this.getColumnWidth(col),
      onColumnResize: (colKey, nextWidth) => this.setColumnWidth(colKey, nextWidth),
      onToggleSelectAll: (checked) => {
        if (this.remoteModel) {
          if (checked) {
            this.selectAllMatching();
          } else {
            this.clearSelection();
          }
          return;
        }
        this.selectionMode = 'explicit';
        this.excludedRowKeys.clear();
        if (checked) {
          this.processedRows.forEach((row, idx) =>
            this.selectedRowKeys.add(this.getDisplayRowKey(row, idx))
          );
        } else {
          this.selectedRowKeys.clear();
        }
        this.updateCountText();
        this.renderHeader();
        this.renderVisibleRows();
        this.emitSelectionChange();
        this.emitStateChange();
      },
      onSortChange: (colKey, shiftKey) => {
        const existingIdx = this.sorts.findIndex((s) => s.key === colKey);
        if (shiftKey) {
          if (existingIdx === -1) {
            this.sorts = [...this.sorts, { key: colKey, direction: 'asc' }];
          } else if (this.sorts[existingIdx]!.direction === 'asc') {
            this.sorts = this.sorts.map((s, idx) =>
              idx === existingIdx ? { ...s, direction: 'desc' } : s
            );
          } else {
            this.sorts = this.sorts.filter((_, idx) => idx !== existingIdx);
          }
        } else {
          if (existingIdx === -1 || this.sorts.length > 1) {
            this.sorts = [{ key: colKey, direction: 'asc' }];
          } else if (this.sorts[0]!.direction === 'asc') {
            this.sorts = [{ key: colKey, direction: 'desc' }];
          } else {
            this.sorts = [];
          }
        }
        this.recomputeRows();
        this.renderHeader();
        this.renderVisibleRows();
        this.options.onSortChange?.(this.sorts.map((s) => ({ ...s })));
        this.emitStateChange();
      },
      onColumnFilterChange: (colKey, value) => {
        if (value === '') this.columnFilterValues.delete(colKey);
        else this.columnFilterValues.set(colKey, value);
        this.resetAllMatchingSelectionOnFilterChange();
        this.scrollerEl.scrollTop = 0;
        this.recomputeRows();
        this.renderHeader();
        this.renderVisibleRows();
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
    return {
      displayRows: this.displayRows,
      editingCell: this.editingCell,
      activeCell: this.activeCell,
      rangeAnchor: this.rangeAnchor,
      focusedDisplayIndex: this.focusedDisplayIndex,
      options: this.options,
      isRtl: this.rootEl.dir === 'rtl',
      getVisibleColumns: () => this.getVisibleColumns(),
      copySelectionToTsv: () => this.copySelectionToTsv(),
      pasteTsv: (text) => this.pasteTsv(text),
      undoEdit: () => this.undoEdit(),
      redoEdit: () => this.redoEdit(),
      fillDown: () => this.fillDown(),
      fillRight: () => this.fillRight(),
      startCellEdit: (rk, ck) => this.startCellEdit(rk, ck),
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
    if (this.collapsedGroups.has(groupKey)) {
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
    if (this.pinnedColumns.has(key)) return;
    let offset = 0;
    let columnStart = 0;
    let columnWidth = 0;
    let pinnedWidth = this.selectColWidth;
    for (const column of columns) {
      const width = this.getColumnWidth(column);
      if (this.pinnedColumns.has(column.key)) {
        pinnedWidth += width;
      } else {
        if (column.key === key) {
          columnStart = offset;
          columnWidth = width;
        }
        offset += width;
      }
    }
    const direction = this.options.dir === 'rtl' ? -1 : 1;
    const start = Math.max(0, this.scrollerEl.scrollLeft * direction);
    const available = Math.max(0, this.scrollerEl.clientWidth - pinnedWidth);
    if (columnStart < start || columnWidth > available) {
      this.scrollerEl.scrollLeft = columnStart * direction;
    } else if (columnStart + columnWidth > start + available) {
      this.scrollerEl.scrollLeft = (columnStart + columnWidth - available) * direction;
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

  private renderVisibleRows(updatePins = true): void {
    if (updatePins && (this.pinnedRowKeys.size || this.pinnedRecordsSignature)) this.renderPinnedRecords();
    this.updateRowActionButtons();
    this.runCellCleanups();
    const visibleCols = this.getVisibleColumns();
    const pins = this.getLayoutPins();
    const columnWindow = this.computeActiveColumnWindow(visibleCols, pins);
    const { leftOffsets, rightOffsets } = computePinnedOffsets(
      visibleCols,
      pins,
      this.selectColWidth,
      (col) => this.getColumnWidth(col)
    );
    const selectedCellKeys = new Set(
      this.getSelectedCellRange().map((c) => `${c.rowKey}::${c.columnKey}`)
    );
    if (this.findQuery && this.findDirty) this.recomputeFindMatches(false);
    const findMatchKeys = this.findMatches.length
      ? new Set(this.findMatches.map((m) => `${m.rowKey}::${m.columnKey}`))
      : undefined;
    const activeFind = this.findMatches[this.findIndex];
    const activeFindKey = activeFind ? `${activeFind.rowKey}::${activeFind.columnKey}` : null;

    renderTableViewport({
      options: this.options,
      messages: this.messages,
      loading: this.remoteModel?.isLoading() ?? false,
      loadFailed: Boolean(this.remoteModel?.getLastError()),
      scrollerEl: this.scrollerEl,
      viewportEl: this.viewportEl,
      displayRows: this.displayRows,
      visibleCols,
      columnWindow,
      leftOffsets,
      rightOffsets,
      columnMaxValues: this.columnMaxValues,
      selectedRowKeys: this.selectedRowKeys,
      isRowSelected: (rowKey) => this.isRowSelected(rowKey),
      focusedDisplayIndex: this.focusedDisplayIndex,
      activeCell: this.activeCell,
      editingCell: this.editingCell,
      selectedCellKeys,
      findMatchKeys,
      activeFindKey,
      draftChanges: this.draftChanges.size > 0 ? this.draftChanges : undefined,
      rowHeight: this.rowHeight,
      rowLayout: this.rowLayout ?? undefined,
      overscan: this.overscan,
      selectColWidth: this.selectColWidth,
      getColumnWidth: (col) => this.getColumnWidth(col),
      getRowKey: (row, idx) => this.getDisplayRowKey(row, idx),
      registerCleanup: (fn) => this.activeCellCleanups.push(fn),
      onToggleGroup: (groupKey) => this.toggleGroup(groupKey),
      onToggleRowSelect: (rowKey, checked) => {
        this.toggleRowSelectionByKey(rowKey, checked);
      },
      onRowActivate: (displayIndex, row, dataIndex) => {
        this.focusedDisplayIndex = displayIndex;
        this.focusedRowKey = this.getDisplayRowKey(row, dataIndex);
        this.options.onRowClick?.(row, dataIndex);
        this.renderVisibleRows();
        this.emitStateChange();
      },
      onCellClick: (rowKey, columnKey, displayIndex, shiftKey, addRange) => {
        this.focusedDisplayIndex = displayIndex;
        this.focusedRowKey = rowKey;
        const nextCell = { rowKey, columnKey };
        if (addRange && this.cellRanges.length > 0) {
          this.addCellRange(nextCell, nextCell);
        } else if (shiftKey && this.rangeAnchor) {
          if (this.cellRanges.length > 1) {
            const updated = this.cellRanges.slice(0, -1);
            updated.push({ start: this.rangeAnchor, end: nextCell });
            this.setCellRanges(updated);
          } else {
            this.setCellRange(this.rangeAnchor, nextCell);
          }
        } else {
          this.setCellRange(nextCell, nextCell);
        }
      },
      onCellDoubleClick: (rowKey, columnKey) => {
        this.startCellEdit(rowKey, columnKey);
      },
      onFillHandleDrop: (sourceRowKey, sourceColKey, targetRowKey, targetColKey) => {
        this.setCellRange(
          { rowKey: sourceRowKey, columnKey: sourceColKey },
          { rowKey: targetRowKey, columnKey: targetColKey }
        );
        if (targetColKey !== sourceColKey && targetRowKey === sourceRowKey) {
          void this.fillRight();
        } else if (targetRowKey !== sourceRowKey && targetColKey === sourceColKey) {
          void this.fillDown();
        } else if (targetRowKey !== sourceRowKey && targetColKey !== sourceColKey) {
          void this.fillDown().then(() => this.fillRight());
        }
      },
      onCellContextMenu: (ev, row, rowKey, col) => {
        this.openContextMenu(ev, row, rowKey, col);
      },
      onEditorCommit: (rowKey, columnKey, nextValue) => {
        const entry = this.findDataRowByKey(rowKey);
        if (!entry) {
          this.cancelCellEdit();
          return;
        }
        if (this.options.editMode === 'batch') {
          this.stageDraftChange(rowKey, columnKey, nextValue);
          return;
        }
        const prevValue = entry.row[columnKey];
        if (prevValue === nextValue) {
          this.cancelCellEdit();
          return;
        }
        void this.commitCellChanges(
          [
            {
              rowKey,
              columnKey,
              previousValue: prevValue,
              nextValue,
              row: entry.row,
            },
          ],
          true
        );
      },
      onEditorCancel: () => this.cancelCellEdit(),
    });
  }
}
