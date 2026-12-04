import { createBuiltinCellEditor } from './cell-editors.js';
import { isColumnEditable } from './edit-engine.js';
import { formatTableCellValue } from './format.js';
import type { ColumnWindow } from './remote-row-model.js';
import { getTableCellValue, type DisplayRow } from './row-model.js';
import type {
  TableCellCoords,
  TableCellRenderContext,
  TableColumn,
  TableOptions,
  TableRow,
} from './types.js';

export interface TableViewportContext {
  options: TableOptions;
  scrollerEl: HTMLElement;
  viewportEl: HTMLElement;
  displayRows: DisplayRow[];
  visibleCols: TableColumn[];
  columnWindow?: ColumnWindow;
  leftOffsets: Map<string, number>;
  rightOffsets: Map<string, number>;
  columnMaxValues: Map<string, number>;
  selectedRowKeys: Set<string>;
  focusedDisplayIndex: number;
  activeCell: TableCellCoords | null;
  editingCell: TableCellCoords | null;
  selectedCellKeys: Set<string>;
  rowHeight: number;
  overscan: number;
  selectColWidth: number;
  getColumnWidth: (col: TableColumn) => number;
  getRowKey: (row: TableRow, fallbackIndex: number) => string;
  registerCleanup: (fn: () => void) => void;
  onToggleGroup: (groupKey: string) => void;
  onToggleRowSelect: (rowKey: string, checked: boolean) => void;
  onRowActivate: (displayIndex: number, row: TableRow, dataIndex: number) => void;
  onCellClick: (rowKey: string, columnKey: string, displayIndex: number, shiftKey: boolean) => void;
  onCellDoubleClick: (rowKey: string, columnKey: string) => void;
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
    cell.style.left = `${pinnedLeft}px`;
    cell.style.zIndex = '1';
    cell.style.background = bg;
    cell.style.borderRight = `1px solid ${borderColor}`;
  } else if (pinnedRight !== undefined) {
    cell.style.position = 'sticky';
    cell.style.right = `${pinnedRight}px`;
    cell.style.zIndex = '1';
    cell.style.background = bg;
    cell.style.borderLeft = `1px solid ${borderColor}`;
  }
}

