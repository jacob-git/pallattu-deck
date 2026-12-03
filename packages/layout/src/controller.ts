import {
  cloneLayout,
  moveItem,
  pixelDeltaToGridDelta,
  resizeItem,
} from './math.js';
import type {
  GridInteractionOptions,
  GridMetrics,
  InteractionKind,
  LayoutItem,
} from './types.js';

interface ActiveSession {
  kind: InteractionKind;
  pointerId: number;
  itemId: string;
  itemEl: HTMLElement;
  captureEl: HTMLElement;
  startX: number;
  startY: number;
  colWidth: number;
  initialItems: LayoutItem[];
  initialItem: LayoutItem;
  currentItems: LayoutItem[];
  currentItem: LayoutItem;
  moved: boolean;
}

export class GridInteractionController {
  private container: HTMLElement;
  private metrics: GridMetrics;
  private enabled: boolean;
  private itemSelector: string;
  private itemIdAttribute: string;
  private dragHandleSelector: string;
  private resizeHandleSelector: string;
  private placeholderClass: string;
  private draggingClass: string;
  private getItems: () => LayoutItem[];
  private onPreview?: (items: LayoutItem[], activeItem: LayoutItem, kind: InteractionKind) => void;
  private onCommit: (items: LayoutItem[], activeItem: LayoutItem, kind: InteractionKind) => void;

  private session: ActiveSession | null = null;
  private placeholderEl: HTMLElement | null = null;

