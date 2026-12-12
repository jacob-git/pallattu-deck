import { openColumnFilterPopover, renderActiveFilterChips } from './filter-popover.js';
import { openColumnHeaderMenu } from './header-interactions.js';
import type { ResolvedTableMessages } from './messages.js';
import { renderGroupPanel, renderSideBar, renderStatusBar } from './panels.js';
import type { TablePivotResult } from './pivot-engine.js';
import { renderRowEditBar, type RowEditSession } from './row-editing.js';
import { computePinnedOffsets } from './row-model.js';
import { renderTableTotalsRow } from './table-controls.js';
import { openTableContextMenu, renderTablePinnedBottomRows } from './table-overlays.js';
import type {
  TableColumn,
  TableColumnFilter,
  TableFilterExpression,
  TableOptions,
  TablePinPosition,
  TablePivotConfig,
  TableRemoteDistinctValueItem,
  TableRow,
  TableSelectionSummary,
  TableSideBarPanelId,
  TableSort,
} from './types.js';

export interface TableTotalsRenderDeps {
  pinnedBottomEl: HTMLElement;
  totalsEl: HTMLElement;
  options: TableOptions;
  messages: ResolvedTableMessages;
  visibleCols: TableColumn[];
  pins: ReadonlyMap<string, 'left' | 'right'>;
  pivotActive: boolean;
  pivotConfig: TablePivotConfig | null;
  pivotResult: TablePivotResult | null;
  hasRemoteModel: boolean;
  remoteAggs: Record<string, number> | null;
  remoteTotalRows: number;
  processedRows: TableRow[];
  selectColWidth: number;
  dragColWidth: number;
  showRowDragHandle: boolean;
  totalWidth: number;
  scrollerClientWidth: number;
  getColumnWidth: (col: TableColumn) => number;
  formatCount: (count: number) => string;
}

export interface TableWorkspacePanelsDeps {
  options: TableOptions;
  messages: ResolvedTableMessages;
  bodyWrapEl: HTMLElement;
  groupPanelEl: HTMLElement;
  filterChipsEl: HTMLElement;
  rowEditBarEl: HTMLElement;
  sideBarEl: HTMLElement;
  statusBarEl: HTMLElement;
  deleteSelectedBtn: HTMLButtonElement | null;
  columns: TableColumn[];
  baseColumns: TableColumn[];
  columnOrder: string[];
  hiddenColumns: ReadonlySet<string>;
  pinnedColumns: ReadonlyMap<string, 'left' | 'right'>;
  columnFilters: ReadonlyMap<string, TableColumnFilter>;
  groupBy: string | string[] | undefined;
  filterExpression: TableFilterExpression | null;
  rowEditSession: RowEditSession | null;
  sideBarActivePanel: TableSideBarPanelId | null;
  hasRemoteModel: boolean;
  pivotConfig: TablePivotConfig | null;
  pivotLiveStatus: string;
  totalRows: number;
  filteredRows: number;
  selectedRows: number;
  selectionSummary: TableSelectionSummary;
  formatCount: (count: number) => string;
  onSetGroupBy: (fields: string[]) => void;
  onRemoveColumnFilter: (key: string) => void;
  onClearFilterExpression: () => void;
  onClearAllFilters: () => void;
  onCommitRowEdit: () => void;
  onCancelRowEdit: () => void;
  onSelectSidePanel: (panel: TableSideBarPanelId | null) => void;
  onSetColumnVisibility: (key: string, visible: boolean) => void;
  onMoveColumn: (key: string, toIndex: number) => void;
  onSetColumnPin: (key: string, pin: TablePinPosition) => void;
  onFitColumnsToContent: () => void;
  onFitColumnsToViewport: () => void;
  onOpenFilterPopover: (colKey: string, anchorEl: HTMLElement) => void;
  onPivotChange: (next: TablePivotConfig, announcement: string) => void;
}

