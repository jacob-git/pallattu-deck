import { cascadeTaskMove, computeCriticalPath, computeDependencyConnectors } from './dependencies.js';
import { ScheduleHistoryStack } from './history.js';
import { attachSchedulePointerInteractions } from './interactions.js';
import { computeScheduleLayout, detectResourceConflicts } from './layout.js';
import { formatScheduleMessage, renderScheduleToolbar, renderTimeAxis, renderVirtualizedBody } from './render-view.js';
import { ZOOM_PRESETS, computeNonWorkingRanges, generateTimeTicks, toTimestampMs } from './scale.js';
import type {
  ScheduleConflict,
  ScheduleCriticalPathResult,
  ScheduleDependency,
  ScheduleLayoutResult,
  ScheduleResource,
  ScheduleTask,
  ScheduleWorkingHours,
  ScheduleZoomLevel,
} from './types.js';
import { ensureScheduleStyles } from './ui-styles.js';
import {
  defaultScheduleMessages,
  type PallattuScheduleOptions,
  type ScheduleDirection,
  type ScheduleMessages,
  type ScheduleTaskChangeAction,
  type ScheduleTheme,
} from './ui-types.js';

const ZOOM_ORDER: readonly ScheduleZoomLevel[] = ['quarter', 'month', 'week', 'day', 'hour'];

function resolveContainer(container: HTMLElement | string): HTMLElement {
  if (typeof container === 'string') {
    if (typeof document === 'undefined') {
      throw new Error('PallattuSchedule string container requires a DOM environment.');
    }
    const el = document.querySelector<HTMLElement>(container);
    if (!el) throw new Error(`PallattuSchedule container "${container}" not found.`);
    return el;
  }
  return container;
}

export class PallattuSchedule {
  private readonly host: HTMLElement;
  private readonly root: HTMLElement;
  private readonly toolbarEl: HTMLElement;
  private readonly viewportEl: HTMLElement;
  private readonly sidebarHeaderEl: HTMLElement;
  private readonly timeAxisEl: HTMLElement;
  private readonly sidebarBodyEl: HTMLElement;
  private readonly canvasEl: HTMLElement;
  private readonly liveRegionEl: HTMLElement;

  private options: PallattuScheduleOptions;
  private tasks: ScheduleTask[];
  private selectedTaskId: string | null = null;
  private readonly history: ScheduleHistoryStack;
  private scrollTop = 0;
  private viewportHeight = 400;
  private layout!: ScheduleLayoutResult;
  private conflicts: ScheduleConflict[] = [];
  private criticalPath!: ScheduleCriticalPathResult;
  private scrollRaf = 0;
  private destroyed = false;
  private resizeObserver: ResizeObserver | null = null;
  private detachPointer: () => void;

