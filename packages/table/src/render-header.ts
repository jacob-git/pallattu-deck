import type { TableColumn, TableOptions, TableRow, TableSort } from './types.js';

export interface TableHeaderContext {
  options: TableOptions;
  headerWrapEl: HTMLElement;
  headerEl: HTMLElement;
  filterRowEl: HTMLElement;
  visibleCols: TableColumn[];
  pinnedOffsets: Map<string, number>;
  totalWidth: number;
  selectColWidth: number;
  processedRows: TableRow[];
  selectedRowKeys: Set<string>;
  sorts: TableSort[];
  columnFilterValues: Map<string, string>;
  getColumnWidth: (col: TableColumn) => number;
  onColumnResize: (colKey: string, nextWidth: number) => void;
  onToggleSelectAll: (checked: boolean) => void;
  onSortChange: (colKey: string, shiftKey: boolean) => void;
  onColumnFilterChange: (colKey: string, value: string) => void;
}

export function renderTableHeader(ctx: TableHeaderContext): void {
  const activeSortKey =
    typeof document !== 'undefined' && ctx.headerEl.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.ptSortKey ?? null
      : null;

  ctx.headerEl.innerHTML = '';
  ctx.headerWrapEl.style.minWidth = `${ctx.totalWidth}px`;
  ctx.headerEl.style.minWidth = `${ctx.totalWidth}px`;

  if (ctx.options.selectable) {
    const selCell = document.createElement('div');
    selCell.setAttribute('role', 'columnheader');
    selCell.setAttribute('aria-colindex', '1');
    selCell.style.position = 'sticky';
    selCell.style.left = '0px';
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
    allChk.setAttribute('aria-label', 'Select all rows');
    allChk.checked =
      ctx.processedRows.length > 0 && ctx.selectedRowKeys.size >= ctx.processedRows.length;
    allChk.indeterminate =
      ctx.selectedRowKeys.size > 0 && ctx.selectedRowKeys.size < ctx.processedRows.length;
    allChk.addEventListener('change', () => ctx.onToggleSelectAll(allChk.checked));
    selCell.appendChild(allChk);
    ctx.headerEl.appendChild(selCell);
  }

  for (let colIdx = 0; colIdx < ctx.visibleCols.length; colIdx++) {
    const col = ctx.visibleCols[colIdx]!;
    const isLast = colIdx === ctx.visibleCols.length - 1;
    const cell = document.createElement('div');
    cell.setAttribute('role', 'columnheader');
    cell.setAttribute('aria-colindex', String(colIdx + 1 + (ctx.options.selectable ? 1 : 0)));
    const width = ctx.getColumnWidth(col);
    const pinnedLeft = ctx.pinnedOffsets.get(col.key);

    cell.style.position = pinnedLeft !== undefined ? 'sticky' : 'relative';
    if (pinnedLeft !== undefined) {
      cell.style.left = `${pinnedLeft}px`;
      cell.style.zIndex = '3';
      cell.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
      cell.style.borderRight = '1px solid var(--pd-border, #cbd5e1)';
    }
    cell.style.width = `${width}px`;
    cell.style.minWidth = `${width}px`;
    cell.style.flex = isLast ? '1 0 auto' : '0 0 auto';
    cell.style.padding = '8px 10px';
    cell.style.display = 'flex';
    cell.style.alignItems = 'center';
    cell.style.justifyContent = col.align === 'right' ? 'flex-end' : 'space-between';
    cell.style.gap = '4px';
    cell.style.userSelect = 'none';
    cell.style.cursor = col.sortable ? 'pointer' : 'default';
    if (col.sortable) {
      cell.title = 'Click to sort, Shift+click to add secondary sort';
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
      cell.setAttribute('aria-label', `Sort by ${col.label ?? col.key}, currently ${sortState}`);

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
    resizer.style.right = '0';
    resizer.style.width = '6px';
    resizer.style.height = '100%';
    resizer.style.cursor = 'col-resize';
    resizer.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      ev.preventDefault();
      const startX = ev.clientX;
      const startWidth = ctx.getColumnWidth(col);

      const onMove = (moveEv: PointerEvent) => {
        ctx.onColumnResize(col.key, Math.max(60, startWidth + (moveEv.clientX - startX)));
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
  ctx.filterRowEl.innerHTML = '';
  if (!ctx.options.columnFilters) {
    ctx.filterRowEl.style.display = 'none';
    return;
  }

  ctx.filterRowEl.style.display = 'flex';
  ctx.filterRowEl.style.minWidth = `${ctx.totalWidth}px`;

  if (ctx.options.selectable) {
    const spacer = document.createElement('div');
    spacer.style.position = 'sticky';
    spacer.style.left = '0px';
    spacer.style.zIndex = '3';
    spacer.style.width = `${ctx.selectColWidth}px`;
    spacer.style.minWidth = `${ctx.selectColWidth}px`;
    spacer.style.flex = '0 0 auto';
    spacer.style.background = 'var(--pd-surface, #ffffff)';
    ctx.filterRowEl.appendChild(spacer);
  }

  for (let colIdx = 0; colIdx < ctx.visibleCols.length; colIdx++) {
    const col = ctx.visibleCols[colIdx]!;
    const isLast = colIdx === ctx.visibleCols.length - 1;
    const cell = document.createElement('div');
    cell.setAttribute('role', 'columnheader');
    cell.setAttribute('aria-colindex', String(colIdx + 1 + (ctx.options.selectable ? 1 : 0)));
    const width = ctx.getColumnWidth(col);
    const pinnedLeft = ctx.pinnedOffsets.get(col.key);

    if (pinnedLeft !== undefined) {
      cell.style.position = 'sticky';
      cell.style.left = `${pinnedLeft}px`;
      cell.style.zIndex = '3';
      cell.style.background = 'var(--pd-surface, #ffffff)';
      cell.style.borderRight = '1px solid var(--pd-border, #e2e8f0)';
    }
    cell.style.width = `${width}px`;
    cell.style.minWidth = `${width}px`;
    cell.style.flex = isLast ? '1 0 auto' : '0 0 auto';
    cell.style.padding = '4px 6px';

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = `Filter ${col.label ?? col.key}...`;
    input.value = ctx.columnFilterValues.get(col.key) ?? '';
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
