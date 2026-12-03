import { toCsv } from './csv.js';
import { formatTableCellValue } from './format.js';
import type { TableColumn, TableOptions, TableRow, TableSort } from './types.js';

type DisplayRow =
  | {
      kind: 'group';
      groupKey: string;
      label: string;
      count: number;
      subtotals: Record<string, number>;
      collapsed: boolean;
    }
  | {
      kind: 'data';
      row: TableRow;
      dataIndex: number;
    };

function formatColumnLabel(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function compareCells(a: unknown, b: unknown): number {
  const aNull = a === null || a === undefined;
  const bNull = b === null || b === undefined;
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

export class PallattuTable {
  private container: HTMLElement;
  private options: TableOptions;
  private columns: TableColumn[] = [];
  private columnWidths = new Map<string, number>();
  private columnMaxValues = new Map<string, number>();
  private hiddenColumns = new Set<string>();
  private columnFilterValues = new Map<string, string>();
  private selectedRowKeys = new Set<string>();
  private focusedDisplayIndex = -1;
  private sorts: TableSort[] = [];
  private searchQuery = '';
  private processedRows: TableRow[] = [];
  private displayRows: DisplayRow[] = [];
  private collapsedGroups = new Set<string>();

  private rootEl: HTMLElement;
  private controlsEl: HTMLElement;
  private searchInputEl: HTMLInputElement | null = null;
  private countEl: HTMLElement;
  private scrollerEl: HTMLElement;
  private headerWrapEl: HTMLElement;
  private headerEl: HTMLElement;
  private filterRowEl: HTMLElement;
  private spacerEl: HTMLElement;
  private viewportEl: HTMLElement;
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, options: TableOptions) {
    this.container = container;
    this.options = options;
    this.columns = this.resolveColumns(options);
    for (const col of this.columns) {
      if (col.hidden) this.hiddenColumns.add(col.key);
    }

    this.rootEl = document.createElement('div');
    this.rootEl.className = 'pt-table-root';
    this.rootEl.style.display = 'flex';
    this.rootEl.style.flexDirection = 'column';
    this.rootEl.style.width = '100%';
    this.rootEl.style.height = '100%';
    this.rootEl.style.minHeight = '0';
    this.rootEl.style.fontSize = '13px';

    this.controlsEl = document.createElement('div');
    this.controlsEl.style.display = 'flex';
    this.controlsEl.style.alignItems = 'center';
    this.controlsEl.style.justifyContent = 'space-between';
    this.controlsEl.style.gap = '8px';
    this.controlsEl.style.paddingBottom = '8px';

    this.countEl = document.createElement('span');
    this.countEl.style.fontSize = '12px';
    this.countEl.style.color = 'var(--pd-text-muted, #64748b)';

    this.scrollerEl = document.createElement('div');
    this.scrollerEl.className = 'pt-table-scroller';
    this.scrollerEl.tabIndex = 0;
    this.scrollerEl.style.flex = '1';
    this.scrollerEl.style.minHeight = '0';
    this.scrollerEl.style.overflow = 'auto';
    this.scrollerEl.style.position = 'relative';
    this.scrollerEl.style.border = '1px solid var(--pd-border, #e2e8f0)';
    this.scrollerEl.style.borderRadius = '6px';
    this.scrollerEl.style.outline = 'none';

    this.headerWrapEl = document.createElement('div');
    this.headerWrapEl.style.position = 'sticky';
    this.headerWrapEl.style.top = '0';
    this.headerWrapEl.style.zIndex = '4';
    this.headerWrapEl.style.background = 'var(--pd-surface-subtle, #f1f5f9)';

    this.headerEl = document.createElement('div');
    this.headerEl.className = 'pt-table-header';
    this.headerEl.style.display = 'flex';
    this.headerEl.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
    this.headerEl.style.borderBottom = '1px solid var(--pd-border, #e2e8f0)';
    this.headerEl.style.fontWeight = '600';

    this.filterRowEl = document.createElement('div');
    this.filterRowEl.className = 'pt-table-filter-row';
    this.filterRowEl.style.display = 'none';
    this.filterRowEl.style.background = 'var(--pd-surface, #ffffff)';
    this.filterRowEl.style.borderBottom = '1px solid var(--pd-border, #e2e8f0)';

    this.headerWrapEl.append(this.headerEl, this.filterRowEl);

    this.spacerEl = document.createElement('div');
    this.spacerEl.style.position = 'relative';

    this.viewportEl = document.createElement('div');
    this.viewportEl.className = 'pt-table-viewport';
    this.viewportEl.style.position = 'absolute';
    this.viewportEl.style.left = '0';
    this.viewportEl.style.right = '0';
    this.viewportEl.style.top = '0';

    this.spacerEl.appendChild(this.viewportEl);
    this.scrollerEl.append(this.headerWrapEl, this.spacerEl);
    this.rootEl.append(this.controlsEl, this.scrollerEl);
    this.container.appendChild(this.rootEl);

    this.scrollerEl.addEventListener('scroll', this.handleScroll, { passive: true });
    this.scrollerEl.addEventListener('keydown', this.handleKeyDown);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.renderVisibleRows();
      });
      this.resizeObserver.observe(this.scrollerEl);
    }

    this.buildControls();
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
  }

  update(nextOptions: TableOptions): void {
    this.options = nextOptions;
    this.columns = this.resolveColumns(nextOptions);
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
  }

  setRows(rows: TableRow[]): void {
    this.options = { ...this.options, rows };
    this.columns = this.resolveColumns(this.options);
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
  }

  exportCsv(): string {
    return toCsv(this.processedRows, this.getVisibleColumns());
  }

  resize(): void {
    this.renderVisibleRows();
  }

  destroy(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.scrollerEl.removeEventListener('scroll', this.handleScroll);
    this.scrollerEl.removeEventListener('keydown', this.handleKeyDown);
    this.rootEl.remove();
  }

  getSelectedRows(): TableRow[] {
    if (!this.options.selectable || this.selectedRowKeys.size === 0) return [];
    return this.options.rows.filter((row, idx) =>
      this.selectedRowKeys.has(this.getRowKey(row, idx))
    );
  }

  private getRowKey(row: TableRow, fallbackIndex: number): string {
    const keyField = this.options.rowKey ?? 'id';
    const raw = row[keyField];
    if (raw !== null && raw !== undefined && raw !== '') {
      return String(raw);
    }
    return `__row_${fallbackIndex}`;
  }

  private get selectColWidth(): number {
    return this.options.selectable ? 36 : 0;
  }

  private get rowHeight(): number {
    return Math.max(24, this.options.rowHeight ?? 36);
  }

  private get overscan(): number {
    return Math.max(2, this.options.overscan ?? 8);
  }

  private resolveColumns(options: TableOptions): TableColumn[] {
    if (options.columns && options.columns.length > 0) {
      return options.columns.map((col) => ({
        ...col,
        label: col.label ?? formatColumnLabel(col.key),
        sortable: col.sortable ?? true,
      }));
    }
    const sample = options.rows[0];
    if (!sample) return [];
    return Object.keys(sample).map((key) => ({
      key,
      label: formatColumnLabel(key),
      align: typeof sample[key] === 'number' ? 'right' : 'left',
      sortable: true,
    }));
  }

  private getVisibleColumns(): TableColumn[] {
    const visible = this.columns.filter((col) => !this.hiddenColumns.has(col.key));
    const pinned = visible.filter((c) => c.pinned === 'left');
    const rest = visible.filter((c) => c.pinned !== 'left');
    return [...pinned, ...rest];
  }

  private getPinnedLeftOffsets(cols: TableColumn[]): Map<string, number> {
    const offsets = new Map<string, number>();
    let acc = this.selectColWidth;
    for (const col of cols) {
      if (col.pinned === 'left') {
        offsets.set(col.key, acc);
        acc += this.getColumnWidth(col);
      }
    }
    return offsets;
  }

  private getColumnWidth(col: TableColumn): number {
    return this.columnWidths.get(col.key) ?? col.width ?? 140;
  }

  private getTotalWidth(): number {
    return (
      this.selectColWidth +
      this.getVisibleColumns().reduce((sum, col) => sum + this.getColumnWidth(col), 0)
    );
  }

  private buildControls(): void {
    this.controlsEl.innerHTML = '';
    const showSearch = this.options.searchable ?? true;
    const showExport = this.options.exportable ?? true;

    const left = document.createElement('div');
    left.style.display = 'flex';
    left.style.alignItems = 'center';
    left.style.gap = '8px';

    if (showSearch) {
      const input = document.createElement('input');
      input.type = 'search';
      input.placeholder = 'Search rows...';
      input.value = this.searchQuery;
      input.style.padding = '4px 8px';
      input.style.borderRadius = '5px';
      input.style.border = '1px solid var(--pd-border, #cbd5e1)';
      input.style.background = 'var(--pd-surface, #ffffff)';
      input.style.color = 'var(--pd-text, #0f172a)';
      input.style.fontSize = '12px';
      input.style.width = '180px';
      input.addEventListener('input', () => {
        this.searchQuery = input.value.trim().toLowerCase();
        this.scrollerEl.scrollTop = 0;
        this.recomputeRows();
        this.renderVisibleRows();
      });
      this.searchInputEl = input;
      left.appendChild(input);
    }

    left.appendChild(this.countEl);
    this.controlsEl.appendChild(left);

    const right = document.createElement('div');
    right.style.display = 'flex';
    right.style.alignItems = 'center';
    right.style.gap = '6px';

    if (this.columns.length > 1) {
      const details = document.createElement('details');
      details.style.position = 'relative';

      const summary = document.createElement('summary');
      summary.className = 'pd-btn';
      summary.textContent = 'Columns';
      summary.style.listStyle = 'none';
      summary.style.padding = '4px 10px';
      summary.style.fontSize = '12px';

      const menu = document.createElement('div');
      menu.style.position = 'absolute';
      menu.style.right = '0';
      menu.style.top = 'calc(100% + 4px)';
      menu.style.zIndex = '25';
      menu.style.minWidth = '150px';
      menu.style.padding = '8px';
      menu.style.borderRadius = '6px';
      menu.style.border = '1px solid var(--pd-border, #cbd5e1)';
      menu.style.background = 'var(--pd-surface, #ffffff)';
      menu.style.boxShadow = '0 6px 18px rgba(15, 23, 42, 0.16)';
      menu.style.display = 'flex';
      menu.style.flexDirection = 'column';
      menu.style.gap = '6px';

      for (const col of this.columns) {
        const item = document.createElement('label');
        item.style.display = 'flex';
        item.style.alignItems = 'center';
        item.style.gap = '6px';
        item.style.fontSize = '12px';
        item.style.cursor = 'pointer';

        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = !this.hiddenColumns.has(col.key);
        chk.addEventListener('change', () => {
          if (chk.checked) {
            this.hiddenColumns.delete(col.key);
          } else if (this.getVisibleColumns().length > 1) {
            this.hiddenColumns.add(col.key);
          } else {
            chk.checked = true;
            return;
          }
          this.recomputeRows();
          this.renderHeader();
          this.renderVisibleRows();
        });

        const text = document.createElement('span');
        text.textContent = col.label ?? col.key;
        item.append(chk, text);
        menu.appendChild(item);
      }

      details.append(summary, menu);
      right.appendChild(details);
    }

    if (showExport) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pd-btn';
      btn.textContent = 'Export CSV';
      btn.style.padding = '4px 10px';
      btn.style.fontSize = '12px';
      btn.addEventListener('click', () => {
        this.downloadCsv();
      });
      right.appendChild(btn);
    }

    this.controlsEl.appendChild(right);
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

  private recomputeRows(): void {
    let rows = this.options.rows;

    if (this.searchQuery !== '') {
      const q = this.searchQuery;
      rows = rows.filter((row) =>
        this.columns.some((col) => {
          const val = row[col.key];
          return val !== null && val !== undefined && String(val).toLowerCase().includes(q);
        })
      );
    }

    if (this.columnFilterValues.size > 0) {
      for (const [colKey, query] of this.columnFilterValues.entries()) {
        if (!query) continue;
        rows = rows.filter((row) => {
          const val = row[colKey];
          return val !== null && val !== undefined && String(val).toLowerCase().includes(query);
        });
      }
    }

    if (this.sorts.length > 0) {
      const activeSorts = this.sorts;
      rows = [...rows].sort((a, b) => {
        for (const s of activeSorts) {
          const cmp = compareCells(a[s.key], b[s.key]);
          if (cmp !== 0) {
            return s.direction === 'desc' ? -cmp : cmp;
          }
        }
        return 0;
      });
    }

    this.processedRows = rows;
    this.columnMaxValues.clear();
    for (const col of this.columns) {
      if (!col.dataBar) continue;
      const customMax = typeof col.dataBar === 'object' ? col.dataBar.max : undefined;
      if (customMax !== undefined && customMax > 0) {
        this.columnMaxValues.set(col.key, customMax);
        continue;
      }
      let maxVal = 0;
      for (const r of rows) {
        const v = r[col.key];
        if (typeof v === 'number' && Number.isFinite(v) && v > maxVal) {
          maxVal = v;
        }
      }
      if (maxVal > 0) this.columnMaxValues.set(col.key, maxVal);
    }

    this.rebuildDisplayRows();
    this.updateCountText();

    const totalWidth = Math.max(this.getTotalWidth(), this.scrollerEl.clientWidth);
    this.headerWrapEl.style.minWidth = `${totalWidth}px`;
    this.headerEl.style.minWidth = `${totalWidth}px`;
    this.filterRowEl.style.minWidth = `${totalWidth}px`;
    this.spacerEl.style.minWidth = `${totalWidth}px`;
    this.spacerEl.style.height = `${this.displayRows.length * this.rowHeight}px`;
  }

  private updateCountText(): void {
    const baseText =
      this.processedRows.length === this.options.rows.length
        ? `${this.processedRows.length.toLocaleString()} rows`
        : `${this.processedRows.length.toLocaleString()} of ${this.options.rows.length.toLocaleString()} rows`;
    this.countEl.textContent =
      this.options.selectable && this.selectedRowKeys.size > 0
        ? `${baseText} (${this.selectedRowKeys.size.toLocaleString()} selected)`
        : baseText;
  }

  private rebuildDisplayRows(): void {
    const groupBy = this.options.groupBy;
    if (!groupBy) {
      this.displayRows = this.processedRows.map((row, dataIndex) => ({
        kind: 'data',
        row,
        dataIndex,
      }));
      return;
    }

    const groups = new Map<string, { label: string; rows: TableRow[] }>();
    for (const row of this.processedRows) {
      const raw = row[groupBy];
      const label = raw === null || raw === undefined || raw === '' ? '(Empty)' : String(raw);
      let bucket = groups.get(label);
      if (!bucket) {
        bucket = { label, rows: [] };
        groups.set(label, bucket);
      }
      bucket.rows.push(row);
    }

    const result: DisplayRow[] = [];
    for (const [groupKey, bucket] of groups.entries()) {
      const subtotals: Record<string, number> = {};
      for (const col of this.columns) {
        if (col.key === groupBy) continue;
        let sum = 0;
        let hasNumber = false;
        for (const r of bucket.rows) {
          const val = r[col.key];
          if (typeof val === 'number' && Number.isFinite(val)) {
            sum += val;
            hasNumber = true;
          }
        }
        if (hasNumber) {
          subtotals[col.key] = sum;
        }
      }

      const collapsed = this.collapsedGroups.has(groupKey);
      result.push({
        kind: 'group',
        groupKey,
        label: bucket.label,
        count: bucket.rows.length,
        subtotals,
        collapsed,
      });

      if (!collapsed) {
        bucket.rows.forEach((row, idx) => {
          result.push({ kind: 'data', row, dataIndex: idx });
        });
      }
    }

    this.displayRows = result;
    this.spacerEl.style.height = `${this.displayRows.length * this.rowHeight}px`;
  }

  private renderHeader(): void {
    const activeSortKey =
      typeof document !== 'undefined' && this.headerEl.contains(document.activeElement)
        ? (document.activeElement as HTMLElement).dataset.ptSortKey ?? null
        : null;
    this.headerEl.innerHTML = '';
    const visibleCols = this.getVisibleColumns();
    const pinnedOffsets = this.getPinnedLeftOffsets(visibleCols);
    const totalWidth = Math.max(this.getTotalWidth(), this.scrollerEl.clientWidth);
    this.headerWrapEl.style.minWidth = `${totalWidth}px`;
    this.headerEl.style.minWidth = `${totalWidth}px`;

    if (this.options.selectable) {
      const selCell = document.createElement('div');
      selCell.style.position = 'sticky';
      selCell.style.left = '0px';
      selCell.style.zIndex = '3';
      selCell.style.width = `${this.selectColWidth}px`;
      selCell.style.minWidth = `${this.selectColWidth}px`;
      selCell.style.flex = '0 0 auto';
      selCell.style.display = 'flex';
      selCell.style.alignItems = 'center';
      selCell.style.justifyContent = 'center';
      selCell.style.background = 'var(--pd-surface-subtle, #f1f5f9)';

      const allChk = document.createElement('input');
      allChk.type = 'checkbox';
      allChk.setAttribute('aria-label', 'Select all rows');
      const allSelected =
        this.processedRows.length > 0 &&
        this.processedRows.every((row, idx) => this.selectedRowKeys.has(this.getRowKey(row, idx)));
      allChk.checked = allSelected;
      allChk.addEventListener('change', () => {
        if (allChk.checked) {
          this.processedRows.forEach((row, idx) =>
            this.selectedRowKeys.add(this.getRowKey(row, idx))
          );
        } else {
          this.selectedRowKeys.clear();
        }
        this.updateCountText();
        this.renderVisibleRows();
        this.options.onSelectionChange?.(this.getSelectedRows());
      });
      selCell.appendChild(allChk);
      this.headerEl.appendChild(selCell);
    }

    for (let colIdx = 0; colIdx < visibleCols.length; colIdx++) {
      const col = visibleCols[colIdx]!;
      const isLast = colIdx === visibleCols.length - 1;
      const cell = document.createElement('div');
      const width = this.getColumnWidth(col);
      const pinnedLeft = pinnedOffsets.get(col.key);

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

      const sortIdx = this.sorts.findIndex((s) => s.key === col.key);
      let sortIndicator = '';
      if (sortIdx !== -1) {
        const s = this.sorts[sortIdx]!;
        const arrow = s.direction === 'asc' ? '▲' : '▼';
        sortIndicator = this.sorts.length > 1 ? ` ${sortIdx + 1}${arrow}` : ` ${arrow}`;
      }
      labelSpan.textContent = `${col.label ?? col.key}${sortIndicator}`;
      cell.appendChild(labelSpan);

      if (col.sortable) {
        const sortState =
          sortIdx !== -1
            ? this.sorts[sortIdx]!.direction === 'asc'
              ? 'ascending'
              : 'descending'
            : 'none';
        cell.tabIndex = 0;
        cell.dataset.ptSortKey = col.key;
        cell.setAttribute('role', 'button');
        cell.setAttribute(
          'aria-label',
          `Sort by ${col.label ?? col.key}, currently ${sortState}`
        );

        const triggerSort = (shiftKey: boolean) => {
          const existingIdx = this.sorts.findIndex((s) => s.key === col.key);
          if (shiftKey) {
            if (existingIdx === -1) {
              this.sorts = [...this.sorts, { key: col.key, direction: 'asc' }];
            } else if (this.sorts[existingIdx]!.direction === 'asc') {
              this.sorts = this.sorts.map((s, idx) =>
                idx === existingIdx ? { ...s, direction: 'desc' } : s
              );
            } else {
              this.sorts = this.sorts.filter((_, idx) => idx !== existingIdx);
            }
          } else {
            if (existingIdx === -1 || this.sorts.length > 1) {
              this.sorts = [{ key: col.key, direction: 'asc' }];
            } else if (this.sorts[0]!.direction === 'asc') {
              this.sorts = [{ key: col.key, direction: 'desc' }];
            } else {
              this.sorts = [];
            }
          }
          this.recomputeRows();
          this.renderHeader();
          this.renderVisibleRows();
        };

        cell.addEventListener('click', (ev) => {
          if ((ev.target as HTMLElement).dataset.ptColResize === 'true') return;
          triggerSort(ev.shiftKey);
        });
        cell.addEventListener('keydown', (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            triggerSort(ev.shiftKey);
          }
        });
      }

      // Pointer-based column resize handle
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
        const startWidth = this.getColumnWidth(col);

        const onMove = (moveEv: PointerEvent) => {
          const nextWidth = Math.max(60, startWidth + (moveEv.clientX - startX));
          this.columnWidths.set(col.key, nextWidth);
          this.renderHeader();
          this.renderVisibleRows();
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      });

      cell.appendChild(resizer);
      this.headerEl.appendChild(cell);
    }

    if (activeSortKey) {
      this.headerEl
        .querySelector<HTMLElement>(`[data-pt-sort-key="${activeSortKey}"]`)
        ?.focus();
    }

    this.renderColumnFilterRow(visibleCols, pinnedOffsets, totalWidth);
  }

  private renderColumnFilterRow(
    visibleCols: TableColumn[],
    pinnedOffsets: Map<string, number>,
    totalWidth: number
  ): void {
    this.filterRowEl.innerHTML = '';
    if (!this.options.columnFilters) {
      this.filterRowEl.style.display = 'none';
      return;
    }

    this.filterRowEl.style.display = 'flex';
    this.filterRowEl.style.minWidth = `${totalWidth}px`;

    if (this.options.selectable) {
      const spacer = document.createElement('div');
      spacer.style.position = 'sticky';
      spacer.style.left = '0px';
      spacer.style.zIndex = '3';
      spacer.style.width = `${this.selectColWidth}px`;
      spacer.style.minWidth = `${this.selectColWidth}px`;
      spacer.style.flex = '0 0 auto';
      spacer.style.background = 'var(--pd-surface, #ffffff)';
      this.filterRowEl.appendChild(spacer);
    }

    for (let colIdx = 0; colIdx < visibleCols.length; colIdx++) {
      const col = visibleCols[colIdx]!;
      const isLast = colIdx === visibleCols.length - 1;
      const cell = document.createElement('div');
      const width = this.getColumnWidth(col);
      const pinnedLeft = pinnedOffsets.get(col.key);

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
      input.value = this.columnFilterValues.get(col.key) ?? '';
      input.style.width = '100%';
      input.style.boxSizing = 'border-box';
      input.style.padding = '3px 6px';
      input.style.fontSize = '11px';
      input.style.border = '1px solid var(--pd-border, #cbd5e1)';
      input.style.borderRadius = '4px';
      input.style.background = 'var(--pd-surface, #ffffff)';
      input.style.color = 'var(--pd-text, #0f172a)';
      input.addEventListener('input', () => {
        const val = input.value.trim().toLowerCase();
        if (val === '') this.columnFilterValues.delete(col.key);
        else this.columnFilterValues.set(col.key, val);
        this.scrollerEl.scrollTop = 0;
        this.recomputeRows();
        this.renderVisibleRows();
      });

      cell.appendChild(input);
      this.filterRowEl.appendChild(cell);
    }
  }

  private handleScroll = (): void => {
    this.renderVisibleRows();
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (this.displayRows.length === 0) return;
    if ((event.target as HTMLElement)?.tagName === 'INPUT') return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.focusedDisplayIndex = Math.min(this.displayRows.length - 1, this.focusedDisplayIndex + 1);
      this.ensureRowVisible(this.focusedDisplayIndex);
      this.renderVisibleRows();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.focusedDisplayIndex = Math.max(0, this.focusedDisplayIndex - 1);
      this.ensureRowVisible(this.focusedDisplayIndex);
      this.renderVisibleRows();
    } else if (event.key === ' ' && this.options.selectable && this.focusedDisplayIndex >= 0) {
      const entry = this.displayRows[this.focusedDisplayIndex];
      if (entry && entry.kind === 'data') {
        event.preventDefault();
        const key = this.getRowKey(entry.row, entry.dataIndex);
        if (this.selectedRowKeys.has(key)) this.selectedRowKeys.delete(key);
        else this.selectedRowKeys.add(key);
        this.updateCountText();
        this.renderHeader();
        this.renderVisibleRows();
        this.options.onSelectionChange?.(this.getSelectedRows());
      }
    }
  };

  private ensureRowVisible(index: number): void {
    const top = index * this.rowHeight;
    const bottom = top + this.rowHeight;
    const headerOffset = this.headerWrapEl.offsetHeight || 36;
    if (top < this.scrollerEl.scrollTop) {
      this.scrollerEl.scrollTop = top;
    } else if (bottom > this.scrollerEl.scrollTop + this.scrollerEl.clientHeight - headerOffset) {
      this.scrollerEl.scrollTop = bottom - (this.scrollerEl.clientHeight - headerOffset);
    }
  }

  private renderVisibleRows(): void {
    const total = this.displayRows.length;
    const rowH = this.rowHeight;
    const scrollTop = this.scrollerEl.scrollTop;
    const viewHeight = this.scrollerEl.clientHeight || 240;

    const startIndex = Math.max(0, Math.floor(scrollTop / rowH) - this.overscan);
    const visibleCount = Math.ceil(viewHeight / rowH) + this.overscan * 2;
    const endIndex = Math.min(total, startIndex + visibleCount);

    this.viewportEl.style.transform = `translateY(${startIndex * rowH}px)`;
    this.viewportEl.innerHTML = '';

    if (total === 0) {
      const empty = document.createElement('div');
      empty.style.padding = '24px';
      empty.style.textAlign = 'center';
      empty.style.color = 'var(--pd-text-muted, #64748b)';
      empty.textContent = 'No matching rows';
      this.viewportEl.appendChild(empty);
      return;
    }

    const visibleCols = this.getVisibleColumns();
    const pinnedOffsets = this.getPinnedLeftOffsets(visibleCols);
    const fragment = document.createDocumentFragment();
    for (let i = startIndex; i < endIndex; i++) {
      const entry = this.displayRows[i]!;
      const rowEl = document.createElement('div');
      rowEl.style.display = 'flex';
      rowEl.style.height = `${rowH}px`;
      rowEl.style.alignItems = 'center';
      rowEl.style.borderBottom = '1px solid var(--pd-border, #e2e8f0)';

      if (entry.kind === 'group') {
        rowEl.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
        rowEl.style.fontWeight = '600';
        rowEl.style.cursor = 'pointer';
        rowEl.addEventListener('click', () => {
          if (this.collapsedGroups.has(entry.groupKey)) {
            this.collapsedGroups.delete(entry.groupKey);
          } else {
            this.collapsedGroups.add(entry.groupKey);
          }
          this.rebuildDisplayRows();
          this.renderVisibleRows();
        });

        if (this.options.selectable) {
          const spacer = document.createElement('div');
          spacer.style.position = 'sticky';
          spacer.style.left = '0px';
          spacer.style.zIndex = '1';
          spacer.style.width = `${this.selectColWidth}px`;
          spacer.style.minWidth = `${this.selectColWidth}px`;
          spacer.style.flex = '0 0 auto';
          spacer.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
          rowEl.appendChild(spacer);
        }

        for (let colIdx = 0; colIdx < visibleCols.length; colIdx++) {
          const col = visibleCols[colIdx]!;
          const isLast = colIdx === visibleCols.length - 1;
          const cell = document.createElement('div');
          const width = this.getColumnWidth(col);
          const pinnedLeft = pinnedOffsets.get(col.key);
          if (pinnedLeft !== undefined) {
            cell.style.position = 'sticky';
            cell.style.left = `${pinnedLeft}px`;
            cell.style.zIndex = '1';
            cell.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
            cell.style.borderRight = '1px solid var(--pd-border, #cbd5e1)';
          }
          cell.style.width = `${width}px`;
          cell.style.minWidth = `${width}px`;
          cell.style.flex = isLast ? '1 0 auto' : '0 0 auto';
          cell.style.padding = '0 10px';
          cell.style.overflow = 'hidden';
          cell.style.textOverflow = 'ellipsis';
          cell.style.whiteSpace = 'nowrap';
          cell.style.textAlign = col.align ?? 'left';

          if (colIdx === 0) {
            const arrow = entry.collapsed ? '▸' : '▾';
            cell.textContent = `${arrow} ${entry.label} (${entry.count.toLocaleString()})`;
          } else if (col.key in entry.subtotals) {
            const subtotal = entry.subtotals[col.key]!;
            cell.textContent = col.format
              ? col.format(subtotal, {})
              : col.valueFormat
                ? formatTableCellValue(subtotal, col.valueFormat)
                : subtotal.toLocaleString();
          }
          rowEl.appendChild(cell);
        }

        fragment.appendChild(rowEl);
        continue;
      }

      const row = entry.row;
      const rowKey = this.getRowKey(row, entry.dataIndex);
      const isSelected = Boolean(this.options.selectable && this.selectedRowKeys.has(rowKey));
      const isFocused = i === this.focusedDisplayIndex;
      const rowBg = isSelected
        ? 'color-mix(in srgb, var(--pd-accent, #2563eb) 12%, var(--pd-surface, #ffffff))'
        : i % 2 === 1
          ? 'color-mix(in srgb, var(--pd-surface-subtle, #f1f5f9) 45%, var(--pd-surface, #ffffff))'
          : 'var(--pd-surface, #ffffff)';
      rowEl.style.background = rowBg;
      if (isFocused) {
        rowEl.style.outline = '1px solid var(--pd-accent, #2563eb)';
        rowEl.style.outlineOffset = '-1px';
      }

      if (this.options.selectable) {
        const selCell = document.createElement('div');
        selCell.style.position = 'sticky';
        selCell.style.left = '0px';
        selCell.style.zIndex = '1';
        selCell.style.width = `${this.selectColWidth}px`;
        selCell.style.minWidth = `${this.selectColWidth}px`;
        selCell.style.flex = '0 0 auto';
        selCell.style.display = 'flex';
        selCell.style.alignItems = 'center';
        selCell.style.justifyContent = 'center';
        selCell.style.background = rowBg;

        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = isSelected;
        chk.addEventListener('click', (ev) => ev.stopPropagation());
        chk.addEventListener('change', () => {
          if (chk.checked) this.selectedRowKeys.add(rowKey);
          else this.selectedRowKeys.delete(rowKey);
          this.updateCountText();
          this.renderHeader();
          this.renderVisibleRows();
          this.options.onSelectionChange?.(this.getSelectedRows());
        });
        selCell.appendChild(chk);
        rowEl.appendChild(selCell);
      }

      if (this.options.onRowClick) {
        rowEl.style.cursor = 'pointer';
        rowEl.addEventListener('click', () => {
          this.focusedDisplayIndex = i;
          this.options.onRowClick?.(row, entry.dataIndex);
          this.renderVisibleRows();
        });
      }

      for (let colIdx = 0; colIdx < visibleCols.length; colIdx++) {
        const col = visibleCols[colIdx]!;
        const isLast = colIdx === visibleCols.length - 1;
        const cell = document.createElement('div');
        const width = this.getColumnWidth(col);
        const pinnedLeft = pinnedOffsets.get(col.key);
        if (pinnedLeft !== undefined) {
          cell.style.position = 'sticky';
          cell.style.left = `${pinnedLeft}px`;
          cell.style.zIndex = '1';
          cell.style.background = rowBg;
          cell.style.borderRight = '1px solid var(--pd-border, #e2e8f0)';
        }
        cell.style.width = `${width}px`;
        cell.style.minWidth = `${width}px`;
        cell.style.flex = isLast ? '1 0 auto' : '0 0 auto';
        cell.style.padding = '0 10px';
        cell.style.overflow = 'hidden';
        cell.style.textOverflow = 'ellipsis';
        cell.style.whiteSpace = 'nowrap';
        cell.style.textAlign = col.align ?? 'left';

        const raw = row[col.key];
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
          const maxVal = this.columnMaxValues.get(col.key) ?? 0;
          if (maxVal > 0) {
            const pct = Math.min(100, Math.max(0, (raw / maxVal) * 100));
            const barColor =
              typeof col.dataBar === 'object' && col.dataBar.color
                ? col.dataBar.color
                : 'color-mix(in srgb, var(--pd-accent, #2563eb) 18%, transparent)';
            cell.style.backgroundImage = `linear-gradient(to right, ${barColor} ${pct.toFixed(1)}%, transparent ${pct.toFixed(1)}%)`;
          }
        }

        cell.textContent = formatted;
        rowEl.appendChild(cell);
      }

      fragment.appendChild(rowEl);
    }

    this.viewportEl.appendChild(fragment);
  }

  getSearchQuery(): string {
    return this.searchInputEl?.value ?? this.searchQuery;
  }
}
