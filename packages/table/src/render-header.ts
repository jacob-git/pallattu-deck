import { trailingColumnFlex } from './column-sizing.js';
import type { ResolvedTableMessages } from './messages.js';
import type { ColumnWindow } from './remote-row-model.js';
import { clampColumnWidth } from './row-model.js';
import type {
  TableColumn,
  TableColumnFilter,
  TableOptions,
  TableRow,
  TableSort,
} from './types.js';

export interface TableHeaderContext {
  options: TableOptions;
  messages: ResolvedTableMessages;
  headerWrapEl: HTMLElement;
  groupHeaderEl: HTMLElement;
  headerEl: HTMLElement;
  filterRowEl: HTMLElement;
  visibleCols: TableColumn[];
  columnWindow?: ColumnWindow;
  leftOffsets: Map<string, number>;
  rightOffsets: Map<string, number>;
  totalWidth: number;
  selectColWidth: number;
  processedRows: TableRow[];
  totalMatchingRows?: number;
  selectedRowKeys: Set<string>;
  selectionMode?: 'explicit' | 'allMatching';
  excludedRowKeys?: Set<string>;
  sorts: TableSort[];
  columnFilterValues: Map<string, TableColumnFilter>;
  pivotActive?: boolean;
  getColumnWidth: (col: TableColumn) => number;
  onColumnResize: (colKey: string, nextWidth: number) => void;
  onToggleSelectAll: (checked: boolean) => void;
  onSortChange: (colKey: string, shiftKey: boolean) => void;
  onColumnFilterChange: (colKey: string, value: string) => void;
}

function applyPinnedStyle(
  cell: HTMLElement,
  colKey: string,
  leftOffsets: Map<string, number>,
  rightOffsets: Map<string, number>,
  zIndex: string,
  bg: string,
  borderColor: string
): void {
  const pinnedLeft = leftOffsets.get(colKey);
  const pinnedRight = rightOffsets.get(colKey);
  if (pinnedLeft !== undefined) {
    cell.style.position = 'sticky';
    cell.style.insetInlineStart = `${pinnedLeft}px`;
    cell.style.zIndex = zIndex;
    cell.style.background = bg;
    cell.style.borderInlineEnd = `1px solid ${borderColor}`;
  } else if (pinnedRight !== undefined) {
    cell.style.position = 'sticky';
    cell.style.insetInlineEnd = `${pinnedRight}px`;
    cell.style.zIndex = zIndex;
    cell.style.background = bg;
    cell.style.borderInlineStart = `1px solid ${borderColor}`;
  }
}

function renderGroupedHeaderBand(ctx: TableHeaderContext): void {
  const trailingFlex = trailingColumnFlex(ctx);
  ctx.groupHeaderEl.innerHTML = '';
  const hasGroups = ctx.visibleCols.some((col) => Boolean(col.group));
  if (!hasGroups) {
    ctx.groupHeaderEl.style.display = 'none';
    return;
  }

  ctx.groupHeaderEl.style.display = 'flex';
  ctx.groupHeaderEl.style.minWidth = `${ctx.totalWidth}px`;

  if (ctx.options.selectable) {
    const spacer = document.createElement('div');
    spacer.style.position = 'sticky';
    spacer.style.insetInlineStart = '0px';
    spacer.style.zIndex = '4';
    spacer.style.width = `${ctx.selectColWidth}px`;
    spacer.style.minWidth = `${ctx.selectColWidth}px`;
    spacer.style.flex = '0 0 auto';
    spacer.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
    ctx.groupHeaderEl.appendChild(spacer);
  }

  // Group consecutive columns sharing the same group label
  let i = 0;
  while (i < ctx.visibleCols.length) {
    const startCol = ctx.visibleCols[i]!;
    const groupLabel = startCol.group ?? '';
    let width = ctx.getColumnWidth(startCol);
    let j = i + 1;
    while (j < ctx.visibleCols.length && (ctx.visibleCols[j]!.group ?? '') === groupLabel) {
      width += ctx.getColumnWidth(ctx.visibleCols[j]!);
      j += 1;
    }
    const isLast = j === ctx.visibleCols.length;
    const cell = document.createElement('div');
    cell.className = 'pt-table-group-cell';
    cell.style.width = `${width}px`;
    cell.style.minWidth = `${width}px`;
    cell.style.boxSizing = 'border-box';
    cell.style.flex = isLast ? trailingFlex : '0 0 auto';
    cell.style.padding = '4px 10px';
    cell.style.fontSize = '11px';
    cell.style.fontWeight = '600';
    cell.style.textTransform = 'uppercase';
    cell.style.letterSpacing = '0.03em';
    cell.style.color = 'var(--pd-text-muted, #64748b)';
    cell.style.borderBottom = '1px solid var(--pd-border, #e2e8f0)';
    cell.style.borderRight = isLast ? 'none' : '1px solid var(--pd-border, #e2e8f0)';
    cell.textContent = groupLabel;
    ctx.groupHeaderEl.appendChild(cell);
    i = j;
  }
}

