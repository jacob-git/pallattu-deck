import { buildHeaderGroupTiers } from './column-groups.js';
import { trailingColumnFlex } from './column-sizing.js';
import { attachHeaderDragReorder } from './header-interactions.js';
import type { ResolvedTableMessages } from './messages.js';
import type { ColumnWindow } from './remote-row-model.js';
import { clampColumnWidth } from './row-model.js';
import type {
  TableColumn,
  TableColumnFilter,
  TableColumnGroupConfig,
  TableOptions,
  TableRow,
  TableRowSelectionMode,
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
  columnOrder: string[];
  columnWindow?: ColumnWindow;
  leftOffsets: Map<string, number>;
  rightOffsets: Map<string, number>;
  totalWidth: number;
  selectColWidth: number;
  dragColWidth?: number;
  showRowDragHandle?: boolean;
  processedRows: TableRow[];
  totalMatchingRows?: number;
  selectedRowKeys: Set<string>;
  selectionMode?: 'explicit' | 'allMatching';
  rowSelectionMode?: TableRowSelectionMode;
  isRowSelectable?: (row: TableRow, index: number) => boolean;
  hasRemoteModel?: boolean;
  hasSelectionEligibility?: boolean;
  selectableTotalRows?: number | null;
  excludedRowKeys?: Set<string>;
  sorts: TableSort[];
  columnFilterValues: Map<string, TableColumnFilter>;
  pivotActive?: boolean;
  collapsedColumnGroups?: ReadonlySet<string>;
  columnGroupConfigs?: ReadonlyMap<string, TableColumnGroupConfig>;
  getColumnWidth: (col: TableColumn) => number;
  getDisplayRowKey?: (row: TableRow, index: number) => string;
  registerCleanup?: (fn: () => void) => void;
  onColumnResize: (colKey: string, nextWidth: number) => void;
  onAutoSizeColumn?: (colKey: string) => void;
  onMoveColumn?: (colKey: string, toIndex: number) => void;
  onGroupColumn?: (colKey: string) => void;
  onToggleColumnGroup?: (groupId: string) => void;
  onOpenHeaderMenu?: (colKey: string, anchorEl: HTMLElement, coords?: { x: number; y: number }) => void;
  onOpenFilterPopover?: (colKey: string, anchorEl: HTMLElement) => void;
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
  const tiers = buildHeaderGroupTiers(
    ctx.visibleCols,
    ctx.getColumnWidth,
    ctx.collapsedColumnGroups ?? new Set(),
    ctx.columnGroupConfigs ?? new Map()
  );
  if (tiers.length === 0) {
    ctx.groupHeaderEl.style.display = 'none';
    return;
  }

  ctx.groupHeaderEl.style.display = 'flex';
  ctx.groupHeaderEl.style.flexDirection = 'column';
  ctx.groupHeaderEl.style.minWidth = `${ctx.totalWidth}px`;

  tiers.forEach((spans, tierIdx) => {
    const tierRow = document.createElement('div');
    tierRow.dataset.ptHeaderGroupTier = String(tierIdx);
    tierRow.style.display = 'flex';
    tierRow.style.minWidth = `${ctx.totalWidth}px`;

    if (ctx.showRowDragHandle && (ctx.dragColWidth ?? 0) > 0) {
      const dragSp = document.createElement('div');
      dragSp.style.position = 'sticky';
      dragSp.style.insetInlineStart = '0px';
      dragSp.style.zIndex = '4';
      dragSp.style.width = `${ctx.dragColWidth}px`;
      dragSp.style.minWidth = `${ctx.dragColWidth}px`;
      dragSp.style.flex = '0 0 auto';
      dragSp.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
      tierRow.appendChild(dragSp);
    }

    if (ctx.options.selectable) {
      const spacer = document.createElement('div');
      spacer.style.position = 'sticky';
      spacer.style.insetInlineStart = `${ctx.dragColWidth ?? 0}px`;
      spacer.style.zIndex = '4';
      spacer.style.width = `${ctx.selectColWidth}px`;
      spacer.style.minWidth = `${ctx.selectColWidth}px`;
      spacer.style.flex = '0 0 auto';
      spacer.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
      tierRow.appendChild(spacer);
    }

    for (const span of spans) {
      const cell = document.createElement('div');
      cell.className = 'pt-table-group-cell';
      cell.style.width = `${span.width}px`;
      cell.style.minWidth = `${span.width}px`;
      cell.style.boxSizing = 'border-box';
      cell.style.flex = span.isLast ? trailingFlex : '0 0 auto';
      cell.style.padding = '4px 10px';
      cell.style.fontSize = '11px';
      cell.style.fontWeight = '600';
      cell.style.textTransform = 'uppercase';
      cell.style.letterSpacing = '0.03em';
      cell.style.color = 'var(--pd-text-muted, #64748b)';
      cell.style.borderBottom = '1px solid var(--pd-border, #e2e8f0)';
      cell.style.borderRight = span.isLast ? 'none' : '1px solid var(--pd-border, #e2e8f0)';
      cell.style.display = 'flex';
      cell.style.alignItems = 'center';
      cell.style.justifyContent = 'space-between';
      cell.style.gap = '6px';

      const lbl = document.createElement('span');
      lbl.textContent = span.label;
      lbl.style.overflow = 'hidden';
      lbl.style.textOverflow = 'ellipsis';
      lbl.style.whiteSpace = 'nowrap';
      cell.appendChild(lbl);

      if (span.collapsible && ctx.onToggleColumnGroup) {
        const expanded = !span.collapsed;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.ptColGroupToggle = span.id;
        btn.setAttribute('aria-expanded', String(expanded));
        btn.setAttribute('aria-label', ctx.messages.toggleColumnGroup(span.label, expanded));
        btn.textContent = expanded ? '▾' : '▸';
        btn.style.cssText =
          'border:none;background:transparent;color:inherit;cursor:pointer;padding:0 3px;font-size:11px;line-height:1;flex-shrink:0';
        btn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          ctx.onToggleColumnGroup?.(span.id);
        });
        cell.appendChild(btn);
      }

      tierRow.appendChild(cell);
    }
    ctx.groupHeaderEl.appendChild(tierRow);
  });
}

