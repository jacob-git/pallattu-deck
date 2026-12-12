import type { ConditionalFormatContext } from './conditional-format.js';
import { isColumnEditable } from './edit-engine.js';
import type { ResolvedTableMessages } from './messages.js';
import type { ColumnWindow } from './remote-row-model.js';
import { renderTableViewport } from './render-body.js';
import { renderTableHeader } from './render-header.js';
import { renderRowEditBar, updateRowEditField, type RowEditSession } from './row-editing.js';
import type { RowHeightLayout } from './row-heights.js';
import { computePinnedOffsets, getTableCellValue, type DisplayRow } from './row-model.js';
import type { TableFindMatch } from './table-find.js';
import type {
  TableCellChange,
  TableCellCoords,
  TableCellRange,
  TableColumn,
  TableColumnFilter,
  TableColumnGroupConfig,
  TableConditionalFormatRule,
  TableDraftCellChange,
  TableOptions,
  TableRow,
  TableRowSelectionMode,
  TableSelectionMode,
  TableSort,
} from './types.js';

export interface TableHeaderRenderDeps {
  options: TableOptions;
  messages: ResolvedTableMessages;
  headerWrapEl: HTMLElement;
  groupHeaderEl: HTMLElement;
  headerEl: HTMLElement;
  filterRowEl: HTMLElement;
  visibleCols: TableColumn[];
  pins: ReadonlyMap<string, 'left' | 'right'>;
  columnOrder: string[];
  columnWindow: ColumnWindow;
  totalWidth: number;
  scrollerClientWidth: number;
  selectColWidth: number;
  dragColWidth: number;
  showRowDragHandle: boolean;
  processedRows: TableRow[];
  totalMatchingRows: number;
  selectedRowKeys: Set<string>;
  selectionMode: TableSelectionMode;
  rowSelectionMode: TableRowSelectionMode;
  isRowSelectable?: (row: TableRow, index: number) => boolean;
  excludedRowKeys: Set<string>;
  sorts: TableSort[];
  columnFilterValues: Map<string, TableColumnFilter>;
  pivotActive: boolean;
  hasRemoteModel: boolean;
  hasSelectionEligibility: boolean;
  selectableTotalRows: number | null;
  groupBy: string | string[] | undefined;
  collapsedColumnGroups: ReadonlySet<string>;
  columnGroupConfigs: ReadonlyMap<string, TableColumnGroupConfig>;
  getColumnWidth: (col: TableColumn) => number;
  getDisplayRowKey: (row: TableRow, idx: number) => string;
  registerCleanup: (fn: () => void) => void;
  onColumnResize: (colKey: string, nextWidth: number) => void;
  onAutoSizeColumn: (colKey: string) => void;
  onMoveColumn: (colKey: string, toIndex: number) => void;
  onSetGroupBy: (groupBy: string[]) => void;
  onToggleColumnGroup: (groupId: string) => void;
  onOpenHeaderMenu: (colKey: string, anchorEl: HTMLElement, coords?: { x: number; y: number }) => void;
  onOpenFilterPopover: (colKey: string, anchorEl: HTMLElement) => void;
  onSelectAllMatching: () => void;
  onClearSelection: () => void;
  onLocalSelectAllChanged: () => void;
  onSortsUpdated: (nextSorts: TableSort[]) => void;
  onColumnFilterUpdated: (colKey: string, value: string) => void;
}

