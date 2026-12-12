import { trailingColumnFlex } from './column-sizing.js';
import { formatTableCellValue } from './format.js';
import type { ResolvedTableMessages } from './messages.js';
import { getTableRowKey, type DisplayRow } from './row-model.js';
import type { TableColumn, TableOptions, TableRow, TableRowSelectionMode } from './types.js';

export function applyPinnedBodyCellStyle(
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

export function renderEmptyOrLoadingOverlay(
  viewportEl: HTMLElement,
  params: {
    loading: boolean;
    options: TableOptions;
    messages: ResolvedTableMessages;
    registerCleanup: (fn: () => void) => void;
  }
): void {
  const renderer = params.loading
    ? params.options.loadingOverlayRenderer
    : params.options.emptyOverlayRenderer;

  if (renderer) {
    const rendered = renderer();
    const wrap = document.createElement('div');
    wrap.setAttribute('role', 'status');
    wrap.dataset.ptBodyOverlay = params.loading ? 'loading' : 'empty';
    wrap.style.padding = '24px';
    wrap.style.textAlign = 'center';
    if (rendered instanceof HTMLElement) {
      wrap.appendChild(rendered);
    } else {
      wrap.appendChild(rendered.element);
      if (rendered.destroy) params.registerCleanup(rendered.destroy);
    }
    viewportEl.appendChild(wrap);
    return;
  }

  const empty = document.createElement('div');
  empty.style.padding = '24px';
  empty.style.textAlign = 'center';
  empty.style.color = 'var(--pd-text-muted, #64748b)';
  empty.textContent = params.loading ? params.messages.loadingRows : params.messages.noMatchingRows;
  empty.setAttribute('role', 'status');
  viewportEl.appendChild(empty);
}

function formatSubtotal(
  col: TableColumn,
  val: number,
  locale?: string
): string {
  const isCountAgg = col.aggFunc === 'count' || col.aggFunc === 'countDistinct';
  if (isCountAgg) return val.toLocaleString(locale);
  if (col.format) return col.format(val, {});
  if (col.valueFormat) return formatTableCellValue(val, col.valueFormat);
  return val.toLocaleString(locale);
}

export function renderGroupOrFooterRow(
  entry: Extract<DisplayRow, { kind: 'group' | 'groupFooter' }>,
  rowEl: HTMLElement,
  rowIndex: number,
  ctx: {
    options: TableOptions;
    messages: ResolvedTableMessages;
    viewportElId: string;
    scrollerEl: HTMLElement;
    visibleCols: TableColumn[];
    leftOffsets: Map<string, number>;
    rightOffsets: Map<string, number>;
    selectColWidth: number;
    dragColWidth: number;
    showRowDragHandle: boolean;
    focusedDisplayIndex: number;
    hasVirtualizedCols: boolean;
    rowSelectionMode?: TableRowSelectionMode;
    isRowSelected?: (rowKey: string) => boolean;
    isRowSelectable?: (row: TableRow, index: number) => boolean;
    onToggleGroupSelect?: (groupRows: TableRow[], checked: boolean) => void;
    getColumnWidth: (col: TableColumn) => number;
    onToggleGroup: (groupKey: string) => void;
  }
): void {
  const isFooter = entry.kind === 'groupFooter';
  const trailingFlex = trailingColumnFlex({
    visibleCols: ctx.visibleCols,
    leftOffsets: ctx.leftOffsets,
    rightOffsets: ctx.rightOffsets,
  });

  if (isFooter) {
    rowEl.dataset.ptGroupFooter = entry.groupKey;
    rowEl.style.background = 'color-mix(in srgb, var(--pd-surface-subtle, #f1f5f9) 65%, var(--pd-surface, #ffffff))';
    rowEl.style.fontWeight = '600';
  } else {
    rowEl.setAttribute('aria-expanded', String(!entry.collapsed));
    if (rowIndex === ctx.focusedDisplayIndex) {
      rowEl.id = ctx.viewportElId + '-group-' + rowIndex;
      ctx.scrollerEl.setAttribute('aria-activedescendant', rowEl.id);
      rowEl.style.outline = '2px solid var(--pd-accent, #2563eb)';
      rowEl.style.outlineOffset = '-2px';
    }
    rowEl.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
    rowEl.style.fontWeight = '600';
    rowEl.style.cursor = 'pointer';
    rowEl.addEventListener('click', () => ctx.onToggleGroup(entry.groupKey));
  }

  if (ctx.showRowDragHandle) {
    const dragSp = document.createElement('div');
    dragSp.style.cssText = `position:sticky;inset-inline-start:0px;z-index:1;width:${ctx.dragColWidth}px;min-width:${ctx.dragColWidth}px;flex:0 0 auto;background:var(--pd-surface-subtle, #f1f5f9)`;
    rowEl.appendChild(dragSp);
  }

  if (ctx.options.selectable) {
    const spacer = document.createElement('div');
    spacer.style.position = 'sticky';
    spacer.style.insetInlineStart = `${ctx.showRowDragHandle ? ctx.dragColWidth : 0}px`;
    spacer.style.zIndex = '1';
    spacer.style.width = `${ctx.selectColWidth}px`;
    spacer.style.minWidth = `${ctx.selectColWidth}px`;
    spacer.style.flex = '0 0 auto';
    spacer.style.display = 'flex';
    spacer.style.alignItems = 'center';
    spacer.style.justifyContent = 'center';
    spacer.style.background = 'var(--pd-surface-subtle, #f1f5f9)';

    if (
      !isFooter &&
      ctx.options.groupSelectsChildren &&
      ctx.rowSelectionMode !== 'single' &&
      entry.kind === 'group' &&
      entry.rows &&
      ctx.onToggleGroupSelect
    ) {
      const selectableRows: Array<{ row: TableRow; key: string }> = [];
      for (let idx = 0; idx < entry.rows.length; idx++) {
        const r = entry.rows[idx]!;
        if (ctx.isRowSelectable && !ctx.isRowSelectable(r, idx)) continue;
        selectableRows.push({ row: r, key: getTableRowKey(ctx.options, r, idx) });
      }
      const selectedInGroup = selectableRows.filter((item) => ctx.isRowSelected?.(item.key)).length;
      const gChk = document.createElement('input');
      gChk.type = 'checkbox';
      gChk.dataset.ptGroupSelect = entry.groupKey;
      gChk.setAttribute('aria-label', ctx.messages.selectGroupRows(entry.label));
      gChk.disabled = selectableRows.length === 0;
      gChk.checked = selectableRows.length > 0 && selectedInGroup === selectableRows.length;
      gChk.indeterminate = selectedInGroup > 0 && selectedInGroup < selectableRows.length;
      gChk.addEventListener('click', (ev) => ev.stopPropagation());
      gChk.addEventListener('change', () => ctx.onToggleGroupSelect?.(entry.rows!, gChk.checked));
      spacer.appendChild(gChk);
    }

    rowEl.appendChild(spacer);
  }

  const displayType = !isFooter ? (ctx.options.groupDisplayType ?? 'singleColumn') : 'singleColumn';
  if (displayType === 'groupRows' && entry.kind === 'group') {
    const full = document.createElement('div');
    full.setAttribute('role', 'gridcell');
    full.setAttribute('aria-colindex', String(1 + (ctx.options.selectable ? 1 : 0) + (ctx.showRowDragHandle ? 1 : 0)));
    full.style.cssText = `flex:1 1 auto;padding:0 ${10 + entry.depth * 16}px;display:flex;align-items:center;gap:12px;overflow:hidden;white-space:nowrap`;
    const arrow = entry.collapsed ? '▸' : '▾';
    const title = document.createElement('span');
    title.textContent = `${arrow} ${entry.groupField ?? ''}: ${ctx.messages.groupSummary(entry.label, entry.count.toLocaleString(ctx.options.locale))}`;
    full.appendChild(title);
    const pills = Object.entries(entry.subtotals)
      .slice(0, 4)
      .map(([k, v]) => {
        const col = ctx.visibleCols.find((c) => c.key === k) ?? { key: k };
        return `${col.label ?? k}: ${formatSubtotal(col, v, ctx.options.locale)}`;
      });
    if (pills.length > 0) {
      const subSpan = document.createElement('span');
      subSpan.style.fontSize = '11px';
      subSpan.style.fontWeight = '500';
      subSpan.style.color = 'var(--pd-text-muted, #64748b)';
      subSpan.textContent = pills.join(' · ');
      full.appendChild(subSpan);
    }
    rowEl.appendChild(full);
    return;
  }

  const targetColIdx =
    displayType === 'multipleColumns' && entry.groupField
      ? Math.max(0, ctx.visibleCols.findIndex((c) => c.key === entry.groupField))
      : 0;
  const colIndexOffset = (ctx.showRowDragHandle ? 1 : 0) + (ctx.options.selectable ? 1 : 0);

  for (let colIdx = 0; colIdx < ctx.visibleCols.length; colIdx++) {
    const col = ctx.visibleCols[colIdx]!;
    const isLast = !ctx.hasVirtualizedCols && colIdx === ctx.visibleCols.length - 1;
    const cell = document.createElement('div');
    cell.setAttribute('role', 'gridcell');
    cell.setAttribute('aria-colindex', String(colIdx + 1 + colIndexOffset));
    const width = ctx.getColumnWidth(col);
    applyPinnedBodyCellStyle(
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

    if (colIdx === targetColIdx) {
      if (isFooter) {
        cell.style.paddingInlineStart = `${10 + entry.depth * 16}px`;
        cell.textContent = `${entry.label} Total (${entry.count.toLocaleString(ctx.options.locale)})`;
      } else if (entry.kind === 'group') {
        const arrow = entry.collapsed ? '▸' : '▾';
        cell.style.paddingInlineStart = `${10 + (displayType === 'multipleColumns' ? 0 : entry.depth * 16)}px`;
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
          btn.style.cssText =
            'flex-shrink:0;scroll-margin-top:48px;padding:1px 6px;font-size:11px;border-radius:999px;border:1px solid var(--pd-border, #cbd5e1);background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a);cursor:pointer';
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
      }
    } else if (col.key in entry.subtotals) {
      const subtotal = entry.subtotals[col.key]!;
      const formatted = formatSubtotal(col, subtotal, ctx.options.locale);
      if (!isFooter && entry.kind === 'group' && ctx.options.onExplainSubtotal) {
        const valSpan = document.createElement('span');
        valSpan.textContent = formatted;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-pt-explain-subtotal', 'true');
        btn.setAttribute('data-pt-explain-column', col.key);
        btn.setAttribute('aria-label', `Explain ${entry.label} ${col.label}`);
        btn.textContent = '?';
        btn.style.cssText =
          'margin-inline-start:6px;padding:0 5px;font-size:10px;border-radius:999px;border:1px solid var(--pd-border, #cbd5e1);background:var(--pd-surface, #ffffff);color:var(--pd-text, #0f172a);cursor:pointer';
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
}
