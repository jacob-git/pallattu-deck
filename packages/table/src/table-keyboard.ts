import { getTableRowKey, type DisplayRow } from './row-model.js';
import type { TableCellCoords, TableColumn, TableOptions } from './types.js';

export interface TableKeyboardContext {
  displayRows: DisplayRow[];
  editingCell: TableCellCoords | null;
  editingRowKey?: string | null;
  activeCell: TableCellCoords | null;
  rangeAnchor: TableCellCoords | null;
  focusedDisplayIndex: number;
  pageJumpCount?: number;
  options: TableOptions;
  isRtl: boolean;
  getVisibleColumns: () => TableColumn[];
  copySelectionToTsv: (includeHeaders?: boolean) => string;
  pasteTsv: (text: string) => Promise<unknown>;
  clearSelectedCells?: () => Promise<boolean>;
  undoEdit: () => Promise<boolean>;
  redoEdit: () => Promise<boolean>;
  fillDown: () => Promise<boolean>;
  fillRight: () => Promise<boolean>;
  smartFillDown?: () => Promise<boolean>;
  smartFillRight?: () => Promise<boolean>;
  startCellEdit: (rowKey: string, columnKey: string, initialChar?: string) => boolean;
  ensureColumnVisible: (key: string, columns: TableColumn[]) => void;
  setCellRange: (anchor: TableCellCoords, focus: TableCellCoords) => void;
  focusDisplayIndex: (index: number, extendRange?: boolean) => void;
  toggleGroup: (groupKey: string) => void;
  isRowSelected: (rowKey: string) => boolean;
  toggleRowSelectionByKey: (rowKey: string, checked: boolean, shiftKey?: boolean) => void;
}

function isEditorTarget(target: EventTarget | null): boolean {
  const tag = (target as HTMLElement | null)?.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
}

export function handleTablePaste(event: ClipboardEvent, ctx: TableKeyboardContext): void {
  if (ctx.editingCell || ctx.editingRowKey) return;
  if (isEditorTarget(event.target)) return;
  const text = event.clipboardData?.getData('text/plain');
  if (!text || !ctx.activeCell) return;
  event.preventDefault();
  void ctx.pasteTsv(text);
}

export function handleTableKeyDown(event: KeyboardEvent, ctx: TableKeyboardContext): void {
  if (ctx.displayRows.length === 0) return;
  if (ctx.editingCell || ctx.editingRowKey) return;
  if (isEditorTarget(event.target)) return;

  const mod = event.ctrlKey || event.metaKey;
  if (mod && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    if (event.shiftKey) void ctx.redoEdit();
    else void ctx.undoEdit();
    return;
  }
  if (mod && event.key.toLowerCase() === 'y') {
    event.preventDefault();
    void ctx.redoEdit();
    return;
  }
  if (mod && event.key.toLowerCase() === 'c' && ctx.activeCell) {
    const tsv = ctx.copySelectionToTsv(event.shiftKey);
    if (tsv && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(tsv).catch(() => {});
    }
    return;
  }
  if (mod && event.key.toLowerCase() === 'd' && ctx.activeCell) {
    event.preventDefault();
    if (event.shiftKey && ctx.smartFillDown) void ctx.smartFillDown();
    else void ctx.fillDown();
    return;
  }
  if (mod && event.key.toLowerCase() === 'r' && ctx.activeCell) {
    event.preventDefault();
    if (event.shiftKey && ctx.smartFillRight) void ctx.smartFillRight();
    else void ctx.fillRight();
    return;
  }

  if ((event.key === 'Delete' || event.key === 'Backspace') && ctx.activeCell && ctx.clearSelectedCells) {
    event.preventDefault();
    void ctx.clearSelectedCells();
    return;
  }

  if ((event.key === 'F2' || event.key === 'Enter') && ctx.activeCell) {
    const entry = ctx.displayRows[ctx.focusedDisplayIndex];
    if (!entry || entry.kind === 'data') {
      if (ctx.startCellEdit(ctx.activeCell.rowKey, ctx.activeCell.columnKey)) {
        event.preventDefault();
        return;
      }
    }
  }

  if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
    const visibleCols = ctx.getVisibleColumns();
    if (visibleCols.length > 0 && ctx.activeCell) {
      event.preventDefault();
      const curIdx = visibleCols.findIndex((c) => c.key === ctx.activeCell!.columnKey);
      const forward = (event.key === 'ArrowRight') !== ctx.isRtl;
      const nextIdx = mod
        ? forward
          ? visibleCols.length - 1
          : 0
        : Math.max(0, Math.min(visibleCols.length - 1, curIdx + (forward ? 1 : -1)));
      const nextCell: TableCellCoords = {
        rowKey: ctx.activeCell.rowKey,
        columnKey: visibleCols[nextIdx]!.key,
      };
      ctx.ensureColumnVisible(nextCell.columnKey, visibleCols);
      if (event.shiftKey && ctx.rangeAnchor) {
        ctx.setCellRange(ctx.rangeAnchor, nextCell);
      } else {
        ctx.setCellRange(nextCell, nextCell);
      }
      return;
    }
  }

  const jump = Math.max(1, ctx.pageJumpCount ?? 10);
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    const nextIdx = mod
      ? ctx.displayRows.length - 1
      : Math.min(ctx.displayRows.length - 1, ctx.focusedDisplayIndex + 1);
    ctx.focusDisplayIndex(nextIdx, event.shiftKey);
  } else if (event.key === 'ArrowUp') {
    event.preventDefault();
    const nextIdx = mod ? 0 : Math.max(0, ctx.focusedDisplayIndex - 1);
    ctx.focusDisplayIndex(nextIdx, event.shiftKey);
  } else if (event.key === 'PageDown') {
    event.preventDefault();
    const nextIdx = Math.min(ctx.displayRows.length - 1, Math.max(0, ctx.focusedDisplayIndex) + jump);
    ctx.focusDisplayIndex(nextIdx, event.shiftKey);
  } else if (event.key === 'PageUp') {
    event.preventDefault();
    const nextIdx = Math.max(0, ctx.focusedDisplayIndex - jump);
    ctx.focusDisplayIndex(nextIdx, event.shiftKey);
  } else if (event.key === 'Home') {
    event.preventDefault();
    ctx.focusDisplayIndex(0, event.shiftKey);
  } else if (event.key === 'End') {
    event.preventDefault();
    ctx.focusDisplayIndex(ctx.displayRows.length - 1, event.shiftKey);
  } else if ((event.key === 'Enter' || event.key === ' ') && ctx.focusedDisplayIndex >= 0) {
    const entry = ctx.displayRows[ctx.focusedDisplayIndex];
    if (entry && entry.kind === 'group') {
      event.preventDefault();
      ctx.toggleGroup(entry.groupKey);
    } else if (event.key === ' ' && ctx.options.selectable && entry && entry.kind === 'data') {
      event.preventDefault();
      const key = getTableRowKey(ctx.options, entry.row, entry.dataIndex);
      ctx.toggleRowSelectionByKey(key, !ctx.isRowSelected(key), event.shiftKey);
    }
  } else if (
    !mod &&
    !event.altKey &&
    ctx.options.typeToEdit !== false &&
    ctx.activeCell &&
    event.key.length === 1 &&
    event.key !== ' '
  ) {
    const entry = ctx.displayRows[ctx.focusedDisplayIndex];
    if (!entry || entry.kind === 'data') {
      if (ctx.startCellEdit(ctx.activeCell.rowKey, ctx.activeCell.columnKey, event.key)) {
        event.preventDefault();
      }
    }
  }
}
