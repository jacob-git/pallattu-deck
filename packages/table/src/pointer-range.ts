import { getTableRowKey, type DisplayRow } from './row-model.js';
import type { TableCellCoords, TableCellRange, TableColumn, TableOptions } from './types.js';

function cellFromPoint(clientX: number, clientY: number): TableCellCoords | null {
  if (typeof document === 'undefined' || typeof document.elementFromPoint !== 'function') return null;
  const el = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
  const targetCell = el?.closest<HTMLElement>('[data-pt-col-key]');
  const targetRow = targetCell?.closest<HTMLElement>('[data-pt-row-key]');
  const columnKey = targetCell?.dataset.ptColKey;
  const rowKey = targetRow?.dataset.ptRowKey;
  if (!rowKey || !columnKey) return null;
  return { rowKey, columnKey };
}

function stepEdgeAutoScroll(
  scrollerEl: HTMLElement,
  headerWrapEl: HTMLElement,
  clientX: number,
  clientY: number
): boolean {
  const rect = scrollerEl.getBoundingClientRect();
  const headerH = headerWrapEl && headerWrapEl !== scrollerEl ? headerWrapEl.offsetHeight || 0 : 0;
  const topBound = rect.top + headerH;
  const margin = 28;
  const maxStep = 14;
  let dy = 0;
  let dx = 0;

  if (clientY < topBound + margin && scrollerEl.scrollTop > 0) {
    dy = -Math.ceil(((topBound + margin - clientY) / margin) * maxStep);
  } else if (clientY > rect.bottom - margin) {
    dy = Math.ceil(((clientY - (rect.bottom - margin)) / margin) * maxStep);
  }
  if (clientX < rect.left + margin) {
    dx = -Math.ceil(((rect.left + margin - clientX) / margin) * maxStep);
  } else if (clientX > rect.right - margin) {
    dx = Math.ceil(((clientX - (rect.right - margin)) / margin) * maxStep);
  }

  let scrolled = false;
  if (dy !== 0) {
    const prevTop = scrollerEl.scrollTop;
    scrollerEl.scrollTop = Math.max(0, prevTop + dy);
    if (scrollerEl.scrollTop !== prevTop) scrolled = true;
  }
  if (dx !== 0) {
    const prevLeft = scrollerEl.scrollLeft;
    scrollerEl.scrollLeft += dx;
    if (scrollerEl.scrollLeft !== prevLeft) scrolled = true;
  }
  return scrolled;
}

export interface CellRangeDragDeps {
  viewportEl: HTMLElement;
  scrollerEl: HTMLElement;
  headerWrapEl: HTMLElement;
  isEditing: () => boolean;
  onDragRange: (start: TableCellCoords, current: TableCellCoords, additive: boolean) => void;
}

export interface CellRangeDragHandle {
  shouldSuppressClick: () => boolean;
  destroy: () => void;
}

/**
 * Attaches delegated click-and-drag rectangular cell range selection to `viewportEl`.
 * Supports virtualized scrolling via viewport edge auto-scroll without leaking cell listeners.
 */
