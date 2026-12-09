import { trailingColumnFlex } from './column-sizing.js';
import { createBuiltinCellEditor } from './cell-editors.js';
import { isColumnEditable } from './edit-engine.js';
import { formatTableCellValue } from './format.js';
import type { ResolvedTableMessages } from './messages.js';
import type { ColumnWindow } from './remote-row-model.js';
import type { RowHeightLayout } from './row-heights.js';
import { getTableCellValue, type DisplayRow } from './row-model.js';
import type {
  TableCellCoords,
  TableCellRenderContext,
  TableColumn,
  TableDraftCellChange,
  TableOptions,
  TableRow,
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
  isRowSelected?: (rowKey: string) => boolean;
  focusedDisplayIndex: number;
  activeCell: TableCellCoords | null;
  editingCell: TableCellCoords | null;
  selectedCellKeys: Set<string>;
  findMatchKeys?: Set<string>;
  activeFindKey?: string | null;
  draftChanges?: Map<string, TableDraftCellChange>;
  rowHeight: number;
  rowLayout?: RowHeightLayout;
  overscan: number;
  selectColWidth: number;
  getColumnWidth: (col: TableColumn) => number;
  getRowKey: (row: TableRow, fallbackIndex: number) => string;
  registerCleanup: (fn: () => void) => void;
  onToggleGroup: (groupKey: string) => void;
  onToggleRowSelect: (rowKey: string, checked: boolean) => void;
  onRowActivate: (displayIndex: number, row: TableRow, dataIndex: number) => void;
  onCellClick: (
    rowKey: string,
    columnKey: string,
    displayIndex: number,
    shiftKey: boolean,
    addRange?: boolean
  ) => void;
  onCellDoubleClick: (rowKey: string, columnKey: string) => void;
  onFillHandleDrop?: (
    sourceRowKey: string,
    sourceColKey: string,
    targetRowKey: string,
    targetColKey: string
  ) => void;
  onCellContextMenu?: (ev: MouseEvent, row: TableRow, rowKey: string, col: TableColumn) => void;
  onEditorCommit: (rowKey: string, columnKey: string, nextValue: unknown) => void;
  onEditorCancel: () => void;
}