export function renderTableHeader(ctx: TableHeaderContext): void {
  const trailingFlex = trailingColumnFlex(ctx);
  const activeEl = typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
  const activeColGroupToggle =
    activeEl && ctx.groupHeaderEl.contains(activeEl)
      ? activeEl.dataset.ptColGroupToggle ?? null
      : null;
  const activeSortKey =
    activeEl && ctx.headerEl.contains(activeEl)
      ? activeEl.dataset.ptSortKey ?? null
      : null;
  const activeMenuKey =
    activeEl && ctx.headerEl.contains(activeEl)
      ? activeEl.dataset.ptHeaderMenuBtn ?? null
      : null;
  const activeFilterPopoverKey =
    activeEl && ctx.filterRowEl.contains(activeEl)
      ? activeEl.dataset.ptFilterPopoverBtn ?? null
      : null;

  ctx.headerWrapEl.style.minWidth = `${ctx.totalWidth}px`;
  renderGroupedHeaderBand(ctx);

  ctx.headerEl.innerHTML = '';
  ctx.headerEl.style.minWidth = `${ctx.totalWidth}px`;

  const dragW = ctx.showRowDragHandle ? (ctx.dragColWidth ?? 28) : 0;
  const colIndexOffset = (ctx.showRowDragHandle ? 1 : 0) + (ctx.options.selectable ? 1 : 0);

  if (ctx.showRowDragHandle) {
    const dragHeader = document.createElement('div');
    dragHeader.setAttribute('role', 'columnheader');
    dragHeader.setAttribute('aria-colindex', '1');
    dragHeader.setAttribute('aria-label', ctx.messages.dragRowHandle);
    dragHeader.style.position = 'sticky';
    dragHeader.style.insetInlineStart = '0px';
    dragHeader.style.zIndex = '4';
    dragHeader.style.width = `${dragW}px`;
    dragHeader.style.minWidth = `${dragW}px`;
    dragHeader.style.flex = '0 0 auto';
    dragHeader.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
    ctx.headerEl.appendChild(dragHeader);
  }

  if (ctx.options.selectable) {
    const selCell = document.createElement('div');
    selCell.setAttribute('role', 'columnheader');
    selCell.setAttribute('aria-colindex', String(ctx.showRowDragHandle ? 2 : 1));
    selCell.style.position = 'sticky';
    selCell.style.insetInlineStart = `${dragW}px`;
    selCell.style.zIndex = '4';
    selCell.style.width = `${ctx.selectColWidth}px`;
    selCell.style.minWidth = `${ctx.selectColWidth}px`;
    selCell.style.flex = '0 0 auto';
    selCell.style.display = 'flex';
    selCell.style.alignItems = 'center';
    selCell.style.justifyContent = 'center';
    selCell.style.background = 'var(--pd-surface-subtle, #f1f5f9)';

    if (ctx.rowSelectionMode !== 'single') {
      const allChk = document.createElement('input');
      allChk.type = 'checkbox';
      allChk.setAttribute('aria-label', ctx.messages.selectAllRows);
      const totalCount = ctx.totalMatchingRows ?? ctx.processedRows.length;
      if (ctx.selectionMode === 'allMatching') {
        if (ctx.hasRemoteModel && ctx.isRowSelectable && ctx.hasSelectionEligibility) {
          const excludedCount = ctx.excludedRowKeys?.size ?? 0;
          const selectableTotal = ctx.selectableTotalRows;
          if (typeof selectableTotal === 'number') {
            allChk.disabled = selectableTotal === 0;
            allChk.checked = selectableTotal > 0 && excludedCount === 0;
            allChk.indeterminate = selectableTotal > 0 && excludedCount > 0 && excludedCount < selectableTotal;
          } else {
            allChk.checked = totalCount > 0 && excludedCount === 0;
            allChk.indeterminate = totalCount > 0 && excludedCount > 0;
          }
        } else if (ctx.isRowSelectable && ctx.getDisplayRowKey && totalCount === ctx.processedRows.length) {
          let selectableCount = 0;
          let selectedSelectableCount = 0;
          ctx.processedRows.forEach((row, idx) => {
            if (!ctx.isRowSelectable!(row, idx)) return;
            selectableCount += 1;
            const rk = ctx.getDisplayRowKey!(row, idx);
            if (!ctx.excludedRowKeys?.has(rk)) {
              selectedSelectableCount += 1;
            }
          });
          allChk.disabled = selectableCount === 0;
          allChk.checked = selectableCount > 0 && selectedSelectableCount >= selectableCount;
          allChk.indeterminate = selectedSelectableCount > 0 && selectedSelectableCount < selectableCount;
        } else {
          const excludedCount = ctx.excludedRowKeys?.size ?? 0;
          allChk.checked = totalCount > 0 && excludedCount === 0;
          allChk.indeterminate = totalCount > 0 && excludedCount > 0 && excludedCount < totalCount;
        }
      } else if (
        ctx.isRowSelectable &&
        ctx.getDisplayRowKey &&
        (totalCount === ctx.processedRows.length || (ctx.hasRemoteModel && !ctx.hasSelectionEligibility))
      ) {
        let selectableCount = 0;
        let selectedSelectableCount = 0;
        ctx.processedRows.forEach((row, idx) => {
          if (!ctx.isRowSelectable!(row, idx)) return;
          selectableCount += 1;
          if (ctx.selectedRowKeys.has(ctx.getDisplayRowKey!(row, idx))) {
            selectedSelectableCount += 1;
          }
        });
        allChk.disabled = selectableCount === 0;
        allChk.checked = selectableCount > 0 && selectedSelectableCount >= selectableCount;
        allChk.indeterminate = selectedSelectableCount > 0 && selectedSelectableCount < selectableCount;
      } else {
        const targetTotal =
          ctx.hasRemoteModel && ctx.isRowSelectable && ctx.hasSelectionEligibility && typeof ctx.selectableTotalRows === 'number'
            ? ctx.selectableTotalRows
            : totalCount;
        allChk.checked = targetTotal > 0 && ctx.selectedRowKeys.size >= targetTotal;
        allChk.indeterminate =
          ctx.selectedRowKeys.size > 0 && ctx.selectedRowKeys.size < targetTotal;
      }
      allChk.addEventListener('change', () => ctx.onToggleSelectAll(allChk.checked));
      selCell.appendChild(allChk);
    }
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
    cell.setAttribute('aria-colindex', String(colIdx + 1 + colIndexOffset));
    cell.dataset.ptHeaderColKey = col.key;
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
    if (col.headerTooltip) {
      cell.title = col.headerTooltip;
    } else if (col.sortable) {
      cell.title = ctx.messages.sortHelp;
    }

    const sortIdx = ctx.sorts.findIndex((s) => s.key === col.key);
    let sortIndicator = '';
    if (sortIdx !== -1) {
      const s = ctx.sorts[sortIdx]!;
      const arrow = s.direction === 'asc' ? '▲' : '▼';
      sortIndicator = ctx.sorts.length > 1 ? ` ${sortIdx + 1}${arrow}` : ` ${arrow}`;
    }

    if (typeof col.headerRenderer === 'function') {
      const rendered = col.headerRenderer(col);
      if (rendered instanceof HTMLElement) {
        cell.appendChild(rendered);
      } else {
        cell.appendChild(rendered.element);
        if (rendered.destroy && ctx.registerCleanup) ctx.registerCleanup(rendered.destroy);
      }
    } else {
      const labelSpan = document.createElement('span');
      if (col.wrapHeaderText) {
        labelSpan.style.whiteSpace = 'normal';
        labelSpan.style.lineHeight = '1.25';
        labelSpan.style.wordBreak = 'break-word';
      } else {
        labelSpan.style.overflow = 'hidden';
        labelSpan.style.textOverflow = 'ellipsis';
        labelSpan.style.whiteSpace = 'nowrap';
      }
      labelSpan.textContent = `${col.label ?? col.key}${sortIndicator}`;
      cell.appendChild(labelSpan);
    }

    if (ctx.options.headerMenus === true && col.headerMenu !== false && ctx.onOpenHeaderMenu) {
      const menuBtn = document.createElement('button');
      menuBtn.type = 'button';
      menuBtn.dataset.ptHeaderMenuBtn = col.key;
      menuBtn.setAttribute('aria-label', ctx.messages.headerMenuLabel(col.label ?? col.key));
      menuBtn.textContent = '⋮';
      menuBtn.style.cssText = [
        'border:none',
        'background:transparent',
        'color:var(--pd-text-muted, #64748b)',
        'cursor:pointer',
        'padding:0 3px',
        'font-size:13px',
        'line-height:1',
        'flex-shrink:0',
      ].join(';');
      menuBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ctx.onOpenHeaderMenu?.(col.key, menuBtn);
      });
      cell.appendChild(menuBtn);
    }

    if (ctx.options.headerMenus !== false && col.headerMenu !== false && ctx.onOpenHeaderMenu) {
      cell.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        ctx.onOpenHeaderMenu?.(col.key, cell, { x: ev.clientX, y: ev.clientY });
      });
    }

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
        const targetEl = ev.target as HTMLElement;
        if (targetEl.dataset.ptColResize === 'true' || targetEl.closest('[data-pt-header-menu-btn]')) return;
        ctx.onSortChange(col.key, ev.shiftKey);
      });
      cell.addEventListener('keydown', (ev) => {
        if (ev.altKey && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) {
          ev.preventDefault();
          const dir = ctx.options.dir === 'rtl' ? -1 : 1;
          const delta = (ev.key === 'ArrowRight' ? 16 : -16) * dir;
          ctx.onColumnResize(col.key, clampColumnWidth(col, ctx.getColumnWidth(col) + delta));
          return;
        }
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          ctx.onSortChange(col.key, ev.shiftKey);
        }
      });
    }

    if (ctx.options.columnDragReorder !== false && !ctx.pivotActive && !col.lockPosition && ctx.onMoveColumn) {
      attachHeaderDragReorder(cell, {
        colKey: col.key,
        colLabel: col.label ?? col.key,
        headerEl: ctx.headerEl,
        columnOrder: ctx.columnOrder,
        onMoveColumn: ctx.onMoveColumn,
        onGroupColumn: ctx.onGroupColumn,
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
    resizer.addEventListener('dblclick', (ev) => {
      ev.stopPropagation();
      ctx.onAutoSizeColumn?.(col.key);
    });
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

  if (activeColGroupToggle) {
    const escaped = activeColGroupToggle.replace(/"/g, '\\"');
    ctx.groupHeaderEl
      .querySelector<HTMLElement>(`[data-pt-col-group-toggle="${escaped}"]`)
      ?.focus();
  } else if (activeMenuKey) {
    ctx.headerEl.querySelector<HTMLElement>(`[data-pt-header-menu-btn="${activeMenuKey}"]`)?.focus();
  } else if (activeSortKey) {
    ctx.headerEl.querySelector<HTMLElement>(`[data-pt-sort-key="${activeSortKey}"]`)?.focus();
  }

  renderTableColumnFilters(ctx);

  if (activeFilterPopoverKey) {
    ctx.filterRowEl
      .querySelector<HTMLElement>(`[data-pt-filter-popover-btn="${activeFilterPopoverKey}"]`)
      ?.focus();
  }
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

  const dragW = ctx.showRowDragHandle ? (ctx.dragColWidth ?? 28) : 0;
  if (ctx.showRowDragHandle) {
    const dragSp = document.createElement('div');
    dragSp.style.position = 'sticky';
    dragSp.style.insetInlineStart = '0px';
    dragSp.style.zIndex = '3';
    dragSp.style.width = `${dragW}px`;
    dragSp.style.minWidth = `${dragW}px`;
    dragSp.style.flex = '0 0 auto';
    dragSp.style.background = 'var(--pd-surface, #ffffff)';
    ctx.filterRowEl.appendChild(dragSp);
  }

  if (ctx.options.selectable) {
    const spacer = document.createElement('div');
    spacer.style.position = 'sticky';
    spacer.style.insetInlineStart = `${dragW}px`;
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

    const wrap = document.createElement('div');
    wrap.style.display = 'flex';
    wrap.style.alignItems = 'center';
    wrap.style.gap = '4px';

    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = ctx.messages.columnFilter(col.label ?? col.key);
    input.setAttribute('aria-label', input.placeholder);
    const currentFilter = ctx.columnFilterValues.get(col.key);
    input.value = typeof currentFilter === 'string' ? currentFilter : '';
    input.style.flex = '1';
    input.style.minWidth = '0';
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
    wrap.appendChild(input);

    if (ctx.options.filterPopovers !== false && ctx.onOpenFilterPopover) {
      const popBtn = document.createElement('button');
      popBtn.type = 'button';
      popBtn.dataset.ptFilterPopoverBtn = col.key;
      popBtn.setAttribute('aria-label', ctx.messages.filterPopoverLabel(col.label ?? col.key));
      popBtn.textContent = '▾';
      const hasTypedFilter = currentFilter !== undefined && typeof currentFilter !== 'string';
      popBtn.style.cssText = [
        'flex-shrink:0',
        'padding:2px 5px',
        'font-size:11px',
        'border-radius:4px',
        `border:1px solid ${hasTypedFilter ? 'var(--pd-accent, #2563eb)' : 'var(--pd-border, #cbd5e1)'}`,
        `background:${hasTypedFilter ? 'color-mix(in srgb, var(--pd-accent, #2563eb) 14%, var(--pd-surface, #ffffff))' : 'var(--pd-surface, #ffffff)'}`,
        `color:${hasTypedFilter ? 'var(--pd-accent, #2563eb)' : 'var(--pd-text-muted, #64748b)'}`,
        'cursor:pointer',
      ].join(';');
      popBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        ctx.onOpenFilterPopover?.(col.key, popBtn);
      });
      wrap.appendChild(popBtn);
    }

    cell.appendChild(wrap);
    ctx.filterRowEl.appendChild(cell);
  }
}
