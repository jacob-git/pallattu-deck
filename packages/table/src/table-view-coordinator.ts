import { prepareConditionalFormatContext } from './conditional-format.js';
import { computeTablePivot } from './pivot-engine.js';
import { computeColumnWindow, type ColumnWindow, type RemoteQueryParams } from './remote-row-model.js';
import { buildRemoteDisplayRows, buildRemoteQueryParams, renderRemoteErrorBanner } from './remote-view.js';
import { buildRowHeightLayout } from './row-heights.js';
import {
  buildDisplayRows,
  collectAllLocalGroupKeys,
  collectTreeParentKeys,
  getTableRowKey,
  processTableRows,
} from './row-model.js';
import { renderTablePagination } from './table-controls.js';
import type { TableExportContext } from './table-export-helpers.js';
import { renderTableTotalsAndPinnedBottom } from './table-panel-popups.js';
import { enforceTableSelectionRules, getTableSelectedCount } from './table-selection-find-coordinator.js';
import {
  formatTableCount,
  getOrderedTableLocalRows,
  getTableColumnWidth,
  getTableDisplayRowKey,
  getTableDragColWidth,
  getTableLayoutPins,
  getTableOverscan,
  getTableRowHeight,
  getTableSelectColWidth,
  getTableShowRowDragHandle,
  getTableTotalWidth,
  getTableVisibleColumns,
  isTablePivotActive,
  recomputeTableFlexWidths,
  type TableCoordinatorHooks,
  type TableRuntime,
} from './table-runtime.js';
import { computeColumnScrollLeft } from './table-viewport-wiring.js';
import type { TableColumn, TableConditionalFormatRule, TableRow } from './types.js';

export function getTableRemoteQueryParams(rt: TableRuntime): RemoteQueryParams {
  return buildRemoteQueryParams({
    columnFilterValues: rt.columnFilterValues,
    groupBy: rt.groupBy,
    columns: rt.columns,
    sorts: rt.sorts,
    searchQuery: rt.searchQuery,
    filterExpression: rt.filterExpression,
    selectionEligibility: rt.options.selectionEligibility,
  });
}

export function getTableRemoteStats(rt: TableRuntime): {
  totalRows: number;
  cachedBlocks: number;
  loading: boolean;
  error: string | null;
} | null {
  if (!rt.remoteModel) return null;
  return {
    totalRows: rt.remoteModel.getTotalRows(),
    cachedBlocks: rt.remoteModel.getCachedBlockCount(),
    loading: rt.remoteModel.isLoading(),
    error: rt.remoteModel.getLastError(),
  };
}

export function computeTableActiveColumnWindow(
  rt: TableRuntime,
  visibleCols: TableColumn[],
  pins = getTableLayoutPins(rt)
): ColumnWindow {
  return computeColumnWindow(
    visibleCols,
    pins,
    (col) => getTableColumnWidth(rt, col),
    rt.dom.rootEl.dir === 'rtl' ? -rt.dom.scrollerEl.scrollLeft : rt.dom.scrollerEl.scrollLeft,
    rt.dom.scrollerEl.clientWidth || 600,
    {
      virtualizeColumns: rt.options.virtualizeColumns,
      columnOverscan: rt.options.columnOverscan,
    }
  );
}

function applyMinWidths(rt: TableRuntime): void {
  const totalWidth = Math.max(getTableTotalWidth(rt), rt.dom.scrollerEl.clientWidth);
  const w = `${totalWidth}px`;
  rt.dom.headerWrapEl.style.minWidth = w;
  rt.dom.groupHeaderEl.style.minWidth = w;
  rt.dom.headerEl.style.minWidth = w;
  rt.dom.filterRowEl.style.minWidth = w;
  rt.dom.spacerEl.style.minWidth = w;
}