/** Renders sticky pinned bottom rows and aggregate totals footer row. */
export function renderTableTotalsAndPinnedBottom(deps: TableTotalsRenderDeps): void {
  const { leftOffsets, rightOffsets } = computePinnedOffsets(
    deps.visibleCols,
    deps.pins,
    deps.dragColWidth + deps.selectColWidth,
    deps.getColumnWidth
  );
  renderTablePinnedBottomRows(deps.pinnedBottomEl, {
    rows: deps.pivotActive ? undefined : deps.options.pinnedBottomRows,
    visibleCols: deps.visibleCols,
    activePins: deps.pins,
    leftOffsets,
    rightOffsets,
    selectable: Boolean(deps.options.selectable),
    selectColWidth: deps.selectColWidth,
    showRowDragHandle: deps.showRowDragHandle,
    dragColWidth: deps.dragColWidth,
    totalWidth: deps.totalWidth,
    scrollerClientWidth: deps.scrollerClientWidth,
    getColumnWidth: deps.getColumnWidth,
  });
  renderTableTotalsRow(deps.totalsEl, {
    pivotActive: deps.pivotActive,
    pivotConfig: deps.pivotConfig,
    pivotResult: deps.pivotResult,
    pinnedTotals: Boolean(deps.options.pinnedTotals),
    hasRemoteModel: deps.hasRemoteModel,
    remoteAggs: deps.remoteAggs,
    remoteTotalRows: deps.remoteTotalRows,
    processedRows: deps.processedRows,
    visibleCols: deps.visibleCols,
    activePins: deps.pins,
    selectable: Boolean(deps.options.selectable),
    selectColWidth: deps.selectColWidth,
    dragColWidth: deps.dragColWidth,
    totalWidth: deps.totalWidth,
    scrollerClientWidth: deps.scrollerClientWidth,
    getColumnWidth: deps.getColumnWidth,
    formatCount: deps.formatCount,
    messages: deps.messages,
  });
}

/** Syncs the Group Panel, Active Filter Chips, Row Edit Bar, Side Bar, and Status Bar. */
export function syncTableWorkspacePanels(deps: TableWorkspacePanelsDeps): void {
  if (deps.deleteSelectedBtn) {
    deps.deleteSelectedBtn.disabled = deps.selectedRows === 0;
  }
  const sidePos = typeof deps.options.sideBar === 'object' ? deps.options.sideBar?.position : 'right';
  deps.bodyWrapEl.style.flexDirection = sidePos === 'left' ? 'row-reverse' : 'row';

  renderGroupPanel(deps.groupPanelEl, {
    enabled: Boolean(deps.options.groupPanel),
    hasRemoteModel: deps.hasRemoteModel,
    columns: deps.columns,
    groupBy: deps.groupBy,
    messages: deps.messages,
    onSetGroupBy: deps.onSetGroupBy,
  });

  renderActiveFilterChips(deps.filterChipsEl, {
    columns: deps.columns,
    columnFilters: deps.columnFilters,
    hasFilterExpression: Boolean(deps.filterExpression),
    messages: deps.messages,
    onRemoveColumnFilter: deps.onRemoveColumnFilter,
    onClearFilterExpression: deps.onClearFilterExpression,
    onClearAll: deps.onClearAllFilters,
  });

  renderRowEditBar(deps.rowEditBarEl, deps.rowEditSession, deps.messages, {
    onSave: deps.onCommitRowEdit,
    onCancel: deps.onCancelRowEdit,
  });

  renderSideBar(deps.sideBarEl, {
    options: deps.options,
    activePanel: deps.sideBarActivePanel,
    columns: deps.columns,
    baseColumns: deps.baseColumns,
    columnOrder: deps.columnOrder,
    hiddenColumns: deps.hiddenColumns,
    pinnedColumns: deps.pinnedColumns,
    columnFilters: deps.columnFilters,
    hasRemoteModel: deps.hasRemoteModel,
    pivotConfig: deps.pivotConfig,
    pivotLiveStatus: deps.pivotLiveStatus,
    messages: deps.messages,
    onSelectPanel: deps.onSelectSidePanel,
    onSetColumnVisibility: deps.onSetColumnVisibility,
    onMoveColumn: deps.onMoveColumn,
    onSetColumnPin: deps.onSetColumnPin,
    onFitColumnsToContent: deps.onFitColumnsToContent,
    onFitColumnsToViewport: deps.onFitColumnsToViewport,
    onOpenFilterPopover: deps.onOpenFilterPopover,
    onClearAllFilters: deps.onClearAllFilters,
    onPivotChange: deps.onPivotChange,
  });

  renderStatusBar(deps.statusBarEl, {
    options: deps.options,
    totalRows: deps.totalRows,
    filteredRows: deps.filteredRows,
    selectedRows: deps.selectedRows,
    selectionSummary: deps.selectionSummary,
    messages: deps.messages,
    formatCount: deps.formatCount,
  });
}