export function renderTableHeader(ctx: TableHeaderContext): void {
  const trailingFlex = trailingColumnFlex(ctx);
  const activeSortKey =
    typeof document !== 'undefined' && ctx.headerEl.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.ptSortKey ?? null
      : null;

  ctx.headerWrapEl.style.minWidth = `${ctx.totalWidth}px`;
  renderGroupedHeaderBand(ctx);

  ctx.headerEl.innerHTML = '';
  ctx.headerEl.style.minWidth = `${ctx.totalWidth}px`;

  if (ctx.options.selectable) {
    const selCell = document.createElement('div');
    selCell.setAttribute('role', 'columnheader');
    selCell.setAttribute('aria-colindex', '1');
    selCell.style.position = 'sticky';
    selCell.style.insetInlineStart = '0px';
    selCell.style.zIndex = '4';
    selCell.style.width = `${ctx.selectColWidth}px`;
    selCell.style.minWidth = `${ctx.selectColWidth}px`;
    selCell.style.flex = '0 0 auto';
    selCell.style.display = 'flex';
    selCell.style.alignItems = 'center';
    selCell.style.justifyContent = 'center';
    selCell.style.background = 'var(--pd-surface-subtle, #f1f5f9)';

    const allChk = document.createElement('input');
    allChk.type = 'checkbox';
    allChk.setAttribute('aria-label', ctx.messages.selectAllRows);
    const totalCount = ctx.totalMatchingRows ?? ctx.processedRows.length;
    if (ctx.selectionMode === 'allMatching') {
      const excludedCount = ctx.excludedRowKeys?.size ?? 0;
      allChk.checked = totalCount > 0 && excludedCount === 0;
      allChk.indeterminate = totalCount > 0 && excludedCount > 0 && excludedCount < totalCount;
    } else {
      allChk.checked = totalCount > 0 && ctx.selectedRowKeys.size >= totalCount;
      allChk.indeterminate =
        ctx.selectedRowKeys.size > 0 && ctx.selectedRowKeys.size < totalCount;
    }
    allChk.addEventListener('change', () => ctx.onToggleSelectAll(allChk.checked));
    selCell.appendChild(allChk);
    ctx.headerEl.appendChild(selCell);
  }

  const makeColSpacer = (w: number): HTMLElement => {
    const sp = document.createElement('div');
    sp.setAttribute('aria-hidden', 'true');
    sp.style.width = `${w}px`;
    sp.style.minWidth = `${w}px`;
    sp.style.flex = '0 0 auto';
    return sp;
  };

  const renderCols: Array<{ col?: TableColumn; spacerW?: number; colIdx: number }> = [];
  if (ctx.columnWindow?.virtualized) {
    const colIndexByKey = new Map(ctx.visibleCols.map((c, idx) => [c.key, idx]));
    for (const c of ctx.columnWindow.leftPinned) {
      renderCols.push({ col: c, colIdx: colIndexByKey.get(c.key) ?? 0 });
    }
    if (ctx.columnWindow.leftSpacerW > 0) {
      renderCols.push({ spacerW: ctx.columnWindow.leftSpacerW, colIdx: -1 });
    }
    for (const c of ctx.columnWindow.visibleCenter) {
      renderCols.push({ col: c, colIdx: colIndexByKey.get(c.key) ?? 0 });
    }
    if (ctx.columnWindow.rightSpacerW > 0) {
      renderCols.push({ spacerW: ctx.columnWindow.rightSpacerW, colIdx: -1 });
    }
    for (const c of ctx.columnWindow.rightPinned) {
      renderCols.push({ col: c, colIdx: colIndexByKey.get(c.key) ?? 0 });
    }
  } else {
    ctx.visibleCols.forEach((c, idx) => renderCols.push({ col: c, colIdx: idx }));
  }

  for (const item of renderCols) {
    if (item.spacerW !== undefined) {
      ctx.headerEl.appendChild(makeColSpacer(item.spacerW));
      continue;
    }
    const col = item.col!;
    const colIdx = item.colIdx;
    const isLast = !ctx.columnWindow?.virtualized && colIdx === ctx.visibleCols.length - 1;
    const cell = document.createElement('div');
    cell.setAttribute('role', 'columnheader');
    cell.setAttribute('aria-colindex', String(colIdx + 1 + (ctx.options.selectable ? 1 : 0)));
    const width = ctx.getColumnWidth(col);

    cell.style.position = 'relative';
    applyPinnedStyle(
      cell,
      col.key,
      ctx.leftOffsets,
      ctx.rightOffsets,
      '3',
      'var(--pd-surface-subtle, #f1f5f9)',
      'var(--pd-border, #cbd5e1)'
    );
    cell.style.width = `${width}px`;
    cell.style.minWidth = `${width}px`;
    cell.style.boxSizing = 'border-box';
    cell.style.flex = isLast ? trailingFlex : '0 0 auto';
    cell.style.padding = '8px 10px';
    cell.style.display = 'flex';
    cell.style.alignItems = 'center';
    cell.style.justifyContent = col.align === 'right' ? 'flex-end' : 'space-between';
    cell.style.gap = '4px';
    cell.style.userSelect = 'none';
    cell.style.cursor = col.sortable ? 'pointer' : 'default';
    if (col.sortable) {
      cell.title = ctx.messages.sortHelp;
    }

    const labelSpan = document.createElement('span');
    labelSpan.style.overflow = 'hidden';
    labelSpan.style.textOverflow = 'ellipsis';
    labelSpan.style.whiteSpace = 'nowrap';

    const sortIdx = ctx.sorts.findIndex((s) => s.key === col.key);
    let sortIndicator = '';
    if (sortIdx !== -1) {
      const s = ctx.sorts[sortIdx]!;
      const arrow = s.direction === 'asc' ? '▲' : '▼';
      sortIndicator = ctx.sorts.length > 1 ? ` ${sortIdx + 1}${arrow}` : ` ${arrow}`;
    }
    labelSpan.textContent = `${col.label ?? col.key}${sortIndicator}`;
    cell.appendChild(labelSpan);

    if (col.sortable) {
      const sortState =
        sortIdx !== -1
          ? ctx.sorts[sortIdx]!.direction === 'asc'
            ? 'ascending'
            : 'descending'
          : 'none';
      cell.tabIndex = 0;
      cell.dataset.ptSortKey = col.key;
      cell.setAttribute('aria-sort', sortState);
      cell.setAttribute('aria-label', ctx.messages.sortLabel(col.label ?? col.key, sortState));

      cell.addEventListener('click', (ev) => {
        if ((ev.target as HTMLElement).dataset.ptColResize === 'true') return;
        ctx.onSortChange(col.key, ev.shiftKey);
      });
      cell.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          ctx.onSortChange(col.key, ev.shiftKey);
        }
      });
    }

    const resizer = document.createElement('div');
    resizer.dataset.ptColResize = 'true';
    resizer.style.position = 'absolute';
    resizer.style.top = '0';
    resizer.style.insetInlineEnd = '0';
    resizer.style.width = '6px';
    resizer.style.height = '100%';
    resizer.style.cursor = 'col-resize';
    resizer.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      const startX = ev.clientX;
      const startWidth = ctx.getColumnWidth(col);

      const onMove = (moveEv: PointerEvent) => {
        const direction = ctx.options.dir === 'rtl' ? -1 : 1;
        ctx.onColumnResize(col.key, clampColumnWidth(col, startWidth + direction * (moveEv.clientX - startX)));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    });

    cell.appendChild(resizer);
    ctx.headerEl.appendChild(cell);
  }

  if (activeSortKey) {
    ctx.headerEl.querySelector<HTMLElement>(`[data-pt-sort-key="${activeSortKey}"]`)?.focus();
  }

  renderTableColumnFilters(ctx);
}