  constructor(container: HTMLElement | string, options: PallattuScheduleOptions) {
    this.host = resolveContainer(container);
    ensureScheduleStyles(this.host.getRootNode() instanceof ShadowRoot ? (this.host.getRootNode() as ShadowRoot) : undefined);

    this.options = { ...options };
    this.tasks = options.tasks.map((t) => ({ ...t }));
    this.history = new ScheduleHistoryStack(this.tasks);

    const doc = this.host.ownerDocument;
    this.root = doc.createElement('div');
    this.root.className = 'ps-root';
    this.root.setAttribute('role', 'region');

    this.toolbarEl = doc.createElement('div');
    this.toolbarEl.className = 'ps-toolbar';
    this.toolbarEl.setAttribute('role', 'toolbar');

    this.viewportEl = doc.createElement('div');
    this.viewportEl.className = 'ps-viewport';

    const headerRow = doc.createElement('div');
    headerRow.className = 'ps-header-row';
    this.sidebarHeaderEl = doc.createElement('div');
    this.sidebarHeaderEl.className = 'ps-sidebar-header';
    this.timeAxisEl = doc.createElement('div');
    this.timeAxisEl.className = 'ps-time-axis';
    headerRow.append(this.sidebarHeaderEl, this.timeAxisEl);

    const bodyRow = doc.createElement('div');
    bodyRow.className = 'ps-body-row';
    this.sidebarBodyEl = doc.createElement('div');
    this.sidebarBodyEl.className = 'ps-sidebar-body';
    this.canvasEl = doc.createElement('div');
    this.canvasEl.className = 'ps-canvas';
    bodyRow.append(this.sidebarBodyEl, this.canvasEl);

    this.viewportEl.append(headerRow, bodyRow);

    this.liveRegionEl = doc.createElement('div');
    this.liveRegionEl.className = 'ps-sr-only';
    this.liveRegionEl.setAttribute('aria-live', 'polite');
    this.liveRegionEl.setAttribute('data-ps-role', 'live-region');

    this.root.append(this.toolbarEl, this.viewportEl, this.liveRegionEl);
    this.host.innerHTML = '';
    this.host.appendChild(this.root);

    this.toolbarEl.addEventListener('click', this.handleToolbarClick);
    this.viewportEl.addEventListener('click', this.handleViewportClick);
    this.viewportEl.addEventListener('scroll', this.handleScroll, { passive: true });
    this.root.addEventListener('keydown', this.handleKeyDown);

    this.detachPointer = attachSchedulePointerInteractions(this.viewportEl, {
      isEditable: () => this.options.editable ?? true,
      getPxPerMs: () => this.layout.pxPerMs,
      getSnapMs: () => ZOOM_PRESETS[this.getZoom()].snapMs,
      getMinDurationMs: () => ZOOM_PRESETS[this.getZoom()].snapMs,
      getTaskById: (id) => this.tasks.find((t) => t.id === id),
      getBarById: (id) => this.layout.barByTaskId[id],
      onLockedTask: (task) => {
        this.announce(formatScheduleMessage(this.getMessages().lockedTask, { title: task.title }));
      },
      onCommit: (taskId, mode, newStartMs, newEndMs) => {
        this.applyTaskChange(taskId, newStartMs, newEndMs, mode);
      },
    });

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.destroyed) return;
        const h = this.viewportEl.clientHeight;
        if (h > 0 && h !== this.viewportHeight) {
          this.viewportHeight = h;
          this.renderBodyOnly();
        }
      });
      this.resizeObserver.observe(this.viewportEl);
    }

    this.viewportHeight = this.viewportEl.clientHeight || 400;
    this.render();
  }

  private getMessages(): ScheduleMessages {
    return { ...defaultScheduleMessages, ...this.options.messages };
  }

  getZoom(): ScheduleZoomLevel {
    return this.options.zoom ?? 'day';
  }

  getShowCriticalPath(): boolean {
    return this.options.showCriticalPath ?? false;
  }

  private announce(message: string): void {
    this.liveRegionEl.textContent = '';
    this.liveRegionEl.textContent = message;
  }

  private captureFocusKey(): string | null {
    const activeEl = this.root.ownerDocument.activeElement as HTMLElement | null;
    if (!activeEl || !this.root.contains(activeEl)) return null;
    return activeEl.getAttribute('data-ps-focus-key');
  }

  private restoreFocusKey(key: string | null): void {
    if (!key) return;
    const el = this.root.querySelector<HTMLElement>(`[data-ps-focus-key="${CSS.escape(key)}"]`);
    el?.focus({ preventScroll: true });
  }

  private computeModel(): void {
    const deps = this.options.dependencies ?? [];
    this.criticalPath = computeCriticalPath(this.tasks, deps);
    this.conflicts = detectResourceConflicts(this.tasks);
    this.layout = computeScheduleLayout({
      resources: this.options.resources,
      tasks: this.tasks,
      zoom: this.getZoom(),
      pxPerUnit: this.options.pxPerUnit,
      laneHeight: this.options.laneHeight,
      laneGap: this.options.laneGap,
      rowPadding: this.options.rowPadding,
      criticalTaskIds: new Set(this.criticalPath.criticalTaskIds),
    });
  }

  private renderBodyOnly(): void {
    const zoom = this.getZoom();
    const msgs = this.getMessages();
    const resourcesById = new Map(this.options.resources.map((r) => [r.id, r]));
    const tasksById = new Map(this.tasks.map((t) => [t.id, t]));
    const conflictTaskIds = new Set<string>();
    if (this.options.showConflicts ?? true) {
      for (const c of this.conflicts) {
        conflictTaskIds.add(c.taskAId);
        conflictTaskIds.add(c.taskBId);
      }
    }

    const nonWorking = this.options.workingHours
      ? computeNonWorkingRanges(this.layout.range, this.options.workingHours, this.layout.pxPerMs, zoom)
      : [];
    const connectors = computeDependencyConnectors(
      this.options.dependencies ?? [],
      this.layout.barByTaskId,
      new Set(this.criticalPath.criticalTaskIds)
    );

    const focusKey = this.captureFocusKey();
    renderVirtualizedBody({
      sidebarEl: this.sidebarBodyEl,
      canvasEl: this.canvasEl,
      layout: this.layout,
      resourcesById,
      tasksById,
      nonWorking,
      connectors,
      conflictTaskIds,
      selectedTaskId: this.selectedTaskId,
      editable: this.options.editable ?? true,
      showCriticalPath: this.options.showCriticalPath ?? false,
      showDependencies: this.options.showDependencies ?? true,
      scrollTop: this.scrollTop,
      viewportHeight: this.viewportHeight,
      messages: msgs,
    });
    this.restoreFocusKey(focusKey);
  }

  private render(): void {
    if (this.destroyed) return;
    const msgs = this.getMessages();
    const zoom = this.getZoom();
    const sidebarWidth = this.options.sidebarWidth ?? 180;
    const focusKey = this.captureFocusKey();

    this.root.setAttribute('data-theme', this.options.theme ?? 'light');
    this.root.setAttribute('dir', this.options.dir ?? 'ltr');
    this.root.setAttribute('aria-label', msgs.timelineRegion);

    this.sidebarHeaderEl.style.width = `${sidebarWidth}px`;
    this.sidebarHeaderEl.textContent = msgs.resourcesHeading;
    this.sidebarBodyEl.style.width = `${sidebarWidth}px`;

    this.computeModel();

    const showToolbar = this.options.showToolbar ?? true;
    this.toolbarEl.style.display = showToolbar ? '' : 'none';
    if (showToolbar) {
      this.toolbarEl.setAttribute('aria-label', msgs.toolbarLabel);
      renderScheduleToolbar(this.toolbarEl, {
        zoom,
        showCriticalPath: this.options.showCriticalPath ?? false,
        showConflicts: this.options.showConflicts ?? true,
        editable: this.options.editable ?? true,
        canUndo: this.history.canUndo(),
        canRedo: this.history.canRedo(),
        conflictCount: this.conflicts.length,
        messages: msgs,
      });
    }

    const ticks = generateTimeTicks(this.layout.range, zoom, this.layout.pxPerMs);
    renderTimeAxis(this.timeAxisEl, ticks, this.layout.totalWidth);
    this.renderBodyOnly();
    this.restoreFocusKey(focusKey);
  }

  private applyTaskChange(
    taskId: string,
    newStartMs: number,
    newEndMs: number,
    action: ScheduleTaskChangeAction
  ): void {
    const target = this.tasks.find((t) => t.id === taskId);
    if (!target) return;
    const msgs = this.getMessages();
    if (target.locked) {
      this.announce(formatScheduleMessage(msgs.lockedTask, { title: target.title }));
      return;
    }

    const res = cascadeTaskMove(this.tasks, this.options.dependencies ?? [], taskId, newStartMs, newEndMs, {
      snapMs: ZOOM_PRESETS[this.getZoom()].snapMs,
      cascade: this.options.cascadeDependencies ?? true,
    });
    if (res.movedTaskIds.length === 0) return;

    this.tasks = res.tasks;
    this.history.push(this.tasks);
    this.render();

    const tpl = action === 'resize-start' || action === 'resize-end' ? msgs.resizedTask : msgs.movedTask;
    this.announce(formatScheduleMessage(tpl, { title: target.title }));

    this.options.onTaskChange?.({
      taskId,
      tasks: this.getTasks(),
      movedTaskIds: res.movedTaskIds,
      skippedLockedTaskIds: res.skippedLockedTaskIds,
      action,
    });
  }

  private readonly handleToolbarClick = (e: Event): void => {
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>('button');
    if (!target) return;

    const zoomAttr = target.getAttribute('data-ps-zoom') as ScheduleZoomLevel | null;
    if (zoomAttr && zoomAttr in ZOOM_PRESETS) {
      this.setZoom(zoomAttr);
      return;
    }

    const action = target.getAttribute('data-ps-action');
    if (action === 'zoom-in') this.zoomIn();
    else if (action === 'zoom-out') this.zoomOut();
    else if (action === 'toggle-critical') this.setShowCriticalPath(!(this.options.showCriticalPath ?? false));
    else if (action === 'undo') this.undo();
    else if (action === 'redo') this.redo();
  };

  private readonly handleViewportClick = (e: Event): void => {
    const barEl = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-ps-task-id]');
    if (!barEl) return;
    const taskId = barEl.getAttribute('data-ps-task-id');
    if (taskId) {
      this.selectTask(taskId);
    }
  };

  private readonly handleScroll = (): void => {
    const nextTop = this.viewportEl.scrollTop;
    if (nextTop === this.scrollTop) return;
    this.scrollTop = nextTop;
    if (typeof requestAnimationFrame === 'function') {
      if (this.scrollRaf) return;
      this.scrollRaf = requestAnimationFrame(() => {
        this.scrollRaf = 0;
        if (!this.destroyed) this.renderBodyOnly();
      });
    } else {
      this.renderBodyOnly();
    }
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      this.undo();
      return;
    }
    if (mod && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) {
      e.preventDefault();
      this.redo();
      return;
    }
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      this.zoomIn();
      return;
    }
    if (e.key === '-') {
      e.preventDefault();
      this.zoomOut();
      return;
    }

    const activeEl = this.root.ownerDocument.activeElement as HTMLElement | null;
    const taskId = activeEl?.getAttribute('data-ps-task-id');
    if (!taskId) return;

    if (e.key === 'Escape') {
      this.selectTask(null);
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      this.selectTask(taskId);
      return;
    }

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const bars = Array.from(this.canvasEl.querySelectorAll<HTMLElement>('[data-ps-task-id]'));
      const idx = bars.findIndex((b) => b.getAttribute('data-ps-task-id') === taskId);
      if (idx === -1) return;
      const nextIdx = e.key === 'ArrowDown' ? Math.min(bars.length - 1, idx + 1) : Math.max(0, idx - 1);
      bars[nextIdx]?.focus();
      return;
    }

    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (this.options.editable ?? true)) {
      e.preventDefault();
      const task = this.tasks.find((t) => t.id === taskId);
      if (!task) return;
      const snapMs = ZOOM_PRESETS[this.getZoom()].snapMs;
      const delta = e.key === 'ArrowRight' ? snapMs : -snapMs;
      const s = toTimestampMs(task.start);
      const end = toTimestampMs(task.end);
      if (!Number.isFinite(s) || !Number.isFinite(end)) return;

      if (e.shiftKey && !task.milestone) {
        const nextEnd = Math.max(s + snapMs, end + delta);
        this.applyTaskChange(taskId, s, nextEnd, 'keyboard');
      } else {
        this.applyTaskChange(taskId, s + delta, end + delta, 'keyboard');
      }
    }
  };

  update(nextOptions: Partial<PallattuScheduleOptions>): void {
    if (this.destroyed) return;
    this.options = { ...this.options, ...nextOptions };
    if (nextOptions.tasks) {
      this.tasks = nextOptions.tasks.map((t) => ({ ...t }));
      this.history.reset(this.tasks);
    }
    this.render();
  }

  setTasks(tasks: ScheduleTask[]): void {
    this.update({ tasks });
  }

  setResources(resources: ScheduleResource[]): void {
    this.update({ resources });
  }

  setDependencies(dependencies: ScheduleDependency[]): void {
    this.update({ dependencies });
  }

  setWorkingHours(workingHours: ScheduleWorkingHours): void {
    this.update({ workingHours });
  }

  setZoom(zoom: ScheduleZoomLevel): void {
    if (this.options.zoom === zoom) return;
    this.options = { ...this.options, zoom };
    this.render();
    this.announce(formatScheduleMessage(this.getMessages().zoomChanged, { zoom }));
    this.options.onZoomChange?.(zoom);
  }

  zoomIn(): void {
    const idx = ZOOM_ORDER.indexOf(this.getZoom());
    const next = ZOOM_ORDER[Math.min(ZOOM_ORDER.length - 1, idx + 1)];
    if (next && next !== this.getZoom()) this.setZoom(next);
  }

  zoomOut(): void {
    const idx = ZOOM_ORDER.indexOf(this.getZoom());
    const next = ZOOM_ORDER[Math.max(0, idx - 1)];
    if (next && next !== this.getZoom()) this.setZoom(next);
  }

  setTheme(theme: ScheduleTheme): void {
    this.options = { ...this.options, theme };
    this.root.setAttribute('data-theme', theme);
  }

  setDirection(dir: ScheduleDirection): void {
    this.options = { ...this.options, dir };
    this.root.setAttribute('dir', dir);
  }

  setShowCriticalPath(show: boolean): void {
    this.options = { ...this.options, showCriticalPath: show };
    this.render();
  }

  selectTask(taskId: string | null): void {
    this.selectedTaskId = taskId;
    this.renderBodyOnly();
    const task = taskId ? (this.tasks.find((t) => t.id === taskId) ?? null) : null;
    if (task) {
      this.announce(formatScheduleMessage(this.getMessages().selectedTask, { title: task.title }));
    }
    this.options.onTaskSelect?.(task);
  }

  getSelectedTaskId(): string | null {
    return this.selectedTaskId;
  }

  getTasks(): ScheduleTask[] {
    return this.tasks.map((t) => ({ ...t }));
  }

  getLayout(): ScheduleLayoutResult {
    return this.layout;
  }

  getConflicts(): ScheduleConflict[] {
    return [...this.conflicts];
  }

  getCriticalPath(): ScheduleCriticalPathResult {
    return this.criticalPath;
  }

  canUndo(): boolean {
    return this.history.canUndo();
  }

  canRedo(): boolean {
    return this.history.canRedo();
  }

  undo(): boolean {
    const prev = this.history.undo();
    if (!prev) return false;
    this.tasks = prev;
    this.render();
    this.announce(this.getMessages().undone);
    this.options.onTaskChange?.({
      taskId: null,
      tasks: this.getTasks(),
      movedTaskIds: [],
      skippedLockedTaskIds: [],
      action: 'undo',
    });
    return true;
  }

  redo(): boolean {
    const next = this.history.redo();
    if (!next) return false;
    this.tasks = next;
    this.render();
    this.announce(this.getMessages().redone);
    this.options.onTaskChange?.({
      taskId: null,
      tasks: this.getTasks(),
      movedTaskIds: [],
      skippedLockedTaskIds: [],
      action: 'redo',
    });
    return true;
  }

  moveTask(taskId: string, newStartMs: number, newEndMs: number): void {
    this.applyTaskChange(taskId, newStartMs, newEndMs, 'api');
  }

  scrollToTask(taskId: string): void {
    const bar = this.layout.barByTaskId[taskId];
    if (!bar) return;
    this.viewportEl.scrollTop = Math.max(0, bar.y - 40);
    this.viewportEl.scrollLeft = Math.max(0, bar.x - 40);
    this.scrollTop = this.viewportEl.scrollTop;
    this.renderBodyOnly();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.scrollRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.scrollRaf);
      this.scrollRaf = 0;
    }
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.detachPointer();
    this.toolbarEl.removeEventListener('click', this.handleToolbarClick);
    this.viewportEl.removeEventListener('click', this.handleViewportClick);
    this.viewportEl.removeEventListener('scroll', this.handleScroll);
    this.root.removeEventListener('keydown', this.handleKeyDown);
    this.root.remove();
  }
}
