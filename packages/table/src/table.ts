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
  private hiddenColumns = new Set<string>();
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
  private headerEl: HTMLElement;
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
    this.scrollerEl.style.flex = '1';
    this.scrollerEl.style.minHeight = '0';
    this.scrollerEl.style.overflow = 'auto';
    this.scrollerEl.style.position = 'relative';
    this.scrollerEl.style.border = '1px solid var(--pd-border, #e2e8f0)';
    this.scrollerEl.style.borderRadius = '6px';

    this.headerEl = document.createElement('div');
    this.headerEl.className = 'pt-table-header';
    this.headerEl.style.position = 'sticky';
    this.headerEl.style.top = '0';
    this.headerEl.style.zIndex = '2';
    this.headerEl.style.display = 'flex';
    this.headerEl.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
    this.headerEl.style.borderBottom = '1px solid var(--pd-border, #e2e8f0)';
    this.headerEl.style.fontWeight = '600';

    this.spacerEl = document.createElement('div');
    this.spacerEl.style.position = 'relative';

    this.viewportEl = document.createElement('div');
    this.viewportEl.style.position = 'absolute';
    this.viewportEl.style.left = '0';
    this.viewportEl.style.right = '0';
    this.viewportEl.style.top = '0';

    this.spacerEl.appendChild(this.viewportEl);
    this.scrollerEl.append(this.headerEl, this.spacerEl);
    this.rootEl.append(this.controlsEl, this.scrollerEl);
    this.container.appendChild(this.rootEl);

    this.scrollerEl.addEventListener('scroll', this.handleScroll, { passive: true });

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
    this.rootEl.remove();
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
    let acc = 0;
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
    return this.getVisibleColumns().reduce((sum, col) => sum + this.getColumnWidth(col), 0);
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
    this.rebuildDisplayRows();

    this.countEl.textContent =
      rows.length === this.options.rows.length
        ? `${rows.length.toLocaleString()} rows`
        : `${rows.length.toLocaleString()} of ${this.options.rows.length.toLocaleString()} rows`;

    const totalWidth = Math.max(this.getTotalWidth(), this.scrollerEl.clientWidth);
    this.headerEl.style.minWidth = `${totalWidth}px`;
    this.spacerEl.style.minWidth = `${totalWidth}px`;
    this.spacerEl.style.height = `${this.displayRows.length * this.rowHeight}px`;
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
    this.headerEl.innerHTML = '';
    const visibleCols = this.getVisibleColumns();
    const pinnedOffsets = this.getPinnedLeftOffsets(visibleCols);
    const totalWidth = Math.max(this.getTotalWidth(), this.scrollerEl.clientWidth);
    this.headerEl.style.minWidth = `${totalWidth}px`;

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
        cell.addEventListener('click', (ev) => {
          if ((ev.target as HTMLElement).dataset.ptColResize === 'true') return;
          const existingIdx = this.sorts.findIndex((s) => s.key === col.key);
          if (ev.shiftKey) {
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
  }

  private handleScroll = (): void => {
    this.renderVisibleRows();
  };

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
      const rowBg =
        i % 2 === 1
          ? 'color-mix(in srgb, var(--pd-surface-subtle, #f1f5f9) 45%, var(--pd-surface, #ffffff))'
          : 'var(--pd-surface, #ffffff)';
      rowEl.style.background = rowBg;

      if (this.options.onRowClick) {
        rowEl.style.cursor = 'pointer';
        rowEl.addEventListener('click', () => {
          this.options.onRowClick?.(row, entry.dataIndex);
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
        cell.textContent = col.format
          ? col.format(raw, row)
          : col.valueFormat
            ? formatTableCellValue(raw, col.valueFormat)
            : raw === null || raw === undefined
              ? ''
              : String(raw);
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
