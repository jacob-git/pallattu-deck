import { toCsv } from './csv.js';
import { renderTableViewport } from './render-body.js';
import { renderTableHeader } from './render-header.js';
import {
  buildDisplayRows,
  computePinnedLeftOffsets,
  getTableRowKey,
  processTableRows,
  resolveTableColumns,
  type DisplayRow,
} from './row-model.js';
import type { TableColumn, TableOptions, TableRow, TableSort } from './types.js';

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
    this.columns = resolveTableColumns(options);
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
    this.scrollerEl.setAttribute('role', 'grid');
    this.scrollerEl.setAttribute('aria-label', 'Data table');
    this.scrollerEl.style.flex = '1';
    this.scrollerEl.style.minHeight = '0';
    this.scrollerEl.style.overflow = 'auto';
    this.scrollerEl.style.position = 'relative';
    this.scrollerEl.style.border = '1px solid var(--pd-border, #e2e8f0)';
    this.scrollerEl.style.borderRadius = '6px';
    this.scrollerEl.style.outline = 'none';

    this.headerWrapEl = document.createElement('div');
    this.headerWrapEl.setAttribute('role', 'rowgroup');
    this.headerWrapEl.style.position = 'sticky';
    this.headerWrapEl.style.top = '0';
    this.headerWrapEl.style.zIndex = '4';
    this.headerWrapEl.style.background = 'var(--pd-surface-subtle, #f1f5f9)';

    this.headerEl = document.createElement('div');
    this.headerEl.className = 'pt-table-header';
    this.headerEl.setAttribute('role', 'row');
    this.headerEl.setAttribute('aria-rowindex', '1');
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
    this.spacerEl.setAttribute('role', 'rowgroup');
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
    this.columns = resolveTableColumns(nextOptions);
    this.recomputeRows();
    this.renderHeader();
    this.renderVisibleRows();
  }

  setRows(rows: TableRow[]): void {
    this.options = { ...this.options, rows };
    this.columns = resolveTableColumns(this.options);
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
      this.selectedRowKeys.has(getTableRowKey(this.options, row, idx))
    );
  }

  getSearchQuery(): string {
    return this.searchInputEl?.value ?? this.searchQuery;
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

  private getVisibleColumns(): TableColumn[] {
    const visible = this.columns.filter((col) => !this.hiddenColumns.has(col.key));
    const pinned = visible.filter((c) => c.pinned === 'left');
    const rest = visible.filter((c) => c.pinned !== 'left');
    return [...pinned, ...rest];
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
    const { processedRows, columnMaxValues } = processTableRows(
      this.options.rows,
      this.columns,
      this.searchQuery,
      this.columnFilterValues,
      this.sorts
    );
    this.processedRows = processedRows;
    this.columnMaxValues = columnMaxValues;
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
    this.displayRows = buildDisplayRows(
      this.processedRows,
      this.columns,
      this.options.groupBy,
      this.collapsedGroups
    );
    this.spacerEl.style.height = `${this.displayRows.length * this.rowHeight}px`;
    const colCount = this.getVisibleColumns().length + (this.options.selectable ? 1 : 0);
    this.scrollerEl.setAttribute('aria-rowcount', String(this.displayRows.length + 1));
    this.scrollerEl.setAttribute('aria-colcount', String(colCount));
  }

  private renderHeader(): void {
    const visibleCols = this.getVisibleColumns();
    const pinnedOffsets = computePinnedLeftOffsets(
      visibleCols,
      this.selectColWidth,
      (col) => this.getColumnWidth(col)
    );
    const totalWidth = Math.max(this.getTotalWidth(), this.scrollerEl.clientWidth);

    renderTableHeader({
      options: this.options,
      headerWrapEl: this.headerWrapEl,
      headerEl: this.headerEl,
      filterRowEl: this.filterRowEl,
      visibleCols,
      pinnedOffsets,
      totalWidth,
      selectColWidth: this.selectColWidth,
      processedRows: this.processedRows,
      selectedRowKeys: this.selectedRowKeys,
      sorts: this.sorts,
      columnFilterValues: this.columnFilterValues,
      getColumnWidth: (col) => this.getColumnWidth(col),
      onColumnResize: (colKey, nextWidth) => {
        this.columnWidths.set(colKey, nextWidth);
        this.renderHeader();
        this.renderVisibleRows();
      },
      onToggleSelectAll: (checked) => {
        if (checked) {
          this.processedRows.forEach((row, idx) =>
            this.selectedRowKeys.add(getTableRowKey(this.options, row, idx))
          );
        } else {
          this.selectedRowKeys.clear();
        }
        this.updateCountText();
        this.renderVisibleRows();
        this.options.onSelectionChange?.(this.getSelectedRows());
      },
      onSortChange: (colKey, shiftKey) => {
        const existingIdx = this.sorts.findIndex((s) => s.key === colKey);
        if (shiftKey) {
          if (existingIdx === -1) {
            this.sorts = [...this.sorts, { key: colKey, direction: 'asc' }];
          } else if (this.sorts[existingIdx]!.direction === 'asc') {
            this.sorts = this.sorts.map((s, idx) =>
              idx === existingIdx ? { ...s, direction: 'desc' } : s
            );
          } else {
            this.sorts = this.sorts.filter((_, idx) => idx !== existingIdx);
          }
        } else {
          if (existingIdx === -1 || this.sorts.length > 1) {
            this.sorts = [{ key: colKey, direction: 'asc' }];
          } else if (this.sorts[0]!.direction === 'asc') {
            this.sorts = [{ key: colKey, direction: 'desc' }];
          } else {
            this.sorts = [];
          }
        }
        this.recomputeRows();
        this.renderHeader();
        this.renderVisibleRows();
      },
      onColumnFilterChange: (colKey, value) => {
        if (value === '') this.columnFilterValues.delete(colKey);
        else this.columnFilterValues.set(colKey, value);
        this.scrollerEl.scrollTop = 0;
        this.recomputeRows();
        this.renderVisibleRows();
      },
    });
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
    } else if (event.key === 'Home') {
      event.preventDefault();
      this.focusedDisplayIndex = 0;
      this.ensureRowVisible(0);
      this.renderVisibleRows();
    } else if (event.key === 'End') {
      event.preventDefault();
      this.focusedDisplayIndex = this.displayRows.length - 1;
      this.ensureRowVisible(this.focusedDisplayIndex);
      this.renderVisibleRows();
    } else if ((event.key === 'Enter' || event.key === ' ') && this.focusedDisplayIndex >= 0) {
      const entry = this.displayRows[this.focusedDisplayIndex];
      if (entry && entry.kind === 'group') {
        event.preventDefault();
        if (this.collapsedGroups.has(entry.groupKey)) {
          this.collapsedGroups.delete(entry.groupKey);
        } else {
          this.collapsedGroups.add(entry.groupKey);
        }
        this.rebuildDisplayRows();
        this.renderVisibleRows();
      } else if (event.key === ' ' && this.options.selectable && entry && entry.kind === 'data') {
        event.preventDefault();
        const key = getTableRowKey(this.options, entry.row, entry.dataIndex);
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
    const visibleCols = this.getVisibleColumns();
    const pinnedOffsets = computePinnedLeftOffsets(
      visibleCols,
      this.selectColWidth,
      (col) => this.getColumnWidth(col)
    );

    renderTableViewport({
      options: this.options,
      scrollerEl: this.scrollerEl,
      viewportEl: this.viewportEl,
      displayRows: this.displayRows,
      visibleCols,
      pinnedOffsets,
      columnMaxValues: this.columnMaxValues,
      selectedRowKeys: this.selectedRowKeys,
      focusedDisplayIndex: this.focusedDisplayIndex,
      rowHeight: this.rowHeight,
      overscan: this.overscan,
      selectColWidth: this.selectColWidth,
      getColumnWidth: (col) => this.getColumnWidth(col),
      getRowKey: (row, idx) => getTableRowKey(this.options, row, idx),
      onToggleGroup: (groupKey) => {
        if (this.collapsedGroups.has(groupKey)) {
          this.collapsedGroups.delete(groupKey);
        } else {
          this.collapsedGroups.add(groupKey);
        }
        this.rebuildDisplayRows();
        this.renderVisibleRows();
      },
      onToggleRowSelect: (rowKey, checked) => {
        if (checked) this.selectedRowKeys.add(rowKey);
        else this.selectedRowKeys.delete(rowKey);
        this.updateCountText();
        this.renderHeader();
        this.renderVisibleRows();
        this.options.onSelectionChange?.(this.getSelectedRows());
      },
      onRowActivate: (displayIndex, row, dataIndex) => {
        this.focusedDisplayIndex = displayIndex;
        this.options.onRowClick?.(row, dataIndex);
        this.renderVisibleRows();
      },
    });
  }
}