export function syncTableRemoteView(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  rt.findDirty = true;
  if (!rt.remoteModel) return;
  if (rt.remoteModel.isGrouped() && rt.remoteExpandAllMaxDepth !== null) {
    const queryParams = getTableRemoteQueryParams(rt);
    for (let pass = 0; pass < 16; pass++) {
      const scan = buildRemoteDisplayRows(rt.remoteModel, rt.expandedRemoteGroups);
      let added = false;
      for (const row of scan.displayRows) {
        if (
          row.kind === 'group' &&
          row.depth < rt.remoteExpandAllMaxDepth &&
          !rt.remoteCollapsedGroupOverrides.has(row.groupKey) &&
          !rt.expandedRemoteGroups.has(row.groupKey)
        ) {
          rt.expandedRemoteGroups.add(row.groupKey);
          added = true;
          const targetGroup = rt.remoteModel.findGroupByKey(row.groupKey);
          if (
            targetGroup &&
            targetGroup.childCount === undefined &&
            !rt.remoteModel.hasLoadedGroupChildren(targetGroup.path)
          ) {
            rt.remoteModel.ensureGroupChildren(targetGroup.path, queryParams, 0, 0);
          }
        }
      }
      if (!added) break;
    }
  }
  const projected = buildRemoteDisplayRows(rt.remoteModel, rt.expandedRemoteGroups);
  rt.remoteExpandedGroupSpans = projected.expandedGroupSpans;
  rt.displayRows = projected.displayRows;
  rt.processedRows = projected.loadedRows;
  enforceTableSelectionRules(rt);
  rt.conditionalFormatCtx = rt.conditionalFormats.length
    ? prepareConditionalFormatContext(rt.processedRows, rt.columns, rt.conditionalFormats)
    : null;
  recomputeTableFlexWidths(rt);
  hooks.rebuildRowLayout();
  applyMinWidths(rt);
  const colCount = getTableVisibleColumns(rt).length + (rt.options.selectable ? 1 : 0);
  rt.dom.scrollerEl.setAttribute('aria-rowcount', String(rt.displayRows.length + 1));
  rt.dom.scrollerEl.setAttribute('aria-colcount', String(colCount));
  renderRemoteErrorBanner(rt.dom.remoteBannerEl, rt.remoteModel.getLastError(), rt.messages, () => {
    hooks.retryRemote();
    rt.dom.scrollerEl.focus();
  });
  hooks.updateCountText();
  hooks.renderHeader();
  hooks.renderVisibleRows();
  hooks.renderTotalsRow();
  if (rt.remoteModel.isGrouped() && rt.remoteExpandedGroupSpans.length > 0) {
    ensureVisibleTableRemoteBlocks(rt);
  }
}

export function renderTablePaginationUi(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  renderTablePagination(
    rt.dom.paginationEl,
    hooks.getPaginationInfo(),
    rt.options,
    rt.messages,
    (count) => formatTableCount(rt, count),
    {
      onSetPage: hooks.setPage,
      onSetPageSize: hooks.setPageSize,
    }
  );
}

export function recomputeTableRows(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  if (rt.remoteModel) {
    rt.expandedRemoteGroups.clear();
    rt.remoteExpandAllMaxDepth = null;
    rt.remoteCollapsedGroupOverrides.clear();
    rt.remoteModel.invalidateAndReset(getTableRemoteQueryParams(rt));
    hooks.syncRemoteView();
    return;
  }
  if (isTablePivotActive(rt) && rt.pivotConfig) {
    const filtered = processTableRows(
      getOrderedTableLocalRows(rt),
      rt.columns,
      rt.searchQuery,
      rt.columnFilterValues,
      [],
      rt.filterExpression
    );
    rt.filteredSourceRows = filtered.processedRows;
    rt.pivotResult = computeTablePivot(
      rt.filteredSourceRows,
      rt.columns,
      rt.pivotConfig,
      rt.sorts,
      rt.messages,
      rt.options.locale
    );
    rt.processedRows = rt.pivotResult.rows;
    rt.columnMaxValues = new Map();
    rt.pivotLiveStatus = rt.messages.pivotStatusEnabled(
      rt.pivotResult.dataRowCount,
      rt.pivotResult.columns.length
    );
    if (rt.pivotPanelOpen) hooks.syncPivotPanel();
  } else {
    rt.pivotResult = null;
    const { processedRows, columnMaxValues } = processTableRows(
      getOrderedTableLocalRows(rt),
      rt.columns,
      rt.searchQuery,
      rt.columnFilterValues,
      rt.sorts,
      rt.filterExpression
    );
    rt.filteredSourceRows = processedRows;
    rt.processedRows = processedRows;
    rt.columnMaxValues = columnMaxValues;
  }
  enforceTableSelectionRules(rt);
  rt.conditionalFormatCtx = rt.conditionalFormats.length
    ? prepareConditionalFormatContext(rt.processedRows, rt.columns, rt.conditionalFormats)
    : null;
  hooks.rebuildDisplayRows();
  hooks.syncFocusedIndexFromKey();
  hooks.updateCountText();
  hooks.renderPagination();
  recomputeTableFlexWidths(rt);
  applyMinWidths(rt);
  hooks.rebuildRowLayout();
}