/** Opens the column Filter Popover dialog and returns its close handle. */
export function openTableFilterPopoverForColumn(
  colKey: string,
  anchorEl: HTMLElement,
  deps: {
    columns: TableColumn[];
    rows: TableRow[];
    processedRows: TableRow[];
    currentFilter: TableColumnFilter | undefined;
    messages: ResolvedTableMessages;
    locale: string | undefined;
    loadDistinctValues?: (
      filterSearch: string,
      signal: AbortSignal
    ) => Promise<Array<TableRemoteDistinctValueItem | string | number | boolean | null>>;
    onApply: (filter: TableColumnFilter | null) => void;
    onClosed: () => void;
  }
): (() => void) | null {
  const col = deps.columns.find((c) => c.key === colKey);
  if (!col) return null;
  const opened = openColumnFilterPopover(anchorEl, {
    column: col,
    rows: deps.rows.length > 0 ? deps.rows : deps.processedRows,
    currentFilter: deps.currentFilter,
    messages: deps.messages,
    locale: deps.locale,
    loadDistinctValues: deps.loadDistinctValues,
    onApply: deps.onApply,
    onClosed: deps.onClosed,
  });
  return opened.close;
}

/** Opens the per-column header action menu and returns its close handle. */
export function openTableHeaderMenuForColumn(
  colKey: string,
  anchorEl: HTMLElement,
  coords: { x: number; y: number } | undefined,
  deps: {
    columns: TableColumn[];
    pinnedColumns: ReadonlyMap<string, 'left' | 'right'>;
    sorts: TableSort[];
    groupBy: string | string[] | undefined;
    canGroup: boolean;
    canHide: boolean;
    messages: ResolvedTableMessages;
    filterRowEl: HTMLElement;
    onSort: (direction: 'asc' | 'desc' | null) => void;
    onPin: (pin: TablePinPosition) => void;
    onAutoSizeColumn: () => void;
    onFitAllColumns: () => void;
    onSetGroupBy: (fields: string[]) => void;
    onOpenFilterPopover: (anchor: HTMLElement) => void;
    onHideColumn: () => void;
    onClosed: () => void;
  }
): (() => void) | null {
  const col = deps.columns.find((c) => c.key === colKey);
  if (!col) return null;
  const currentGroups = Array.isArray(deps.groupBy)
    ? deps.groupBy
    : deps.groupBy
      ? [deps.groupBy]
      : [];
  const currentSort = deps.sorts.find((s) => s.key === colKey)?.direction ?? null;
  const opened = openColumnHeaderMenu(
    anchorEl,
    {
      column: col,
      currentPin: deps.pinnedColumns.get(colKey) ?? false,
      currentSort,
      isGroupedBy: currentGroups.includes(colKey),
      canGroup: deps.canGroup,
      canHide: deps.canHide,
      messages: deps.messages,
      onSort: deps.onSort,
      onPin: deps.onPin,
      onAutoSizeColumn: deps.onAutoSizeColumn,
      onFitAllColumns: deps.onFitAllColumns,
      onToggleGroup: () => {
        const next = currentGroups.includes(colKey)
          ? currentGroups.filter((k) => k !== colKey)
          : [...currentGroups, colKey];
        deps.onSetGroupBy(next);
      },
      onFilterColumn: () => {
        const btn = deps.filterRowEl.querySelector<HTMLElement>(
          `[data-pt-filter-popover-btn="${colKey}"]`
        );
        deps.onOpenFilterPopover(btn ?? anchorEl);
      },
      onHideColumn: deps.onHideColumn,
      onClosed: deps.onClosed,
    },
    coords
  );
  return opened.close;
}

/** Opens the cell right-click context menu if configured and returns its close handle. */
export function openTableCellContextMenu(
  ev: MouseEvent,
  row: TableRow,
  rowKey: string,
  column: TableColumn,
  deps: {
    options: TableOptions;
    isDetailExpanded: boolean;
    onSetColumnFilter: (key: string, filter: TableColumnFilter | null) => void;
    onToggleRowDetail: (rk: string) => void;
    onClosed: () => void;
  }
): (() => void) | null {
  const opened = openTableContextMenu(ev, row, rowKey, column, {
    options: deps.options,
    isDetailExpanded: deps.isDetailExpanded,
    onSetColumnFilter: deps.onSetColumnFilter,
    onToggleRowDetail: deps.onToggleRowDetail,
    onClosed: deps.onClosed,
  });
  return opened ? opened.close : null;
}