export interface TableBodyRenderDeps {
  getOptions: () => TableOptions;
  getColumns: () => TableColumn[];
  getMessages: () => ResolvedTableMessages;
  isDestroyed: () => boolean;
  loading: boolean;
  loadFailed: boolean;
  scrollerEl: HTMLElement;
  viewportEl: HTMLElement;
  rowEditBarEl: HTMLElement;
  displayRows: DisplayRow[];
  visibleCols: TableColumn[];
  pins: ReadonlyMap<string, 'left' | 'right'>;
  columnWindow: ColumnWindow;
  columnMaxValues: Map<string, number>;
  selectedRowKeys: Set<string>;
  isRowSelected: (rowKey: string, row?: TableRow, rowIndex?: number) => boolean;
  rowSelectionMode: TableRowSelectionMode;
  isRowSelectable?: (row: TableRow, index: number) => boolean;
  focusedDisplayIndex: number;
  activeCell: TableCellCoords | null;
  cellRanges: TableCellRange[];
  editingCell: TableCellCoords | null;
  editingInitialChar: string | undefined;
  rowEditSession: RowEditSession | null;
  selectedCellKeys: Set<string>;
  fillPreviewCellKeys: Set<string>;
  shouldSuppressCellClick: () => boolean;
  findMatches: TableFindMatch[];
  findIndex: number;
  draftChanges: Map<string, TableDraftCellChange>;
  flashedCells: Map<string, 'up' | 'down' | 'neutral'>;
  conditionalFormats: TableConditionalFormatRule[];
  conditionalFormatCtx: ConditionalFormatContext | null;
  rowHeight: number;
  rowLayout: RowHeightLayout | undefined;
  overscan: number;
  selectColWidth: number;
  dragColWidth: number;
  showRowDragHandle: boolean;
  canMoveRows: boolean;
  getColumnWidth: (col: TableColumn) => number;
  getDisplayRowKey: (row: TableRow, idx: number) => string;
  registerCleanup: (fn: () => void) => void;
  expandedDetailKeys?: ReadonlySet<string>;
  onToggleRowDetail?: (rowKey: string) => void;
  renderDetailTable?: (
    row: TableRow,
    rowKey: string
  ) => { element: HTMLElement; destroy: () => void } | null;
  onToggleGroup: (groupKey: string) => void;
  onToggleRowSelect: (rowKey: string, checked: boolean, shiftKey?: boolean) => void;
  onToggleGroupSelect: (groupRows: TableRow[], checked: boolean) => void;
  onMoveRowTo: (sourceRowKey: string, targetRowKey: string) => void;
  onCommitRowEdit: () => Promise<boolean>;
  onCancelRowEdit: () => void;
  onRowActivated: (displayIndex: number, row: TableRow, dataIndex: number) => void;
  setFocusLocation: (displayIndex: number, rowKey: string) => void;
  getCellRanges: () => TableCellRange[];
  getRangeAnchor: () => TableCellCoords | null;
  setCellRange: (anchor: TableCellCoords, focus: TableCellCoords) => void;
  addCellRange: (anchor: TableCellCoords, focus: TableCellCoords) => void;
  setCellRanges: (ranges: TableCellRange[]) => void;
  startCellEdit: (rowKey: string, columnKey: string) => boolean;
  cancelCellEdit: () => void;
  fillRight: () => Promise<boolean>;
  fillDown: () => Promise<boolean>;
  fillRange: (sourceRange: TableCellRange, targetRange: TableCellRange) => Promise<boolean>;
  setActiveFillDragCleanup: (fn: (() => void) | null) => void;
  openContextMenu: (ev: MouseEvent, row: TableRow, rowKey: string, col: TableColumn) => void;
  findDataRowByKey: (rowKey: string) => { row: TableRow; index: number } | null;
  findAdjacentEditableCell: (
    rowKey: string,
    columnKey: string,
    move: 'nextCol' | 'prevCol' | 'nextRow' | 'prevRow'
  ) => TableCellCoords | null;
  stageDraftChange: (rowKey: string, columnKey: string, nextValue: unknown) => void;
  commitCellChanges: (changes: TableCellChange[], recordHistory: boolean) => Promise<boolean>;
}

/** Pure zero-DOM finder for the next or previous editable cell relative to (rowKey, columnKey). */
export function findAdjacentEditableTableCell(
  rowKey: string,
  columnKey: string,
  move: 'nextCol' | 'prevCol' | 'nextRow' | 'prevRow',
  displayRows: DisplayRow[],
  visibleCols: TableColumn[],
  options: TableOptions,
  getDisplayRowKey: (row: TableRow, fallbackIndex: number) => string
): TableCellCoords | null {
  const colIdx = visibleCols.findIndex((c) => c.key === columnKey);
  const rowIdx = displayRows.findIndex(
    (e) => e.kind === 'data' && getDisplayRowKey(e.row, e.dataIndex) === rowKey
  );
  if (colIdx === -1 || rowIdx === -1) return null;

  if (move === 'nextRow' || move === 'prevRow') {
    const step = move === 'nextRow' ? 1 : -1;
    for (let r = rowIdx + step; r >= 0 && r < displayRows.length; r += step) {
      const entry = displayRows[r]!;
      if (entry.kind !== 'data') continue;
      const col = visibleCols[colIdx]!;
      if (isColumnEditable(options, col, entry.row)) {
        return { rowKey: getDisplayRowKey(entry.row, entry.dataIndex), columnKey };
      }
    }
    return null;
  }

  const step = move === 'nextCol' ? 1 : -1;
  let r = rowIdx;
  let c = colIdx + step;
  while (r >= 0 && r < displayRows.length) {
    const entry = displayRows[r];
    if (entry && entry.kind === 'data') {
      while (c >= 0 && c < visibleCols.length) {
        const col = visibleCols[c]!;
        if (isColumnEditable(options, col, entry.row)) {
          return {
            rowKey: getDisplayRowKey(entry.row, entry.dataIndex),
            columnKey: col.key,
          };
        }
        c += step;
      }
    }
    r += step;
    c = step > 0 ? 0 : visibleCols.length - 1;
  }
  return null;
}