export function syncTableFocusedIndexFromKey(rt: TableRuntime): void {
  if (rt.focusedRowKey === null) {
    if (rt.focusedDisplayIndex >= rt.displayRows.length) rt.focusedDisplayIndex = rt.displayRows.length - 1;
    return;
  }
  rt.focusedDisplayIndex = rt.displayRows.findIndex(
    (entry) => entry.kind === 'data' && getTableDisplayRowKey(rt, entry.row, entry.dataIndex) === rt.focusedRowKey
  );
}

export function updateTableCountText(rt: TableRuntime, _hooks: TableCoordinatorHooks, enforce = false): void {
  const baseText = rt.remoteModel
    ? rt.messages.rowCount(formatTableCount(rt, rt.remoteModel.getTotalRows()))
    : isTablePivotActive(rt)
      ? rt.messages.rowCount(formatTableCount(rt, rt.pivotResult?.dataRowCount ?? rt.processedRows.length))
      : rt.processedRows.length === rt.options.rows.length
        ? rt.messages.rowCount(formatTableCount(rt, rt.processedRows.length))
        : rt.messages.filteredRowCount(formatTableCount(rt, rt.processedRows.length), formatTableCount(rt, rt.options.rows.length));
  if (
    rt.options.selectable &&
    rt.remoteModel &&
    rt.selectionMode === 'allMatching' &&
    rt.options.isRowSelectable &&
    rt.options.selectionEligibility &&
    rt.remoteModel.getSelectableTotalRows() === null
  ) {
    rt.dom.countEl.textContent =
      rt.excludedRowKeys.size > 0
        ? rt.messages.selectedAndExcludedRows(
            baseText,
            rt.messages.allEligible,
            formatTableCount(rt, rt.excludedRowKeys.size)
          )
        : rt.messages.selectedRows(baseText, rt.messages.allEligible);
    return;
  }
  const selectedCount = getTableSelectedCount(rt, enforce);
  if (rt.options.selectable && selectedCount > 0) {
    rt.dom.countEl.textContent =
      rt.selectionMode === 'allMatching' && rt.excludedRowKeys.size > 0
        ? rt.messages.selectedAndExcludedRows(baseText, formatTableCount(rt, selectedCount), formatTableCount(rt, rt.excludedRowKeys.size))
        : rt.messages.selectedRows(baseText, formatTableCount(rt, selectedCount));
  } else {
    rt.dom.countEl.textContent = baseText;
  }
}