export function renderTableViewport(ctx: TableViewportContext): void {
  const total = ctx.displayRows.length;
  const rowH = ctx.rowHeight;
  const scrollTop = ctx.scrollerEl.scrollTop;
  const viewHeight = ctx.scrollerEl.clientHeight || 240;

  const startIndex = Math.max(0, Math.floor(scrollTop / rowH) - ctx.overscan);
  const visibleCount = Math.ceil(viewHeight / rowH) + ctx.overscan * 2;
  const endIndex = Math.min(total, startIndex + visibleCount);

  ctx.viewportEl.style.transform = `translateY(${startIndex * rowH}px)`;
  ctx.viewportEl.innerHTML = '';

  if (total === 0) {
    const empty = document.createElement('div');
    empty.style.padding = '24px';
    empty.style.textAlign = 'center';
    empty.style.color = 'var(--pd-text-muted, #64748b)';
    empty.textContent = ctx.options.messages?.noMatchingRows ?? 'No matching rows';
    ctx.viewportEl.appendChild(empty);
    return;
  }

  let focusEditorFn: (() => void) | null = null;
  const fragment = document.createDocumentFragment();

  for (let i = startIndex; i < endIndex; i++) {
    const entry = ctx.displayRows[i]!;
    const rowEl = document.createElement('div');
    rowEl.setAttribute('role', 'row');
    rowEl.setAttribute('aria-rowindex', String(i + 2));
    rowEl.style.display = 'flex';
    rowEl.style.height = `${rowH}px`;
    rowEl.style.alignItems = 'center';
    rowEl.style.borderBottom = '1px solid var(--pd-border, #e2e8f0)';

    if (entry.kind === 'group') {
      rowEl.setAttribute('aria-expanded', String(!entry.collapsed));
      rowEl.style.background = 'var(--pd-surface-subtle, #f1f5f9)';
      rowEl.style.fontWeight = '600';
      rowEl.style.cursor = 'pointer';
      rowEl.addEventListener('click', () => ctx.onToggleGroup(entry.groupKey));

      if (ctx.options.selectable) {
        const spacer = document.createElement('div');
        spacer.style.position = 'sticky';
        spacer.style.left = '0px';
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
        cell.style.flex = isLast ? '1 0 auto' : '0 0 auto';
        cell.style.padding = '0 10px';
        cell.style.overflow = 'hidden';
        cell.style.textOverflow = 'ellipsis';
        cell.style.whiteSpace = 'nowrap';
        cell.style.textAlign = col.align ?? 'left';

        if (colIdx === 0) {
          const arrow = entry.collapsed ? '▸' : '▾';
          cell.style.paddingLeft = `${10 + entry.depth * 16}px`;
          cell.textContent = `${arrow} ${entry.label} (${entry.count.toLocaleString()})`;
        } else if (col.key in entry.subtotals) {
          const subtotal = entry.subtotals[col.key]!;
          const isCountAgg = col.aggFunc === 'count' || col.aggFunc === 'countDistinct';
          cell.textContent = isCountAgg
            ? subtotal.toLocaleString()
            : col.format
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
      rowEl.textContent = `Loading row ${entry.dataIndex + 1}...`;
      fragment.appendChild(rowEl);
      continue;
    }

    const row = entry.row;
    const rowKey = ctx.getRowKey(row, entry.dataIndex);
    rowEl.dataset.ptRowKey = rowKey;
    const isSelected = Boolean(ctx.options.selectable && ctx.selectedRowKeys.has(rowKey));
    if (ctx.options.selectable) {
      rowEl.setAttribute('aria-selected', String(isSelected));
    }
    const isFocused = i === ctx.focusedDisplayIndex;
    const rowBg = isSelected
      ? 'color-mix(in srgb, var(--pd-accent, #2563eb) 12%, var(--pd-surface, #ffffff))'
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
      selCell.style.left = '0px';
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
      chk.setAttribute('aria-label', `Select row ${rowKey}`);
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

    for (const item of renderCells) {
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
      const isLast = !ctx.columnWindow?.virtualized && colIdx === ctx.visibleCols.length - 1;
      const cell = document.createElement('div');
      cell.setAttribute('role', 'gridcell');
      cell.setAttribute('aria-colindex', String(colIdx + 1 + (ctx.options.selectable ? 1 : 0)));
      cell.dataset.ptColKey = col.key;

      const cellId = `${rowKey}::${col.key}`;
      const isActiveCell =
        ctx.activeCell?.rowKey === rowKey && ctx.activeCell?.columnKey === col.key;
      const isInRange = ctx.selectedCellKeys.has(cellId);
      const isEditing =
        ctx.editingCell?.rowKey === rowKey && ctx.editingCell?.columnKey === col.key;
      const canEdit = isColumnEditable(ctx.options, col, row);

      const width = ctx.getColumnWidth(col);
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
      if (isActiveCell) {
        cell.dataset.ptCellActive = 'true';
        cell.style.outline = '2px solid var(--pd-accent, #2563eb)';
        cell.style.outlineOffset = '-2px';
      }

      cell.style.width = `${width}px`;
      cell.style.minWidth = `${width}px`;
      cell.style.flex = isLast ? '1 0 auto' : '0 0 auto';
      cell.style.padding = isEditing ? '2px 4px' : '0 10px';
      cell.style.overflow = 'hidden';
      cell.style.textOverflow = 'ellipsis';
      cell.style.whiteSpace = 'nowrap';
      cell.style.textAlign = col.align ?? 'left';
      if (canEdit && !isEditing) {
        cell.style.cursor = 'cell';
      }

      const raw = getTableCellValue(row, col);
      const renderCtx: TableCellRenderContext = {
        value: raw,
        row,
        rowKey,
        column: col,
        rowIndex: entry.dataIndex,
      };

      if (isEditing && canEdit) {
        const editorInstance = createBuiltinCellEditor({
          ...renderCtx,
          commit: (nextValue) => ctx.onEditorCommit(rowKey, col.key, nextValue),
          cancel: () => ctx.onEditorCancel(),
        });
        cell.appendChild(editorInstance.element);
        if (editorInstance.destroy) {
          ctx.registerCleanup(editorInstance.destroy);
        }
        if (editorInstance.focus) {
          focusEditorFn = editorInstance.focus;
        }
      } else {
        cell.addEventListener('click', (ev) => {
          ctx.onCellClick(rowKey, col.key, i, ev.shiftKey);
        });
        if (canEdit) {
          cell.addEventListener('dblclick', (ev) => {
            ev.stopPropagation();
            ctx.onCellDoubleClick(rowKey, col.key);
          });
        }
        if (ctx.onCellContextMenu) {
          cell.addEventListener('contextmenu', (ev) => {
            ctx.onCellContextMenu?.(ev, row, rowKey, col);
          });
        }

        if (colIdx === 0 && entry.treeDepth !== undefined) {
          cell.style.paddingLeft = `${10 + entry.treeDepth * 18}px`;
          if (entry.hasChildren) {
            const treeIdField = ctx.options.treeData?.idField ?? 'id';
            const treeKey = `tree::${String(row[treeIdField] ?? entry.dataIndex)}`;
            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.textContent = entry.treeExpanded ? '▾' : '▸';
            toggle.setAttribute('aria-label', entry.treeExpanded ? 'Collapse branch' : 'Expand branch');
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