/** Pure horizontal scroll calculation to keep an unpinned column inside the scroller viewport. */
export function computeColumnScrollLeft(
  key: string,
  columns: TableColumn[],
  pinnedColumns: ReadonlyMap<string, 'left' | 'right'>,
  selectColWidth: number,
  currentScrollLeft: number,
  clientWidth: number,
  dir: 'ltr' | 'rtl' | undefined,
  getColumnWidth: (col: TableColumn) => number
): number | null {
  if (pinnedColumns.has(key)) return null;
  let offset = 0;
  let columnStart = 0;
  let columnWidth = 0;
  let pinnedWidth = selectColWidth;
  for (const column of columns) {
    const width = getColumnWidth(column);
    if (pinnedColumns.has(column.key)) {
      pinnedWidth += width;
    } else {
      if (column.key === key) {
        columnStart = offset;
        columnWidth = width;
      }
      offset += width;
    }
  }
  const direction = dir === 'rtl' ? -1 : 1;
  const start = Math.max(0, currentScrollLeft * direction);
  const available = Math.max(0, clientWidth - pinnedWidth);
  if (columnStart < start || columnWidth > available) {
    return columnStart * direction;
  }
  if (columnStart + columnWidth > start + available) {
    return (columnStart + columnWidth - available) * direction;
  }
  return null;
}

/** Wires sticky group/column/filter headers and delegates sort, select-all, and column filter updates. */
export function renderTableHeaderSection(deps: TableHeaderRenderDeps): void {
  const { leftOffsets, rightOffsets } = computePinnedOffsets(
    deps.visibleCols,
    deps.pins,
    deps.dragColWidth + deps.selectColWidth,
    deps.getColumnWidth
  );
  const totalWidth = Math.max(deps.totalWidth, deps.scrollerClientWidth);

  renderTableHeader({
    options: deps.options,
    messages: deps.messages,
    headerWrapEl: deps.headerWrapEl,
    groupHeaderEl: deps.groupHeaderEl,
    headerEl: deps.headerEl,
    filterRowEl: deps.filterRowEl,
    visibleCols: deps.visibleCols,
    columnOrder: deps.columnOrder,
    columnWindow: deps.columnWindow,
    leftOffsets,
    rightOffsets,
    totalWidth,
    selectColWidth: deps.selectColWidth,
    dragColWidth: deps.dragColWidth,
    showRowDragHandle: deps.showRowDragHandle,
    processedRows: deps.processedRows,
    totalMatchingRows: deps.totalMatchingRows,
    selectedRowKeys: deps.selectedRowKeys,
    selectionMode: deps.selectionMode,
    rowSelectionMode: deps.rowSelectionMode,
    isRowSelectable: deps.isRowSelectable,
    hasRemoteModel: deps.hasRemoteModel,
    hasSelectionEligibility: deps.hasSelectionEligibility,
    selectableTotalRows: deps.selectableTotalRows,
    excludedRowKeys: deps.excludedRowKeys,
    sorts: deps.sorts,
    columnFilterValues: deps.columnFilterValues,
    pivotActive: deps.pivotActive,
    collapsedColumnGroups: deps.collapsedColumnGroups,
    columnGroupConfigs: deps.columnGroupConfigs,
    getColumnWidth: deps.getColumnWidth,
    getDisplayRowKey: deps.getDisplayRowKey,
    registerCleanup: deps.registerCleanup,
    onColumnResize: deps.onColumnResize,
    onAutoSizeColumn: deps.onAutoSizeColumn,
    onMoveColumn: deps.onMoveColumn,
    onGroupColumn: (colKey) => {
      const cur = Array.isArray(deps.groupBy)
        ? deps.groupBy
        : deps.groupBy
          ? [deps.groupBy]
          : [];
      if (!cur.includes(colKey)) deps.onSetGroupBy([...cur, colKey]);
    },
    onToggleColumnGroup: deps.onToggleColumnGroup,
    onOpenHeaderMenu: deps.onOpenHeaderMenu,
    onOpenFilterPopover: deps.onOpenFilterPopover,
    onToggleSelectAll: (checked) => {
      if (deps.rowSelectionMode === 'single') return;
      if (deps.hasRemoteModel) {
        if (checked) deps.onSelectAllMatching();
        else deps.onClearSelection();
        return;
      }
      deps.excludedRowKeys.clear();
      if (checked) {
        deps.processedRows.forEach((row, idx) => {
          if (deps.isRowSelectable && !deps.isRowSelectable(row, idx)) return;
          deps.selectedRowKeys.add(deps.getDisplayRowKey(row, idx));
        });
      } else {
        deps.selectedRowKeys.clear();
      }
      deps.onLocalSelectAllChanged();
    },
    onSortChange: (colKey, shiftKey) => {
      const existingIdx = deps.sorts.findIndex((s) => s.key === colKey);
      let nextSorts: TableSort[];
      if (shiftKey) {
        if (existingIdx === -1) {
          nextSorts = [...deps.sorts, { key: colKey, direction: 'asc' }];
        } else if (deps.sorts[existingIdx]!.direction === 'asc') {
          nextSorts = deps.sorts.map((s, idx) =>
            idx === existingIdx ? { ...s, direction: 'desc' } : s
          );
        } else {
          nextSorts = deps.sorts.filter((_, idx) => idx !== existingIdx);
        }
      } else if (existingIdx === -1 || deps.sorts.length > 1) {
        nextSorts = [{ key: colKey, direction: 'asc' }];
      } else if (deps.sorts[0]!.direction === 'asc') {
        nextSorts = [{ key: colKey, direction: 'desc' }];
      } else {
        nextSorts = [];
      }
      deps.onSortsUpdated(nextSorts);
    },
    onColumnFilterChange: (colKey, value) => {
      deps.onColumnFilterUpdated(colKey, value);
    },
  });
}