export function rebuildTableDisplayRows(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  rt.findDirty = true;
  const sourceIndexMap = new Map<TableRow, number>();
  for (let i = 0; i < rt.options.rows.length; i++) sourceIndexMap.set(rt.options.rows[i]!, i);
  const pageInfo = hooks.getPaginationInfo();
  const rowsForDisplay = pageInfo.enabled
    ? rt.processedRows.slice(pageInfo.page * pageInfo.pageSize, (pageInfo.page + 1) * pageInfo.pageSize)
    : rt.processedRows;
  rt.displayRows = buildDisplayRows(
    rowsForDisplay,
    getTableVisibleColumns(rt),
    isTablePivotActive(rt) ? undefined : rt.groupBy,
    rt.collapsedGroups,
    sourceIndexMap,
    {
      treeData: isTablePivotActive(rt) ? undefined : rt.options.treeData,
      expandedDetailKeys: rt.expandedDetailKeys,
      getRowKey: (row, idx) => getTableDisplayRowKey(rt, row, idx),
      emptyGroupLabel: rt.messages.emptyGroup,
      groupIncludeFooter: rt.options.groupIncludeFooter,
      groupDefaultExpanded: rt.options.groupDefaultExpanded,
      expandedGroups: rt.expandedGroups,
    }
  );
  hooks.rebuildRowLayout();
  const colCount =
    getTableVisibleColumns(rt).length + (rt.options.selectable ? 1 : 0) + (getTableShowRowDragHandle(rt) ? 1 : 0);
  rt.dom.scrollerEl.setAttribute('aria-rowcount', String(rt.displayRows.length + 1));
  rt.dom.scrollerEl.setAttribute('aria-colcount', String(colCount));
  hooks.renderTotalsRow();
}

export function rebuildTableRowLayout(rt: TableRuntime): void {
  rt.rowLayout = buildRowHeightLayout({
    displayRows: rt.displayRows,
    columns: getTableVisibleColumns(rt),
    getColumnWidth: (col) => getTableColumnWidth(rt, col),
    baseRowHeight: getTableRowHeight(rt),
    autoRowHeight: rt.options.autoRowHeight,
    detailRowHeight:
      rt.options.detailRowHeight ??
      (rt.options.detailTable ? Math.max(80, Math.round(rt.options.detailTable.height ?? 180)) + 14 : undefined),
    getRowHeight: rt.options.getRowHeight,
  });
  rt.dom.spacerEl.style.height = `${rt.rowLayout.totalHeight}px`;
  const viewH = rt.dom.scrollerEl.clientHeight || 240;
  const maxScrollTop = Math.max(0, rt.rowLayout.totalHeight - Math.max(1, viewH - (rt.dom.headerWrapEl.offsetHeight || 0)));
  if (rt.dom.scrollerEl.scrollTop > maxScrollTop) {
    rt.dom.scrollerEl.scrollTop = maxScrollTop;
  }
}

export function renderTableTotalsRowUi(rt: TableRuntime): void {
  renderTableTotalsAndPinnedBottom({
    pinnedBottomEl: rt.dom.pinnedBottomEl,
    totalsEl: rt.dom.totalsEl,
    options: rt.options,
    messages: rt.messages,
    visibleCols: getTableVisibleColumns(rt),
    pins: getTableLayoutPins(rt),
    pivotActive: isTablePivotActive(rt),
    pivotConfig: rt.pivotConfig,
    pivotResult: rt.pivotResult,
    hasRemoteModel: Boolean(rt.remoteModel),
    remoteAggs: rt.remoteModel ? rt.remoteModel.getGrandAggregates() : null,
    remoteTotalRows: rt.remoteModel ? rt.remoteModel.getTotalRows() : 0,
    processedRows: rt.processedRows,
    selectColWidth: getTableSelectColWidth(rt),
    dragColWidth: getTableDragColWidth(rt),
    showRowDragHandle: getTableShowRowDragHandle(rt),
    totalWidth: getTableTotalWidth(rt),
    scrollerClientWidth: rt.dom.scrollerEl.clientWidth,
    getColumnWidth: (col) => getTableColumnWidth(rt, col),
    formatCount: (count) => formatTableCount(rt, count),
  });
}

