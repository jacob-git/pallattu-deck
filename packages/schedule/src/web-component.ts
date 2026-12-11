import { PallattuSchedule } from './schedule.js';
import type {
  ScheduleDependency,
  ScheduleResource,
  ScheduleTask,
  ScheduleWorkingHours,
  ScheduleZoomLevel,
} from './types.js';
import type {
  PallattuScheduleOptions,
  ScheduleDirection,
  ScheduleTaskChangeEvent,
  ScheduleTheme,
} from './ui-types.js';

export interface PallattuScheduleElementAttributes {
  theme?: ScheduleTheme;
  dir?: ScheduleDirection;
  zoom?: ScheduleZoomLevel;
  editable?: boolean | string;
  'show-critical-path'?: boolean | string;
  'show-conflicts'?: boolean | string;
  'show-dependencies'?: boolean | string;
  'show-toolbar'?: boolean | string;
  options?: string;
}

interface ScheduleReconnectSnapshot {
  tasks: ScheduleTask[];
  zoom: ScheduleZoomLevel;
  selectedTaskId: string | null;
  showCriticalPath: boolean;
}

const VALID_ZOOMS = new Set<ScheduleZoomLevel>(['hour', 'day', 'week', 'month', 'quarter']);

const BaseElement: typeof HTMLElement =
  typeof HTMLElement !== 'undefined' ? HTMLElement : (class {} as typeof HTMLElement);

function parseJsonOptions(raw: string): Partial<PallattuScheduleOptions> {
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('<pallattu-schedule> options JSON must be an object.');
  }
  return parsed as Partial<PallattuScheduleOptions>;
}

function parseBoolAttr(raw: string | null): boolean | undefined {
  if (raw === null) return undefined;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '' || trimmed === 'true' || trimmed === '1') return true;
  if (trimmed === 'false' || trimmed === '0') return false;
  return undefined;
}

export class PallattuScheduleElement extends BaseElement {
  static observedAttributes = [
    'theme',
    'dir',
    'zoom',
    'editable',
    'show-critical-path',
    'show-conflicts',
    'show-dependencies',
    'show-toolbar',
    'options',
  ];

  private _schedule: PallattuSchedule | null = null;
  private _options: Partial<PallattuScheduleOptions> | undefined;
  private _resources: ScheduleResource[] | undefined;
  private _tasks: ScheduleTask[] | undefined;
  private _dependencies: ScheduleDependency[] | undefined;
  private _workingHours: ScheduleWorkingHours | undefined;
  private _snapshot: ScheduleReconnectSnapshot | null = null;

  get schedule(): PallattuSchedule | null {
    return this._schedule;
  }

  get options(): Partial<PallattuScheduleOptions> | undefined {
    return this._options;
  }

  set options(value: Partial<PallattuScheduleOptions> | string | undefined) {
    this._options = typeof value === 'string' ? parseJsonOptions(value) : value;
    this._snapshot = null;
    if (this._schedule) {
      this._schedule.update(this.buildResolvedOptions());
    }
  }

  get resources(): ScheduleResource[] | undefined {
    return this._resources ?? this._options?.resources;
  }

  set resources(value: ScheduleResource[] | undefined) {
    this._resources = value;
    if (this._schedule) {
      this._schedule.update(this.buildResolvedOptions());
    }
  }

  get tasks(): ScheduleTask[] | undefined {
    return this._tasks ?? this._options?.tasks;
  }

  set tasks(value: ScheduleTask[] | undefined) {
    this._tasks = value;
    this._snapshot = null;
    if (this._schedule) {
      this._schedule.update(this.buildResolvedOptions());
    }
  }

  get dependencies(): ScheduleDependency[] | undefined {
    return this._dependencies ?? this._options?.dependencies;
  }

  set dependencies(value: ScheduleDependency[] | undefined) {
    this._dependencies = value;
    if (this._schedule) {
      this._schedule.update(this.buildResolvedOptions());
    }
  }

  get workingHours(): ScheduleWorkingHours | undefined {
    return this._workingHours ?? this._options?.workingHours;
  }

  set workingHours(value: ScheduleWorkingHours | undefined) {
    this._workingHours = value;
    if (this._schedule) {
      this._schedule.update(this.buildResolvedOptions());
    }
  }