/** Wires virtualized viewport body rendering, cell selection, fill handle, and inline editor commits. */
export function renderTableBodySection(deps: TableBodyRenderDeps): void {
  const { leftOffsets, rightOffsets } = computePinnedOffsets(
    deps.visibleCols,
    deps.pins,
    deps.dragColWidth + deps.selectColWidth,
    deps.getColumnWidth
  );
  const findMatchKeys = deps.findMatches.length
    ? new Set(deps.findMatches.map((m) => `${m.rowKey}::${m.columnKey}`))
    : undefined;
  const activeFind = deps.findMatches[deps.findIndex];
  const activeFindKey = activeFind ? `${activeFind.rowKey}::${activeFind.columnKey}` : null;

  renderTableViewport({
    options: deps.getOptions(),
    messages: deps.getMessages(),
    loading: deps.loading,
    loadFailed: deps.loadFailed,
    scrollerEl: deps.scrollerEl,
    viewportEl: deps.viewportEl,
    displayRows: deps.displayRows,
    visibleCols: deps.visibleCols,
    columnWindow: deps.columnWindow,
    leftOffsets,
    rightOffsets,
    columnMaxValues: deps.columnMaxValues,
    selectedRowKeys: deps.selectedRowKeys,
    isRowSelected: deps.isRowSelected,
    rowSelectionMode: deps.rowSelectionMode,
    isRowSelectable: deps.isRowSelectable,
    focusedDisplayIndex: deps.focusedDisplayIndex,
    activeCell: deps.activeCell,
    cellRanges: deps.cellRanges,
    editingCell: deps.editingCell,
    editingInitialChar: deps.editingInitialChar,
    rowEditSession: deps.rowEditSession,
    selectedCellKeys: deps.selectedCellKeys,
    fillPreviewCellKeys: deps.fillPreviewCellKeys,
    findMatchKeys,
    activeFindKey,
    draftChanges: deps.draftChanges.size > 0 ? deps.draftChanges : undefined,
    flashedCells: deps.flashedCells.size > 0 ? deps.flashedCells : undefined,
    conditionalFormats: deps.conditionalFormats,
    conditionalFormatCtx: deps.conditionalFormatCtx,
    rowHeight: deps.rowHeight,
    rowLayout: deps.rowLayout,
    overscan: deps.overscan,
    selectColWidth: deps.selectColWidth,
    dragColWidth: deps.dragColWidth,
    showRowDragHandle: deps.showRowDragHandle,
    canMoveRows: deps.canMoveRows,
    getColumnWidth: deps.getColumnWidth,
    getRowKey: deps.getDisplayRowKey,
    registerCleanup: deps.registerCleanup,
    expandedDetailKeys: deps.expandedDetailKeys,
    onToggleRowDetail: deps.onToggleRowDetail,
    renderDetailTable: deps.renderDetailTable,
    onToggleGroup: deps.onToggleGroup,
    onToggleRowSelect: deps.onToggleRowSelect,
    onToggleGroupSelect: deps.onToggleGroupSelect,
    onMoveRowTo: deps.onMoveRowTo,
    onRowEditFieldChange: (columnKey, nextValue) => {
      if (!deps.rowEditSession) return;
      const col = deps.getColumns().find((c) => c.key === columnKey);
      if (!col) return;
      const messages = deps.getMessages();
      updateRowEditField(deps.rowEditSession, col, nextValue, messages);
      renderRowEditBar(deps.rowEditBarEl, deps.rowEditSession, messages, {
        onSave: () => {
          void deps.onCommitRowEdit();
        },
        onCancel: deps.onCancelRowEdit,
      });
    },
    onSaveRowEdit: () => {
      void deps.onCommitRowEdit();
    },
    onCancelRowEdit: deps.onCancelRowEdit,
    onRowActivate: deps.onRowActivated,
    onCellClick: (rowKey, columnKey, displayIndex, shiftKey, addRange, canEdit) => {
      if (deps.shouldSuppressCellClick()) return;
      deps.setFocusLocation(displayIndex, rowKey);
      const nextCell = { rowKey, columnKey };
      const ranges = deps.getCellRanges();
      const anchor = deps.getRangeAnchor();
      if (addRange && ranges.length > 0) {
        deps.addCellRange(nextCell, nextCell);
      } else if (shiftKey && anchor) {
        if (ranges.length > 1) {
          const updated = ranges.slice(0, -1);
          updated.push({ start: anchor, end: nextCell });
          deps.setCellRanges(updated);
        } else {
          deps.setCellRange(anchor, nextCell);
        }
      } else {
        deps.setCellRange(nextCell, nextCell);
        if (deps.getOptions().singleClickEdit && canEdit) {
          deps.startCellEdit(rowKey, columnKey);
        }
      }
    },
    onCellDoubleClick: (rowKey, columnKey) => {
      deps.startCellEdit(rowKey, columnKey);
    },
    onFillHandleDrop: (sourceRowKey, sourceColKey, targetRowKey, targetColKey) => {
      deps.setCellRange(
        { rowKey: sourceRowKey, columnKey: sourceColKey },
        { rowKey: targetRowKey, columnKey: targetColKey }
      );
      if (targetColKey !== sourceColKey && targetRowKey === sourceRowKey) {
        void deps.fillRight();
      } else if (targetRowKey !== sourceRowKey && targetColKey === sourceColKey) {
        void deps.fillDown();
      } else if (targetRowKey !== sourceRowKey && targetColKey !== sourceColKey) {
        void deps.fillDown().then(() => deps.fillRight());
      }
    },
    onFillRangeDrop: (sourceRange, targetRange) => {
      void deps.fillRange(sourceRange, targetRange);
    },
    setActiveFillDragCleanup: deps.setActiveFillDragCleanup,
    onCellContextMenu: deps.openContextMenu,
    onEditorCommit: (rowKey, columnKey, nextValue, move) => {
      const entry = deps.findDataRowByKey(rowKey);
      if (!entry) {
        deps.cancelCellEdit();
        return;
      }
      const nextCell = move ? deps.findAdjacentEditableCell(rowKey, columnKey, move) : null;
      if (deps.getOptions().editMode === 'batch') {
        deps.stageDraftChange(rowKey, columnKey, nextValue);
        if (nextCell) deps.startCellEdit(nextCell.rowKey, nextCell.columnKey);
        return;
      }
      const col = deps.getColumns().find((c) => c.key === columnKey);
      const prevValue = col ? getTableCellValue(entry.row, col) : entry.row[columnKey];
      if (prevValue === nextValue) {
        deps.cancelCellEdit();
        if (nextCell) deps.startCellEdit(nextCell.rowKey, nextCell.columnKey);
        return;
      }
      void deps
        .commitCellChanges(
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
        )
        .then((ok) => {
          if (ok && nextCell && !deps.isDestroyed()) {
            deps.startCellEdit(nextCell.rowKey, nextCell.columnKey);
          }
        });
    },
    onEditorCancel: deps.cancelCellEdit,
  });
}