export function ensureVisibleTableRemoteBlocks(rt: TableRuntime): void {
  if (!rt.remoteModel) return;
  const viewH = rt.dom.scrollerEl.clientHeight || 360;
  const overscan = getTableOverscan(rt);
  const rh = getTableRowHeight(rt);
  const { startIdx, endIdx } = rt.rowLayout
    ? rt.rowLayout.findRange(rt.dom.scrollerEl.scrollTop, viewH, overscan)
    : {
        startIdx: Math.max(0, Math.floor(rt.dom.scrollerEl.scrollTop / rh) - overscan),
        endIdx: Math.max(0, Math.floor(rt.dom.scrollerEl.scrollTop / rh) - overscan) + Math.ceil(viewH / rh) + overscan * 2,
      };
  const params = getTableRemoteQueryParams(rt);
  if (rt.remoteModel.isGrouped()) {
    for (const span of rt.remoteExpandedGroupSpans) {
      const spanEnd = span.startDisplayIndex + span.count - 1;
      if (endIdx < span.startDisplayIndex || startIdx > spanEnd) continue;
      const localStart = Math.max(0, startIdx - span.startDisplayIndex);
      const localEnd = Math.min(span.count - 1, endIdx - span.startDisplayIndex);
      rt.remoteModel.ensureGroupChildren(span.path, params, span.firstChildIndex + localStart, span.firstChildIndex + localEnd);
    }
  } else {
    rt.remoteModel.ensureRange(startIdx, endIdx, params);
  }
}

export function handleTableScrollEvent(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  const scrollLeft = rt.dom.scrollerEl.scrollLeft;
  if (scrollLeft !== rt.lastScrollLeft) {
    rt.lastScrollLeft = scrollLeft;
    if (computeTableActiveColumnWindow(rt, getTableVisibleColumns(rt)).virtualized) {
      hooks.renderHeader();
    }
  }
  ensureVisibleTableRemoteBlocks(rt);
  hooks.renderVisibleRows(false);
}

export function focusTableDisplayIndex(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  index: number,
  extendRange = false
): void {
  rt.focusedDisplayIndex = index;
  const entry = rt.displayRows[index];
  rt.focusedRowKey = entry && entry.kind === 'data' ? getTableRowKey(rt.options, entry.row, entry.dataIndex) : null;
  if (rt.focusedRowKey) {
    const colKey = rt.activeCell?.columnKey ?? getTableVisibleColumns(rt)[0]?.key;
    if (colKey) {
      const nextCell = { rowKey: rt.focusedRowKey, columnKey: colKey };
      if (extendRange && rt.rangeAnchor) {
        rt.activeCell = nextCell;
        rt.cellRanges =
          rt.cellRanges.length > 0
            ? [...rt.cellRanges.slice(0, -1), { start: rt.rangeAnchor, end: nextCell }]
            : [{ start: rt.rangeAnchor, end: nextCell }];
      } else {
        rt.rangeAnchor = nextCell;
        rt.activeCell = nextCell;
        rt.cellRanges = [{ start: nextCell, end: nextCell }];
      }
      hooks.updateSelectionSummary();
    }
  }
  hooks.ensureRowVisible(index);
  hooks.renderVisibleRows();
}

export function toggleTableGroup(rt: TableRuntime, hooks: TableCoordinatorHooks, groupKey: string): void {
  if (rt.remoteModel && rt.remoteModel.isGrouped()) {
    if (rt.expandedRemoteGroups.has(groupKey)) {
      rt.expandedRemoteGroups.delete(groupKey);
      if (rt.remoteExpandAllMaxDepth !== null) {
        rt.remoteCollapsedGroupOverrides.add(groupKey);
      }
    } else {
      rt.expandedRemoteGroups.add(groupKey);
      rt.remoteCollapsedGroupOverrides.delete(groupKey);
      const targetGroup = rt.remoteModel.findGroupByKey(groupKey);
      if (targetGroup && targetGroup.childCount === undefined && !rt.remoteModel.hasLoadedGroupChildren(targetGroup.path)) {
        rt.remoteModel.ensureGroupChildren(targetGroup.path, getTableRemoteQueryParams(rt), 0, 0);
      }
    }
    hooks.syncRemoteView();
    return;
  }
  const defaultExpanded = rt.options.groupDefaultExpanded;
  const entry = rt.displayRows.find((r) => r.kind === 'group' && r.groupKey === groupKey);
  if (defaultExpanded !== undefined && defaultExpanded !== -1 && entry && entry.kind === 'group' && entry.depth >= defaultExpanded) {
    if (rt.expandedGroups.has(groupKey)) rt.expandedGroups.delete(groupKey);
    else rt.expandedGroups.add(groupKey);
  } else if (rt.collapsedGroups.has(groupKey)) rt.collapsedGroups.delete(groupKey);
  else rt.collapsedGroups.add(groupKey);
  hooks.rebuildDisplayRows();
  hooks.renderVisibleRows();
  hooks.emitStateChange();
}