export function attachCellRangeDrag(deps: CellRangeDragDeps): CellRangeDragHandle {
  let suppressNextClick = false;
  let clearSuppressTimer: ReturnType<typeof setTimeout> | null = null;
  let activeCleanup: (() => void) | null = null;

  const onPointerDown = (ev: PointerEvent) => {
    suppressNextClick = false;
    if (clearSuppressTimer !== null) {
      clearTimeout(clearSuppressTimer);
      clearSuppressTimer = null;
    }
    if (ev.button !== 0 || deps.isEditing()) return;
    const target = ev.target as HTMLElement | null;
    if (!target) return;
    if (
      target.closest(
        'input, textarea, select, button, a, [data-pt-fill-handle], [data-pt-detail-toggle], [data-pt-tree-toggle], [data-pt-row-drag-handle]'
      )
    ) {
      return;
    }
    const cellEl = target.closest<HTMLElement>('[data-pt-col-key]');
    const rowEl = cellEl?.closest<HTMLElement>('[data-pt-row-key]');
    const startColKey = cellEl?.dataset.ptColKey;
    const startRowKey = rowEl?.dataset.ptRowKey;
    if (!startRowKey || !startColKey) return;

    activeCleanup?.();
    const startCell: TableCellCoords = { rowKey: startRowKey, columnKey: startColKey };
    const startX = ev.clientX;
    const startY = ev.clientY;
    const additive = ev.ctrlKey || ev.metaKey;
    let dragging = false;
    let lastClientX = startX;
    let lastClientY = startY;
    let lastHoverKey = `${startRowKey}::${startColKey}`;
    let rafId: number | null = null;
    const prevUserSelect = typeof document !== 'undefined' ? document.body.style.userSelect : '';

    const updateHoverAt = (cx: number, cy: number) => {
      const hover = cellFromPoint(cx, cy);
      if (!hover) return;
      const hoverKey = `${hover.rowKey}::${hover.columnKey}`;
      if (hoverKey !== lastHoverKey) {
        lastHoverKey = hoverKey;
        deps.onDragRange(startCell, hover, additive);
      }
    };

    const tickScroll = () => {
      rafId = null;
      if (!dragging) return;
      const scrolled = stepEdgeAutoScroll(
        deps.scrollerEl,
        deps.headerWrapEl,
        lastClientX,
        lastClientY
      );
      if (scrolled) {
        updateHoverAt(lastClientX, lastClientY);
      }
      if (dragging) {
        rafId = requestAnimationFrame(tickScroll);
      }
    };

    const onMove = (moveEv: PointerEvent) => {
      lastClientX = moveEv.clientX;
      lastClientY = moveEv.clientY;
      if (!dragging) {
        if (Math.hypot(lastClientX - startX, lastClientY - startY) < 5) return;
        dragging = true;
        if (typeof document !== 'undefined') {
          document.body.style.userSelect = 'none';
        }
        deps.onDragRange(startCell, startCell, additive);
        if (typeof requestAnimationFrame === 'function') {
          rafId = requestAnimationFrame(tickScroll);
        }
      }
      updateHoverAt(lastClientX, lastClientY);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (dragging && typeof document !== 'undefined') {
        document.body.style.userSelect = prevUserSelect;
        suppressNextClick = true;
        if (clearSuppressTimer !== null) clearTimeout(clearSuppressTimer);
        clearSuppressTimer = setTimeout(() => {
          suppressNextClick = false;
          clearSuppressTimer = null;
        }, 0);
      }
      dragging = false;
      if (activeCleanup === cleanup) activeCleanup = null;
    };

    const onUp = (upEv: PointerEvent) => {
      if (dragging) {
        updateHoverAt(upEv.clientX, upEv.clientY);
      }
      cleanup();
    };

    activeCleanup = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  deps.viewportEl.addEventListener('pointerdown', onPointerDown);
  return {
    shouldSuppressClick: () => {
      if (!suppressNextClick) return false;
      suppressNextClick = false;
      return true;
    },
    destroy: () => {
      if (clearSuppressTimer !== null) {
        clearTimeout(clearSuppressTimer);
        clearSuppressTimer = null;
      }
      deps.viewportEl.removeEventListener('pointerdown', onPointerDown);
      activeCleanup?.();
    },
  };
}

export interface FillHandleDragDeps {
  handleEl: HTMLElement;
  scrollerEl: HTMLElement;
  headerWrapEl: HTMLElement;
  viewportEl: HTMLElement;
  sourceRange: TableCellRange;
  visibleCols: TableColumn[];
  displayRows: DisplayRow[];
  options: TableOptions;
  previewCellKeys: Set<string>;
  setActiveDragCleanup: (fn: (() => void) | null) => void;
  onFillRangeDrop: (sourceRange: TableCellRange, targetRange: TableCellRange) => void;
}

/**
 * Attaches pointer drag + live dashed preview + edge auto-scroll to the active cell fill handle.
 */
export function attachFillHandleDrag(deps: FillHandleDragDeps): void {
  const rowIndexByKey = new Map<string, number>();
  const dataRowKeys: string[] = [];
  for (const entry of deps.displayRows) {
    if (entry.kind === 'data') {
      const rk = getTableRowKey(deps.options, entry.row, entry.dataIndex);
      rowIndexByKey.set(rk, dataRowKeys.length);
      dataRowKeys.push(rk);
    }
  }
  const colIndexByKey = new Map(deps.visibleCols.map((c, idx) => [c.key, idx]));

  const sr1 = rowIndexByKey.get(deps.sourceRange.start.rowKey) ?? -1;
  const sr2 = rowIndexByKey.get(deps.sourceRange.end.rowKey) ?? -1;
  const sc1 = colIndexByKey.get(deps.sourceRange.start.columnKey) ?? -1;
  const sc2 = colIndexByKey.get(deps.sourceRange.end.columnKey) ?? -1;
  if (sr1 === -1 || sr2 === -1 || sc1 === -1 || sc2 === -1) return;

  const srMin = Math.min(sr1, sr2);
  const srMax = Math.max(sr1, sr2);
  const scMin = Math.min(sc1, sc2);
  const scMax = Math.max(sc1, sc2);
  const normalizedSource: TableCellRange = {
    start: { rowKey: dataRowKeys[srMin]!, columnKey: deps.visibleCols[scMin]!.key },
    end: { rowKey: dataRowKeys[srMax]!, columnKey: deps.visibleCols[scMax]!.key },
  };

  let activeCleanup: (() => void) | null = null;

  const resolveCellAtPointer = (cx: number, cy: number): TableCellCoords | null => {
    const direct = cellFromPoint(cx, cy);
    if (direct) return direct;
    const rect = deps.scrollerEl.getBoundingClientRect();
    const headerH =
      deps.headerWrapEl && deps.headerWrapEl !== deps.scrollerEl ? deps.headerWrapEl.offsetHeight || 0 : 0;
    const minX = rect.left + 4;
    const maxX = Math.max(minX, rect.right - 4);
    const minY = Math.max(rect.top + 4, rect.top + headerH + 4);
    const maxY = Math.max(minY, rect.bottom - 4);
    const clampedX = Math.min(maxX, Math.max(minX, cx));
    const clampedY = Math.min(maxY, Math.max(minY, cy));
    return cellFromPoint(clampedX, clampedY);
  };

  const applyPreviewDom = () => {
    const cells = deps.viewportEl.querySelectorAll<HTMLElement>('[data-pt-col-key]');
    for (const cell of cells) {
      const rowKey = cell.closest<HTMLElement>('[data-pt-row-key]')?.dataset.ptRowKey;
      const colKey = cell.dataset.ptColKey;
      const key = rowKey && colKey ? `${rowKey}::${colKey}` : '';
      const active = key !== '' && deps.previewCellKeys.has(key);
      if (active) {
        cell.dataset.ptFillPreview = 'true';
        cell.style.outline = '1px dashed var(--pd-accent, #2563eb)';
        cell.style.outlineOffset = '-1px';
      } else if (cell.dataset.ptFillPreview) {
        delete cell.dataset.ptFillPreview;
        if (!cell.dataset.ptCellActive) cell.style.outline = '';
      }
    }
  };

  deps.handleEl.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();

    let lastX = ev.clientX;
    let lastY = ev.clientY;
    let currentTarget: TableCellRange | null = null;
    let rafId: number | null = null;
    const prevUserSelect = typeof document !== 'undefined' ? document.body.style.userSelect : '';
    if (typeof document !== 'undefined') document.body.style.userSelect = 'none';

    const updatePreview = (cx: number, cy: number) => {
      const hover = resolveCellAtPointer(cx, cy);
      deps.previewCellKeys.clear();
      currentTarget = null;
      if (!hover) {
        applyPreviewDom();
        return;
      }
      const hr = rowIndexByKey.get(hover.rowKey) ?? -1;
      const hc = colIndexByKey.get(hover.columnKey) ?? -1;
      if (hr === -1 || hc === -1) {
        applyPreviewDom();
        return;
      }

      const vDelta = hr > srMax ? hr - srMax : hr < srMin ? srMin - hr : 0;
      const hDelta = hc > scMax ? hc - scMax : hc < scMin ? scMin - hc : 0;
      if (vDelta === 0 && hDelta === 0) {
        applyPreviewDom();
        return;
      }

      let trMin = srMin;
      let trMax = srMax;
      let tcMin = scMin;
      let tcMax = scMax;
      if (vDelta >= hDelta) {
        if (hr > srMax) trMax = hr;
        else if (hr < srMin) trMin = hr;
      } else {
        if (hc > scMax) tcMax = hc;
        else if (hc < scMin) tcMin = hc;
      }

      currentTarget = {
        start: { rowKey: dataRowKeys[trMin]!, columnKey: deps.visibleCols[tcMin]!.key },
        end: { rowKey: dataRowKeys[trMax]!, columnKey: deps.visibleCols[tcMax]!.key },
      };

      for (let r = trMin; r <= trMax; r++) {
        const rk = dataRowKeys[r]!;
        for (let c = tcMin; c <= tcMax; c++) {
          if (r >= srMin && r <= srMax && c >= scMin && c <= scMax) continue;
          deps.previewCellKeys.add(`${rk}::${deps.visibleCols[c]!.key}`);
        }
      }
      applyPreviewDom();
    };

    const tickScroll = () => {
      rafId = null;
      const scrolled = stepEdgeAutoScroll(deps.scrollerEl, deps.headerWrapEl, lastX, lastY);
      if (scrolled) updatePreview(lastX, lastY);
      if (activeCleanup) {
        rafId = requestAnimationFrame(tickScroll);
      }
    };

    const onScrolled = () => {
      updatePreview(lastX, lastY);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      deps.scrollerEl.removeEventListener('scroll', onScrolled);
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (typeof document !== 'undefined') document.body.style.userSelect = prevUserSelect;
      deps.previewCellKeys.clear();
      applyPreviewDom();
      if (activeCleanup === cleanup) activeCleanup = null;
      deps.setActiveDragCleanup(null);
    };

    const onMove = (moveEv: PointerEvent) => {
      lastX = moveEv.clientX;
      lastY = moveEv.clientY;
      updatePreview(lastX, lastY);
    };

    const onCancel = () => cleanup();

    const onUp = (upEv: PointerEvent) => {
      updatePreview(upEv.clientX, upEv.clientY);
      const target = currentTarget;
      cleanup();
      if (target) {
        deps.onFillRangeDrop(normalizedSource, target);
      }
    };

    activeCleanup = cleanup;
    deps.setActiveDragCleanup(cleanup);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    deps.scrollerEl.addEventListener('scroll', onScrolled, { passive: true });
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(tickScroll);
    }
  });
}