  connectedCallback(): void {
    if (this._schedule) return;

    if (typeof this.style !== 'undefined' && this.style && !this.style.display) {
      this.style.display = 'block';
    }

    if (!this._options && !this._snapshot) {
      const optionsAttr = this.readAttr('options')?.trim();
      if (optionsAttr) {
        this._options = parseJsonOptions(optionsAttr);
      } else if (typeof this.querySelector === 'function') {
        const scriptSlot = this.querySelector<HTMLScriptElement>(
          'script[type="application/json"]'
        );
        const slotJson = scriptSlot?.textContent?.trim();
        if (slotJson) {
          this._options = parseJsonOptions(slotJson);
          scriptSlot?.remove();
        }
      }
    }

    const resolved = this.buildResolvedOptions();
    if (this._snapshot) {
      resolved.tasks = this._snapshot.tasks;
      resolved.zoom = this._snapshot.zoom;
      resolved.showCriticalPath = this._snapshot.showCriticalPath;
    }

    this._schedule = new PallattuSchedule(this, resolved);
    if (this._snapshot?.selectedTaskId) {
      this._schedule.selectTask(this._snapshot.selectedTaskId);
    }
  }

  disconnectedCallback(): void {
    if (!this._schedule) return;
    this._snapshot = {
      tasks: this._schedule.getTasks(),
      zoom: this._schedule.getZoom(),
      selectedTaskId: this._schedule.getSelectedTaskId(),
      showCriticalPath: this._schedule.getShowCriticalPath(),
    };
    this._schedule.destroy();
    this._schedule = null;
  }

  attributeChangedCallback(
    name: string,
    _oldValue: string | null,
    newValue: string | null
  ): void {
    if (name === 'options' && newValue && newValue.trim()) {
      this._options = parseJsonOptions(newValue.trim());
      this._snapshot = null;
    }
    if (this._schedule) {
      this._schedule.update(this.buildResolvedOptions());
    }
  }

  private emitCustomEvent<T>(name: string, detail: T): void {
    if (typeof CustomEvent === 'undefined' || typeof this.dispatchEvent !== 'function') return;
    this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, composed: true }));
  }

  private readAttr(name: string): string | null {
    return typeof this.getAttribute === 'function' ? this.getAttribute(name) : null;
  }

  private buildResolvedOptions(): PallattuScheduleOptions {
    const base = this._options ?? {};
    const themeAttr = this.readAttr('theme')?.trim();
    const dirAttr = this.readAttr('dir')?.trim();
    const zoomAttr = this.readAttr('zoom')?.trim() as ScheduleZoomLevel | undefined;
    const editable = parseBoolAttr(this.readAttr('editable'));
    const showCriticalPath = parseBoolAttr(this.readAttr('show-critical-path'));
    const showConflicts = parseBoolAttr(this.readAttr('show-conflicts'));
    const showDependencies = parseBoolAttr(this.readAttr('show-dependencies'));
    const showToolbar = parseBoolAttr(this.readAttr('show-toolbar'));

    const userOnTaskSelect = base.onTaskSelect;
    const userOnTaskChange = base.onTaskChange;
    const userOnZoomChange = base.onZoomChange;

    return {
      ...base,
      resources: this._resources ?? base.resources ?? [],
      tasks: this._tasks ?? base.tasks ?? [],
      dependencies: this._dependencies ?? base.dependencies,
      workingHours: this._workingHours ?? base.workingHours,
      ...(themeAttr === 'light' || themeAttr === 'dark' ? { theme: themeAttr } : {}),
      ...(dirAttr === 'ltr' || dirAttr === 'rtl' ? { dir: dirAttr } : {}),
      ...(zoomAttr && VALID_ZOOMS.has(zoomAttr) ? { zoom: zoomAttr } : {}),
      ...(editable !== undefined ? { editable } : {}),
      ...(showCriticalPath !== undefined ? { showCriticalPath } : {}),
      ...(showConflicts !== undefined ? { showConflicts } : {}),
      ...(showDependencies !== undefined ? { showDependencies } : {}),
      ...(showToolbar !== undefined ? { showToolbar } : {}),
      onTaskSelect: (task: ScheduleTask | null) => {
        userOnTaskSelect?.(task);
        this.emitCustomEvent('ps-task-select', { task });
      },
      onTaskChange: (event: ScheduleTaskChangeEvent) => {
        userOnTaskChange?.(event);
        this.emitCustomEvent('ps-task-change', event);
      },
      onZoomChange: (zoom: ScheduleZoomLevel) => {
        userOnZoomChange?.(zoom);
        this.emitCustomEvent('ps-zoom-change', { zoom });
      },
    };
  }
}

export function registerPallattuScheduleElement(tagName = 'pallattu-schedule'): void {
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(tagName)) {
    customElements.define(tagName, PallattuScheduleElement);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'pallattu-schedule': PallattuScheduleElement;
  }
}
