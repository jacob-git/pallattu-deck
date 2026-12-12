import { resolveFillHandleCorner } from './cell-range.js';
import { evaluateCellConditionalFormat, type ConditionalFormatContext } from './conditional-format.js';
import { trailingColumnFlex } from './column-sizing.js';
import { createBuiltinCellEditor } from './cell-editors.js';
import { isColumnEditable } from './edit-engine.js';
import { formatTableCellValue } from './format.js';
import type { ResolvedTableMessages } from './messages.js';
import { attachFillHandleDrag } from './pointer-range.js';
import type { ColumnWindow } from './remote-row-model.js';
import {
  applyPinnedBodyCellStyle,
  renderEmptyOrLoadingOverlay,
  renderGroupOrFooterRow,
} from './render-body-extras.js';
import { attachRowDragHandle } from './row-drag.js';
import { renderRowEditInput, type RowEditSession } from './row-editing.js';
import type { RowHeightLayout } from './row-heights.js';
import { getTableCellValue, type DisplayRow } from './row-model.js';
import { renderCellSparkline } from './sparkline.js';
import type {
  TableCellCoords,
  TableCellRange,
  TableCellRenderContext,
  TableColumn,
  TableConditionalFormatRule,
  TableDraftCellChange,
  TableOptions,
  TableRow,
  TableRowSelectionMode,
} from './types.js';

export interface TableViewportContext {
  options: TableOptions;
  messages: ResolvedTableMessages;
  loading: boolean;
  loadFailed: boolean;
  scrollerEl: HTMLElement;
  viewportEl: HTMLElement;
  displayRows: DisplayRow[];
  visibleCols: TableColumn[];
  columnWindow?: ColumnWindow;
  leftOffsets: Map<string, number>;
  rightOffsets: Map<string, number>;
  columnMaxValues: Map<string, number>;
  selectedRowKeys: Set<string>;
  isRowSelected?: (rowKey: string, row?: TableRow, rowIndex?: number) => boolean;
  rowSelectionMode?: TableRowSelectionMode;
  isRowSelectable?: (row: TableRow, rowIndex: number) => boolean;
  focusedDisplayIndex: number;
  activeCell: TableCellCoords | null;
  cellRanges?: TableCellRange[];
  editingCell: TableCellCoords | null;
  editingInitialChar?: string;
  rowEditSession?: RowEditSession | null;
  selectedCellKeys: Set<string>;
  fillPreviewCellKeys?: Set<string>;
  findMatchKeys?: Set<string>;
  activeFindKey?: string | null;
  draftChanges?: Map<string, TableDraftCellChange>;
  flashedCells?: Map<string, 'up' | 'down' | 'neutral'>;
  conditionalFormats?: TableConditionalFormatRule[];
  conditionalFormatCtx?: ConditionalFormatContext | null;
  rowHeight: number;
  rowLayout?: RowHeightLayout;
  overscan: number;
  selectColWidth: number;
  dragColWidth?: number;
  showRowDragHandle?: boolean;
  canMoveRows?: boolean;
  getColumnWidth: (col: TableColumn) => number;
  getRowKey: (row: TableRow, fallbackIndex: number) => string;
  registerCleanup: (fn: () => void) => void;
  expandedDetailKeys?: ReadonlySet<string>;
  onToggleRowDetail?: (rowKey: string) => void;
  renderDetailTable?: (
    row: TableRow,
    rowKey: string
  ) => { element: HTMLElement; destroy: () => void } | null;
  onToggleGroup: (groupKey: string) => void;
  onToggleRowSelect: (rowKey: string, checked: boolean, shiftKey?: boolean) => void;
  onToggleGroupSelect?: (groupRows: TableRow[], checked: boolean) => void;
  onRowActivate: (displayIndex: number, row: TableRow, dataIndex: number) => void;
  onCellClick: (
    rowKey: string,
    columnKey: string,
    displayIndex: number,
    shiftKey: boolean,
    addRange?: boolean,
    canEdit?: boolean
  ) => void;
  onCellDoubleClick: (rowKey: string, columnKey: string) => void;
  onMoveRowTo?: (sourceRowKey: string, targetRowKey: string) => void;
  onRowEditFieldChange?: (columnKey: string, nextValue: unknown) => void;
  onSaveRowEdit?: () => void;
  onCancelRowEdit?: () => void;
  onFillHandleDrop?: (
    sourceRowKey: string,
    sourceColKey: string,
    targetRowKey: string,
    targetColKey: string
  ) => void;
  onFillRangeDrop?: (sourceRange: TableCellRange, targetRange: TableCellRange) => void;
  setActiveFillDragCleanup?: (fn: (() => void) | null) => void;
  onCellContextMenu?: (ev: MouseEvent, row: TableRow, rowKey: string, col: TableColumn) => void;
  onEditorCommit: (
    rowKey: string,
    columnKey: string,
    nextValue: unknown,
    move?: 'nextCol' | 'prevCol' | 'nextRow' | 'prevRow'
  ) => void;
  onEditorCancel: () => void;
}

