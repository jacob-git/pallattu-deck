import type { ResolvedTableMessages } from './messages.js';
import type { TableColumn, TablePinPosition, TableSort } from './types.js';

export interface ColumnHeaderMenuParams {
  column: TableColumn;
  currentPin: TablePinPosition;
  currentSort: TableSort['direction'] | null;
  isGroupedBy: boolean;
  canGroup: boolean;
  canHide: boolean;
  messages: ResolvedTableMessages;
  onSort: (direction: 'asc' | 'desc' | null) => void;
  onPin: (pin: TablePinPosition) => void;
  onAutoSizeColumn: () => void;
  onFitAllColumns: () => void;
  onToggleGroup: () => void;
  onFilterColumn: () => void;
  onHideColumn: () => void;
  onClosed?: () => void;
}

export function openColumnHeaderMenu(
  anchorEl: HTMLElement,
  params: ColumnHeaderMenuParams,
  coords?: { x: number; y: number }
): { menuEl: HTMLElement; close: () => void } {
  const { column, messages } = params;
  const label = column.label ?? column.key;

  const menu = document.createElement('div');
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-label', messages.headerMenuLabel(label));
  menu.dataset.ptHeaderMenu = column.key;

  const rect = anchorEl.getBoundingClientRect();
  const posX = coords ? coords.x : rect.right - 170;
  const posY = coords ? coords.y : rect.bottom + 4;
  const maxLeft = Math.max(8, (typeof window !== 'undefined' ? window.innerWidth : 1024) - 200);
  const left = Math.min(Math.max(8, posX), maxLeft);
  const top = Math.min(Math.max(8, posY), (typeof window !== 'undefined' ? window.innerHeight : 768) - 280);

  menu.style.cssText = [
    'position:fixed',
    `left:${left}px`,
    `top:${top}px`,
    'z-index:75',
    'min-width:184px',
    'padding:4px',
    'border-radius:6px',
    'border:1px solid var(--pd-border, #cbd5e1)',
    'background:var(--pd-surface, #ffffff)',
    'color:var(--pd-text, #0f172a)',
    'box-shadow:0 10px 24px rgba(15,23,42,0.18)',
    'display:flex',
    'flex-direction:column',
    'gap:2px',
  ].join(';');

  let closed = false;
  const close = (restoreFocus = true): void => {
    if (closed) return;
    closed = true;
    menu.remove();
    window.removeEventListener('mousedown', onOutside);
    window.removeEventListener('keydown', onKeyDown);
    if (restoreFocus && anchorEl.isConnected) anchorEl.focus();
    params.onClosed?.();
  };

  const items: Array<{ id: string; text: string; disabled?: boolean; action: () => void }> = [];
  if (column.sortable !== false) {
    items.push({ id: 'sort-asc', text: messages.sortAsc, action: () => params.onSort('asc') });
    items.push({ id: 'sort-desc', text: messages.sortDesc, action: () => params.onSort('desc') });
    if (params.currentSort !== null) {
      items.push({ id: 'sort-clear', text: messages.clearSort, action: () => params.onSort(null) });
    }
  }
  if (!column.lockPinned) {
    if (params.currentPin !== 'left') {
      items.push({ id: 'pin-left', text: messages.pinColumnLeft, action: () => params.onPin('left') });
    }
    if (params.currentPin !== 'right') {
      items.push({ id: 'pin-right', text: messages.pinColumnRight, action: () => params.onPin('right') });
    }
    if (params.currentPin) {
      items.push({ id: 'pin-none', text: messages.unpinColumn, action: () => params.onPin(false) });
    }
  }
  items.push({ id: 'autosize-col', text: messages.autoSizeColumn, action: params.onAutoSizeColumn });
  items.push({ id: 'fit-all', text: messages.fitToContent, action: params.onFitAllColumns });
  if (params.canGroup) {
    items.push({
      id: 'toggle-group',
      text: params.isGroupedBy ? messages.ungroupColumn : messages.groupByColumn,
      action: params.onToggleGroup,
    });
  }
  items.push({ id: 'filter-col', text: messages.filterColumn, action: params.onFilterColumn });
  items.push({
    id: 'hide-col',
    text: messages.hideColumn,
    disabled: !params.canHide || Boolean(column.lockVisible),
    action: params.onHideColumn,
  });

  const buttons: HTMLButtonElement[] = [];
  for (const item of items) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'menuitem');
    btn.dataset.ptHeaderMenuItem = item.id;
    btn.textContent = item.text;
    btn.disabled = Boolean(item.disabled);
    btn.style.cssText = [
      'text-align:start',
      'padding:6px 10px',
      'border:none',
      'border-radius:4px',
      'background:transparent',
      'color:inherit',
      'font-size:12px',
      `cursor:${item.disabled ? 'not-allowed' : 'pointer'}`,
      `opacity:${item.disabled ? '0.45' : '1'}`,
    ].join(';');
    btn.addEventListener('click', (ev) => {
      ev.stopPropagation();
      close(item.id === 'filter-col' ? false : true);
      item.action();
    });
    buttons.push(btn);
    menu.appendChild(btn);
  }

  const onOutside = (ev: MouseEvent) => {
    if (!menu.contains(ev.target as Node)) close(false);
  };
  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      close(true);
      return;
    }
    const enabled = buttons.filter((b) => !b.disabled);
    if (enabled.length === 0) return;
    const idx = enabled.indexOf(document.activeElement as HTMLButtonElement);
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      enabled[(idx + 1) % enabled.length]?.focus();
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      enabled[(idx - 1 + enabled.length) % enabled.length]?.focus();
    }
  };

  window.addEventListener('mousedown', onOutside);
  window.addEventListener('keydown', onKeyDown);
  document.body.appendChild(menu);
  buttons.find((b) => !b.disabled)?.focus();
  return { menuEl: menu, close: () => close(false) };
}