export function setTableGroupExpanded(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  groupKey: string,
  expanded: boolean
): void {
  if (rt.remoteModel && rt.remoteModel.isGrouped()) {
    if (expanded) {
      rt.expandedRemoteGroups.add(groupKey);
      rt.remoteCollapsedGroupOverrides.delete(groupKey);
      const targetGroup = rt.remoteModel.findGroupByKey(groupKey);
      if (targetGroup && targetGroup.childCount === undefined && !rt.remoteModel.hasLoadedGroupChildren(targetGroup.path)) {
        rt.remoteModel.ensureGroupChildren(targetGroup.path, getTableRemoteQueryParams(rt), 0, 0);
      }
    } else {
      rt.expandedRemoteGroups.delete(groupKey);
      if (rt.remoteExpandAllMaxDepth !== null) {
        rt.remoteCollapsedGroupOverrides.add(groupKey);
      }
    }
    hooks.syncRemoteView();
    return;
  }
  if (expanded) {
    rt.collapsedGroups.delete(groupKey);
    rt.expandedGroups.add(groupKey);
  } else {
    rt.expandedGroups.delete(groupKey);
    rt.collapsedGroups.add(groupKey);
  }
  hooks.rebuildDisplayRows();
  hooks.renderVisibleRows();
  hooks.emitStateChange();
}

export function expandAllTableGroups(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  options?: { maxDepth?: number }
): void {
  if (rt.remoteModel && rt.remoteModel.isGrouped()) {
    rt.remoteExpandAllMaxDepth =
      options?.maxDepth !== undefined
        ? Math.max(1, Math.floor(options.maxDepth))
        : Number.POSITIVE_INFINITY;
    rt.remoteCollapsedGroupOverrides.clear();
    hooks.syncRemoteView();
    return;
  }
  if (rt.options.treeData) {
    for (const k of [...rt.collapsedGroups]) {
      if (k.startsWith('tree::')) rt.collapsedGroups.delete(k);
    }
  } else {
    rt.collapsedGroups.clear();
    if (rt.options.groupDefaultExpanded !== undefined && rt.options.groupDefaultExpanded !== -1) {
      for (const k of collectAllLocalGroupKeys(rt.processedRows, rt.groupBy, rt.messages.emptyGroup)) {
        rt.expandedGroups.add(k);
      }
    }
  }
  hooks.rebuildDisplayRows();
  hooks.renderVisibleRows();
  hooks.emitStateChange();
}

export function collapseAllTableGroups(rt: TableRuntime, hooks: TableCoordinatorHooks): void {
  if (rt.remoteModel && rt.remoteModel.isGrouped()) {
    rt.expandedRemoteGroups.clear();
    rt.remoteExpandAllMaxDepth = null;
    rt.remoteCollapsedGroupOverrides.clear();
    hooks.syncRemoteView();
    return;
  }
  if (rt.options.treeData) {
    for (const k of collectTreeParentKeys(rt.processedRows, rt.options.treeData)) {
      rt.collapsedGroups.add(k);
    }
  } else {
    rt.expandedGroups.clear();
    for (const k of collectAllLocalGroupKeys(rt.processedRows, rt.groupBy, rt.messages.emptyGroup)) {
      rt.collapsedGroups.add(k);
    }
  }
  hooks.rebuildDisplayRows();
  hooks.renderVisibleRows();
  hooks.emitStateChange();
}

