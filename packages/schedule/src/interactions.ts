import { snapTime } from './scale.js';
import type { ScheduleBarGeometry, ScheduleTask } from './types.js';

export type ScheduleDragMode = 'move' | 'resize-start' | 'resize-end';

export interface SchedulePointerContext {
  isEditable: () => boolean;
  getPxPerMs: () => number;
  getSnapMs: () => number;
  getMinDurationMs: () => number;
  getTaskById: (taskId: string) => ScheduleTask | undefined;
  getBarById: (taskId: string) => ScheduleBarGeometry | undefined;
  onLockedTask: (task: ScheduleTask) => void;
  onCommit: (taskId: string, mode: ScheduleDragMode, newStartMs: number, newEndMs: number) => void;
}

interface ActiveDragState {
  taskId: string;
  mode: ScheduleDragMode;
  pointerId: number;
  barEl: HTMLElement;
  startClientX: number;
  lastClientX: number;
  origStartMs: number;
  origEndMs: number;
  origLeftPx: number;
  origWidthPx: number;
  milestone: boolean;
}

export function attachSchedulePointerInteractions(
  viewportEl: HTMLElement,
  ctx: SchedulePointerContext
): () => void {
  let active: ActiveDragState | null = null;
  const win = viewportEl.ownerDocument.defaultView;

  const cleanupDragListeners = () => {
    if (!win) return;
    win.removeEventListener('pointermove', handlePointerMove);
    win.removeEventListener('pointerup', handlePointerUp);
    win.removeEventListener('pointercancel', handlePointerCancel);
    win.removeEventListener('keydown', handleKeyDown);
  };

  const restoreDragPreview = (state: ActiveDragState) => {
    state.barEl.removeAttribute('data-ps-dragging');
    state.barEl.style.left = `${state.origLeftPx}px`;
    if (!state.milestone) state.barEl.style.width = `${state.origWidthPx}px`;
  };

  const computeDraggedRange = (
    state: ActiveDragState,
    clientX: number
  ): { startMs: number; endMs: number } => {
    const pxPerMs = ctx.getPxPerMs();
    const snapMs = ctx.getSnapMs();
    const minDur = ctx.getMinDurationMs();
    const rawDeltaMs = pxPerMs > 0 ? (clientX - state.startClientX) / pxPerMs : 0;

    if (state.mode === 'move') {
      const duration = state.origEndMs - state.origStartMs;
      const nextStart = snapTime(state.origStartMs + rawDeltaMs, snapMs);
      return { startMs: nextStart, endMs: state.milestone ? nextStart : nextStart + duration };
    }

    if (state.mode === 'resize-start') {
      const maxStart = state.origEndMs - minDur;
      const nextStart = Math.min(maxStart, snapTime(state.origStartMs + rawDeltaMs, snapMs));
      return { startMs: nextStart, endMs: state.origEndMs };
    }

    const minEnd = state.origStartMs + minDur;
    const nextEnd = Math.max(minEnd, snapTime(state.origEndMs + rawDeltaMs, snapMs));
    return { startMs: state.origStartMs, endMs: nextEnd };
  };

  const handlePointerMove = (e: PointerEvent) => {
    if (!active || e.pointerId !== active.pointerId) return;
    active.lastClientX = e.clientX;
    const dx = e.clientX - active.startClientX;

    if (active.mode === 'move') {
      active.barEl.style.left = `${active.origLeftPx + dx}px`;
      return;
    }

    if (active.mode === 'resize-start') {
      const nextWidth = Math.max(8, active.origWidthPx - dx);
      const clampedDx = active.origWidthPx - nextWidth;
      active.barEl.style.left = `${active.origLeftPx + clampedDx}px`;
      active.barEl.style.width = `${nextWidth}px`;
      return;
    }

    const nextWidth = Math.max(8, active.origWidthPx + dx);
    active.barEl.style.width = `${nextWidth}px`;
  };

  const finishDrag = (commit: boolean, clientX: number) => {
    if (!active) return;
    const state = active;
    active = null;
    cleanupDragListeners();
    try {
      state.barEl.releasePointerCapture?.(state.pointerId);
    } catch {
      // Ignore release errors when pointer was already cancelled.
    }

    if (!commit || Math.abs(clientX - state.startClientX) < 3) {
      restoreDragPreview(state);
      return;
    }

    const { startMs, endMs } = computeDraggedRange(state, clientX);
    if (startMs === state.origStartMs && endMs === state.origEndMs) {
      restoreDragPreview(state);
      return;
    }

    state.barEl.removeAttribute('data-ps-dragging');
    ctx.onCommit(state.taskId, state.mode, startMs, endMs);
  };

  const handlePointerUp = (e: PointerEvent) => {
    if (!active || e.pointerId !== active.pointerId) return;
    finishDrag(true, e.clientX);
  };

  const handlePointerCancel = (e: PointerEvent) => {
    if (!active || e.pointerId !== active.pointerId) return;
    finishDrag(false, e.clientX);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && active) {
      e.preventDefault();
      finishDrag(false, active.lastClientX);
    }
  };

  const handlePointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!ctx.isEditable()) return;
    const target = e.target as HTMLElement | null;
    const barEl = target?.closest<HTMLElement>('[data-ps-task-id]');
    if (!barEl) return;

    const taskId = barEl.getAttribute('data-ps-task-id');
    if (!taskId) return;
    const task = ctx.getTaskById(taskId);
    const bar = ctx.getBarById(taskId);
    if (!task || !bar) return;

    if (task.locked) {
      ctx.onLockedTask(task);
      return;
    }

    const handleAttr = target?.closest<HTMLElement>('[data-ps-handle]')?.getAttribute('data-ps-handle');
    const mode: ScheduleDragMode =
      !bar.milestone && handleAttr === 'start'
        ? 'resize-start'
        : !bar.milestone && handleAttr === 'end'
          ? 'resize-end'
          : 'move';

    active = {
      taskId,
      mode,
      pointerId: e.pointerId,
      barEl,
      startClientX: e.clientX,
      lastClientX: e.clientX,
      origStartMs: bar.startMs,
      origEndMs: bar.endMs,
      origLeftPx: bar.x,
      origWidthPx: bar.width,
      milestone: bar.milestone,
    };

    barEl.setAttribute('data-ps-dragging', 'true');
    try {
      barEl.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic pointer events without active capture.
    }

    if (win) {
      win.addEventListener('pointermove', handlePointerMove);
      win.addEventListener('pointerup', handlePointerUp);
      win.addEventListener('pointercancel', handlePointerCancel);
      win.addEventListener('keydown', handleKeyDown);
    }
  };

  viewportEl.addEventListener('pointerdown', handlePointerDown);

  return () => {
    cleanupDragListeners();
    if (active) {
      restoreDragPreview(active);
      active = null;
    }
    viewportEl.removeEventListener('pointerdown', handlePointerDown);
  };
}