function applyPinnedCellStyle(
  cell: HTMLElement,
  colKey: string,
  leftOffsets: Map<string, number>,
  rightOffsets: Map<string, number>,
  bg: string,
  borderColor: string
): void {
  const pinnedLeft = leftOffsets.get(colKey);
  const pinnedRight = rightOffsets.get(colKey);
  if (pinnedLeft !== undefined) {
    cell.style.position = 'sticky';
    cell.style.insetInlineStart = `${pinnedLeft}px`;
    cell.style.zIndex = '1';
    cell.style.background = bg;
    cell.style.borderInlineEnd = `1px solid ${borderColor}`;
  } else if (pinnedRight !== undefined) {
    cell.style.position = 'sticky';
    cell.style.insetInlineEnd = `${pinnedRight}px`;
    cell.style.zIndex = '1';
    cell.style.background = bg;
    cell.style.borderInlineStart = `1px solid ${borderColor}`;
  }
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

  if (total === 0) {
    if (ctx.loadFailed) return;
    const empty = document.createElement('div');
    empty.style.padding = '24px';
    empty.style.textAlign = 'center';
    empty.style.color = 'var(--pd-text-muted, #64748b)';
    empty.textContent = ctx.loading ? ctx.messages.loadingRows : ctx.messages.noMatchingRows;
    empty.setAttribute('role', 'status');
    ctx.viewportEl.appendChild(empty);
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

    if (entry.kind === 'group') {
      rowEl.setAttribute('aria-expanded', String(!entry.collapsed));
      if (i === ctx.focusedDisplayIndex) {
        rowEl.id = ctx.viewportEl.id + '-group-' + i;
        ctx.scrollerEl.setAttribute('aria-activedescendant', rowEl.id);
        rowEl.style.outline = '2px solid var(--pd-accent, #2563eb)';
        rowEl.style.outlineOffset = '-2px';
      }
      rowEl.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
      rowEl.style.fontWeight = '600';
      rowEl.style.cursor = 'pointer';
      rowEl.addEventListener('click', () => ctx.onToggleGroup(entry.groupKey));

      if (ctx.options.selectable) {
        const spacer = document.createElement('div');
        spacer.style.position = 'sticky';
        spacer.style.insetInlineStart = '0px';
        spacer.style.zIndex = '1';
        spacer.style.width = `${ctx.selectColWidth}px`;
        spacer.style.minWidth = `${ctx.selectColWidth}px`;
        spacer.style.flex = '0 0 auto';
        spacer.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
        rowEl.appendChild(spacer);
      }

      for (let colIdx = 0; colIdx < ctx.visibleCols.length; colIdx++) {
        const col = ctx.visibleCols[colIdx]!;
        const isLast = colIdx === ctx.visibleCols.length - 1;
        const cell = document.createElement('div');
        cell.setAttribute('role', 'gridcell');
        cell.setAttribute('aria-colindex', String(colIdx + 1 + (ctx.options.selectable ? 1 : 0)));
        const width = ctx.getColumnWidth(col);
        applyPinnedCellStyle(
          cell,
          col.key,
          ctx.leftOffsets,
          ctx.rightOffsets,
          'var(--pd-surface-subtle, #f1f5f9)',
          'var(--pd-border, #cbd5e1)'
        );
        cell.style.width = `${width}px`;
        cell.style.minWidth = `${width}px`;
        cell.style.boxSizing = 'border-box';
        cell.style.flex = isLast ? trailingFlex : '0 0 auto';
        cell.style.padding = '0 10px';
        cell.style.overflow = 'hidden';
        cell.style.textOverflow = 'ellipsis';
        cell.style.whiteSpace = 'nowrap';
        cell.style.textAlign = col.align ?? 'start';

        if (colIdx === 0) {
          const arrow = entry.collapsed ? '▸' : '▾';
          cell.style.paddingInlineStart = `${10 + entry.depth * 16}px`;
          const textSpan = document.createElement('span');
          textSpan.textContent = `${arrow} ${ctx.messages.groupSummary(entry.label, entry.count.toLocaleString(ctx.options.locale))}`;
          if (ctx.options.onExplainSubtotal) {
            cell.style.display = 'flex';
            cell.style.alignItems = 'center';
            cell.style.gap = '6px';
            textSpan.style.flex = '1 1 auto';
            textSpan.style.minWidth = '0';
            textSpan.style.overflow = 'hidden';
            textSpan.style.textOverflow = 'ellipsis';
          }
          cell.appendChild(textSpan);
          if (ctx.options.onExplainSubtotal) {
            const firstKey = Object.keys(entry.subtotals)[0] ?? '';
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-pt-explain-subtotal', 'true');
            btn.setAttribute('aria-label', `Explain ${entry.label} subtotal`);
            btn.textContent = '?';
            btn.style.flexShrink = '0';
            btn.style.scrollMarginTop = '48px';
            btn.style.padding = '1px 6px';
            btn.style.fontSize = '11px';
            btn.style.borderRadius = '999px';
            btn.style.border = '1px solid var(--pd-border, #cbd5e1)';
            btn.style.background = 'var(--pd-surface, #ffffff)';
            btn.style.color = 'var(--pd-text, #0f172a)';
            btn.style.cursor = 'pointer';
            btn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              ctx.options.onExplainSubtotal?.({
                groupField: entry.groupField ?? '',
                groupValue: entry.groupValue ?? entry.label,
                columnKey: firstKey,
                value: firstKey ? entry.subtotals[firstKey] : entry.count,
                rows: entry.rows ?? [],
              });
            });
            cell.appendChild(btn);
          }
        } else if (col.key in entry.subtotals) {
          const subtotal = entry.subtotals[col.key]!;
          const isCountAgg = col.aggFunc === 'count' || col.aggFunc === 'countDistinct';
          const formatted = isCountAgg
            ? subtotal.toLocaleString(ctx.options.locale)
            : col.format
              ? col.format(subtotal, {})
              : col.valueFormat
                ? formatTableCellValue(subtotal, col.valueFormat)
                : subtotal.toLocaleString(ctx.options.locale);
          if (ctx.options.onExplainSubtotal) {
            const valSpan = document.createElement('span');
            valSpan.textContent = formatted;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.setAttribute('data-pt-explain-subtotal', 'true');
            btn.setAttribute('data-pt-explain-column', col.key);
            btn.setAttribute('aria-label', `Explain ${entry.label} ${col.label}`);
            btn.textContent = '?';
            btn.style.marginInlineStart = '6px';
            btn.style.padding = '0 5px';
            btn.style.fontSize = '10px';
            btn.style.borderRadius = '999px';
            btn.style.border = '1px solid var(--pd-border, #cbd5e1)';
            btn.style.background = 'var(--pd-surface, #ffffff)';
            btn.style.color = 'var(--pd-text, #0f172a)';
            btn.style.cursor = 'pointer';
            btn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              ctx.options.onExplainSubtotal?.({
                groupField: entry.groupField ?? '',
                groupValue: entry.groupValue ?? entry.label,
                columnKey: col.key,
                value: subtotal,
                rows: entry.rows ?? [],
              });
            });
            cell.append(valSpan, btn);
          } else {
            cell.textContent = formatted;
          }
        }
        rowEl.appendChild(cell);
      }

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
    const isSelected = Boolean(
      ctx.options.selectable &&
        (ctx.isRowSelected ? ctx.isRowSelected(rowKey) : ctx.selectedRowKeys.has(rowKey))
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

    if (ctx.options.selectable) {
      const selCell = document.createElement('div');
      selCell.setAttribute('role', 'gridcell');
      selCell.setAttribute('aria-colindex', '1');
      selCell.style.position = 'sticky';
      selCell.style.insetInlineStart = '0px';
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
      chk.setAttribute('aria-label', ctx.messages.selectRow(rowKey));
      chk.addEventListener('click', (ev) => ev.stopPropagation());
      chk.addEventListener('change', () => ctx.onToggleRowSelect(rowKey, chk.checked));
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
      cell.setAttribute('aria-colindex', String(colIdx + 1 + (ctx.options.selectable ? 1 : 0)));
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
      const canEdit = isColumnEditable(ctx.options, col, actionRow);

      const cellBg = isInRange
        ? 'color-mix(in srgb, var(--pd-accent, #2563eb) 14%, var(--pd-surface, #ffffff))'
        : rowBg;
      applyPinnedCellStyle(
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
      }

      cell.style.width = `${width}px`;
      cell.style.minWidth = `${width}px`;
      cell.style.boxSizing = 'border-box';
      cell.style.flex = isLast ? trailingFlex : '0 0 auto';
      if (col.wrapText && !isEditing) {
        cell.style.padding = '6px 10px';
        cell.style.whiteSpace = 'normal';
        cell.style.wordBreak = 'break-word';
        cell.style.lineHeight = '1.4';
      } else {
        cell.style.padding = isEditing ? '2px 4px' : '0 10px';
        cell.style.overflow = 'hidden';
        cell.style.textOverflow = 'ellipsis';
        cell.style.whiteSpace = 'nowrap';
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
      const renderCtx: TableCellRenderContext = {
        value: raw,
        row: actionRow,
        rowKey: actionRowKey,
        column: col,
        rowIndex: actionDataIndex,
      };

      if (isEditing && canEdit) {
        const editorInstance = createBuiltinCellEditor({
          ...renderCtx,
          commit: (nextValue) => ctx.onEditorCommit(actionRowKey, col.key, nextValue),
          cancel: () => ctx.onEditorCancel(),
          allowInvalidCommit: ctx.options.editMode === 'batch',
        }, ctx.messages);
        cell.appendChild(editorInstance.element);
        if (editorInstance.destroy) {
          ctx.registerCleanup(editorInstance.destroy);
        }
        if (editorInstance.focus) {
          focusEditorFn = editorInstance.focus;
        }
      } else {
        cell.addEventListener('click', (ev) => {
          if (continuedAnchor) {
            ev.stopPropagation();
          }
          ctx.onCellClick(
            actionRowKey,
            col.key,
            actionDisplayIndex,
            ev.shiftKey,
            ev.ctrlKey || ev.metaKey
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

        if (isActiveCell && canEdit && ctx.onFillHandleDrop) {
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
          cell.appendChild(handle);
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
        } else {
          const formatted = col.format
            ? col.format(raw, row)
            : col.valueFormat
              ? formatTableCellValue(raw, col.valueFormat)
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