export function scrollTableToRow(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  rowKey: string,
  align: 'auto' | 'top' | 'center' | 'bottom' = 'auto'
): boolean {
  const idx = rt.displayRows.findIndex(
    (entry) => entry.kind === 'data' && getTableDisplayRowKey(rt, entry.row, entry.dataIndex) === rowKey
  );
  if (idx === -1) return false;
  const rh = getTableRowHeight(rt);
  const top = rt.rowLayout ? rt.rowLayout.getOffset(idx) : idx * rh;
  const height = rt.rowLayout ? rt.rowLayout.getHeight(idx) : rh;
  const headerOffset = rt.dom.headerWrapEl.offsetHeight || 36;
  const viewH = Math.max(height, rt.dom.scrollerEl.clientHeight - headerOffset);
  const maxTop = Math.max(0, (rt.rowLayout ? rt.rowLayout.totalHeight : rt.displayRows.length * rh) - viewH);
  let targetTop = rt.dom.scrollerEl.scrollTop;
  if (align === 'top') {
    targetTop = top;
  } else if (align === 'center') {
    targetTop = top - (viewH - height) / 2;
  } else if (align === 'bottom') {
    targetTop = top + height - viewH;
  } else {
    if (top < targetTop) targetTop = top;
    else if (top + height > targetTop + viewH) targetTop = top + height - viewH;
  }
  rt.dom.scrollerEl.scrollTop = Math.max(0, Math.min(maxTop, targetTop));
  ensureVisibleTableRemoteBlocks(rt);
  hooks.renderVisibleRows(false);
  return true;
}

export function scrollTableToColumn(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  columnKey: string
): boolean {
  const visible = getTableVisibleColumns(rt);
  if (!visible.some((c) => c.key === columnKey)) return false;
  ensureTableColumnVisible(rt, columnKey, visible);
  hooks.renderHeader();
  hooks.renderVisibleRows(false);
  return true;
}

export function toggleTableRowDetail(rt: TableRuntime, hooks: TableCoordinatorHooks, rowKey: string): boolean {
  if (rt.expandedDetailKeys.has(rowKey)) rt.expandedDetailKeys.delete(rowKey);
  else rt.expandedDetailKeys.add(rowKey);
  hooks.rebuildDisplayRows();
  hooks.renderVisibleRows();
  return rt.expandedDetailKeys.has(rowKey);
}

export function ensureTableRowVisible(rt: TableRuntime, index: number): void {
  const rh = getTableRowHeight(rt);
  const top = rt.rowLayout ? rt.rowLayout.getOffset(index) : index * rh;
  const height = rt.rowLayout ? rt.rowLayout.getHeight(index) : rh;
  const bottom = top + height;
  const headerOffset = rt.dom.headerWrapEl.offsetHeight || 36;
  const visibleBodyHeight = Math.max(height, rt.dom.scrollerEl.clientHeight - headerOffset);
  if (top < rt.dom.scrollerEl.scrollTop) rt.dom.scrollerEl.scrollTop = top;
  else if (bottom > rt.dom.scrollerEl.scrollTop + visibleBodyHeight) rt.dom.scrollerEl.scrollTop = bottom - visibleBodyHeight;
}

export function ensureTableColumnVisible(rt: TableRuntime, key: string, columns: TableColumn[]): void {
  const nextLeft = computeColumnScrollLeft(
    key,
    columns,
    rt.pinnedColumns,
    getTableSelectColWidth(rt),
    rt.dom.scrollerEl.scrollLeft,
    rt.dom.scrollerEl.clientWidth,
    rt.options.dir,
    (col) => getTableColumnWidth(rt, col)
  );
  if (nextLeft !== null) rt.dom.scrollerEl.scrollLeft = nextLeft;
}

export function getTableExportContext(
  rt: TableRuntime,
  hooks: TableCoordinatorHooks,
  getConditionalFormats: () => TableConditionalFormatRule[]
): TableExportContext {
  return {
    getOptions: () => rt.options,
    getMessages: () => rt.messages,
    getVisibleColumns: () => getTableVisibleColumns(rt),
    getSelectedRows: hooks.getSelectedRows,
    getProcessedRows: () => rt.processedRows,
    isPivotActive: () => isTablePivotActive(rt),
    getConditionalFormats,
  };
}