  constructor(options: GridInteractionOptions) {
    this.container = options.container;
    this.metrics = { ...options.metrics };
    this.enabled = options.enabled ?? true;
    this.itemSelector = options.itemSelector ?? '[data-layout-id]';
    this.itemIdAttribute = options.itemIdAttribute ?? 'data-layout-id';
    this.dragHandleSelector = options.dragHandleSelector ?? '[data-pd-drag-handle]';
    this.resizeHandleSelector = options.resizeHandleSelector ?? '[data-pd-resize-handle]';
    this.placeholderClass = options.placeholderClass ?? 'pd-layout-placeholder';
    this.draggingClass = options.draggingClass ?? 'pd-layout-dragging';
    this.getItems = options.getItems;
    this.onPreview = options.onPreview;
    this.onCommit = options.onCommit;

    this.container.addEventListener('pointerdown', this.handlePointerDown);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled && this.session) {
      this.cancelSession();
    }
  }

  setMetrics(metrics: GridMetrics): void {
    this.metrics = { ...metrics };
  }

  destroy(): void {
    this.cancelSession();
    this.container.removeEventListener('pointerdown', this.handlePointerDown);
  }

  private handlePointerDown = (event: PointerEvent): void => {
    if (!this.enabled || event.button !== 0 || this.session) return;
    const target = event.target as HTMLElement | null;
    if (!target) return;

    // Ignore clicks on buttons/inputs inside handles (e.g., widget remove button)
    if (target.closest('button, input, select, textarea, a')) return;

    const resizeHandle = target.closest<HTMLElement>(this.resizeHandleSelector);
    const dragHandle = resizeHandle ? null : target.closest<HTMLElement>(this.dragHandleSelector);
    if (!resizeHandle && !dragHandle) return;

    const itemEl = (resizeHandle ?? dragHandle)!.closest<HTMLElement>(this.itemSelector);
    if (!itemEl || !this.container.contains(itemEl)) return;

    const itemId = itemEl.getAttribute(this.itemIdAttribute);
    if (!itemId) return;

    const items = cloneLayout(this.getItems());
    const initialItem = items.find((item) => item.id === itemId);
    if (!initialItem || initialItem.static) return;

    const kind: InteractionKind = resizeHandle ? 'resize' : 'drag';
    const captureEl = (resizeHandle ?? dragHandle)!;

    const style = getComputedStyle(this.container);
    const paddingLeft = parseFloat(style.paddingLeft) || 0;
    const paddingRight = parseFloat(style.paddingRight) || 0;
    const innerWidth = Math.max(1, this.container.clientWidth - paddingLeft - paddingRight);
    const totalGap = this.metrics.gap * Math.max(0, this.metrics.columns - 1);
    const colWidth = Math.max(1, (innerWidth - totalGap) / this.metrics.columns);

    event.preventDefault();

    this.session = {
      kind,
      pointerId: event.pointerId,
      itemId,
      itemEl,
      captureEl,
      startX: event.clientX,
      startY: event.clientY,
      colWidth,
      initialItems: items,
      initialItem: { ...initialItem },
      currentItems: cloneLayout(items),
      currentItem: { ...initialItem },
      moved: false,
    };

    try {
      captureEl.setPointerCapture(event.pointerId);
    } catch {
      // Ignore if synthetic PointerEvent does not support pointer capture
    }

    itemEl.classList.add(this.draggingClass);
    this.mountPlaceholder(initialItem);

    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
  };

  private handlePointerMove = (event: PointerEvent): void => {
    const session = this.session;
    if (!session || event.pointerId !== session.pointerId) return;

    const dx = event.clientX - session.startX;
    const dy = event.clientY - session.startY;
    const { dCols, dRows } = pixelDeltaToGridDelta(
      dx,
      dy,
      session.colWidth,
      this.metrics.rowHeight,
      this.metrics.gap
    );

    const nextItems =
      session.kind === 'drag'
        ? moveItem(
            session.initialItems,
            session.itemId,
            session.initialItem.x + dCols,
            session.initialItem.y + dRows,
            this.metrics.columns
          )
        : resizeItem(
            session.initialItems,
            session.itemId,
            session.initialItem.w + dCols,
            session.initialItem.h + dRows,
            this.metrics.columns
          );

    const nextActive = nextItems.find((item) => item.id === session.itemId);
    if (!nextActive) return;

    const changed =
      nextActive.x !== session.currentItem.x ||
      nextActive.y !== session.currentItem.y ||
      nextActive.w !== session.currentItem.w ||
      nextActive.h !== session.currentItem.h;

    if (changed) {
      session.moved = true;
      session.currentItems = nextItems;
      session.currentItem = { ...nextActive };
      this.updatePlaceholder(nextActive);
      this.onPreview?.(cloneLayout(nextItems), { ...nextActive }, session.kind);
    }
  };

  private handlePointerUp = (event: PointerEvent): void => {
    const session = this.session;
    if (!session || event.pointerId !== session.pointerId) return;

    const { moved, currentItems, currentItem, kind } = session;
    this.cleanupSession();

    if (moved) {
      this.onCommit(cloneLayout(currentItems), { ...currentItem }, kind);
    }
  };

  private handlePointerCancel = (event: PointerEvent): void => {
    if (!this.session || event.pointerId !== this.session.pointerId) return;
    this.cancelSession();
  };

  private cancelSession(): void {
    const session = this.session;
    if (!session) return;
    const { initialItems, initialItem, kind } = session;
    this.cleanupSession();
    this.onPreview?.(cloneLayout(initialItems), { ...initialItem }, kind);
  }

  private cleanupSession(): void {
    const session = this.session;
    if (!session) return;

    try {
      if (session.captureEl.hasPointerCapture?.(session.pointerId)) {
        session.captureEl.releasePointerCapture(session.pointerId);
      }
    } catch {
      // Ignore synthetic PointerEvent release errors
    }

    session.itemEl.classList.remove(this.draggingClass);
    this.placeholderEl?.remove();
    this.placeholderEl = null;

    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
    this.session = null;
  }

  private mountPlaceholder(item: LayoutItem): void {
    const el = document.createElement('div');
    el.className = this.placeholderClass;
    this.placeholderEl = el;
    this.updatePlaceholder(item);
    this.container.appendChild(el);
  }

  private updatePlaceholder(item: LayoutItem): void {
    if (!this.placeholderEl) return;
    this.placeholderEl.style.gridColumn = `${item.x + 1} / span ${item.w}`;
    this.placeholderEl.style.gridRow = `${item.y + 1} / span ${item.h}`;
  }
}