export function renderTableViewport(ctx: TableViewportContext): void {
  const trailingFlex = trailingColumnFlex(ctx);
  const total = ctx.displayRows.length;
  const rowH = ctx.rowHeight;
  const scrollTop = ctx.scrollerEl.scrollTop;
  const viewHeight = ctx.scrollerEl.clientHeight || 240;

  const { startIdx: startIndex, endIdx: endIndex } = ctx.rowLayout
    ? ctx.rowLayout.findRange(scrollTop, viewHeight, ctx.overscan)
    : {
        startIdx: Math.max(0, Math.floor(scrollTop / rowH) - ctx.overscan),
        endIdx: Math.min(
          total,
          Math.max(0, Math.floor(scrollTop / rowH) - ctx.overscan) +
            Math.ceil(viewHeight / rowH) +
            ctx.overscan * 2
        ),
      };

  const translateY = ctx.rowLayout ? ctx.rowLayout.getOffset(startIndex) : startIndex * rowH;
  ctx.viewportEl.style.transform = `translateY(${translateY}px)`;
  ctx.viewportEl.innerHTML = '';
  ctx.scrollerEl.removeAttribute('aria-activedescendant');
  if (ctx.options.selectable) {
    ctx.scrollerEl.setAttribute(
      'aria-multiselectable',
      ctx.rowSelectionMode === 'single' ? 'false' : 'true'
    );
  } else {
    ctx.scrollerEl.removeAttribute('aria-multiselectable');
  }

  if (total === 0) {
    if (ctx.loadFailed) return;
    renderEmptyOrLoadingOverlay(ctx.viewportEl, {
      loading: ctx.loading,
      options: ctx.options,
      messages: ctx.messages,
      registerCleanup: ctx.registerCleanup,
    });
    return;
  }

  // Track cells covered by an active vertical rowSpan (including anchors scrolled above startIndex)
  const coveredRowSpanCells = new Set<string>();
  const continuedRowSpanAnchors = new Map<
    string,
    { anchorRow: TableRow; anchorDataIndex: number; anchorDisplayIndex: number; remainingSpan: number }
  >();
  if (startIndex > 0) {
    const rowSpanCols = ctx.visibleCols.filter((c) => typeof c.rowSpan === 'function');
    for (const col of rowSpanCols) {
      let r = 0;
      while (r < startIndex) {
        const prev = ctx.displayRows[r];
        if (!prev || prev.kind !== 'data') {
          r += 1;
          continue;
        }
        const req = Math.floor(col.rowSpan!(prev.row, prev.dataIndex));
        if (req <= 1) {
          r += 1;
          continue;
        }
        // Clamp effective span at group/detail boundaries across displayRows
        let effective = 1;
        while (effective < req && r + effective < total) {
          const next = ctx.displayRows[r + effective];
          if (!next || next.kind !== 'data') break;
          effective += 1;
        }
        const spanEndExclusive = r + effective;
        if (spanEndExclusive > startIndex) {
          // Anchor at r extends into the rendered window [startIndex, endIndex)
          const visibleSpanEnd = Math.min(endIndex, spanEndExclusive);
          const remainingSpan = visibleSpanEnd - startIndex;
          continuedRowSpanAnchors.set(`${startIndex}::${col.key}`, {
            anchorRow: prev.row,
            anchorDataIndex: prev.dataIndex,
            anchorDisplayIndex: r,
            remainingSpan,
          });
          for (let cov = startIndex + 1; cov < visibleSpanEnd; cov++) {
            coveredRowSpanCells.add(`${cov}::${col.key}`);
          }
        }
        r += effective;
      }
    }
  }

  let focusEditorFn: (() => void) | null = null;
  const fillHandleTarget = resolveFillHandleCorner(
    ctx.cellRanges ?? [],
    ctx.activeCell,
    ctx.visibleCols,
    ctx.displayRows,
    ctx.options
  );
  const fragment = document.createDocumentFragment();

  for (let i = startIndex; i < endIndex; i++) {
    const entry = ctx.displayRows[i]!;
    const thisRowH = ctx.rowLayout ? ctx.rowLayout.getHeight(i) : rowH;
    const rowEl = document.createElement('div');
    rowEl.setAttribute('role', 'row');
    rowEl.setAttribute('aria-rowindex', String(i + 2));
    rowEl.style.display = 'flex';
    rowEl.style.height = `${thisRowH}px`;
    rowEl.style.alignItems = entry.kind === 'detail' ? 'stretch' : 'center';
    rowEl.style.borderBottom = '1px solid var(--pd-border, #e2e8f0)';

    if (entry.kind === 'group' || entry.kind === 'groupFooter') {
      renderGroupOrFooterRow(entry, rowEl, i, {
        options: ctx.options,
        messages: ctx.messages,
        viewportElId: ctx.viewportEl.id,
        scrollerEl: ctx.scrollerEl,
        visibleCols: ctx.visibleCols,
        leftOffsets: ctx.leftOffsets,
        rightOffsets: ctx.rightOffsets,
        selectColWidth: ctx.selectColWidth,
        dragColWidth: ctx.dragColWidth ?? 0,
        showRowDragHandle: Boolean(ctx.showRowDragHandle),
        focusedDisplayIndex: ctx.focusedDisplayIndex,
        hasVirtualizedCols: Boolean(ctx.columnWindow?.virtualized),
        rowSelectionMode: ctx.rowSelectionMode,
        isRowSelected: ctx.isRowSelected,
        isRowSelectable: ctx.isRowSelectable,
        onToggleGroupSelect: ctx.onToggleGroupSelect,
        getColumnWidth: ctx.getColumnWidth,
        onToggleGroup: ctx.onToggleGroup,
      });
      fragment.appendChild(rowEl);
      continue;
    }

    if (entry.kind === 'detail') {
      rowEl.dataset.ptRowDetail = entry.rowKey;
      rowEl.style.background = 'var(--pd-surface-subtle, #f8fafc)';
      rowEl.style.padding = '6px 16px';
      rowEl.style.overflow = 'hidden';
      if (ctx.options.detailRenderer) {
        const rendered = ctx.options.detailRenderer(entry.row, entry.rowKey);
        if (rendered instanceof HTMLElement) {
          rowEl.appendChild(rendered);
        } else {
          rowEl.appendChild(rendered.element);
          if (rendered.destroy) ctx.registerCleanup(rendered.destroy);
        }
      } else if (ctx.renderDetailTable) {
        const rendered = ctx.renderDetailTable(entry.row, entry.rowKey);
        if (rendered) {
          rowEl.appendChild(rendered.element);
          ctx.registerCleanup(rendered.destroy);
        }
      }
      fragment.appendChild(rowEl);
      continue;
    }

    if (entry.kind === 'loading') {
      rowEl.dataset.ptRowLoading = 'true';
      rowEl.style.padding = '0 12px';
      rowEl.style.color = 'var(--pd-text-muted, #94a3b8)';
      rowEl.style.fontSize = '12px';
      rowEl.textContent = ctx.messages.loadingRow((entry.dataIndex + 1).toLocaleString(ctx.options.locale));
      fragment.appendChild(rowEl);
      continue;
    }

    const row = entry.row;
    const rowKey = ctx.getRowKey(row, entry.dataIndex);
    rowEl.dataset.ptRowKey = rowKey;
    const canSelectRow = !ctx.options.selectable
      ? false
      : ctx.isRowSelectable
        ? ctx.isRowSelectable(row, entry.dataIndex)
        : true;
    const isSelected = Boolean(
      canSelectRow &&
        (ctx.isRowSelected
          ? ctx.isRowSelected(rowKey, row, entry.dataIndex)
          : ctx.selectedRowKeys.has(rowKey))
    );
    if (ctx.options.selectable) {
      rowEl.setAttribute('aria-selected', String(isSelected));
    }
    const isPivotSubtotal = Boolean(row.__ptPivotSubtotal);
    if (isPivotSubtotal) {
      rowEl.dataset.ptPivotSubtotal = 'true';
      rowEl.style.fontWeight = '600';
    }
    const isFocused = i === ctx.focusedDisplayIndex;
    const rowBg = isSelected
      ? 'color-mix(in srgb, var(--pd-accent, #2563eb) 12%, var(--pd-surface, #ffffff))'
      : isPivotSubtotal
        ? 'var(--pd-surface-subtle, #f1f5f9)'
        : i % 2 === 1
          ? 'color-mix(in srgb, var(--pd-surface-subtle, #f1f5f9) 45%, var(--pd-surface, #ffffff))'
          : 'var(--pd-surface, #ffffff)';
    rowEl.style.background = rowBg;
    if (isFocused) {
      rowEl.dataset.ptRowFocused = 'true';
      rowEl.style.outline = '1px solid var(--pd-accent, #2563eb)';
      rowEl.style.outlineOffset = '-1px';
    }
    if (ctx.options.getRowClass) {
      const cls = ctx.options.getRowClass(row, entry.dataIndex);
      if (cls) rowEl.classList.add(...cls.split(/\s+/).filter(Boolean));
    }
    if (ctx.options.getRowStyle) {
      const st = ctx.options.getRowStyle(row, entry.dataIndex);
      if (st) Object.assign(rowEl.style, st);
    }

    const dragW = ctx.showRowDragHandle ? (ctx.dragColWidth ?? 28) : 0;
    const colIndexOffset = (ctx.showRowDragHandle ? 1 : 0) + (ctx.options.selectable ? 1 : 0);

    if (ctx.showRowDragHandle) {
      const dragCell = document.createElement('div');
      dragCell.setAttribute('role', 'gridcell');
      dragCell.setAttribute('aria-colindex', '1');
      dragCell.dataset.ptRowDragHandle = rowKey;
      dragCell.title = ctx.messages.dragRowHandle;
      dragCell.setAttribute('aria-label', ctx.messages.dragRowHandle);
      dragCell.textContent = '⋮⋮';
      dragCell.style.cssText = [
        'position:sticky',
        'inset-inline-start:0px',
        'z-index:1',
        `width:${dragW}px`,
        `min-width:${dragW}px`,
        'height:100%',
        'flex:0 0 auto',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        `background:${rowBg}`,
        'color:var(--pd-text-muted, #64748b)',
        `cursor:${ctx.canMoveRows ? 'grab' : 'not-allowed'}`,
        `opacity:${ctx.canMoveRows ? '1' : '0.4'}`,
        'user-select:none',
      ].join(';');
      if (ctx.canMoveRows && ctx.onMoveRowTo) {
        attachRowDragHandle(dragCell, {
          rowKey,
          rowLabel: rowKey,
          viewportEl: ctx.viewportEl,
          onMoveRowTo: ctx.onMoveRowTo,
        });
      }
      rowEl.appendChild(dragCell);
    }

    if (ctx.options.selectable) {
      const selCell = document.createElement('div');
      selCell.setAttribute('role', 'gridcell');
      selCell.setAttribute('aria-colindex', String(ctx.showRowDragHandle ? 2 : 1));
      selCell.style.position = 'sticky';
      selCell.style.insetInlineStart = `${dragW}px`;
      selCell.style.zIndex = '1';
      selCell.style.width = `${ctx.selectColWidth}px`;
      selCell.style.minWidth = `${ctx.selectColWidth}px`;
      selCell.style.flex = '0 0 auto';
      selCell.style.display = 'flex';
      selCell.style.alignItems = 'center';
      selCell.style.justifyContent = 'center';
      selCell.style.background = rowBg;

      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = isSelected;
      chk.disabled = !canSelectRow;
      if (!canSelectRow) {
        chk.setAttribute('aria-disabled', 'true');
      }
      chk.setAttribute('aria-label', ctx.messages.selectRow(rowKey));
      let pendingShiftKey = false;
      chk.addEventListener('click', (ev) => {
        ev.stopPropagation();
        pendingShiftKey = ev.shiftKey;
      });
      chk.addEventListener('change', () => {
        const shift = pendingShiftKey;
        pendingShiftKey = false;
        ctx.onToggleRowSelect(rowKey, chk.checked, shift);
      });
      selCell.appendChild(chk);
      rowEl.appendChild(selCell);
    }

    rowEl.addEventListener('click', () => ctx.onRowActivate(i, row, entry.dataIndex));
    if (ctx.options.onRowClick) {
      rowEl.style.cursor = 'pointer';
    }

    const renderCells: Array<{ col?: TableColumn; spacerW?: number; colIdx: number }> = [];
    if (ctx.columnWindow?.virtualized) {
      const colIndexByKey = new Map(ctx.visibleCols.map((c, idx) => [c.key, idx]));
      for (const c of ctx.columnWindow.leftPinned) {
        renderCells.push({ col: c, colIdx: colIndexByKey.get(c.key) ?? 0 });
      }
      if (ctx.columnWindow.leftSpacerW > 0) {
        renderCells.push({ spacerW: ctx.columnWindow.leftSpacerW, colIdx: -1 });
      }
      for (const c of ctx.columnWindow.visibleCenter) {
        renderCells.push({ col: c, colIdx: colIndexByKey.get(c.key) ?? 0 });
      }
      if (ctx.columnWindow.rightSpacerW > 0) {
        renderCells.push({ spacerW: ctx.columnWindow.rightSpacerW, colIdx: -1 });
      }
      for (const c of ctx.columnWindow.rightPinned) {
        renderCells.push({ col: c, colIdx: colIndexByKey.get(c.key) ?? 0 });
      }
    } else {
      ctx.visibleCols.forEach((c, idx) => renderCells.push({ col: c, colIdx: idx }));
    }

    for (let seqIdx = 0; seqIdx < renderCells.length; seqIdx++) {
      const item = renderCells[seqIdx]!;
      if (item.spacerW !== undefined) {
        const sp = document.createElement('div');
        sp.setAttribute('aria-hidden', 'true');
        sp.style.width = `${item.spacerW}px`;
        sp.style.minWidth = `${item.spacerW}px`;
        sp.style.flex = '0 0 auto';
        rowEl.appendChild(sp);
        continue;
      }
      const col = item.col!;
      const colIdx = item.colIdx;
      const isPinnedCol = ctx.leftOffsets.has(col.key) || ctx.rightOffsets.has(col.key);

      // Compute horizontal colSpan (clamped at pinned boundaries)
      let colSpanCount = 1;
      let width = ctx.getColumnWidth(col);
      if (!isPinnedCol && typeof col.colSpan === 'function') {
        const requestedSpan = Math.floor(col.colSpan(row, entry.dataIndex));
        if (requestedSpan > 1) {
          for (let step = 1; step < requestedSpan; step++) {
            const nextItem = renderCells[seqIdx + step];
            if (!nextItem || nextItem.spacerW !== undefined || !nextItem.col) break;
            if (ctx.leftOffsets.has(nextItem.col.key) || ctx.rightOffsets.has(nextItem.col.key)) break;
            width += ctx.getColumnWidth(nextItem.col);
            colSpanCount += 1;
          }
        }
      }

      const isLast =
        !ctx.columnWindow?.virtualized && colIdx + colSpanCount - 1 === ctx.visibleCols.length - 1;
      const cell = document.createElement('div');
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-colindex', String(colIdx + 1 + colIndexOffset));
      if (colSpanCount > 1) {
        cell.setAttribute('aria-colspan', String(colSpanCount));
      }
      cell.dataset.ptColKey = col.key;

      // Check if covered by a vertical rowSpan from an earlier visible row
      const spanCoverKey = `${i}::${col.key}`;
      if (coveredRowSpanCells.has(spanCoverKey)) {
        cell.setAttribute('aria-hidden', 'true');
        cell.style.width = `${width}px`;
        cell.style.minWidth = `${width}px`;
        cell.style.boxSizing = 'border-box';
        cell.style.flex = isLast ? trailingFlex : '0 0 auto';
        cell.style.visibility = 'hidden';
        rowEl.appendChild(cell);
        seqIdx += colSpanCount - 1;
        continue;
      }

      // Compute vertical rowSpan (including continuation from an anchor scrolled above startIndex)
      const continuedAnchor = continuedRowSpanAnchors.get(spanCoverKey);
      let rowSpanCount = 1;
      let spannedHeight = thisRowH;
      if (continuedAnchor) {
        rowSpanCount = continuedAnchor.remainingSpan;
        for (let rStep = 1; rStep < rowSpanCount && i + rStep < endIndex; rStep++) {
          spannedHeight += ctx.rowLayout ? ctx.rowLayout.getHeight(i + rStep) : rowH;
        }
      } else if (typeof col.rowSpan === 'function') {
        const requestedRowSpan = Math.floor(col.rowSpan(row, entry.dataIndex));
        if (requestedRowSpan > 1) {
          for (let rStep = 1; rStep < requestedRowSpan && i + rStep < endIndex; rStep++) {
            const nextEntry = ctx.displayRows[i + rStep];
            if (!nextEntry || nextEntry.kind !== 'data') break;
            spannedHeight += ctx.rowLayout ? ctx.rowLayout.getHeight(i + rStep) : rowH;
            coveredRowSpanCells.add(`${i + rStep}::${col.key}`);
            rowSpanCount += 1;
          }
        }
      }

      const actionRow = continuedAnchor ? continuedAnchor.anchorRow : row;
      const actionDataIndex = continuedAnchor ? continuedAnchor.anchorDataIndex : entry.dataIndex;
      const actionDisplayIndex = continuedAnchor ? continuedAnchor.anchorDisplayIndex : i;
      const actionRowKey = continuedAnchor
        ? ctx.getRowKey(continuedAnchor.anchorRow, continuedAnchor.anchorDataIndex)
        : rowKey;

      const cellId = `${actionRowKey}::${col.key}`;
      const isActiveCell =
        ctx.activeCell?.rowKey === actionRowKey && ctx.activeCell?.columnKey === col.key;
      const isInRange = ctx.selectedCellKeys.has(cellId);
      const isFindMatch = ctx.findMatchKeys?.has(cellId) ?? false;
      const isFindActive = ctx.activeFindKey === cellId;
      const isEditing =
        ctx.editingCell?.rowKey === actionRowKey && ctx.editingCell?.columnKey === col.key;
      const isRowEditing =
        ctx.options.editMode === 'row' && ctx.rowEditSession?.rowKey === actionRowKey;
      const canEdit = isColumnEditable(ctx.options, col, actionRow);
      const flashDir = ctx.flashedCells?.get(cellId);

      const cellBg = isInRange
        ? 'color-mix(in srgb, var(--pd-accent, #2563eb) 14%, var(--pd-surface, #ffffff))'
        : rowBg;
      applyPinnedBodyCellStyle(
        cell,
        col.key,
        ctx.leftOffsets,
        ctx.rightOffsets,
        cellBg,
        'var(--pd-border, #e2e8f0)'
      );
      if (isInRange) {
        cell.dataset.ptCellInRange = 'true';
        cell.style.background = cellBg;
      }
      if (flashDir) {
        cell.dataset.ptCellFlash = flashDir;
        cell.style.background =
          flashDir === 'up'
            ? 'color-mix(in srgb, #16a34a 22%, var(--pd-surface, #ffffff))'
            : flashDir === 'down'
              ? 'color-mix(in srgb, #dc2626 20%, var(--pd-surface, #ffffff))'
              : 'color-mix(in srgb, var(--pd-accent, #2563eb) 20%, var(--pd-surface, #ffffff))';
      }
      if (isFindMatch) {
        cell.dataset.ptFindMatch = 'true';
        cell.style.background = isFindActive
          ? 'color-mix(in srgb, #f59e0b 45%, var(--pd-surface, #ffffff))'
          : 'color-mix(in srgb, #fde047 35%, var(--pd-surface, #ffffff))';
        if (isFindActive) {
          cell.dataset.ptFindActive = 'true';
          cell.style.boxShadow = 'inset 0 0 0 2px #d97706';
        }
      }
      if (isActiveCell) {
        cell.dataset.ptCellActive = 'true';
        cell.style.outline = '2px solid var(--pd-accent, #2563eb)';
        cell.style.outlineOffset = '-2px';
      } else if (ctx.fillPreviewCellKeys?.has(cellId)) {
        cell.dataset.ptFillPreview = 'true';
        cell.style.outline = '1px dashed var(--pd-accent, #2563eb)';
        cell.style.outlineOffset = '-1px';
      }

      cell.style.width = `${width}px`;
      cell.style.minWidth = `${width}px`;
      cell.style.boxSizing = 'border-box';
      cell.style.flex = isLast ? trailingFlex : '0 0 auto';
      if (col.wrapText && !isEditing) {
        cell.style.alignSelf = 'stretch';
        cell.style.padding = '6px 10px';
        cell.style.whiteSpace = 'normal';
        cell.style.wordBreak = 'break-word';
        cell.style.lineHeight = '1.4';
      } else {
        cell.style.alignSelf = 'stretch';
        cell.style.padding = isEditing ? '2px 4px' : '0 10px';
        cell.style.overflow = 'hidden';
        cell.style.textOverflow = 'ellipsis';
        cell.style.whiteSpace = 'nowrap';
        if (!isEditing && !isRowEditing && !col.cellRenderer && !col.sparkline && rowSpanCount <= 1) {
          cell.style.lineHeight = `${thisRowH}px`;
        }
      }
      if (rowSpanCount > 1) {
        cell.setAttribute('aria-rowspan', String(rowSpanCount));
        cell.style.position = isPinnedCol ? 'sticky' : 'relative';
        cell.style.alignSelf = 'flex-start';
        cell.style.height = `${spannedHeight}px`;
        cell.style.display = 'flex';
        cell.style.alignItems = 'center';
        cell.style.background = cellBg;
        cell.style.zIndex = isPinnedCol ? '3' : '2';
        cell.style.borderBottom = '1px solid var(--pd-border, #e2e8f0)';
      }
      cell.style.textAlign = col.align ?? 'start';
      if (canEdit && !isEditing) {
        cell.style.cursor = 'cell';
      }

      if (colSpanCount > 1) {
        seqIdx += colSpanCount - 1;
      }

      const draft = ctx.draftChanges?.get(cellId);
      const draftError = draft ? (draft.validationError ?? draft.saveError) : null;
      if (draft) {
        cell.dataset.ptCellDraft = 'true';
        if (draftError) {
          cell.dataset.ptCellError = 'true';
          cell.style.boxShadow = 'inset 0 0 0 2px #dc2626';
          cell.style.background = 'color-mix(in srgb, #dc2626 10%, var(--pd-surface, #ffffff))';
          cell.title = draftError;
        } else {
          cell.style.boxShadow = 'inset 0 0 0 1.5px #d97706';
          cell.style.background = 'color-mix(in srgb, #f59e0b 10%, var(--pd-surface, #ffffff))';
          cell.title = ctx.messages.draftCell(String(draft.originalValue ?? ''));
        }
      }

      const raw = draft ? draft.draftValue : getTableCellValue(actionRow, col);
      const cfEval = evaluateCellConditionalFormat(
        actionRow,
        col,
        raw,
        ctx.conditionalFormats,
        ctx.conditionalFormatCtx
      );
      if (cfEval && !isEditing && !isRowEditing) {
        cell.dataset.ptCfMatched = 'true';
        if (cfEval.backgroundColor && !isInRange && !flashDir && !isFindMatch && !draft) {
          cell.style.background = cfEval.backgroundColor;
        }
        if (cfEval.textColor && !draft) {
          cell.style.color = cfEval.textColor;
        }
        if (cfEval.bold) cell.style.fontWeight = '600';
        if (cfEval.italic) cell.style.fontStyle = 'italic';
      }
      const renderCtx: TableCellRenderContext = {
        value: raw,
        row: actionRow,
        rowKey: actionRowKey,
        column: col,
        rowIndex: actionDataIndex,
      };

      if (isRowEditing && canEdit && ctx.rowEditSession && ctx.onRowEditFieldChange && ctx.onSaveRowEdit && ctx.onCancelRowEdit) {
        cell.style.padding = '2px 4px';
        const rowInput = renderRowEditInput({
          column: col,
          session: ctx.rowEditSession,
          messages: ctx.messages,
          onFieldChange: ctx.onRowEditFieldChange,
          onSave: ctx.onSaveRowEdit,
          onCancel: ctx.onCancelRowEdit,
        });
        cell.appendChild(rowInput);
        if (col.key === ctx.activeCell?.columnKey) {
          focusEditorFn = () => rowInput.focus();
        }
      } else if (isEditing && canEdit) {
        const editorInstance = createBuiltinCellEditor(
          {
            ...renderCtx,
            initialChar: ctx.editingInitialChar,
            commit: (nextValue) => ctx.onEditorCommit(actionRowKey, col.key, nextValue),
            commitAndMove: (nextValue, move) =>
              ctx.onEditorCommit(actionRowKey, col.key, nextValue, move),
            cancel: () => ctx.onEditorCancel(),
            allowInvalidCommit: ctx.options.editMode === 'batch',
          },
          ctx.messages,
          { enterNavigatesVertically: ctx.options.enterNavigatesVertically }
        );
        cell.appendChild(editorInstance.element);
        if (editorInstance.destroy) {
          ctx.registerCleanup(editorInstance.destroy);
        }
        if (editorInstance.focus) {
          focusEditorFn = editorInstance.focus;
        }
      } else {
        if (col.cellClass) {
          const cls = typeof col.cellClass === 'function' ? col.cellClass(renderCtx) : col.cellClass;
          if (cls) cell.classList.add(...cls.split(/\s+/).filter(Boolean));
        }
        if (col.cellStyle) {
          const st = typeof col.cellStyle === 'function' ? col.cellStyle(renderCtx) : col.cellStyle;
          if (st) Object.assign(cell.style, st);
        }
        cell.addEventListener('click', (ev) => {
          if (continuedAnchor) {
            ev.stopPropagation();
          }
          ctx.onCellClick(
            actionRowKey,
            col.key,
            actionDisplayIndex,
            ev.shiftKey,
            ev.ctrlKey || ev.metaKey,
            canEdit
          );
        });
        if (canEdit) {
          cell.addEventListener('dblclick', (ev) => {
            ev.stopPropagation();
            ctx.onCellDoubleClick(actionRowKey, col.key);
          });
        }
        if (ctx.onCellContextMenu) {
          cell.addEventListener('contextmenu', (ev) => {
            ctx.onCellContextMenu?.(ev, actionRow, actionRowKey, col);
          });
        }

        const isFillCorner =
          fillHandleTarget !== null &&
          fillHandleTarget.cornerCell.rowKey === actionRowKey &&
          fillHandleTarget.cornerCell.columnKey === col.key;
        if (isFillCorner && canEdit && (ctx.onFillRangeDrop || ctx.onFillHandleDrop)) {
          if (!isPinnedCol && rowSpanCount <= 1) {
            cell.style.position = 'relative';
          }
          const handle = document.createElement('div');
          handle.setAttribute('data-pt-fill-handle', 'true');
          handle.setAttribute('title', ctx.messages.fillHandleHelp);
          handle.style.position = 'absolute';
          handle.style.insetInlineEnd = '0';
          handle.style.bottom = '0';
          handle.style.width = '7px';
          handle.style.height = '7px';
          handle.style.background = 'var(--pd-accent, #2563eb)';
          handle.style.border = '1px solid var(--pd-surface, #ffffff)';
          handle.style.cursor = 'crosshair';
          handle.style.zIndex = '5';
          handle.addEventListener('click', (ev) => ev.stopPropagation());
          if (ctx.onFillRangeDrop && ctx.fillPreviewCellKeys && ctx.setActiveFillDragCleanup) {
            attachFillHandleDrag({
              handleEl: handle,
              scrollerEl: ctx.scrollerEl,
              headerWrapEl: ctx.scrollerEl.querySelector<HTMLElement>('.pt-table-header-wrap') ?? ctx.scrollerEl,
              viewportEl: ctx.viewportEl,
              sourceRange: fillHandleTarget.sourceRange,
              visibleCols: ctx.visibleCols,
              displayRows: ctx.displayRows,
              options: ctx.options,
              previewCellKeys: ctx.fillPreviewCellKeys,
              setActiveDragCleanup: ctx.setActiveFillDragCleanup,
              onFillRangeDrop: ctx.onFillRangeDrop,
            });
          } else {
            handle.addEventListener('pointerdown', (ev) => {
              ev.preventDefault();
              ev.stopPropagation();
              const onUp = (upEv: PointerEvent) => {
                window.removeEventListener('pointerup', onUp);
                const el = document.elementFromPoint(upEv.clientX, upEv.clientY) as HTMLElement | null;
                const targetCell = el?.closest<HTMLElement>('[data-pt-col-key]');
                const targetRowEl = targetCell?.closest<HTMLElement>('[data-pt-row-key]');
                const targetColKey = targetCell?.dataset.ptColKey;
                const targetRowKey = targetRowEl?.dataset.ptRowKey;
                if (targetRowKey && targetColKey) {
                  ctx.onFillHandleDrop?.(actionRowKey, col.key, targetRowKey, targetColKey);
                }
              };
              window.addEventListener('pointerup', onUp);
            });
          }
          cell.appendChild(handle);
        }

        if (
          colIdx === 0 &&
          !isPivotSubtotal &&
          ctx.options.detailTable &&
          ctx.options.detailTable.showToggleButton !== false &&
          ctx.onToggleRowDetail
        ) {
          const isExpanded = Boolean(ctx.expandedDetailKeys?.has(rowKey));
          const detailBtn = document.createElement('button');
          detailBtn.type = 'button';
          detailBtn.className = 'pt-detail-toggle';
          detailBtn.textContent = isExpanded ? '▾' : '▸';
          detailBtn.setAttribute('aria-expanded', String(isExpanded));
          detailBtn.setAttribute(
            'aria-label',
            `${isExpanded ? 'Collapse' : 'Expand'} details for ${rowKey}`
          );
          detailBtn.setAttribute('data-pt-detail-toggle', rowKey);
          detailBtn.style.border = 'none';
          detailBtn.style.background = 'transparent';
          detailBtn.style.cursor = 'pointer';
          detailBtn.style.marginInlineEnd = '6px';
          detailBtn.style.padding = '0 3px';
          detailBtn.style.color = 'inherit';
          detailBtn.addEventListener('click', (ev) => {
            ev.stopPropagation();
            ctx.onToggleRowDetail?.(rowKey);
          });
          cell.appendChild(detailBtn);
        }

        if (colIdx === 0 && entry.treeDepth !== undefined) {
          cell.style.paddingInlineStart = `${10 + entry.treeDepth * 18}px`;
          if (entry.hasChildren) {
            const treeIdField = ctx.options.treeData?.idField ?? 'id';
            const treeKey = `tree::${String(row[treeIdField] ?? entry.dataIndex)}`;
            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.textContent = entry.treeExpanded ? '▾' : '▸';
            toggle.setAttribute('aria-label', entry.treeExpanded ? ctx.messages.collapseBranch : ctx.messages.expandBranch);
            toggle.setAttribute('data-pt-tree-toggle', treeKey);
            toggle.style.border = 'none';
            toggle.style.background = 'transparent';
            toggle.style.cursor = 'pointer';
            toggle.style.marginRight = '6px';
            toggle.style.padding = '0 2px';
            toggle.style.color = 'inherit';
            toggle.addEventListener('click', (ev) => {
              ev.stopPropagation();
              ctx.onToggleGroup(treeKey);
            });
            cell.appendChild(toggle);
          }
        }

        if (col.cellRenderer) {
          const rendered = col.cellRenderer(renderCtx);
          if (rendered instanceof HTMLElement) {
            cell.appendChild(rendered);
          } else {
            cell.appendChild(rendered.element);
            if (rendered.destroy) {
              ctx.registerCleanup(rendered.destroy);
            }
          }
        } else if (col.sparkline) {
          cell.style.display = 'flex';
          cell.style.alignItems = 'center';
          cell.appendChild(renderCellSparkline(raw, col.sparkline));
        } else {
          const formatted = col.format
            ? col.format(raw, row)
            : col.valueFormat
              ? formatTableCellValue(raw, col.valueFormat)
              : Array.isArray(raw)
                ? raw.join(', ')
                : raw === null || raw === undefined
                  ? ''
                  : String(raw);

          if (col.thresholds && typeof raw === 'number' && Number.isFinite(raw)) {
            for (const rule of col.thresholds) {
              const gteOk = rule.gte === undefined || raw >= rule.gte;
              const lteOk = rule.lte === undefined || raw <= rule.lte;
              if (gteOk && lteOk) {
                cell.style.color = rule.color;
                cell.style.fontWeight = '600';
                break;
              }
            }
          }

          if (col.dataBar && typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
            const maxVal = ctx.columnMaxValues.get(col.key) ?? 0;
            if (maxVal > 0) {
              const pct = Math.min(100, Math.max(0, (raw / maxVal) * 100));
              const barColor =
                typeof col.dataBar === 'object' && col.dataBar.color
                  ? col.dataBar.color
                  : 'color-mix(in srgb, var(--pd-accent, #2563eb) 18%, transparent)';
              cell.style.backgroundImage = `linear-gradient(to right, ${barColor} ${pct.toFixed(1)}%, transparent ${pct.toFixed(1)}%)`;
            }
          }

          if (cfEval?.icon) {
            const iconBadge = document.createElement('span');
            iconBadge.setAttribute('data-pt-cf-icon', `${cfEval.icon.set}-${cfEval.icon.tier}`);
            iconBadge.setAttribute('aria-label', cfEval.icon.label);
            iconBadge.textContent = cfEval.icon.symbol;
            iconBadge.style.cssText = [
              'display:inline-flex',
              'align-items:center',
              'justify-content:center',
              'padding:1px 5px',
              'border-radius:999px',
              'font-size:10px',
              'font-weight:700',
              'line-height:1.2',
              'margin-inline-end:6px',
              `background:${cfEval.icon.backgroundColor}`,
              `color:${cfEval.icon.textColor}`,
            ].join(';');
            cell.appendChild(iconBadge);
          }

          if (cell.childNodes.length > 0) {
            cell.appendChild(document.createTextNode(formatted));
          } else {
            cell.textContent = formatted;
          }
        }
      }

      rowEl.appendChild(cell);
    }

    fragment.appendChild(rowEl);
  }

  ctx.viewportEl.appendChild(fragment);
  if (focusEditorFn) {
    focusEditorFn();
  }
}