export function renderTableColumnFilters(ctx: TableHeaderContext): void {
  const trailingFlex = trailingColumnFlex(ctx);
  ctx.filterRowEl.innerHTML = '';
  if (!ctx.options.columnFilters || ctx.pivotActive) {
    ctx.filterRowEl.style.display = 'none';
    return;
  }

  ctx.filterRowEl.style.display = 'flex';
  ctx.filterRowEl.style.minWidth = `${ctx.totalWidth}px`;

  if (ctx.options.selectable) {
    const spacer = document.createElement('div');
    spacer.style.position = 'sticky';
    spacer.style.insetInlineStart = '0px';
    spacer.style.zIndex = '3';
    spacer.style.width = `${ctx.selectColWidth}px`;
    spacer.style.minWidth = `${ctx.selectColWidth}px`;
    spacer.style.flex = '0 0 auto';
    spacer.style.background = 'var(--pd-surface, #ffffff)';
    ctx.filterRowEl.appendChild(spacer);
  }

  const makeColSpacer = (w: number): HTMLElement => {
    const sp = document.createElement('div');
    sp.setAttribute('aria-hidden', 'true');
    sp.style.width = `${w}px`;
    sp.style.minWidth = `${w}px`;
    sp.style.flex = '0 0 auto';
    return sp;
  };

  const renderCols: Array<{ col?: TableColumn; spacerW?: number; colIdx: number }> = [];
  if (ctx.columnWindow?.virtualized) {
    const colIndexByKey = new Map(ctx.visibleCols.map((c, idx) => [c.key, idx]));
    for (const c of ctx.columnWindow.leftPinned) {
      renderCols.push({ col: c, colIdx: colIndexByKey.get(c.key) ?? 0 });
    }
    if (ctx.columnWindow.leftSpacerW > 0) {
      renderCols.push({ spacerW: ctx.columnWindow.leftSpacerW, colIdx: -1 });
    }
    for (const c of ctx.columnWindow.visibleCenter) {
      renderCols.push({ col: c, colIdx: colIndexByKey.get(c.key) ?? 0 });
    }
    if (ctx.columnWindow.rightSpacerW > 0) {
      renderCols.push({ spacerW: ctx.columnWindow.rightSpacerW, colIdx: -1 });
    }
    for (const c of ctx.columnWindow.rightPinned) {
      renderCols.push({ col: c, colIdx: colIndexByKey.get(c.key) ?? 0 });
    }
  } else {
    ctx.visibleCols.forEach((c, idx) => renderCols.push({ col: c, colIdx: idx }));
  }

  for (const item of renderCols) {
    if (item.spacerW !== undefined) {
      ctx.filterRowEl.appendChild(makeColSpacer(item.spacerW));
      continue;
    }
    const col = item.col!;
    const colIdx = item.colIdx;
    const isLast = !ctx.columnWindow?.virtualized && colIdx === ctx.visibleCols.length - 1;
    const cell = document.createElement('div');
    const width = ctx.getColumnWidth(col);

    applyPinnedStyle(
      cell,
      col.key,
      ctx.leftOffsets,
      ctx.rightOffsets,
      '3',
      'var(--pd-surface, #ffffff)',
      'var(--pd-border, #e2e8f0)'
    );
    cell.style.width = `${width}px`;
    cell.style.minWidth = `${width}px`;
    cell.style.boxSizing = 'border-box';
    cell.style.flex = isLast ? trailingFlex : '0 0 auto';
    cell.style.padding = '4px 6px';

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = ctx.messages.columnFilter(col.label ?? col.key);
    input.setAttribute('aria-label', input.placeholder);
    const currentFilter = ctx.columnFilterValues.get(col.key);
    input.value = typeof currentFilter === 'string' ? currentFilter : '';
    input.style.width = '100%';
    input.style.boxSizing = 'border-box';
    input.style.padding = '3px 6px';
    input.style.fontSize = '11px';
    input.style.border = '1px solid var(--pd-border, #cbd5e1)';
    input.style.borderRadius = '4px';
    input.style.background = 'var(--pd-surface, #ffffff)';
    input.style.color = 'var(--pd-text, #0f172a)';
    input.addEventListener('input', () => {
      ctx.onColumnFilterChange(col.key, input.value.trim().toLowerCase());
    });

    cell.appendChild(input);
    ctx.filterRowEl.appendChild(cell);
  }
}