export interface HeaderDragParams {
  colKey: string;
  colLabel: string;
  headerEl: HTMLElement;
  columnOrder: string[];
  onMoveColumn: (key: string, toIndex: number) => void;
  onGroupColumn?: (key: string) => void;
}

export function attachHeaderDragReorder(cellEl: HTMLElement, params: HeaderDragParams): void {
  cellEl.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    const target = ev.target as HTMLElement;
    if (target.closest('[data-pt-col-resize], [data-pt-header-menu-btn]')) return;

    const startX = ev.clientX;
    const startY = ev.clientY;
    let dragging = false;
    let ghost: HTMLElement | null = null;
    let indicator: HTMLElement | null = null;
    let dropTargetIndex: number | null = null;
    let dropOverGroupPanel = false;

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      ghost?.remove();
      indicator?.remove();
      const groupPanel = document.querySelector<HTMLElement>('[data-pt-group-panel="true"]');
      if (groupPanel) groupPanel.style.outline = '';
    };

    const onMove = (moveEv: PointerEvent) => {
      const dx = moveEv.clientX - startX;
      const dy = moveEv.clientY - startY;
      if (!dragging) {
        if (Math.hypot(dx, dy) < 6) return;
        dragging = true;
        ghost = document.createElement('div');
        ghost.textContent = params.colLabel;
        ghost.style.cssText = [
          'position:fixed',
          'pointer-events:none',
          'z-index:90',
          'padding:4px 10px',
          'border-radius:4px',
          'font-size:12px',
          'font-weight:600',
          'background:var(--pd-accent, #2563eb)',
          'color:var(--pd-accent-text, #ffffff)',
          'box-shadow:0 4px 12px rgba(15,23,42,0.2)',
        ].join(';');
        indicator = document.createElement('div');
        indicator.style.cssText = [
          'position:fixed',
          'pointer-events:none',
          'z-index:89',
          'width:3px',
          'background:var(--pd-accent, #2563eb)',
        ].join(';');
        document.body.append(ghost, indicator);
      }

      if (ghost) {
        ghost.style.left = `${moveEv.clientX + 10}px`;
        ghost.style.top = `${moveEv.clientY + 10}px`;
      }

      const rootEl = params.headerEl.closest('.pt-table-root');
      const groupPanel = rootEl?.querySelector<HTMLElement>('[data-pt-group-panel="true"]');
      dropOverGroupPanel = false;
      if (groupPanel) {
        const gpRect = groupPanel.getBoundingClientRect();
        if (
          moveEv.clientX >= gpRect.left &&
          moveEv.clientX <= gpRect.right &&
          moveEv.clientY >= gpRect.top &&
          moveEv.clientY <= gpRect.bottom
        ) {
          dropOverGroupPanel = true;
          groupPanel.style.outline = '2px dashed var(--pd-accent, #2563eb)';
          if (indicator) indicator.style.display = 'none';
          dropTargetIndex = null;
          return;
        }
        groupPanel.style.outline = '';
      }

      const headerCells = Array.from(
        params.headerEl.querySelectorAll<HTMLElement>('[role="columnheader"][data-pt-header-col-key]')
      );
      let chosenKey: string | null = null;
      let placeAfter = false;
      let chosenRect: DOMRect | null = null;

      for (const hCell of headerCells) {
        const r = hCell.getBoundingClientRect();
        if (moveEv.clientX >= r.left && moveEv.clientX <= r.right) {
          chosenKey = hCell.dataset.ptHeaderColKey ?? null;
          placeAfter = moveEv.clientX > r.left + r.width / 2;
          chosenRect = r;
          break;
        }
      }

      if (!chosenKey && headerCells.length > 0) {
        const first = headerCells[0]!;
        const last = headerCells[headerCells.length - 1]!;
        const firstR = first.getBoundingClientRect();
        const lastR = last.getBoundingClientRect();
        if (moveEv.clientX < firstR.left) {
          chosenKey = first.dataset.ptHeaderColKey ?? null;
          placeAfter = false;
          chosenRect = firstR;
        } else {
          chosenKey = last.dataset.ptHeaderColKey ?? null;
          placeAfter = true;
          chosenRect = lastR;
        }
      }

      if (chosenKey && chosenRect && indicator) {
        indicator.style.display = 'block';
        indicator.style.left = `${(placeAfter ? chosenRect.right : chosenRect.left) - 1}px`;
        indicator.style.top = `${chosenRect.top}px`;
        indicator.style.height = `${chosenRect.height}px`;
        const fromIdx = params.columnOrder.indexOf(params.colKey);
        const rawIdx = params.columnOrder.indexOf(chosenKey);
        if (rawIdx !== -1 && fromIdx !== -1) {
          let targetIdx = placeAfter ? rawIdx + 1 : rawIdx;
          if (fromIdx < targetIdx) targetIdx -= 1;
          dropTargetIndex = Math.max(0, Math.min(params.columnOrder.length - 1, targetIdx));
        }
      }
    };

    const onUp = () => {
      const wasDragging = dragging;
      const targetIdx = dropTargetIndex;
      const overGroup = dropOverGroupPanel;
      cleanup();
      if (!wasDragging) return;
      // Suppress the trailing click-to-sort on pointer release
      const suppressClick = (clickEv: MouseEvent) => {
        clickEv.stopPropagation();
        clickEv.preventDefault();
      };
      cellEl.addEventListener('click', suppressClick, { capture: true, once: true });
      setTimeout(() => cellEl.removeEventListener('click', suppressClick, { capture: true }), 0);

      if (overGroup) {
        params.onGroupColumn?.(params.colKey);
      } else if (targetIdx !== null && targetIdx !== params.columnOrder.indexOf(params.colKey)) {
        params.onMoveColumn(params.colKey, targetIdx);
      }
    };

    const onCancel = () => cleanup();
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  });
}
