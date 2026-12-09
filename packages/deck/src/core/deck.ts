import {
  DataEngine,
  decodeQuestionFromHash,
  encodeQuestionToHash,
  explainQueryMetric,
  formatFieldLabel,
  parseMetricQuestion,
  reopenMetricQuestion,
  sanitizeMetricQuestion,
} from '@pallattu/data';
import {
  GridInteractionController,
  computeResponsiveColumns,
  findFirstAvailablePosition,
  moveItem,
  reflowForColumns,
  resizeItem,
  type LayoutItem,
} from '@pallattu/layout';
import {
  applyBackResetBehavior,
  buildActionFilters,
  mergeActionFilters,
  resolveMatchingActions,
} from './actions.js';
import {
  captureBookmarkSnapshot,
  computeBookmarkApplication,
  deleteBookmark,
  sanitizeWidgetState,
  upsertBookmark,
} from './bookmarks.js';
import {
  computePaginatedPages,
  groupWidgetsBySection,
  moveWidgetInNarrowLayout as moveNarrowItem,
  resolveNarrowLayout,
  type PaginatedSheet,
} from './composition.js';
import {
  evaluateVisibilityRule,
  getParameterDisplayLabel,
  resolveParameterValues,
  resolveQueryWithParameters,
  resolveWidgetWithParameters,
  validateParameterValue,
} from './parameters.js';
import {
  cloneConfig,
  createDefaultConfig,
  parseDeckConfig,
  serializeDeckConfig,
  validateDeckConfig,
} from './config.js';
import { diagnoseDeckConfig, type DeckDiagnostic } from './diagnostics.js';
import {
  renderExplainDrawer,
  type ExplainHostDetailState,
} from '../ui/explain-drawer.js';
import {
  buildQuestionFromExplanation,
  type DeckExplainDetailProvider,
  type DeckOpenAnalysisEvent,
} from './explain.js';
import { EventEmitter, type EventHandler } from './events.js';
import { SaveCoordinator } from './save-coordinator.js';
import { DeckStore } from './store.js';
import { applyThemeTokensToElement, resolveThemeAppearance } from './themes.js';
import type {
  AsyncDatasetDefinition,
  DatasetDefinition,
  DatasetRelationship,
  DatasetRow,
  DeckActionConfig,
  DeckActionExecutedEvent,
  DeckActionResetBehavior,
  DeckActionTrigger,
  DeckBookmarkConfig,
  DeckBookmarkScope,
  DeckCapabilities,
  DeckComment,
  DeckConfig,
  DeckDensity,
  DeckDirection,
  DeckDrillThroughEvent,
  DeckEventMap,
  DeckLayoutViewport,
  DeckMessages,
  DeckMode,
  DeckNarrowLayoutItem,
  DeckNavigationEntry,
  DeckOptions,
  DeckPageConfig,
  DeckPaginationConfig,
  DeckParameterConfig,
  DeckParameterValue,
  DeckSaveResult,
  DeckSaveStatus,
  DeckSectionConfig,
  DeckTheme,
  DeckThemeTokens,
  ExplainMetricContext,
  FieldSchema,
  FilterControlConfig,
  FilterRule,
  MeasureDefinition,
  MetricExplanation,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  SavedMetricQuestion,
  WidgetConditionalTone,
  WidgetConfig,
  WidgetDefinition,
  WidgetInstance,
} from './types.js';
import { WidgetRegistry } from '../widgets/registry.js';
import { renderCompositionBar } from '../ui/composition-bar.js';
import { renderFilterBar } from '../ui/filter-bar.js';
import { renderInspector } from '../ui/inspector.js';
import { renderParameterBar } from '../ui/parameter-bar.js';

interface MountedWidget {
  cardEl: HTMLElement;
  bodyEl: HTMLElement;
  instance: WidgetInstance | null;
  type: string;
}

function saveStatusText(status: DeckSaveStatus): string {
  switch (status.status) {
    case 'dirty': return `Unsaved (rev ${status.revision})`;
    case 'saving': return 'Saving...';
    case 'saved': return `Saved (rev ${status.revision})`;
    case 'conflict': return `Conflict (rev ${status.revision})`;
    case 'error': return `Save failed: ${status.error ?? 'error'}`;
    default: return '';
  }
}

export class PallattuDeck {
  private store: DeckStore;
  private events = new EventEmitter<DeckEventMap>();
  private registry = new WidgetRegistry();
  private dataEngine = new DataEngine();
  private asyncSourcesMeta = new Map<string, AsyncDatasetDefinition>();
  private asyncDistinctCache = new Map<string, unknown[]>();
  private asyncDistinctInFlight = new Set<string>();
  private asyncQueryCache = new Map<string, { expiresAt: number; result: QueryResult }>();
  private mountedWidgets = new Map<string, MountedWidget>();

  private hostEl: HTMLElement | null = null;
  private rootEl: HTMLElement | null = null;
  private toolbarEl: HTMLElement | null = null;
  private bookmarkBarEl: HTMLElement | null = null;
  private pageTabsEl: HTMLElement | null = null;
  private compositionBarEl: HTMLElement | null = null;
  private drillBarEl: HTMLElement | null = null;
  private paramBarEl: HTMLElement | null = null;
  private filterBarEl: HTMLElement | null = null;
  private workspaceEl: HTMLElement | null = null;
  private gridEl: HTMLElement | null = null;
  private inspectorEl: HTMLElement | null = null;
  private liveRegionEl: HTMLElement | null = null;
  private navigationStack: DeckNavigationEntry[] = [];
  private widgetStates = new Map<string, Record<string, unknown>>();
  private bookmarkFormOpen = false;
  private layoutViewport: DeckLayoutViewport = 'auto';
  private printPreview = false;
  private unsubscribeStore: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private resizeRafId: number | null = null;
  private layoutController: GridInteractionController | null = null;
  private activeColumns: number | null = null;
  private appliedThemeProps: string[] = [];
  private lastThemeSignature = '';
  private expandedWidgetId: string | null = null;
  private expandBackdropEl: HTMLElement | null = null;
  private explainBackdropEl: HTMLElement | null = null;
  private explainDrawerEl: HTMLElement | null = null;
  private explainAbortController: AbortController | null = null;
  private explainActiveWidgetId: string | null = null;
  private explainTriggerEl: HTMLElement | null = null;
  private explainCurrentExplanation: MetricExplanation | null = null;
  private explainCurrentQuestion: SavedMetricQuestion | null = null;
  private explainActiveTab: 'records' | 'numerator' | 'denominator' = 'records';
  private explainHostDetailState: ExplainHostDetailState = { status: 'none' };
  private explainShareHash: string | undefined = undefined;

  private showToolbar: boolean;
  private enableExplain: boolean;
  private capabilities: DeckCapabilities;
  private dir?: DeckDirection;
  private messages: DeckMessages;
  private saveCoordinator: SaveCoordinator;
  private onExplainDetail?: DeckExplainDetailProvider;
  private onOpenAnalysis?: (event: DeckOpenAnalysisEvent) => void;
  private onSave?: (
    config: DeckConfig,
    meta: { revision: number }
  ) => void | DeckSaveResult | Promise<void | DeckSaveResult>;
  private onDrillThrough?: (event: DeckDrillThroughEvent) => void;
  private onActionExecuted?: (event: DeckActionExecutedEvent) => void;
  private onBookmarkChange?: (event: {
    bookmarks: DeckBookmarkConfig[];
    activeBookmarkId: string | null;
  }) => void;
  private onParameterChange?: (event: {
    parameterId?: string;
    values: Record<string, DeckParameterValue>;
  }) => void;

  constructor(options: DeckOptions = {}) {
    const initialConfig = this.resolveInitialConfig(options);
    const initialMode =
      options.capabilities?.allowEdit === false ? 'view' : (options.mode ?? 'view');
    this.store = new DeckStore(initialConfig, initialMode, options.maxHistory ?? 50);
    this.seedWidgetStatesFromConfig(initialConfig);
    this.showToolbar = options.showToolbar ?? true;
    this.enableExplain = options.enableExplain ?? false;
    this.capabilities = options.capabilities ?? {};
    this.dir = options.dir;
    this.messages = options.messages ?? {};
    this.onExplainDetail = options.onExplainDetail;
    this.onOpenAnalysis = options.onOpenAnalysis;
    this.onSave = options.onSave;
    this.onDrillThrough = options.onDrillThrough;
    this.onActionExecuted = options.onActionExecuted;
    this.onBookmarkChange = options.onBookmarkChange;
    this.onParameterChange = options.onParameterChange;

    this.saveCoordinator = new SaveCoordinator({
      initialRevision: initialConfig.revision ?? 1,
      autosaveDelayMs: Math.max(0, options.autosaveDelayMs ?? 0),
      getConfig: () => this.store.getConfig(),
      onSave: options.onSave,
      onStatusChange: (status) => {
        if (this.toolbarEl) {
          this.renderToolbar(this.store.getConfig(), this.store.getMode());
        }
        if (status.status === 'saved' || status.status === 'error' || status.status === 'conflict') {
          this.announce(saveStatusText(status));
        }
      },
      onSaved: (savedConfig) => {
        this.events.emit('save', { config: savedConfig });
      },
    });

    this.events.on('change', () => {
      this.saveCoordinator.markDirty();
    });

    if (options.datasets) {
      for (const dataset of options.datasets) {
        this.registerDataset(dataset);
      }
    }

    if (options.asyncSources) {
      for (const source of options.asyncSources) {
        this.registerAsyncSource(source);
      }
    }

    if (options.relationships) {
      for (const rel of options.relationships) {
        this.registerRelationship(rel);
      }
    }
    if (initialConfig.relationships) {
      for (const rel of initialConfig.relationships) {
        this.dataEngine.registerRelationship(rel);
      }
    }

    if (options.measures) {
      for (const measure of options.measures) {
        this.registerMeasure(measure);
      }
    }

    if (options.widgets) {
      for (const widgetDef of options.widgets) {
        this.registry.register(widgetDef);
      }
    }
  }

  mount(target: HTMLElement | string): this {
    const container =
      typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
    if (!container) {
      throw new Error(`PallattuDeck mount target not found: ${String(target)}`);
    }

    if (this.rootEl) {
      this.unmount();
    }
    this.saveCoordinator.resume();

    this.hostEl = container;
    this.rootEl = document.createElement('div');
    this.rootEl.className = 'pd-root';
    this.applyTheme(this.store.getConfig());

    if (this.showToolbar) {
      this.toolbarEl = document.createElement('header');
      this.toolbarEl.className = 'pd-toolbar';
      this.rootEl.appendChild(this.toolbarEl);
    }

    this.bookmarkBarEl = document.createElement('div');
    this.bookmarkBarEl.className = 'pd-bookmark-bar';
    this.bookmarkBarEl.setAttribute('role', 'region');
    this.bookmarkBarEl.setAttribute('aria-label', 'Saved views and bookmarks');
    this.bookmarkBarEl.setAttribute('data-pd-bookmark-bar', 'true');
    this.bookmarkBarEl.style.display = 'none';
    this.rootEl.appendChild(this.bookmarkBarEl);

    this.pageTabsEl = document.createElement('nav');
    this.pageTabsEl.className = 'pd-page-tabs';
    this.pageTabsEl.setAttribute('role', 'tablist');
    this.pageTabsEl.setAttribute('aria-label', 'Report pages');
    this.pageTabsEl.setAttribute('data-pd-page-tabs', 'true');
    this.pageTabsEl.style.display = 'none';
    this.rootEl.appendChild(this.pageTabsEl);

    this.compositionBarEl = document.createElement('div');
    this.compositionBarEl.className = 'pd-composition-bar';
    this.compositionBarEl.setAttribute('role', 'region');
    this.compositionBarEl.setAttribute('aria-label', 'Page composition and layout');
    this.compositionBarEl.setAttribute('data-pd-composition-bar', 'true');
    this.compositionBarEl.style.display = 'none';
    this.rootEl.appendChild(this.compositionBarEl);

    this.drillBarEl = document.createElement('div');
    this.drillBarEl.className = 'pd-drill-bar';
    this.drillBarEl.setAttribute('role', 'navigation');
    this.drillBarEl.setAttribute('aria-label', 'Drill path navigation');
    this.drillBarEl.setAttribute('data-pd-drill-bar', 'true');
    this.drillBarEl.style.display = 'none';
    this.rootEl.appendChild(this.drillBarEl);

    this.paramBarEl = document.createElement('div');
    this.paramBarEl.className = 'pd-param-bar';
    this.paramBarEl.setAttribute('role', 'region');
    this.paramBarEl.setAttribute('aria-label', 'Dashboard parameters');
    this.paramBarEl.setAttribute('data-pd-param-bar', 'true');
    this.paramBarEl.style.display = 'none';
    this.rootEl.appendChild(this.paramBarEl);

    this.filterBarEl = document.createElement('div');
    this.filterBarEl.className = 'pd-filter-bar';
    this.rootEl.appendChild(this.filterBarEl);

    this.workspaceEl = document.createElement('div');
    this.workspaceEl.className = 'pd-workspace';

    this.gridEl = document.createElement('div');
    this.gridEl.className = 'pd-grid';

    this.inspectorEl = document.createElement('aside');
    this.inspectorEl.className = 'pd-inspector';

    this.liveRegionEl = document.createElement('div');
    this.liveRegionEl.className = 'pd-sr-only';
    this.liveRegionEl.setAttribute('role', 'status');
    this.liveRegionEl.setAttribute('aria-live', 'polite');
    this.liveRegionEl.setAttribute('aria-atomic', 'true');

    this.rootEl.addEventListener('keydown', this.handleRootKeyDown);
    this.workspaceEl.append(this.gridEl, this.inspectorEl);

    this.explainBackdropEl = document.createElement('div');
    this.explainBackdropEl.className = 'pd-explain-backdrop';
    this.explainBackdropEl.hidden = true;
    this.explainBackdropEl.style.display = 'none';
    this.explainBackdropEl.addEventListener('click', (ev) => {
      if (ev.target === this.explainBackdropEl) {
        this.closeExplainDrawer();
      }
    });
    this.explainDrawerEl = document.createElement('div');
    this.explainDrawerEl.className = 'pd-explain-drawer';
    this.explainDrawerEl.setAttribute('role', 'dialog');
    this.explainDrawerEl.setAttribute('aria-modal', 'true');
    this.explainDrawerEl.setAttribute('aria-label', 'Explain this number');
    this.explainDrawerEl.setAttribute('data-pd-explain-drawer', 'true');
    this.explainBackdropEl.appendChild(this.explainDrawerEl);

    this.rootEl.append(this.workspaceEl, this.explainBackdropEl, this.liveRegionEl);

    this.hostEl.appendChild(this.rootEl);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.resizeRafId !== null) {
          cancelAnimationFrame(this.resizeRafId);
        }
        this.resizeRafId = requestAnimationFrame(() => {
          this.resizeRafId = null;
          if (!this.gridEl) return;
          if (this.layoutViewport === 'auto') {
            const baseCols = this.store.getConfig().layout.columns;
            const nextCols = computeResponsiveColumns(this.gridEl.clientWidth, baseCols);
            if (this.activeColumns !== nextCols) {
              this.activeColumns = nextCols;
              this.render();
              return;
            }
          }
          for (const mounted of this.mountedWidgets.values()) {
            mounted.instance?.resize?.();
          }
        });
      });
      this.resizeObserver.observe(this.gridEl);
    }

    const initialLayout = this.store.getConfig().layout;
    this.layoutController = new GridInteractionController({
      container: this.gridEl,
      metrics: initialLayout,
      enabled: this.store.getMode() === 'edit',
      itemSelector: '.pd-widget',
      itemIdAttribute: 'data-widget-id',
      dragHandleSelector: '[data-pd-drag-handle]',
      resizeHandleSelector: '[data-pd-resize-handle]',
      getItems: () => this.toLayoutItems(),
      onPreview: (items) => {
        this.applyPreviewLayout(items);
      },
      onCommit: (items) => {
        const patch: Record<string, { x: number; y: number; w: number; h: number }> = {};
        for (const item of items) {
          patch[item.id] = { x: item.x, y: item.y, w: item.w, h: item.h };
        }
        this.store.updateWidgetPositions(patch);
        this.events.emit('change', { config: this.store.getConfig() });
      },
    });

    this.unsubscribeStore = this.store.subscribe(() => {
      this.render();
    });

    this.render();
    return this;
  }

  destroy(): void {
    this.saveCoordinator.destroy();
    this.unmount();
  }

  private unmount(): void {
    this.unsubscribeStore?.();
    this.unsubscribeStore = null;

    this.layoutController?.destroy();
    this.layoutController = null;
    this.expandBackdropEl?.remove();
    this.expandBackdropEl = null;
    this.expandedWidgetId = null;
    this.explainAbortController?.abort();
    this.explainAbortController = null;
    this.explainBackdropEl?.remove();
    this.explainBackdropEl = null;
    this.explainDrawerEl = null;
    this.explainCurrentExplanation = null;
    this.explainCurrentQuestion = null;
    this.appliedThemeProps = [];
    this.lastThemeSignature = '';

    if (this.resizeRafId !== null) {
      cancelAnimationFrame(this.resizeRafId);
      this.resizeRafId = null;
    }

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    for (const mounted of this.mountedWidgets.values()) {
      mounted.instance?.destroy?.();
    }
    this.mountedWidgets.clear();

    this.rootEl?.removeEventListener('keydown', this.handleRootKeyDown);
    this.rootEl?.remove();
    this.rootEl = null;
    this.toolbarEl = null;
    this.bookmarkBarEl = null;
    this.pageTabsEl = null;
    this.compositionBarEl = null;
    this.drillBarEl = null;
    this.paramBarEl = null;
    this.filterBarEl = null;
    this.workspaceEl = null;
    this.gridEl = null;
    this.inspectorEl = null;
    this.liveRegionEl = null;
    this.hostEl = null;
  }

  on<K extends keyof DeckEventMap>(event: K, handler: EventHandler<DeckEventMap[K]>): () => void {
    return this.events.on(event, handler);
  }

  off<K extends keyof DeckEventMap>(event: K, handler: EventHandler<DeckEventMap[K]>): void {
    this.events.off(event, handler);
  }

  getMode(): DeckMode {
    return this.store.getMode();
  }

  getShowToolbar(): boolean {
    return this.showToolbar;
  }

  setShowToolbar(show: boolean): void {
    if (this.showToolbar === show) return;
    this.showToolbar = show;
    if (!this.rootEl) return;
    if (show) {
      if (!this.toolbarEl) {
        this.toolbarEl = document.createElement('header');
        this.toolbarEl.className = 'pd-toolbar';
        this.rootEl.insertBefore(this.toolbarEl, this.rootEl.firstChild);
      }
      const { config, mode } = this.store.getState();
      this.renderToolbar(config, mode);
    } else if (this.toolbarEl) {
      this.toolbarEl.remove();
      this.toolbarEl = null;
    }
  }

  setMode(mode: DeckMode): void {
    if (this.store.getMode() === mode) return;
    this.store.setMode(mode);
    this.events.emit('modeChange', { mode });
  }

  setTheme(theme: DeckTheme): void {
    if (this.store.getConfig().theme === theme) return;
    this.store.setTheme(theme);
    this.events.emit('change', { config: this.store.getConfig() });
  }

  setThemeTokens(themeTokens: DeckThemeTokens | undefined): void {
    this.store.setThemeTokens(themeTokens);
    this.events.emit('change', { config: this.store.getConfig() });
  }

  setDensity(density: DeckDensity): void {
    if (this.store.getConfig().density === density) return;
    this.store.setDensity(density);
    this.events.emit('change', { config: this.store.getConfig() });
  }

  /**
   * Returns field schemas for all registered in-memory and async datasets.
   */
  getDatasetSchemas(): Record<string, FieldSchema[]> {
    const datasetSchemas: Record<string, FieldSchema[]> = {};
    for (const ds of this.dataEngine.listDatasets()) {
      datasetSchemas[ds.id] = ds.schema;
    }
    for (const [id, meta] of this.asyncSourcesMeta.entries()) {
      if (meta.schema && meta.schema.length > 0) {
        datasetSchemas[id] = meta.schema;
      }
    }
    return datasetSchemas;
  }

  /**
   * Applies a validated DeckConfig snapshot atomically onto the undo stack.
   */
  applyConfigSnapshot(nextConfig: DeckConfig): void {
    const validated = this.validateAndClone(nextConfig);
    this.store.applyConfigSnapshot(validated);
    this.events.emit('change', { config: this.store.getConfig() });
  }

  getComments(widgetId?: string): DeckComment[] {
    const all = this.store.getConfig().comments ?? [];
    return widgetId ? all.filter((c) => c.widgetId === widgetId) : [...all];
  }

  addComment(input: Omit<DeckComment, 'id' | 'createdAt'> & { id?: string; createdAt?: string }): DeckComment {
    const comment: DeckComment = {
      id: input.id ?? `cmt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      widgetId: input.widgetId,
      author: input.author,
      text: input.text,
      createdAt: input.createdAt ?? new Date().toISOString(),
      ...(input.resolved !== undefined ? { resolved: input.resolved } : {}),
    };
    this.store.addComment(comment);
    this.events.emit('change', { config: this.store.getConfig() });
    return comment;
  }

  resolveComment(commentId: string, resolved = true): boolean {
    const ok = this.store.resolveComment(commentId, resolved);
    if (ok) this.events.emit('change', { config: this.store.getConfig() });
    return ok;
  }

  removeComment(commentId: string): boolean {
    const ok = this.store.removeComment(commentId);
    if (ok) this.events.emit('change', { config: this.store.getConfig() });
    return ok;
  }

  /**
   * Runs static and semantic diagnostics against the active config and registered datasets.
   */
  diagnose(): DeckDiagnostic[] {
    const datasetIds = [
      ...this.dataEngine.listDatasets().map((d) => d.id),
      ...Array.from(this.asyncSourcesMeta.keys()),
    ];
    return diagnoseDeckConfig(this.store.getConfig(), {
      datasetIds,
      datasetSchemas: this.getDatasetSchemas(),
    });
  }

  registerDataset(dataset: DatasetDefinition): RegisteredDataset {
    this.asyncSourcesMeta.delete(dataset.id);
    this.clearAsyncDistinctCache(dataset.id);
    const registered = this.dataEngine.registerDataset(dataset);
    if (this.rootEl) {
      this.render();
    }
    return registered;
  }

  registerAsyncSource(source: AsyncDatasetDefinition): void {
    if (!source.id || source.id.trim() === '') {
      throw new Error('Async source must have a non-empty "id".');
    }
    this.asyncSourcesMeta.set(source.id, {
      ...source,
      name: source.name ?? source.id,
      schema: source.schema ? [...source.schema] : [],
    });
    this.clearAsyncDistinctCache(source.id);
    this.dataEngine.registerAsyncSource(source.id, source.query);
    if (this.rootEl) {
      this.render();
    }
  }

  removeDataset(id: string): boolean {
    const hadMeta = this.asyncSourcesMeta.delete(id);
    this.clearAsyncDistinctCache(id);
    const removed = this.dataEngine.removeDataset(id) || hadMeta;
    if (removed && this.rootEl) {
      this.render();
    }
    return removed;
  }

  isAsyncDataset(datasetId: string): boolean {
    return this.dataEngine.hasAsyncSource(datasetId);
  }

  registerRelationship(relationship: DatasetRelationship): void {
    this.dataEngine.registerRelationship(relationship);
    if (this.rootEl) {
      this.render();
    }
  }

  addConfigRelationship(relationship: DatasetRelationship): void {
    this.dataEngine.registerRelationship(relationship);
    this.store.addRelationship(relationship);
    this.events.emit('change', { config: this.store.getConfig() });
  }

  getRelationships(): DatasetRelationship[] {
    return this.dataEngine.getRelationships();
  }

  registerMeasure(measure: MeasureDefinition): void {
    this.dataEngine.registerMeasure(measure);
    if (this.rootEl) {
      this.render();
    }
  }

  getMeasures(): MeasureDefinition[] {
    return this.dataEngine.getMeasures();
  }

  invalidateAsyncCache(datasetId?: string): void {
    this.clearAsyncDistinctCache(datasetId);
    if (!datasetId) {
      this.asyncQueryCache.clear();
      return;
    }
    const prefix = `${datasetId}::`;
    for (const key of [...this.asyncQueryCache.keys()]) {
      if (key.startsWith(prefix)) {
        this.asyncQueryCache.delete(key);
      }
    }
  }

  refreshData(datasetId?: string): void {
    this.invalidateAsyncCache(datasetId);
    if (this.rootEl) {
      this.render();
    }
  }

  updateDatasetRows(id: string, rows: DatasetRow[], schema?: FieldSchema[]): RegisteredDataset {
    const updated = this.dataEngine.updateDatasetRows(id, rows, schema);
    if (this.rootEl) {
      this.render();
    }
    return updated;
  }

  getDataset(datasetId: string): RegisteredDataset | undefined {
    const syncDs = this.dataEngine.getDataset(datasetId);
    if (syncDs) return syncDs;
    const asyncMeta = this.asyncSourcesMeta.get(datasetId);
    if (!asyncMeta) return undefined;
    return {
      id: asyncMeta.id,
      name: asyncMeta.name ?? asyncMeta.id,
      rows: [],
      schema: asyncMeta.schema ?? [],
    };
  }

  private listAllDatasets(): RegisteredDataset[] {
    const byId = new Map<string, RegisteredDataset>();
    for (const ds of this.dataEngine.listDatasets()) {
      byId.set(ds.id, ds);
    }
    for (const meta of this.asyncSourcesMeta.values()) {
      if (!byId.has(meta.id)) {
        byId.set(meta.id, {
          id: meta.id,
          name: meta.name ?? meta.id,
          rows: [],
          schema: meta.schema ?? [],
        });
      }
    }
    return [...byId.values()];
  }

  private clearAsyncDistinctCache(datasetId?: string): void {
    if (!datasetId) {
      this.asyncDistinctCache.clear();
      this.asyncDistinctInFlight.clear();
      return;
    }
    const prefix = `${datasetId}::`;
    for (const key of [...this.asyncDistinctCache.keys()]) {
      if (key.startsWith(prefix)) this.asyncDistinctCache.delete(key);
    }
    for (const key of [...this.asyncDistinctInFlight.keys()]) {
      if (key.startsWith(prefix)) this.asyncDistinctInFlight.delete(key);
    }
  }

  private filterRulesForWidget(
    datasetId: string,
    widgetId?: string
  ): FilterRule[] {
    return this.store.getConfig().filters.filter((rule) => {
      if (widgetId && rule.id === widgetId) return false;
      if (rule.scope === 'widget') {
        if (!widgetId) return false;
        return Array.isArray(rule.targetWidgetIds) && rule.targetWidgetIds.includes(widgetId);
      }
      if (rule.scope === 'dataset') {
        const targetDs = rule.targetDatasetId ?? rule.datasetId;
        return !targetDs || targetDs === datasetId;
      }
      return true;
    });
  }

  async queryAsync(
    spec: QuerySpec,
    widgetId?: string,
    signal?: AbortSignal
  ): Promise<QueryResult> {
    const resolvedSpec = resolveQueryWithParameters(spec, this.getParameterValues());
    const globalFilters = this.filterRulesForWidget(resolvedSpec.datasetId, widgetId);
    const meta = this.asyncSourcesMeta.get(resolvedSpec.datasetId);
    const ttl = meta?.cacheTtlMs ?? 0;
    const cacheKey =
      ttl > 0
        ? `${resolvedSpec.datasetId}::${JSON.stringify(resolvedSpec)}::${JSON.stringify(globalFilters)}`
        : null;

    if (cacheKey) {
      const cached = this.asyncQueryCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return cached.result;
      }
    }

    const result = await this.dataEngine.queryAsync(resolvedSpec, globalFilters, { signal });
    if (cacheKey) {
      this.asyncQueryCache.set(cacheKey, {
        expiresAt: Date.now() + ttl,
        result,
      });
    }
    if (meta && (!meta.schema || meta.schema.length === 0) && result.schema.length > 0) {
      meta.schema = [...result.schema];
    }
    return result;
  }

  getDataEngine(): DataEngine {
    return this.dataEngine;
  }

  query(spec: QuerySpec, widgetId?: string): QueryResult {
    const resolvedSpec = resolveQueryWithParameters(spec, this.getParameterValues());
    const activeFilters = this.filterRulesForWidget(resolvedSpec.datasetId, widgetId);
    return this.dataEngine.query(resolvedSpec, activeFilters);
  }

  getDistinctValues(datasetId: string, field: string): unknown[] {
    return this.dataEngine.getDistinctValues(datasetId, field, this.store.getConfig().filters);
  }

  registerWidget(definition: WidgetDefinition): void {
    this.registry.register(definition);
    if (this.rootEl) {
      this.render();
    }
  }

  addWidget(widget: Omit<WidgetConfig, 'position'> & { position?: WidgetConfig['position'] }): WidgetConfig {
    let position = widget.position;
    if (!position) {
      const def = this.registry.get(widget.type);
      const w = def?.defaultSize?.w ?? 4;
      const h = def?.defaultSize?.h ?? 3;
      const slot = findFirstAvailablePosition(
        this.toLayoutItems(),
        w,
        h,
        this.store.getConfig().layout.columns
      );
      position = { x: slot.x, y: slot.y, w, h };
    }
    const added = this.store.addWidget({ ...widget, position });
    this.events.emit('widgetAdd', { widget: added });
    this.events.emit('change', { config: this.store.getConfig() });
    return added;
  }

  updateWidget(widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>): WidgetConfig {
    const updated = this.store.updateWidget(widgetId, patch);
    this.events.emit('widgetUpdate', { widget: updated });
    this.events.emit('change', { config: this.store.getConfig() });
    return updated;
  }

  removeWidget(widgetId: string): boolean {
    if (this.expandedWidgetId === widgetId) {
      this.collapseExpandedWidget(false);
    }
    const removed = this.store.removeWidget(widgetId);
    if (removed) {
      this.events.emit('widgetRemove', { widgetId });
      this.events.emit('change', { config: this.store.getConfig() });
    }
    return removed;
  }

  refreshWidget(id: string): void {
    const widget = this.store.getConfig().widgets.find((w) => w.id === id);
    const mounted = this.mountedWidgets.get(id);
    if (!widget || !mounted) return;
    const dsId = widget.query?.datasetId ?? widget.datasetId;
    if (dsId && this.asyncSourcesMeta.has(dsId)) {
      for (const key of Array.from(this.asyncQueryCache.keys())) {
        if (key.startsWith(`${dsId}:`)) {
          this.asyncQueryCache.delete(key);
        }
      }
    }
    mounted.instance?.update?.(widget, this.store.getMode());
    this.announce(`Refreshed ${widget.title} widget.`);
  }

  toggleExpandWidget(id: string): void {
    if (this.expandedWidgetId === id) {
      this.collapseExpandedWidget(true);
      return;
    }
    if (this.expandedWidgetId) {
      this.collapseExpandedWidget(false);
    }
    const mounted = this.mountedWidgets.get(id);
    if (!mounted || !this.rootEl) return;

    this.expandedWidgetId = id;
    if (!this.expandBackdropEl) {
      this.expandBackdropEl = document.createElement('div');
      this.expandBackdropEl.className = 'pd-expand-backdrop';
      this.expandBackdropEl.addEventListener('click', () => this.collapseExpandedWidget(true));
      this.rootEl.appendChild(this.expandBackdropEl);
    }
    mounted.cardEl.classList.add('pd-widget-expanded');
    mounted.cardEl.setAttribute('data-expanded', 'true');
    const expandBtn = mounted.cardEl.querySelector<HTMLButtonElement>('.pd-widget-expand');
    if (expandBtn) {
      expandBtn.textContent = '⤡';
      expandBtn.setAttribute('aria-label', 'Exit fullscreen');
      expandBtn.setAttribute('aria-expanded', 'true');
    }
    requestAnimationFrame(() => mounted.instance?.resize?.());
  }

  private collapseExpandedWidget(restoreFocus: boolean): void {
    const prevId = this.expandedWidgetId;
    this.expandedWidgetId = null;
    this.expandBackdropEl?.remove();
    this.expandBackdropEl = null;
    if (!prevId) return;
    const mounted = this.mountedWidgets.get(prevId);
    if (!mounted) return;
    mounted.cardEl.classList.remove('pd-widget-expanded');
    mounted.cardEl.removeAttribute('data-expanded');
    const expandBtn = mounted.cardEl.querySelector<HTMLButtonElement>('.pd-widget-expand');
    if (expandBtn) {
      expandBtn.textContent = '⤢';
      expandBtn.setAttribute('aria-label', 'Expand widget');
      expandBtn.setAttribute('aria-expanded', 'false');
      if (restoreFocus) expandBtn.focus();
    }
    requestAnimationFrame(() => mounted.instance?.resize?.());
  }

  setFilters(filters: FilterRule[]): void {
    this.store.setFilters(filters);
    this.events.emit('filterChange', { filters: this.store.getConfig().filters });
    this.events.emit('change', { config: this.store.getConfig() });
  }

  clearFilters(): void {
    this.setFilters([]);
  }

  getParameters(): DeckParameterConfig[] {
    return cloneConfig(this.store.getConfig().parameters ?? []);
  }

  getParameterValues(): Record<string, DeckParameterValue> {
    const cfg = this.store.getConfig();
    return resolveParameterValues(cfg.parameters, cfg.parameterValues);
  }

  getParameterValue(id: string): DeckParameterValue | undefined {
    return this.getParameterValues()[id];
  }

  setParameterValue(id: string, value: DeckParameterValue): void {
    const cfg = this.store.getConfig();
    const param = (cfg.parameters ?? []).find((p) => p.id === id);
    if (!param) {
      throw new Error(`Unknown parameter "${id}".`);
    }
    const check = validateParameterValue(param, value);
    if (!check.valid) {
      throw new Error(check.error);
    }
    const nextValues = {
      ...resolveParameterValues(cfg.parameters, cfg.parameterValues),
      [id]: check.value,
    };
    this.store.setParameterValues(nextValues);
    const payload = { parameterId: id, values: cloneConfig(nextValues) };
    this.events.emit('parameterChange', payload);
    this.onParameterChange?.(payload);
    this.events.emit('change', { config: this.store.getConfig() });
    this.announce(`Updated ${param.label} to ${getParameterDisplayLabel(param, check.value)}.`);
  }

  setParameterValues(values: Record<string, DeckParameterValue>): void {
    const cfg = this.store.getConfig();
    const paramsById = new Map((cfg.parameters ?? []).map((p) => [p.id, p]));
    const nextValues = resolveParameterValues(cfg.parameters, cfg.parameterValues);
    for (const [id, raw] of Object.entries(values)) {
      const param = paramsById.get(id);
      if (!param) {
        throw new Error(`Unknown parameter "${id}".`);
      }
      const check = validateParameterValue(param, raw);
      if (!check.valid) {
        throw new Error(check.error);
      }
      nextValues[id] = check.value;
    }
    this.store.setParameterValues(nextValues);
    const payload = { values: cloneConfig(nextValues) };
    this.events.emit('parameterChange', payload);
    this.onParameterChange?.(payload);
    this.events.emit('change', { config: this.store.getConfig() });
  }

  resetParameters(): void {
    const cfg = this.store.getConfig();
    const defaults = resolveParameterValues(cfg.parameters, undefined);
    this.store.setParameterValues(defaults);
    const payload = { values: cloneConfig(defaults) };
    this.events.emit('parameterChange', payload);
    this.onParameterChange?.(payload);
    this.events.emit('change', { config: this.store.getConfig() });
    this.announce('Reset dashboard parameters to defaults.');
  }

  addParameter(param: DeckParameterConfig): DeckParameterConfig {
    const cfg = this.store.getConfig();
    const nextParams = [
      ...(cfg.parameters ?? []).filter((p) => p.id !== param.id),
      cloneConfig(param),
    ];
    const check = validateDeckConfig({ ...cfg, parameters: nextParams });
    if (!check.valid) {
      throw new Error(`Invalid DeckParameterConfig: ${check.errors.join(' ')}`);
    }
    this.store.addParameter(param);
    const payload = { parameterId: param.id, values: this.getParameterValues() };
    this.events.emit('parameterChange', payload);
    this.onParameterChange?.(payload);
    this.events.emit('change', { config: this.store.getConfig() });
    return cloneConfig(param);
  }

  removeParameter(id: string): boolean {
    const removed = this.store.removeParameter(id);
    if (removed) {
      const payload = { parameterId: id, values: this.getParameterValues() };
      this.events.emit('parameterChange', payload);
      this.onParameterChange?.(payload);
      this.events.emit('change', { config: this.store.getConfig() });
    }
    return removed;
  }

  getSections(): DeckSectionConfig[] {
    return cloneConfig(this.store.getConfig().sections ?? []);
  }

  addSection(section: DeckSectionConfig): DeckSectionConfig {
    const cfg = this.store.getConfig();
    const nextSections = [
      ...(cfg.sections ?? []).filter((s) => s.id !== section.id),
      cloneConfig(section),
    ];
    const check = validateDeckConfig({ ...cfg, sections: nextSections });
    if (!check.valid) {
      throw new Error(`Invalid DeckSectionConfig: ${check.errors.join(' ')}`);
    }
    this.store.addSection(section);
    this.events.emit('change', { config: this.store.getConfig() });
    return cloneConfig(section);
  }

  updateSection(
    sectionId: string,
    patch: Partial<Omit<DeckSectionConfig, 'id'>>
  ): DeckSectionConfig | null {
    const updated = this.store.updateSection(sectionId, patch);
    if (updated) {
      this.events.emit('change', { config: this.store.getConfig() });
    }
    return updated;
  }

  removeSection(sectionId: string): boolean {
    const removed = this.store.removeSection(sectionId);
    if (removed) {
      this.events.emit('change', { config: this.store.getConfig() });
    }
    return removed;
  }

  toggleSectionCollapsed(sectionId: string): boolean {
    const toggled = this.store.toggleSectionCollapsed(sectionId);
    if (toggled) {
      const sec = this.store.getConfig().sections?.find((s) => s.id === sectionId);
      if (sec) {
        this.announce(`${sec.title} ${sec.collapsed ? 'collapsed' : 'expanded'}.`);
      }
      this.events.emit('change', { config: this.store.getConfig() });
    }
    return toggled;
  }

  getNarrowLayout(): DeckNarrowLayoutItem[] {
    return cloneConfig(this.store.getConfig().narrowLayout ?? []);
  }

  setNarrowLayout(items: DeckNarrowLayoutItem[]): void {
    const cfg = this.store.getConfig();
    const check = validateDeckConfig({ ...cfg, narrowLayout: items });
    if (!check.valid) {
      throw new Error(`Invalid narrowLayout: ${check.errors.join(' ')}`);
    }
    this.store.setNarrowLayout(items);
    this.events.emit('change', { config: this.store.getConfig() });
  }

  moveWidgetInNarrowLayout(widgetId: string, delta: -1 | 1): DeckNarrowLayoutItem[] {
    const cfg = this.store.getConfig();
    const activePageId = this.getActivePageId();
    const defaultPageId = cfg.pages?.[0]?.id ?? null;
    const pageWidgets = activePageId
      ? cfg.widgets.filter((w) => (w.pageId ?? defaultPageId) === activePageId)
      : cfg.widgets;
    const pageIds = new Set(pageWidgets.map((w) => w.id));
    const reorderedPageItems = moveNarrowItem(pageWidgets, cfg.narrowLayout, widgetId, delta);
    const otherPageItems = (cfg.narrowLayout ?? []).filter((item) => !pageIds.has(item.widgetId));
    const merged = [...reorderedPageItems, ...cloneConfig(otherPageItems)];
    this.store.setNarrowLayout(merged);
    const widget = cfg.widgets.find((w) => w.id === widgetId);
    if (widget) {
      this.announce(`Moved ${widget.title} ${delta < 0 ? 'up' : 'down'} in narrow layout.`);
    }
    this.events.emit('change', { config: this.store.getConfig() });
    return cloneConfig(merged);
  }

  toggleWidgetNarrowHidden(widgetId: string): DeckNarrowLayoutItem[] {
    const cfg = this.store.getConfig();
    const activePageId = this.getActivePageId();
    const defaultPageId = cfg.pages?.[0]?.id ?? null;
    const pageWidgets = activePageId
      ? cfg.widgets.filter((w) => (w.pageId ?? defaultPageId) === activePageId)
      : cfg.widgets;
    const resolved = resolveNarrowLayout(pageWidgets, cfg.narrowLayout);
    const pageIds = new Set(pageWidgets.map((w) => w.id));
    const updatedPageItems: DeckNarrowLayoutItem[] = resolved.map((item, idx) => {
      const nextHidden =
        item.widget.id === widgetId ? !item.hiddenOnNarrow : item.hiddenOnNarrow;
      return {
        widgetId: item.widget.id,
        order: idx,
        ...(item.h !== item.widget.position.h ? { h: item.h } : {}),
        ...(nextHidden ? { hidden: true } : {}),
      };
    });
    const otherPageItems = (cfg.narrowLayout ?? []).filter((item) => !pageIds.has(item.widgetId));
    const merged = [...updatedPageItems, ...cloneConfig(otherPageItems)];
    this.store.setNarrowLayout(merged);
    this.events.emit('change', { config: this.store.getConfig() });
    return cloneConfig(merged);
  }

  getPaginationConfig(): DeckPaginationConfig | undefined {
    return this.store.getConfig().pagination
      ? cloneConfig(this.store.getConfig().pagination)
      : undefined;
  }

  setPaginationConfig(pagination: DeckPaginationConfig | undefined): void {
    const cfg = this.store.getConfig();
    const check = validateDeckConfig({ ...cfg, pagination });
    if (!check.valid) {
      throw new Error(`Invalid pagination config: ${check.errors.join(' ')}`);
    }
    this.store.setPagination(pagination);
    this.events.emit('change', { config: this.store.getConfig() });
  }

  getLayoutViewport(): DeckLayoutViewport {
    return this.layoutViewport;
  }

  setLayoutViewport(viewport: DeckLayoutViewport): void {
    if (this.layoutViewport === viewport) return;
    this.layoutViewport = viewport;
    this.events.emit('layoutViewportChange', {
      viewport: this.layoutViewport,
      printPreview: this.printPreview,
    });
    this.announce(`Switched layout viewport to ${viewport}.`);
    if (this.rootEl) {
      this.render();
      requestAnimationFrame(() => {
        for (const mounted of this.mountedWidgets.values()) {
          mounted.instance?.resize?.();
        }
      });
    }
  }

  isPrintPreview(): boolean {
    return this.printPreview;
  }

  setPrintPreview(enabled: boolean): void {
    if (this.printPreview === enabled) return;
    this.printPreview = enabled;
    this.events.emit('layoutViewportChange', {
      viewport: this.layoutViewport,
      printPreview: this.printPreview,
    });
    this.announce(enabled ? 'Enabled page break preview.' : 'Exited page break preview.');
    if (this.rootEl) {
      this.render();
      requestAnimationFrame(() => {
        for (const mounted of this.mountedWidgets.values()) {
          mounted.instance?.resize?.();
        }
      });
    }
  }

  getPaginatedPreview(): PaginatedSheet[] {
    const config = this.store.getConfig();
    const mode = this.store.getMode();
    const resolvedParams = resolveParameterValues(config.parameters, config.parameterValues);
    const activePageId = this.getActivePageId();
    const defaultPageId = config.pages?.[0]?.id ?? null;
    const pageWidgets = activePageId
      ? config.widgets.filter((w) => (w.pageId ?? defaultPageId) === activePageId)
      : config.widgets;
    const visibleWidgets = pageWidgets
      .map((w) => resolveWidgetWithParameters(w, config.parameters, resolvedParams))
      .filter((entry) => mode === 'edit' || entry.visible)
      .map((entry) => entry.widget);
    const groups = groupWidgetsBySection(
      visibleWidgets,
      config.sections,
      activePageId,
      defaultPageId
    ).filter((group) => !group.section || evaluateVisibilityRule(group.section.visibleWhen, resolvedParams));
    return computePaginatedPages({
      title: config.title,
      sections: groups,
      pagination: config.pagination,
    });
  }

  private isWidgetExplainable(widget: WidgetConfig): boolean {
    if (!(this.enableExplain || widget.options?.explainable === true)) return false;
    if (widget.type !== 'kpi' && widget.type !== 'chart' && widget.type !== 'table') {
      return false;
    }
    return Boolean(widget.query || widget.datasetId);
  }

  private resolveWidgetQueryForExplain(widget: WidgetConfig): {
    resolvedWidget: WidgetConfig;
    spec: QuerySpec;
  } | null {
    const config = this.store.getConfig();
    const params = this.getParameterValues();
    const resolvedWidget = resolveWidgetWithParameters(widget, config.parameters, params).widget;
    const rawSpec = resolvedWidget.query ?? (resolvedWidget.datasetId ? { datasetId: resolvedWidget.datasetId } : null);
    if (!rawSpec || !rawSpec.datasetId) return null;
    const spec = resolveQueryWithParameters(rawSpec, params);
    return { resolvedWidget, spec };
  }

  explainWidgetMetric(
    widgetId: string,
    selection?: {
      measureField?: string;
      measureLabel?: string;
      groupValues?: Record<string, unknown>;
      title?: string;
      splitByField?: string;
      triggerEl?: HTMLElement | null;
    }
  ): MetricExplanation | null {
    const widget = this.store.getConfig().widgets.find((w) => w.id === widgetId);
    if (!widget) return null;
    const resolved = this.resolveWidgetQueryForExplain(widget);
    if (!resolved) return null;
    const { resolvedWidget, spec } = resolved;

    const optsYField =
      typeof resolvedWidget.options?.yField === 'string' && resolvedWidget.options.yField
        ? resolvedWidget.options.yField
        : undefined;
    const firstPostCalc = spec.postCalculatedFields?.[0]?.as;
    const firstAgg = spec.aggregations?.[0]?.as ?? spec.aggregations?.[0]?.field;
    const dataset = this.dataEngine.getDataset(spec.datasetId);
    const firstKey = dataset?.rows[0] ? Object.keys(dataset.rows[0])[0] : undefined;
    const measureField =
      selection?.measureField ?? optsYField ?? firstPostCalc ?? firstAgg ?? firstKey;
    if (!measureField) return null;

    const explanation = explainQueryMetric(this.dataEngine, spec, {
      measureField,
      measureLabel: selection?.measureLabel ?? resolvedWidget.title,
      groupValues: selection?.groupValues,
      globalFilters: this.filterRulesForWidget(spec.datasetId, widget.id),
      title: selection?.title ?? resolvedWidget.title,
      splitByField: selection?.splitByField,
    });

    this.explainActiveWidgetId = widget.id;
    this.explainTriggerEl =
      selection?.triggerEl ??
      (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    this.explainCurrentExplanation = explanation;
    this.explainCurrentQuestion = null;
    this.explainActiveTab = 'records';
    this.explainShareHash = undefined;
    this.explainHostDetailState = { status: 'none' };

    this.renderCurrentExplainDrawer(true);
    this.loadHostExplainDetail(explanation);
    this.events.emit('explainMetric', { widgetId: widget.id, explanation });
    this.announce(`Opened explanation for ${explanation.title}.`);
    return explanation;
  }

  openSavedQuestion(
    questionOrRaw: SavedMetricQuestion | string,
    triggerEl?: HTMLElement | null
  ): MetricExplanation | null {
    let question: SavedMetricQuestion | null = null;
    if (typeof questionOrRaw === 'string') {
      const trimmed = questionOrRaw.trim();
      if (trimmed.startsWith('#question=') || trimmed.startsWith('question=')) {
        question = decodeQuestionFromHash(trimmed);
      } else {
        question = parseMetricQuestion(trimmed);
      }
    } else if (questionOrRaw && typeof questionOrRaw === 'object') {
      question = sanitizeMetricQuestion(questionOrRaw);
    }
    if (!question) return null;

    const explanation = reopenMetricQuestion(question, this.dataEngine);
    this.explainActiveWidgetId = null;
    this.explainTriggerEl =
      triggerEl ??
      (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null);
    this.explainCurrentExplanation = explanation;
    this.explainCurrentQuestion = question;
    this.explainActiveTab = 'records';
    this.explainShareHash = undefined;
    this.explainHostDetailState = { status: 'none' };

    this.renderCurrentExplainDrawer(true);
    if (question.freshnessMode !== 'snapshot') {
      this.loadHostExplainDetail(explanation);
    }
    this.events.emit('explainMetric', { widgetId: question.id, explanation });
    this.announce(`Opened saved question: ${question.title}.`);
    return explanation;
  }

  saveMetricQuestion(question: SavedMetricQuestion): void {
    const clean = sanitizeMetricQuestion(question);
    this.store.saveQuestion(clean);
    this.events.emit('change', { config: this.store.getConfig() });
    this.announce(`Saved question ${clean.title}.`);
  }

  getSavedQuestions(): SavedMetricQuestion[] {
    return cloneConfig(this.store.getConfig().savedQuestions ?? []);
  }

  closeExplainDrawer(restoreFocus = false): void {
    this.explainAbortController?.abort();
    this.explainAbortController = null;
    this.explainCurrentExplanation = null;
    this.explainCurrentQuestion = null;
    this.explainActiveWidgetId = null;
    this.explainShareHash = undefined;
    this.explainHostDetailState = { status: 'none' };
    if (this.explainBackdropEl) {
      this.explainBackdropEl.hidden = true;
      this.explainBackdropEl.style.display = 'none';
      this.explainBackdropEl.classList.remove('pd-explain-open');
    }
    if (this.explainDrawerEl) {
      this.explainDrawerEl.innerHTML = '';
    }
    if (restoreFocus && this.explainTriggerEl && this.explainTriggerEl.isConnected) {
      this.explainTriggerEl.focus();
    }
    this.explainTriggerEl = null;
    this.announce('Closed explanation drawer.');
  }

  private collectSplitFieldsForQuery(
    datasetId: string,
    joinRelationshipIds: string[] | undefined,
    grouping: Array<{ field: string; value: unknown }>
  ): Array<{ name: string; label: string }> {
    const excluded = new Set(grouping.map((g) => g.field));
    const seen = new Set<string>();
    const results: Array<{ name: string; label: string }> = [];
    const dsIds = [datasetId];

    if (joinRelationshipIds && joinRelationshipIds.length > 0) {
      const relMap = new Map(this.dataEngine.getRelationships().map((r) => [r.id, r]));
      for (const relId of joinRelationshipIds) {
        const rel = relMap.get(relId);
        if (rel && !dsIds.includes(rel.toDataset)) {
          dsIds.push(rel.toDataset);
        }
      }
    }

    for (const id of dsIds) {
      const ds = this.dataEngine.getDataset(id);
      if (!ds) continue;
      for (const col of ds.schema) {
        if (excluded.has(col.name) || seen.has(col.name)) continue;
        if (col.type === 'string' || col.type === 'boolean' || col.type === 'date') {
          if (/(_id|^id)$/i.test(col.name)) continue;
          seen.add(col.name);
          results.push({ name: col.name, label: col.label ?? formatFieldLabel(col.name) });
        }
      }
    }
    return results;
  }

  private resolveExplainValueFormat(
    widget: WidgetConfig | undefined,
    explanation: MetricExplanation
  ): 'percent' | 'currency' | 'number' {
    const rawFormat = widget?.options?.valueFormat;
    if (rawFormat === 'percent') return 'percent';
    if (rawFormat === 'currency') return 'currency';
    if (rawFormat && typeof rawFormat === 'object') {
      const style = (rawFormat as { style?: unknown }).style;
      if (style === 'percent') return 'percent';
      if (style === 'currency') return 'currency';
    }
    if (explanation.ratio || /rate|pct|percent|share|margin/i.test(explanation.measureField)) {
      return 'percent';
    }
    return 'number';
  }

  private getExplainSyntheticOrActiveWidget(explanation: MetricExplanation): WidgetConfig | null {
    if (this.explainActiveWidgetId) {
      const existing = this.store.getConfig().widgets.find((w) => w.id === this.explainActiveWidgetId);
      if (existing) {
        return this.resolveWidgetQueryForExplain(existing)?.resolvedWidget ?? existing;
      }
    }
    if (this.explainCurrentQuestion) {
      return {
        id: this.explainCurrentQuestion.id,
        type: 'kpi',
        title: explanation.title,
        position: { x: 0, y: 0, w: 4, h: 2 },
        datasetId: explanation.datasetId,
        query: cloneConfig(this.explainCurrentQuestion.query),
      };
    }
    return null;
  }

  private renderCurrentExplainDrawer(focusInitial = false): void {
    if (!this.explainBackdropEl || !this.explainDrawerEl || !this.explainCurrentExplanation) return;
    const explanation = this.explainCurrentExplanation;
    const activeWidget = this.getExplainSyntheticOrActiveWidget(explanation);
    const query = activeWidget?.query ?? { datasetId: explanation.datasetId };
    const availableSplitFields = this.collectSplitFieldsForQuery(
      explanation.datasetId,
      query.joinRelationshipIds,
      explanation.grouping
    );
    const valueFormat = this.resolveExplainValueFormat(activeWidget ?? undefined, explanation);

    renderExplainDrawer(this.explainBackdropEl, this.explainDrawerEl, explanation, {
      availableSplitFields,
      activeTab: this.explainActiveTab,
      valueFormat,
      hostDetailState: this.explainHostDetailState,
      shareHash: this.explainShareHash,
      onSelectTab: (tab) => {
        this.explainActiveTab = tab;
        this.renderCurrentExplainDrawer(false);
      },
      onSplitChange: (splitField) => {
        const groupValues: Record<string, unknown> = {};
        for (const g of explanation.grouping) {
          groupValues[g.field] = g.value;
        }
        const nextSpec = cloneConfig(query);
        const nextExplanation = explainQueryMetric(this.dataEngine, nextSpec, {
          measureField: explanation.measureField,
          measureLabel: explanation.measureLabel,
          groupValues: Object.keys(groupValues).length > 0 ? groupValues : undefined,
          globalFilters: this.explainActiveWidgetId
            ? this.filterRulesForWidget(nextSpec.datasetId, this.explainActiveWidgetId)
            : (this.explainCurrentQuestion?.filters ?? []),
          title: explanation.title,
          splitByField: splitField || undefined,
        });
        this.explainCurrentExplanation = nextExplanation;
        this.renderCurrentExplainDrawer(false);
        this.loadHostExplainDetail(nextExplanation);
      },
      onRetryHostDetail: () => {
        if (this.explainCurrentExplanation) {
          this.loadHostExplainDetail(this.explainCurrentExplanation);
        }
      },
      onOpenAnalysis: (target) => {
        const widgetForQuestion: WidgetConfig = activeWidget ?? {
          id: explanation.measureField,
          type: 'kpi',
          title: explanation.title,
          position: { x: 0, y: 0, w: 4, h: 2 },
          datasetId: explanation.datasetId,
          query,
        };
        const question = buildQuestionFromExplanation({
          widget: widgetForQuestion,
          explanation,
          freshnessMode: this.explainCurrentQuestion?.freshnessMode ?? 'live',
        });
        const event: DeckOpenAnalysisEvent = {
          target,
          question,
          explanation,
        };
        this.events.emit('openAnalysis', event);
        this.onOpenAnalysis?.(event);
      },
      onSaveQuestion: (mode) => {
        const widgetForQuestion: WidgetConfig = activeWidget ?? {
          id: explanation.measureField,
          type: 'kpi',
          title: explanation.title,
          position: { x: 0, y: 0, w: 4, h: 2 },
          datasetId: explanation.datasetId,
          query,
        };
        const question = buildQuestionFromExplanation({
          widget: widgetForQuestion,
          explanation,
          freshnessMode: mode,
        });
        this.saveMetricQuestion(question);
        this.explainCurrentQuestion = question;
        return question;
      },
      onShareQuestion: () => {
        const widgetForQuestion: WidgetConfig = activeWidget ?? {
          id: explanation.measureField,
          type: 'kpi',
          title: explanation.title,
          position: { x: 0, y: 0, w: 4, h: 2 },
          datasetId: explanation.datasetId,
          query,
        };
        const question = buildQuestionFromExplanation({
          widget: widgetForQuestion,
          explanation,
          freshnessMode: this.explainCurrentQuestion?.freshnessMode ?? 'live',
        });
        const hash = encodeQuestionToHash(question);
        this.explainShareHash = hash;
        this.renderCurrentExplainDrawer(false);
        return hash;
      },
      onClose: () => {
        this.closeExplainDrawer(true);
      },
    });

    this.explainBackdropEl.hidden = false;
    this.explainBackdropEl.style.display = 'flex';
    this.explainBackdropEl.classList.add('pd-explain-open');
    if (focusInitial) {
      const closeBtn = this.explainDrawerEl.querySelector<HTMLElement>('.pd-explain-close');
      closeBtn?.focus();
    }
  }

  private loadHostExplainDetail(explanation: MetricExplanation): void {
    this.explainAbortController?.abort();
    this.explainAbortController = null;
    if (!this.onExplainDetail) {
      this.explainHostDetailState = { status: 'none' };
      return;
    }

    const controller = new AbortController();
    this.explainAbortController = controller;
    this.explainHostDetailState = { status: 'loading' };
    this.renderCurrentExplainDrawer(false);

    const groupValues: Record<string, unknown> = {};
    for (const g of explanation.grouping) {
      groupValues[g.field] = g.value;
    }
    const activeWidget = this.getExplainSyntheticOrActiveWidget(explanation);
    const context: ExplainMetricContext = {
      title: explanation.title,
      datasetId: explanation.datasetId,
      measureField: explanation.measureField,
      measureLabel: explanation.measureLabel,
      aggregation: explanation.aggregationSummary,
      ...(explanation.expression ? { expression: explanation.expression } : {}),
      ...(Object.keys(groupValues).length > 0 ? { groupValues } : {}),
      ...(explanation.dateRange ? { dateRange: explanation.dateRange } : {}),
      filters: explanation.activeFilters,
      ...(this.explainActiveWidgetId ? { sourceWidgetId: this.explainActiveWidgetId } : {}),
      ...(activeWidget &&
      (activeWidget.type === 'kpi' || activeWidget.type === 'chart' || activeWidget.type === 'table')
        ? { sourceKind: activeWidget.type }
        : {}),
    };

    Promise.resolve(this.onExplainDetail(context, controller.signal))
      .then((result) => {
        if (controller.signal.aborted || this.explainCurrentExplanation === null) return;
        this.explainHostDetailState = result;
        this.renderCurrentExplainDrawer(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || this.explainCurrentExplanation === null) return;
        const message = err instanceof Error ? err.message : String(err);
        this.explainHostDetailState = { status: 'error', message };
        this.renderCurrentExplainDrawer(false);
      });
  }

  drillDown(
    widgetId: string,
    field: string,
    value: unknown,
    options?: { scope?: 'global' | 'dataset' | 'widget'; targetDatasetId?: string; targetWidgetIds?: string[] }
  ): void {
    const widget = this.store.getConfig().widgets.find((w) => w.id === widgetId);
    const datasetId = options?.targetDatasetId ?? widget?.query?.datasetId ?? widget?.datasetId;
    const ruleId = `drill:${widgetId}:${field}`;
    const current = this.store.getConfig().filters.filter((f) => f.id !== ruleId);
    current.push({
      id: ruleId,
      field,
      operator: 'eq',
      value,
      datasetId,
      scope: options?.scope ?? 'global',
      targetDatasetId: options?.targetDatasetId,
      targetWidgetIds: options?.targetWidgetIds,
      provenance: {
        source: 'drill-down',
        label: widget ? `Drill: ${widget.title}` : 'Drill-down',
        sourceWidgetId: widgetId,
      },
    });
    this.setFilters(current);
    const event: DeckDrillThroughEvent = {
      widgetId,
      datasetId,
      field,
      value,
    };
    this.events.emit('drillThrough', event);
    this.onDrillThrough?.(event);
  }

  addFilterControl(control: FilterControlConfig): void {
    this.store.addFilterControl(control);
    this.events.emit('change', { config: this.store.getConfig() });
  }

  removeFilterControl(controlId: string): boolean {
    const removed = this.store.removeFilterControl(controlId);
    if (removed) {
      this.events.emit('change', { config: this.store.getConfig() });
    }
    return removed;
  }

  duplicateWidget(widgetId: string): WidgetConfig | null {
    const source = this.store.getConfig().widgets.find((w) => w.id === widgetId);
    if (!source) return null;
    const copy = cloneConfig(source);
    const id = `${source.type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const pos = findFirstAvailablePosition(
      this.toLayoutItems(),
      copy.position.w,
      copy.position.h,
      this.store.getConfig().layout.columns
    );
    const created = this.addWidget({
      ...copy,
      id,
      title: `${source.title} (Copy)`,
      position: { ...copy.position, ...pos },
    });
    this.store.selectWidget(created.id);
    this.events.emit('widgetSelect', { widgetId: created.id });
    this.announce(`Duplicated ${source.title}.`);
    return created;
  }

  undo(): boolean {
    const changed = this.store.undo();
    if (changed) {
      this.events.emit('change', { config: this.store.getConfig() });
    }
    return changed;
  }

  redo(): boolean {
    const changed = this.store.redo();
    if (changed) {
      this.events.emit('change', { config: this.store.getConfig() });
    }
    return changed;
  }

  loadConfig(input: DeckConfig | string): void {
    const nextConfig =
      typeof input === 'string' ? parseDeckConfig(input) : this.validateAndClone(input);
    this.navigationStack = [];
    this.bookmarkFormOpen = false;
    this.layoutViewport = 'auto';
    this.printPreview = false;
    this.seedWidgetStatesFromConfig(nextConfig);
    if (nextConfig.relationships) {
      for (const rel of nextConfig.relationships) {
        this.dataEngine.registerRelationship(rel);
      }
    }
    this.store.replaceConfig(nextConfig, false);
    this.events.emit('navigationChange', {
      stack: [],
      activePageId: this.getActivePageId(),
    });
    const bmEvent = {
      bookmarks: this.getBookmarks(),
      activeBookmarkId: this.getActiveBookmarkId(),
    };
    this.events.emit('bookmarkChange', bmEvent);
    this.onBookmarkChange?.(bmEvent);
    const paramPayload = { values: this.getParameterValues() };
    this.events.emit('parameterChange', paramPayload);
    this.onParameterChange?.(paramPayload);
    this.events.emit('change', { config: this.store.getConfig() });
  }

  getBookmarks(): DeckBookmarkConfig[] {
    return cloneConfig(this.store.getConfig().bookmarks ?? []);
  }

  getActiveBookmarkId(): string | null {
    const cfg = this.store.getConfig();
    if (!cfg.activeBookmarkId || !cfg.bookmarks?.some((b) => b.id === cfg.activeBookmarkId)) {
      return null;
    }
    return cfg.activeBookmarkId;
  }

  private collectAllWidgetStates(): Record<string, Record<string, unknown>> {
    const result: Record<string, Record<string, unknown>> = {};
    for (const [id, st] of this.widgetStates.entries()) {
      const clean = sanitizeWidgetState(st);
      if (clean) result[id] = clean;
    }
    for (const [id, mounted] of this.mountedWidgets.entries()) {
      const liveState = mounted.instance?.getState?.();
      const clean = sanitizeWidgetState(liveState);
      if (clean) {
        this.widgetStates.set(id, clean);
        result[id] = clean;
      }
    }
    return result;
  }

  private seedWidgetStatesFromConfig(config: DeckConfig): void {
    this.widgetStates.clear();
    if (!config.activeBookmarkId || !config.bookmarks) return;
    const activeBm = config.bookmarks.find((b) => b.id === config.activeBookmarkId);
    if (!activeBm?.widgetStates) return;
    for (const [widgetId, rawState] of Object.entries(activeBm.widgetStates)) {
      const clean = sanitizeWidgetState(rawState);
      if (clean) {
        this.widgetStates.set(widgetId, clean);
      }
    }
  }

  saveBookmark(input: {
    id?: string;
    name: string;
    description?: string;
    scope?: DeckBookmarkScope;
  }): DeckBookmarkConfig {
    const trimmed = input.name.trim();
    if (!trimmed) {
      throw new Error('Bookmark name must be a non-empty string.');
    }
    const cfg = this.store.getConfig();
    const id =
      input.id?.trim() ||
      `view-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const existing = cfg.bookmarks?.find((b) => b.id === id);
    const snapshot = captureBookmarkSnapshot({
      id,
      name: trimmed,
      description: input.description ?? existing?.description,
      activePageId: this.getActivePageId(),
      filters: cfg.filters,
      widgetStates: this.collectAllWidgetStates(),
      ...(cfg.parameters && cfg.parameters.length > 0
        ? { parameterValues: this.getParameterValues() }
        : {}),
      scope: input.scope ?? existing?.scope,
      existingCreatedAt: existing?.createdAt,
    });
    const nextBookmarks = upsertBookmark(cfg.bookmarks, snapshot);
    this.bookmarkFormOpen = false;
    this.store.setBookmarks(nextBookmarks, snapshot.id);
    const bmEvent = {
      bookmarks: this.getBookmarks(),
      activeBookmarkId: snapshot.id,
    };
    this.events.emit('bookmarkChange', bmEvent);
    this.onBookmarkChange?.(bmEvent);
    this.events.emit('change', { config: this.store.getConfig() });
    this.announce(`Saved view ${snapshot.name}.`);
    return cloneConfig(snapshot);
  }

  applyBookmark(bookmarkId: string): DeckBookmarkConfig | null {
    const cfg = this.store.getConfig();
    const bookmark = cfg.bookmarks?.find((b) => b.id === bookmarkId);
    if (!bookmark) return null;

    this.navigationStack = [];
    const { nextActivePageId, nextFilters, nextWidgetStates, nextParameterValues } =
      computeBookmarkApplication(cfg, bookmark);

    if (nextWidgetStates !== null) {
      this.widgetStates.clear();
      for (const [wId, st] of Object.entries(nextWidgetStates)) {
        this.widgetStates.set(wId, cloneConfig(st));
      }
    }

    this.store.applyBookmarkState(
      nextActivePageId,
      nextFilters,
      bookmark.id,
      nextParameterValues
    );

    if (nextWidgetStates !== null) {
      for (const [wId, mounted] of this.mountedWidgets.entries()) {
        const targetState = nextWidgetStates[wId];
        if (targetState) {
          mounted.instance?.setState?.(cloneConfig(targetState));
        } else {
          mounted.instance?.resetState?.();
        }
      }
    }

    this.events.emit('filterChange', { filters: cloneConfig(nextFilters) });
    if (nextParameterValues) {
      const paramPayload = { values: this.getParameterValues() };
      this.events.emit('parameterChange', paramPayload);
      this.onParameterChange?.(paramPayload);
    }
    this.events.emit('navigationChange', {
      stack: [],
      activePageId: this.getActivePageId(),
    });
    const bmEvent = {
      bookmarks: this.getBookmarks(),
      activeBookmarkId: bookmark.id,
    };
    this.events.emit('bookmarkChange', bmEvent);
    this.onBookmarkChange?.(bmEvent);
    this.events.emit('change', { config: this.store.getConfig() });
    this.announce(`Switched to view ${bookmark.name}.`);
    return cloneConfig(bookmark);
  }

  updateBookmark(
    bookmarkId: string,
    patch: { name?: string; description?: string; captureCurrent?: boolean } = {}
  ): DeckBookmarkConfig | null {
    const cfg = this.store.getConfig();
    const existing = cfg.bookmarks?.find((b) => b.id === bookmarkId);
    if (!existing) return null;
    if (patch.captureCurrent !== false) {
      return this.saveBookmark({
        id: existing.id,
        name: patch.name?.trim() || existing.name,
        description: patch.description ?? existing.description,
        scope: existing.scope,
      });
    }
    const updated: DeckBookmarkConfig = {
      ...cloneConfig(existing),
      ...(patch.name !== undefined && patch.name.trim() ? { name: patch.name.trim() } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      updatedAt: new Date().toISOString(),
    };
    const nextBookmarks = upsertBookmark(cfg.bookmarks, updated);
    this.store.setBookmarks(nextBookmarks, cfg.activeBookmarkId);
    const bmEvent = {
      bookmarks: this.getBookmarks(),
      activeBookmarkId: this.getActiveBookmarkId(),
    };
    this.events.emit('bookmarkChange', bmEvent);
    this.onBookmarkChange?.(bmEvent);
    const paramPayload = { values: this.getParameterValues() };
    this.events.emit('parameterChange', paramPayload);
    this.onParameterChange?.(paramPayload);
    this.events.emit('change', { config: this.store.getConfig() });
    return cloneConfig(updated);
  }

  removeBookmark(bookmarkId: string): boolean {
    const cfg = this.store.getConfig();
    const { nextBookmarks, removed } = deleteBookmark(cfg.bookmarks, bookmarkId);
    if (!removed) return false;
    const nextActive = cfg.activeBookmarkId === bookmarkId ? undefined : cfg.activeBookmarkId;
    this.store.setBookmarks(nextBookmarks, nextActive);
    const bmEvent = {
      bookmarks: this.getBookmarks(),
      activeBookmarkId: nextActive ?? null,
    };
    this.events.emit('bookmarkChange', bmEvent);
    this.onBookmarkChange?.(bmEvent);
    this.events.emit('change', { config: this.store.getConfig() });
    return true;
  }

  exportConfig(): DeckConfig {
    return this.store.getConfig();
  }

  exportConfigJSON(pretty = true): string {
    return serializeDeckConfig(this.store.getConfig(), pretty);
  }

  getSaveStatus(): DeckSaveStatus {
    return this.saveCoordinator.getStatus();
  }

  getActions(): DeckActionConfig[] {
    return cloneConfig(this.store.getConfig().actions ?? []);
  }

  addAction(action: DeckActionConfig): DeckActionConfig {
    const cfg = this.store.getConfig();
    const nextActions = [
      ...(cfg.actions ?? []).filter((a) => a.id !== action.id),
      cloneConfig(action),
    ];
    const check = validateDeckConfig({ ...cfg, actions: nextActions });
    if (!check.valid) {
      throw new Error(`Invalid DeckActionConfig: ${check.errors.join(' ')}`);
    }
    this.store.addAction(action);
    this.events.emit('change', { config: this.store.getConfig() });
    return cloneConfig(action);
  }

  removeAction(actionId: string): boolean {
    const removed = this.store.removeAction(actionId);
    if (removed) {
      this.events.emit('change', { config: this.store.getConfig() });
    }
    return removed;
  }

  getNavigationStack(): DeckNavigationEntry[] {
    return cloneConfig(this.navigationStack);
  }

  canNavigateBack(): boolean {
    return this.navigationStack.length > 0;
  }

  navigateBack(overrideResetBehavior?: DeckActionResetBehavior): DeckNavigationEntry | null {
    const entry = this.navigationStack.pop();
    if (!entry) return null;

    const cfg = this.store.getConfig();
    const nextFilters = applyBackResetBehavior(cfg.filters, entry, overrideResetBehavior);
    const hasOriginPage =
      entry.fromPageId !== null && Boolean(cfg.pages?.some((p) => p.id === entry.fromPageId));
    const targetPageId = hasOriginPage ? entry.fromPageId! : '';

    this.store.setActivePage(targetPageId, nextFilters);
    const nextActiveId = this.getActivePageId();
    this.events.emit('filterChange', { filters: nextFilters });
    this.events.emit('navigationChange', {
      stack: this.getNavigationStack(),
      activePageId: nextActiveId,
    });
    this.events.emit('change', { config: this.store.getConfig() });

    const fromPageTitle =
      cfg.pages?.find((p) => p.id === nextActiveId)?.title ?? 'origin page';
    this.announce(`Returned to ${fromPageTitle}.`);

    if (this.navigationStack.length > 0) {
      this.drillBarEl?.querySelector<HTMLElement>('[data-pd-drill-back="true"]')?.focus();
    } else if (entry.sourceWidgetId && this.mountedWidgets.has(entry.sourceWidgetId)) {
      this.mountedWidgets.get(entry.sourceWidgetId)?.cardEl.focus();
    } else if (nextActiveId) {
      this.pageTabsEl?.querySelector<HTMLElement>(`[data-pd-page-id="${nextActiveId}"]`)?.focus();
    }

    return cloneConfig(entry);
  }

  resetNavigationPath(): void {
    if (this.navigationStack.length === 0) return;
    const rootEntry = this.navigationStack[0]!;
    this.navigationStack = [];
    const cfg = this.store.getConfig();
    const nextFilters = cloneConfig(rootEntry.originFilters);
    const hasRootPage =
      rootEntry.fromPageId !== null && Boolean(cfg.pages?.some((p) => p.id === rootEntry.fromPageId));
    this.store.setActivePage(hasRootPage ? rootEntry.fromPageId! : '', nextFilters);
    const nextActiveId = this.getActivePageId();
    this.events.emit('filterChange', { filters: nextFilters });
    this.events.emit('navigationChange', {
      stack: [],
      activePageId: nextActiveId,
    });
    this.events.emit('change', { config: this.store.getConfig() });
    this.announce('Reset drill path and restored original context.');
  }

  triggerAction(actionId: string, payload: Omit<DeckDrillThroughEvent, 'widgetId'>): boolean {
    const cfg = this.store.getConfig();
    const action = (cfg.actions ?? []).find((a) => a.id === actionId);
    if (!action) return false;
    return this.executeSingleAction(action, action.sourceWidgetId, payload);
  }

  private executeWidgetActions(
    widgetId: string,
    trigger: DeckActionTrigger,
    payload: Omit<DeckDrillThroughEvent, 'widgetId'>
  ): boolean {
    const cfg = this.store.getConfig();
    const matched = resolveMatchingActions(cfg.actions, widgetId, trigger);
    if (matched.length === 0) return false;
    let executedAny = false;
    for (const action of matched) {
      if (this.executeSingleAction(action, widgetId, payload)) {
        executedAny = true;
      }
    }
    return executedAny;
  }

  private executeSingleAction(
    action: DeckActionConfig,
    widgetId: string,
    payload: Omit<DeckDrillThroughEvent, 'widgetId'>
  ): boolean {
    const cfg = this.store.getConfig();
    const sourceWidget = cfg.widgets.find((w) => w.id === widgetId);
    const fromPageId = this.getActivePageId();

    if (action.kind === 'resetFilters') {
      const targetDs = action.targetDatasetId;
      const nextFilters =
        action.filterScope === 'dataset' && targetDs
          ? cfg.filters.filter(
              (f) => f.datasetId !== targetDs && f.targetDatasetId !== targetDs
            )
          : [];
      this.setFilters(nextFilters);
      const execEvent: DeckActionExecutedEvent = {
        action: cloneConfig(action),
        sourceWidgetId: widgetId,
        fromPageId,
        toPageId: fromPageId,
        appliedFilters: [],
        navigationDepth: this.navigationStack.length,
      };
      this.events.emit('actionExecuted', execEvent);
      this.onActionExecuted?.(execEvent);
      return true;
    }

    const { rules, summary } = buildActionFilters(action, sourceWidget, payload);

    if (action.kind === 'filter') {
      const nextFilters = mergeActionFilters(cfg.filters, rules);
      this.setFilters(nextFilters);
      const execEvent: DeckActionExecutedEvent = {
        action: cloneConfig(action),
        sourceWidgetId: widgetId,
        fromPageId,
        toPageId: fromPageId,
        appliedFilters: cloneConfig(rules),
        navigationDepth: this.navigationStack.length,
      };
      this.events.emit('actionExecuted', execEvent);
      this.onActionExecuted?.(execEvent);
      return true;
    }

    if (action.kind === 'navigatePage' && action.targetPageId) {
      const targetPage = cfg.pages?.find((p) => p.id === action.targetPageId);
      if (!targetPage) return false;

      const originFilters = cloneConfig(cfg.filters);
      const nextFilters = mergeActionFilters(cfg.filters, rules);
      const entry: DeckNavigationEntry = {
        actionId: action.id,
        actionLabel: action.label ?? targetPage.title,
        sourceWidgetId: widgetId,
        fromPageId,
        toPageId: targetPage.id,
        originFilters,
        appliedFilterIds: rules
          .map((r) => r.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
        parameterSummary: summary,
        resetBehavior: action.resetBehavior ?? 'restoreOrigin',
      };
      this.navigationStack.push(entry);
      this.store.setActivePage(targetPage.id, nextFilters);
      this.events.emit('filterChange', { filters: nextFilters });
      this.events.emit('navigationChange', {
        stack: this.getNavigationStack(),
        activePageId: targetPage.id,
      });
      this.events.emit('change', { config: this.store.getConfig() });
      this.announce(
        summary ? `Opened ${targetPage.title} filtered by ${summary}.` : `Opened ${targetPage.title}.`
      );
      const execEvent: DeckActionExecutedEvent = {
        action: cloneConfig(action),
        sourceWidgetId: widgetId,
        fromPageId,
        toPageId: targetPage.id,
        appliedFilters: cloneConfig(rules),
        navigationDepth: this.navigationStack.length,
      };
      this.events.emit('actionExecuted', execEvent);
      this.onActionExecuted?.(execEvent);
      return true;
    }

    return false;
  }

  getActivePageId(): string | null {
    const cfg = this.store.getConfig();
    if (!cfg.pages || cfg.pages.length === 0) return null;
    return cfg.activePageId && cfg.pages.some((p) => p.id === cfg.activePageId)
      ? cfg.activePageId
      : cfg.pages[0]!.id;
  }

  setActivePage(pageId: string): void {
    const cfg = this.store.getConfig();
    if (!cfg.pages || !cfg.pages.some((p) => p.id === pageId)) return;
    if (cfg.activePageId === pageId) return;
    this.store.setActivePage(pageId);
    this.events.emit('navigationChange', {
      stack: this.getNavigationStack(),
      activePageId: pageId,
    });
    this.events.emit('change', { config: this.store.getConfig() });
  }

  addPage(title: string): DeckPageConfig {
    const cfg = this.store.getConfig();
    const existingPages = cfg.pages ? [...cfg.pages] : [{ id: 'page-1', title: 'Page 1' }];
    const page: DeckPageConfig = {
      id: `page-${Date.now().toString(36)}-${existingPages.length + 1}`,
      title: title.trim() || `Page ${existingPages.length + 1}`,
    };
    const nextWidgets = cfg.pages
      ? cfg.widgets
      : cfg.widgets.map((w) => ({ ...w, pageId: w.pageId ?? existingPages[0]!.id }));
    this.store.replaceConfig(
      {
        ...cfg,
        pages: [...existingPages, page],
        activePageId: page.id,
        widgets: nextWidgets,
      },
      true
    );
    this.events.emit('change', { config: this.store.getConfig() });
    return page;
  }

  removePage(pageId: string): boolean {
    const cfg = this.store.getConfig();
    if (!cfg.pages || cfg.pages.length <= 1) return false;
    const nextPages = cfg.pages.filter((p) => p.id !== pageId);
    if (nextPages.length === cfg.pages.length) return false;
    const nextActive = cfg.activePageId === pageId ? nextPages[0]!.id : cfg.activePageId;
    const nextWidgets = cfg.widgets.filter((w) => w.pageId !== pageId);
    const nextActions = cfg.actions
      ? cfg.actions.filter((a) => a.targetPageId !== pageId)
      : undefined;
    const nextBookmarks = cfg.bookmarks
      ? cfg.bookmarks.map((bm) =>
          bm.activePageId === pageId ? { ...bm, activePageId: null } : bm
        )
      : undefined;
    this.navigationStack = this.navigationStack.filter(
      (entry) => entry.toPageId !== pageId && entry.fromPageId !== pageId
    );
    this.store.replaceConfig(
      {
        ...cfg,
        pages: nextPages,
        activePageId: nextActive,
        widgets: nextWidgets,
        ...(nextActions !== undefined ? { actions: nextActions } : {}),
        ...(nextBookmarks !== undefined ? { bookmarks: nextBookmarks } : {}),
      },
      true
    );
    this.events.emit('navigationChange', {
      stack: this.getNavigationStack(),
      activePageId: nextActive ?? null,
    });
    this.events.emit('change', { config: this.store.getConfig() });
    return true;
  }

  async save(): Promise<DeckConfig> {
    return this.saveCoordinator.save();
  }

  private resolveInitialConfig(options: DeckOptions): DeckConfig {
    if (!options.config) {
      return createDefaultConfig({
        theme: options.theme ?? 'light',
        ...(options.themeTokens ? { themeTokens: options.themeTokens } : {}),
        ...(options.density ? { density: options.density } : {}),
      });
    }
    if (typeof options.config === 'string') {
      const parsed = parseDeckConfig(options.config);
      if (options.theme) parsed.theme = options.theme;
      if (options.themeTokens) parsed.themeTokens = cloneConfig(options.themeTokens);
      if (options.density) parsed.density = options.density;
      return parsed;
    }
    const cfg = this.validateAndClone(options.config);
    if (options.theme) {
      cfg.theme = options.theme;
    }
    if (options.themeTokens) {
      cfg.themeTokens = cloneConfig(options.themeTokens);
    }
    if (options.density) {
      cfg.density = options.density;
    }
    return cfg;
  }

  private applyTheme(config: DeckConfig): void {
    if (!this.rootEl) return;
    const resolved = resolveThemeAppearance(config.theme, config.themeTokens, config.density);
    this.rootEl.dataset.theme = resolved.base;
    this.rootEl.dataset.themeName = resolved.themeName;
    this.rootEl.dataset.density = resolved.density;
    if (this.dir) {
      this.rootEl.setAttribute('dir', this.dir);
    } else {
      this.rootEl.removeAttribute('dir');
    }
    this.appliedThemeProps = applyThemeTokensToElement(
      this.rootEl,
      resolved.tokens,
      this.appliedThemeProps
    );
    const sig = JSON.stringify(resolved);
    if (this.lastThemeSignature && this.lastThemeSignature !== sig) {
      for (const mounted of this.mountedWidgets.values()) {
        mounted.instance?.resize?.();
      }
    }
    this.lastThemeSignature = sig;
  }

  private validateAndClone(config: DeckConfig): DeckConfig {
    const result = validateDeckConfig(config);
    if (!result.valid) {
      throw new Error(`Invalid DeckConfig: ${result.errors.join(' ')}`);
    }
    return cloneConfig(config);
  }

  private render(): void {
    if (!this.rootEl || !this.gridEl) return;

    const { config, mode, selectedWidgetId } = this.store.getState();
    this.rootEl.dataset.mode = mode;
    this.applyTheme(config);

    const autoColumns = computeResponsiveColumns(this.gridEl.clientWidth, config.layout.columns);
    const effectiveColumns =
      this.layoutViewport === 'narrow'
        ? 1
        : this.layoutViewport === 'desktop'
          ? config.layout.columns
          : autoColumns;
    this.activeColumns = effectiveColumns;

    if (
      this.layoutViewport === 'narrow' ||
      (this.layoutViewport === 'auto' && effectiveColumns === 1)
    ) {
      this.rootEl.dataset.pdViewport = 'narrow';
    } else if (this.layoutViewport === 'desktop') {
      this.rootEl.dataset.pdViewport = 'desktop';
    } else {
      delete this.rootEl.dataset.pdViewport;
    }

    if (this.printPreview) {
      this.rootEl.dataset.pdPrintPreview = 'true';
    } else {
      delete this.rootEl.dataset.pdPrintPreview;
    }

    this.gridEl.style.setProperty('--pd-columns', String(effectiveColumns));
    this.gridEl.style.setProperty('--pd-row-height', `${config.layout.rowHeight}px`);
    this.gridEl.style.setProperty('--pd-gap', `${config.layout.gap}px`);

    const resolvedParams = resolveParameterValues(config.parameters, config.parameterValues);
    const activePageId = this.getActivePageId();
    const defaultPageId = config.pages?.[0]?.id ?? null;
    const pageSections = (config.sections ?? []).filter(
      (s) => !activePageId || (s.pageId ?? defaultPageId) === activePageId
    );
    const hasPageSections = pageSections.length > 0;

    this.layoutController?.setMetrics({ ...config.layout, columns: effectiveColumns });
    this.layoutController?.setEnabled(
      mode === 'edit' && effectiveColumns > 1 && !this.printPreview && !hasPageSections
    );

    if (this.toolbarEl) {
      this.renderToolbar(config, mode);
    }

    if (this.bookmarkBarEl) {
      this.renderBookmarkBar(config, mode);
    }

    if (this.pageTabsEl) {
      this.renderPageTabs(config, mode);
    }

    const pageWidgets = activePageId
      ? config.widgets.filter((w) => (w.pageId ?? defaultPageId) === activePageId)
      : config.widgets;
    const resolvedWidgets = pageWidgets
      .map((w) => resolveWidgetWithParameters(w, config.parameters, resolvedParams))
      .filter((entry) => mode === 'edit' || entry.visible);

    const visibleGroups = groupWidgetsBySection(
      resolvedWidgets.map((r) => r.widget),
      config.sections,
      activePageId,
      defaultPageId
    ).filter(
      (group) =>
        !group.section ||
        mode === 'edit' ||
        evaluateVisibilityRule(group.section.visibleWhen, resolvedParams)
    );

    const previewSheets =
      this.printPreview || config.pagination
        ? computePaginatedPages({
            title: config.title,
            sections: visibleGroups,
            pagination: config.pagination,
          })
        : [];

    if (this.compositionBarEl) {
      renderCompositionBar(this.compositionBarEl, config, {
        mode,
        viewport: this.layoutViewport,
        printPreview: this.printPreview,
        pageCount: previewSheets.length || 1,
        onViewportChange: (vp) => this.setLayoutViewport(vp),
        onTogglePrintPreview: () => this.setPrintPreview(!this.printPreview),
        onPrint: () => {
          if (typeof window !== 'undefined' && typeof window.print === 'function') {
            window.print();
          }
        },
        onAddSection: () => {
          const count = (this.store.getConfig().sections ?? []).length + 1;
          this.addSection({
            id: `sec-${Date.now().toString(36)}-${count}`,
            title: `Section ${count}`,
            ...(activePageId ? { pageId: activePageId } : {}),
            collapsible: true,
          });
        },
      });
    }

    if (this.drillBarEl) {
      this.renderDrillBar(config);
    }

    if (this.paramBarEl) {
      renderParameterBar(this.paramBarEl, config.parameters ?? [], resolvedParams, {
        mode,
        onParameterChange: (paramId, value) => this.setParameterValue(paramId, value),
        onResetParameters: () => this.resetParameters(),
        onAddParameter: (param) => this.addParameter(param),
        onRemoveParameter: (paramId) => this.removeParameter(paramId),
      });
    }

    if (this.filterBarEl) {
      renderFilterBar(
        this.filterBarEl,
        config.filterControls ?? [],
        config.filters,
        {
          mode,
          datasets: this.listAllDatasets(),
          getDistinctValues: (datasetId, field) => {
            if (!this.isAsyncDataset(datasetId)) {
              return this.dataEngine.getDistinctValues(datasetId, field);
            }
            const cacheKey = `${datasetId}::${field}`;
            const cached = this.asyncDistinctCache.get(cacheKey);
            if (cached) return cached;
            const meta = this.asyncSourcesMeta.get(datasetId);
            if (meta?.getDistinctValues && !this.asyncDistinctInFlight.has(cacheKey)) {
              this.asyncDistinctInFlight.add(cacheKey);
              void Promise.resolve(meta.getDistinctValues(field, config.filters))
                .then((values) => {
                  this.asyncDistinctInFlight.delete(cacheKey);
                  if (!this.rootEl || !this.asyncSourcesMeta.has(datasetId)) return;
                  this.asyncDistinctCache.set(cacheKey, values);
                  this.render();
                })
                .catch(() => {
                  this.asyncDistinctInFlight.delete(cacheKey);
                });
            }
            return [];
          },
          onFilterChange: (controlId, rule) => {
            const next = this.store.getConfig().filters.filter((f) => f.id !== controlId);
            if (rule) {
              next.push({
                ...rule,
                provenance: rule.provenance ?? { source: 'filter-bar' },
              });
            }
            this.setFilters(next);
          },
          onRemoveActiveFilter: (rule) => {
            const next = this.store
              .getConfig()
              .filters.filter((f) => f !== rule && (!rule.id || f.id !== rule.id));
            this.setFilters(next);
          },
          onClearAllFilters: () => this.clearFilters(),
          onAddFilterControl: (control) => this.addFilterControl(control),
          onRemoveFilterControl: (controlId) => this.removeFilterControl(controlId),
        }
      );
    }

    this.renderWidgets(
      resolvedWidgets,
      mode,
      selectedWidgetId,
      effectiveColumns,
      visibleGroups,
      previewSheets
    );

    if (this.inspectorEl) {
      const selectedWidget =
        mode === 'edit' && selectedWidgetId
          ? config.widgets.find((w) => w.id === selectedWidgetId) ?? null
          : null;
      renderInspector(this.inspectorEl, selectedWidget, {
        datasets: this.listAllDatasets(),
        relationships: this.getRelationships(),
        pages: config.pages ?? [],
        sections: pageSections,
        parameters: config.parameters ?? [],
        actions: config.actions ?? [],
        onAddAction: (action) => this.addAction(action),
        onRemoveAction: (actionId) => this.removeAction(actionId),
        onAddRelationship: (rel) => this.addConfigRelationship(rel),
        previewQuery: (spec) => {
          try {
            return { ok: true as const, result: this.dataEngine.query(spec) };
          } catch (err) {
            return {
              ok: false as const,
              error: err instanceof Error ? err.message : String(err),
            };
          }
        },
        onUpdate: (widgetId, patch) => this.updateWidget(widgetId, patch),
        onDuplicate: (widgetId) => {
          this.duplicateWidget(widgetId);
        },
        onRemove: (widgetId) => this.removeWidgetWithFocusRestore(widgetId),
        onClose: () => {
          const prevId = this.store.getState().selectedWidgetId;
          this.store.selectWidget(null);
          this.events.emit('widgetSelect', { widgetId: null });
          if (prevId) {
            this.mountedWidgets.get(prevId)?.cardEl.focus();
          }
        },
      });
    }
  }

  private renderPageTabs(config: DeckConfig, mode: DeckMode): void {
    if (!this.pageTabsEl) return;
    const pages = config.pages ?? [];
    if (pages.length === 0) {
      this.pageTabsEl.style.display = 'none';
      this.pageTabsEl.innerHTML = '';
      return;
    }

    const activeId = this.getActivePageId();
    this.pageTabsEl.style.display = 'flex';
    this.pageTabsEl.innerHTML = '';

    for (const page of pages) {
      const isActive = page.id === activeId;
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = isActive ? 'pd-page-tab pd-page-tab-active' : 'pd-page-tab';
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', String(isActive));
      tab.dataset.pdPageId = page.id;
      tab.textContent = page.title;
      tab.addEventListener('click', () => this.setActivePage(page.id));
      this.pageTabsEl.appendChild(tab);
    }

    if (mode === 'edit') {
      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'pd-page-tab pd-page-tab-add';
      addBtn.textContent = '+ Page';
      addBtn.addEventListener('click', () => this.addPage(`Page ${pages.length + 1}`));
      this.pageTabsEl.appendChild(addBtn);
    }
  }

  private renderBookmarkBar(config: DeckConfig, mode: DeckMode): void {
    if (!this.bookmarkBarEl) return;
    const bookmarks = config.bookmarks ?? [];
    if (bookmarks.length === 0 && mode !== 'edit') {
      this.bookmarkBarEl.style.display = 'none';
      this.bookmarkBarEl.innerHTML = '';
      return;
    }

    this.bookmarkBarEl.style.display = 'flex';
    this.bookmarkBarEl.innerHTML = '';

    const label = document.createElement('span');
    label.className = 'pd-bookmark-label';
    label.textContent = 'Views';
    this.bookmarkBarEl.appendChild(label);

    const list = document.createElement('div');
    list.className = 'pd-bookmark-list';
    for (const bm of bookmarks) {
      const itemWrap = document.createElement('div');
      itemWrap.className = 'pd-bookmark-item';

      const isActive = config.activeBookmarkId === bm.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = isActive ? 'pd-btn pd-bookmark-pill pd-bookmark-pill-active' : 'pd-btn pd-bookmark-pill';
      btn.setAttribute('data-pd-bookmark-id', bm.id);
      btn.setAttribute('aria-pressed', String(isActive));
      if (bm.description) btn.title = bm.description;
      btn.textContent = bm.name;
      btn.addEventListener('click', () => {
        this.applyBookmark(bm.id);
      });
      itemWrap.appendChild(btn);

      if (mode === 'edit') {
        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'pd-btn-mini';
        rmBtn.setAttribute('data-pd-bookmark-remove', bm.id);
        rmBtn.setAttribute('aria-label', `Remove view ${bm.name}`);
        rmBtn.textContent = '×';
        rmBtn.addEventListener('click', () => {
          this.removeBookmark(bm.id);
        });
        itemWrap.appendChild(rmBtn);
      }

      list.appendChild(itemWrap);
    }
    this.bookmarkBarEl.appendChild(list);

    if (this.bookmarkFormOpen) {
      const form = document.createElement('div');
      form.className = 'pd-bookmark-form';

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'pd-input pd-bookmark-input';
      nameInput.placeholder = 'View name (e.g. Q3 Exceptions)';
      nameInput.setAttribute('data-pd-bookmark-name-input', 'true');
      nameInput.setAttribute('aria-label', 'New bookmark view name');

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = 'pd-btn pd-btn-primary pd-bookmark-save-btn';
      confirmBtn.setAttribute('data-pd-bookmark-save-confirm', 'true');
      confirmBtn.textContent = 'Save View';
      const commitSave = () => {
        const name = nameInput.value.trim();
        if (!name) return;
        this.saveBookmark({ name });
      };
      confirmBtn.addEventListener('click', commitSave);
      nameInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          commitSave();
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          this.bookmarkFormOpen = false;
          this.renderBookmarkBar(this.store.getConfig(), this.store.getMode());
        }
      });

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'pd-btn-mini';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.addEventListener('click', () => {
        this.bookmarkFormOpen = false;
        this.renderBookmarkBar(this.store.getConfig(), this.store.getMode());
      });

      form.append(nameInput, confirmBtn, cancelBtn);
      this.bookmarkBarEl.appendChild(form);
    } else {
      const saveToggle = document.createElement('button');
      saveToggle.type = 'button';
      saveToggle.className = 'pd-btn-mini pd-bookmark-save-toggle';
      saveToggle.setAttribute('data-pd-bookmark-save-toggle', 'true');
      saveToggle.textContent = '+ Save View';
      saveToggle.addEventListener('click', () => {
        this.bookmarkFormOpen = true;
        this.renderBookmarkBar(this.store.getConfig(), this.store.getMode());
        this.bookmarkBarEl
          ?.querySelector<HTMLInputElement>('[data-pd-bookmark-name-input="true"]')
          ?.focus();
      });
      this.bookmarkBarEl.appendChild(saveToggle);
    }
  }

  private renderDrillBar(config: DeckConfig): void {
    if (!this.drillBarEl) return;
    if (this.navigationStack.length === 0) {
      this.drillBarEl.style.display = 'none';
      this.drillBarEl.innerHTML = '';
      return;
    }

    const topEntry = this.navigationStack[this.navigationStack.length - 1]!;
    const fromTitle =
      config.pages?.find((p) => p.id === topEntry.fromPageId)?.title ?? 'Origin';
    const currentId = this.getActivePageId();
    const currentTitle =
      config.pages?.find((p) => p.id === currentId)?.title ?? topEntry.actionLabel;

    this.drillBarEl.style.display = 'flex';
    this.drillBarEl.innerHTML = '';

    const backBtn = document.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'pd-btn pd-drill-back-btn';
    backBtn.setAttribute('data-pd-drill-back', 'true');
    backBtn.textContent = `← Back to ${fromTitle}`;
    backBtn.addEventListener('click', () => {
      this.navigateBack();
    });
    this.drillBarEl.appendChild(backBtn);

    const crumb = document.createElement('span');
    crumb.className = 'pd-drill-crumb';
    crumb.textContent = `${fromTitle} / ${currentTitle}`;
    this.drillBarEl.appendChild(crumb);

    if (topEntry.parameterSummary) {
      const ctxPill = document.createElement('span');
      ctxPill.className = 'pd-drill-context';
      ctxPill.setAttribute('data-pd-drill-context', 'true');
      ctxPill.textContent = topEntry.parameterSummary;
      this.drillBarEl.appendChild(ctxPill);
    }

    const resetLabel =
      topEntry.resetBehavior === 'restoreOrigin'
        ? 'Restores original context on back'
        : topEntry.resetBehavior === 'clearActionFilters'
          ? 'Clears drill filter on back'
          : 'Keeps filters on back';
    const meta = document.createElement('span');
    meta.className = 'pd-drill-meta';
    meta.textContent = resetLabel;
    this.drillBarEl.appendChild(meta);

    if (this.navigationStack.length > 1) {
      const resetPathBtn = document.createElement('button');
      resetPathBtn.type = 'button';
      resetPathBtn.className = 'pd-btn-mini';
      resetPathBtn.setAttribute('data-pd-drill-reset', 'true');
      resetPathBtn.textContent = 'Reset Path';
      resetPathBtn.addEventListener('click', () => {
        this.resetNavigationPath();
      });
      this.drillBarEl.appendChild(resetPathBtn);
    }
  }

  private renderToolbar(config: DeckConfig, mode: DeckMode): void {
    if (!this.toolbarEl) return;
    const activeEl =
      typeof document !== 'undefined' && this.toolbarEl.contains(document.activeElement)
        ? (document.activeElement as HTMLElement)
        : null;
    const activeFocusKey = activeEl?.dataset.pdFocusKey ?? null;
    this.toolbarEl.innerHTML = '';

    const titleEl = document.createElement('div');
    titleEl.className = 'pd-toolbar-title';
    titleEl.textContent = config.title;

    const actionsEl = document.createElement('div');
    actionsEl.className = 'pd-toolbar-actions';

    if (config.filters.length > 0) {
      for (const rule of config.filters) {
        const pill = document.createElement('span');
        pill.className = 'pd-filter-pill';
        const formattedValue = Array.isArray(rule.value)
          ? rule.operator === 'between'
            ? `${String(rule.value[0])} to ${String(rule.value[1])}`
            : rule.value.map(String).join(', ')
          : `${rule.operator === 'gte' ? '>= ' : rule.operator === 'lte' ? '<= ' : ''}${String(rule.value)}`;
        pill.textContent = `${rule.field}: ${formattedValue}`;
        actionsEl.appendChild(pill);
      }
      const clearBtn = this.createButton('Clear Filters', () => this.setFilters([]));
      clearBtn.dataset.pdFocusKey = 'clear-filters';
      actionsEl.appendChild(clearBtn);
    }

    if (mode === 'edit') {
      const addSelect = document.createElement('select');
      addSelect.className = 'pd-select pd-add-widget-select';
      addSelect.dataset.pdFocusKey = 'add-widget';
      addSelect.setAttribute('aria-label', 'Add widget');

      const placeholderOpt = document.createElement('option');
      placeholderOpt.value = '';
      placeholderOpt.textContent = this.messages.addWidget ?? '+ Add Widget';
      addSelect.appendChild(placeholderOpt);

      for (const def of this.registry.list()) {
        if (
          this.capabilities.allowedWidgetTypes &&
          !this.capabilities.allowedWidgetTypes.includes(def.type)
        ) {
          continue;
        }
        const opt = document.createElement('option');
        opt.value = def.type;
        opt.textContent = def.label;
        addSelect.appendChild(opt);
      }

      addSelect.addEventListener('change', () => {
        const type = addSelect.value;
        if (!type) return;
        addSelect.value = '';
        this.createDefaultWidgetOfType(type);
      });

      const undoBtn = this.createButton(
        this.messages.undo ?? 'Undo',
        () => this.undo(),
        !this.store.canUndo
      );
      undoBtn.dataset.pdFocusKey = 'undo';
      const redoBtn = this.createButton(
        this.messages.redo ?? 'Redo',
        () => this.redo(),
        !this.store.canRedo
      );
      redoBtn.dataset.pdFocusKey = 'redo';
      actionsEl.append(addSelect, undoBtn, redoBtn);
    }

    const saveStatus = this.saveCoordinator.getStatus();
    if (saveStatus.status !== 'clean') {
      const statusBadge = document.createElement('span');
      statusBadge.setAttribute('data-pd-save-status', saveStatus.status);
      statusBadge.style.fontSize = '11px';
      statusBadge.style.fontWeight = '600';
      statusBadge.style.padding = '2px 8px';
      statusBadge.style.borderRadius = '999px';
      statusBadge.style.color =
        saveStatus.status === 'error' || saveStatus.status === 'conflict'
          ? 'var(--pd-text)'
          : 'var(--pd-text-muted)';
      statusBadge.textContent = saveStatusText(saveStatus);
      actionsEl.appendChild(statusBadge);
    }

    if (this.capabilities.allowEdit !== false) {
      const modeBtn = this.createButton(
        mode === 'edit'
          ? (this.messages.doneEditing ?? 'Done Editing')
          : (this.messages.editDashboard ?? 'Edit Dashboard'),
        () => this.setMode(mode === 'edit' ? 'view' : 'edit'),
        false,
        mode === 'edit' ? 'primary' : 'default'
      );
      modeBtn.dataset.pdFocusKey = 'mode';
      actionsEl.appendChild(modeBtn);
    }

    if (this.onSave) {
      const saveBtn = this.createButton(this.messages.save ?? 'Save', () => {
        void this.save().catch(() => {
          // The save coordinator has already reported the failure.
        });
      });
      saveBtn.dataset.pdFocusKey = 'save';
      actionsEl.appendChild(saveBtn);
    }

    this.toolbarEl.append(titleEl, actionsEl);

    if (activeFocusKey) {
      const nextTarget = this.toolbarEl.querySelector<HTMLElement>(
        `[data-pd-focus-key="${activeFocusKey}"]`
      );
      if (nextTarget && !(nextTarget as HTMLButtonElement).disabled) {
        nextTarget.focus();
      } else {
        this.toolbarEl.querySelector<HTMLElement>('[data-pd-focus-key="mode"]')?.focus();
      }
    }
  }

  private ensureMountedWidgetCard(
    entry: {
      widget: WidgetConfig;
      visible: boolean;
      tone: WidgetConditionalTone;
    },
    mode: DeckMode,
    selectedWidgetId: string | null,
    options?: {
      isNarrowEdit?: boolean;
      hiddenOnNarrow?: boolean;
      canMoveUp?: boolean;
      canMoveDown?: boolean;
    }
  ): MountedWidget {
    const { widget, visible, tone } = entry;
    let mounted = this.mountedWidgets.get(widget.id);

    if (mounted && mounted.type !== widget.type) {
      mounted.instance?.destroy?.();
      mounted.cardEl.remove();
      this.mountedWidgets.delete(widget.id);
      mounted = undefined;
    }

    if (!mounted) {
      mounted = this.mountWidgetCard(widget, mode);
      this.mountedWidgets.set(widget.id, mounted);
    } else {
      this.updateWidgetCardChrome(mounted.cardEl, widget, mode, selectedWidgetId);
      mounted.instance?.update?.(widget, mode);
    }

    if (tone !== 'default') {
      mounted.cardEl.dataset.pdTone = tone;
    } else {
      delete mounted.cardEl.dataset.pdTone;
    }

    const hiddenOnNarrow = Boolean(options?.hiddenOnNarrow);
    const isHiddenInEdit = mode === 'edit' && (!visible || hiddenOnNarrow);
    mounted.cardEl.classList.toggle('pd-widget-conditional-hidden', isHiddenInEdit);
    let badge = mounted.cardEl.querySelector<HTMLElement>('[data-pd-conditional-hidden="true"]');
    if (isHiddenInEdit) {
      const badgeLabel = hiddenOnNarrow ? 'Hidden on narrow screens' : 'Hidden in view mode';
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'pd-conditional-badge';
        badge.setAttribute('data-pd-conditional-hidden', 'true');
        const actionsWrap = mounted.cardEl.querySelector('.pd-widget-actions');
        const headerEl = mounted.cardEl.querySelector('.pd-widget-header');
        if (headerEl && actionsWrap) {
          headerEl.insertBefore(badge, actionsWrap);
        } else if (headerEl) {
          headerEl.appendChild(badge);
        }
      }
      badge.textContent = badgeLabel;
    } else {
      badge?.remove();
    }

    const actionsWrap = mounted.cardEl.querySelector<HTMLElement>('.pd-widget-actions');
    if (actionsWrap) {
      actionsWrap.querySelector('.pd-narrow-controls')?.remove();
      if (options?.isNarrowEdit) {
        const narrowWrap = document.createElement('span');
        narrowWrap.className = 'pd-narrow-controls';

        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'pd-btn-mini';
        upBtn.textContent = '↑';
        upBtn.disabled = options.canMoveUp === false;
        upBtn.setAttribute('data-pd-narrow-up', widget.id);
        upBtn.setAttribute('aria-label', `Move ${widget.title} up on narrow screens`);
        upBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
        upBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.moveWidgetInNarrowLayout(widget.id, -1);
        });

        const downBtn = document.createElement('button');
        downBtn.type = 'button';
        downBtn.className = 'pd-btn-mini';
        downBtn.textContent = '↓';
        downBtn.disabled = options.canMoveDown === false;
        downBtn.setAttribute('data-pd-narrow-down', widget.id);
        downBtn.setAttribute('aria-label', `Move ${widget.title} down on narrow screens`);
        downBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
        downBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.moveWidgetInNarrowLayout(widget.id, 1);
        });

        const hideBtn = document.createElement('button');
        hideBtn.type = 'button';
        hideBtn.className = 'pd-btn-mini';
        hideBtn.textContent = hiddenOnNarrow ? 'Show' : 'Hide';
        hideBtn.setAttribute('data-pd-narrow-hide', widget.id);
        hideBtn.setAttribute(
          'aria-label',
          `${hiddenOnNarrow ? 'Show' : 'Hide'} ${widget.title} on narrow screens`
        );
        hideBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
        hideBtn.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.toggleWidgetNarrowHidden(widget.id);
        });

        narrowWrap.append(upBtn, downBtn, hideBtn);
        actionsWrap.insertBefore(narrowWrap, actionsWrap.firstChild);
      }
    }

    mounted.cardEl.classList.toggle('pd-widget-selected', widget.id === selectedWidgetId);
    return mounted;
  }

  private createSectionHeaderEl(section: DeckSectionConfig): HTMLElement {
    const header = document.createElement('div');
    header.className = 'pd-section-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'pd-section-title-wrap';

    if (section.collapsible) {
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'pd-section-toggle';
      toggleBtn.setAttribute('data-pd-section-toggle', section.id);
      toggleBtn.setAttribute('aria-expanded', String(!section.collapsed));
      toggleBtn.textContent = section.collapsed ? '▸' : '▾';
      toggleBtn.setAttribute(
        'aria-label',
        `${section.collapsed ? 'Expand' : 'Collapse'} ${section.title}`
      );
      toggleBtn.addEventListener('click', () => this.toggleSectionCollapsed(section.id));
      titleWrap.appendChild(toggleBtn);
    }

    const heading = document.createElement('h2');
    heading.className = 'pd-section-title';
    heading.textContent = section.title;
    titleWrap.appendChild(heading);

    if (section.description) {
      const desc = document.createElement('span');
      desc.className = 'pd-section-desc';
      desc.textContent = section.description;
      titleWrap.appendChild(desc);
    }

    header.appendChild(titleWrap);

    if (section.pageBreakBefore) {
      const pill = document.createElement('span');
      pill.className = 'pd-section-break-pill';
      pill.textContent = 'Page break before';
      header.appendChild(pill);
    }

    return header;
  }

  private renderWidgets(
    resolvedWidgets: Array<{
      widget: WidgetConfig;
      visible: boolean;
      tone: WidgetConditionalTone;
    }>,
    mode: DeckMode,
    selectedWidgetId: string | null,
    effectiveColumns: number,
    visibleGroups: Array<{ section: DeckSectionConfig | null; widgets: WidgetConfig[] }>,
    previewSheets: PaginatedSheet[]
  ): void {
    if (!this.gridEl) return;

    const focusedEl =
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement &&
      this.gridEl.contains(document.activeElement)
        ? document.activeElement
        : null;

    const commitGridChildren = (node: Node): void => {
      this.gridEl!.replaceChildren(node);
      if (focusedEl && focusedEl.isConnected && document.activeElement !== focusedEl) {
        focusedEl.focus({ preventScroll: true });
      }
    };

    const resolvedMap = new Map(resolvedWidgets.map((r) => [r.widget.id, r]));
    const config = this.store.getConfig();

    const activeRenderedIds = new Set<string>();
    if (this.printPreview) {
      for (const sheet of previewSheets) {
        for (const g of sheet.sections) {
          for (const w of g.widgets) activeRenderedIds.add(w.id);
        }
      }
    } else if (
      effectiveColumns === 1 &&
      (Boolean(config.narrowLayout?.length) || this.layoutViewport === 'narrow')
    ) {
      const narrowItems = resolveNarrowLayout(
        resolvedWidgets.map((r) => r.widget),
        config.narrowLayout
      );
      for (const item of narrowItems) {
        if (mode === 'view' && item.hiddenOnNarrow) continue;
        activeRenderedIds.add(item.widget.id);
      }
    } else if (visibleGroups.some((g) => g.section !== null) && effectiveColumns > 1) {
      for (const g of visibleGroups) {
        if (g.section?.collapsed && mode === 'view') continue;
        for (const w of g.widgets) activeRenderedIds.add(w.id);
      }
    } else {
      for (const r of resolvedWidgets) activeRenderedIds.add(r.widget.id);
    }

    for (const [id, mounted] of this.mountedWidgets.entries()) {
      if (!activeRenderedIds.has(id)) {
        const snapshot = sanitizeWidgetState(mounted.instance?.getState?.());
        if (snapshot) {
          this.widgetStates.set(id, snapshot);
        }
        mounted.instance?.destroy?.();
        mounted.cardEl.remove();
        this.mountedWidgets.delete(id);
      }
    }

    if (resolvedWidgets.length === 0) {
      this.gridEl.classList.remove('pd-grid-composed');
      const emptyEl = document.createElement('div');
      emptyEl.className = 'pd-empty';
      emptyEl.textContent = 'No widgets configured yet.';
      this.gridEl.replaceChildren(emptyEl);
      return;
    }

    const frag = document.createDocumentFragment();

    // Path A: Paginated Print Preview
    if (this.printPreview) {
      this.gridEl.classList.add('pd-grid-composed');
      const previewWrap = document.createElement('div');
      previewWrap.className = 'pd-print-preview';
      previewWrap.setAttribute('data-pd-print-preview', 'true');

      const pageSize = config.pagination?.pageSize ?? 'letter';
      const orientation = config.pagination?.orientation ?? 'portrait';

      previewSheets.forEach((sheet, sheetIdx) => {
        if (sheetIdx > 0) {
          const breakEl = document.createElement('div');
          breakEl.className = 'pd-page-break-indicator';
          breakEl.setAttribute('data-pd-page-break', 'true');
          breakEl.textContent = `Page Break · Page ${sheet.pageNumber} of ${sheet.pageCount}`;
          previewWrap.appendChild(breakEl);
        }

        const sheetEl = document.createElement('article');
        sheetEl.className = 'pd-print-sheet';
        sheetEl.setAttribute('data-pd-print-page', String(sheet.pageNumber));
        sheetEl.setAttribute('data-pd-page-size', pageSize);
        sheetEl.setAttribute('data-pd-page-orientation', orientation);

        if (sheet.headerText) {
          const headerEl = document.createElement('header');
          headerEl.className = 'pd-print-header';
          headerEl.setAttribute('data-pd-print-header', 'true');
          headerEl.textContent = sheet.headerText;
          sheetEl.appendChild(headerEl);
        }

        const bodyEl = document.createElement('div');
        bodyEl.className = 'pd-print-sheet-body';

        for (const group of sheet.sections) {
          if (group.section) {
            const secHeading = document.createElement('h3');
            secHeading.className = 'pd-print-section-title';
            secHeading.textContent = group.section.title;
            bodyEl.appendChild(secHeading);
          }

          const secGrid = document.createElement('div');
          secGrid.className = 'pd-section-grid';
          secGrid.style.setProperty('--pd-columns', String(config.layout.columns));
          secGrid.style.setProperty('--pd-row-height', `${config.layout.rowHeight}px`);
          secGrid.style.setProperty('--pd-gap', `${config.layout.gap}px`);

          const minY = group.widgets.reduce(
            (min, w) => Math.min(min, w.position.y),
            Number.POSITIVE_INFINITY
          );
          const baseRow = Number.isFinite(minY) ? minY : 0;

          for (const w of group.widgets) {
            const entry = resolvedMap.get(w.id);
            if (!entry) continue;
            const mounted = this.ensureMountedWidgetCard(entry, mode, selectedWidgetId);
            mounted.cardEl.style.gridColumn = `${w.position.x + 1} / span ${w.position.w}`;
            mounted.cardEl.style.gridRow = `${w.position.y - baseRow + 1} / span ${w.position.h}`;
            secGrid.appendChild(mounted.cardEl);
          }

          bodyEl.appendChild(secGrid);
        }

        sheetEl.appendChild(bodyEl);

        if (sheet.footerText) {
          const footerEl = document.createElement('footer');
          footerEl.className = 'pd-print-footer';
          footerEl.setAttribute('data-pd-print-footer', 'true');
          footerEl.textContent = sheet.footerText;
          sheetEl.appendChild(footerEl);
        }

        previewWrap.appendChild(sheetEl);
      });

      frag.appendChild(previewWrap);
      commitGridChildren(frag);
      return;
    }

    // Path B: Narrow-Screen Layout (custom order & optional narrow hiding)
    if (
      effectiveColumns === 1 &&
      (Boolean(config.narrowLayout?.length) || this.layoutViewport === 'narrow')
    ) {
      this.gridEl.classList.remove('pd-grid-composed');
      const narrowItems = resolveNarrowLayout(
        resolvedWidgets.map((r) => r.widget),
        config.narrowLayout
      );
      const visibleItems =
        mode === 'view' ? narrowItems.filter((item) => !item.hiddenOnNarrow) : narrowItems;

      visibleItems.forEach((item, idx) => {
        const entry = resolvedMap.get(item.widget.id);
        if (!entry) return;
        const mounted = this.ensureMountedWidgetCard(entry, mode, selectedWidgetId, {
          isNarrowEdit: mode === 'edit',
          hiddenOnNarrow: item.hiddenOnNarrow,
          canMoveUp: idx > 0,
          canMoveDown: idx < visibleItems.length - 1,
        });
        mounted.cardEl.style.gridColumn = '1 / span 1';
        mounted.cardEl.style.gridRow = `auto / span ${item.h}`;
        frag.appendChild(mounted.cardEl);
      });

      commitGridChildren(frag);
      return;
    }

    // Path C: Sectioned Desktop Layout
    const hasSections = visibleGroups.some((g) => g.section !== null);
    if (hasSections && effectiveColumns > 1) {
      this.gridEl.classList.add('pd-grid-composed');

      for (const group of visibleGroups) {
        const secEl = document.createElement('section');
        secEl.className = 'pd-section';
        if (group.section) {
          secEl.setAttribute('data-pd-section-id', group.section.id);
          if (group.section.collapsed) {
            secEl.classList.add('pd-section-collapsed');
          }
          secEl.appendChild(this.createSectionHeaderEl(group.section));
        }

        if (!group.section?.collapsed || mode === 'edit') {
          const secGrid = document.createElement('div');
          secGrid.className = 'pd-section-grid';
          secGrid.style.setProperty('--pd-columns', String(effectiveColumns));
          secGrid.style.setProperty('--pd-row-height', `${config.layout.rowHeight}px`);
          secGrid.style.setProperty('--pd-gap', `${config.layout.gap}px`);

          if (group.widgets.length === 0) {
            const emptySec = document.createElement('div');
            emptySec.className = 'pd-section-empty';
            emptySec.textContent = 'No widgets assigned to this section.';
            secGrid.appendChild(emptySec);
          } else {
            const secLayoutMap = new Map(
              reflowForColumns(
                group.widgets.map((w) => ({
                  id: w.id,
                  x: w.position.x,
                  y: w.position.y,
                  w: w.position.w,
                  h: w.position.h,
                  minW: w.position.minW,
                  minH: w.position.minH,
                })),
                effectiveColumns,
                config.layout.columns
              ).map((item) => [item.id, item])
            );
            const minY = Array.from(secLayoutMap.values()).reduce(
              (min, it) => Math.min(min, it.y),
              Number.POSITIVE_INFINITY
            );
            const baseRow = Number.isFinite(minY) ? minY : 0;

            for (const w of group.widgets) {
              const entry = resolvedMap.get(w.id);
              if (!entry) continue;
              const mounted = this.ensureMountedWidgetCard(entry, mode, selectedWidgetId);
              const placed = secLayoutMap.get(w.id);
              if (placed) {
                mounted.cardEl.style.gridColumn = `${placed.x + 1} / span ${placed.w}`;
                mounted.cardEl.style.gridRow = `${placed.y - baseRow + 1} / span ${placed.h}`;
              } else {
                this.applyGridPosition(mounted.cardEl, w);
              }
              secGrid.appendChild(mounted.cardEl);
            }
          }

          secEl.appendChild(secGrid);
        }

        frag.appendChild(secEl);
      }

      commitGridChildren(frag);
      return;
    }

    // Path D: Standard Flat Grid
    this.gridEl.classList.remove('pd-grid-composed');
    const layoutMap = new Map(
      reflowForColumns(this.toLayoutItems(), effectiveColumns, config.layout.columns).map(
        (item) => [item.id, item]
      )
    );

    for (const entry of resolvedWidgets) {
      const mounted = this.ensureMountedWidgetCard(entry, mode, selectedWidgetId);
      const placed = layoutMap.get(entry.widget.id);
      if (placed) {
        mounted.cardEl.style.gridColumn = `${placed.x + 1} / span ${placed.w}`;
        mounted.cardEl.style.gridRow = `${placed.y + 1} / span ${placed.h}`;
      } else {
        this.applyGridPosition(mounted.cardEl, entry.widget);
      }
      frag.appendChild(mounted.cardEl);
    }

    commitGridChildren(frag);
  }

  private mountWidgetCard(widget: WidgetConfig, mode: DeckMode): MountedWidget {
    const cardEl = document.createElement('section');
    cardEl.className = 'pd-widget';
    cardEl.dataset.widgetId = widget.id;
    cardEl.tabIndex = mode === 'edit' ? 0 : -1;
    cardEl.setAttribute(
      'aria-label',
      mode === 'edit'
        ? `${widget.title} widget. Press Enter to edit, Arrow keys to move, Shift plus Arrow keys to resize.`
        : `${widget.title} widget`
    );

    const headerEl = document.createElement('div');
    headerEl.className = 'pd-widget-header';
    headerEl.setAttribute('data-pd-drag-handle', '');

    const titleEl = document.createElement('h3');
    titleEl.className = 'pd-widget-title';
    titleEl.textContent = widget.title;
    titleEl.title = 'Double-click in edit mode to rename';
    titleEl.addEventListener('dblclick', (event) => {
      if (this.store.getMode() !== 'edit') return;
      event.stopPropagation();
      this.startInlineTitleEdit(widget.id, titleEl);
    });

    const actionsWrap = document.createElement('div');
    actionsWrap.className = 'pd-widget-actions';

    const explainBtn = document.createElement('button');
    explainBtn.type = 'button';
    explainBtn.className = 'pd-widget-action pd-widget-explain';
    explainBtn.setAttribute('data-pd-widget-explain', widget.id);
    explainBtn.setAttribute('aria-label', `Explain ${widget.title}`);
    explainBtn.title = 'Explain this number';
    explainBtn.textContent = '?';
    explainBtn.style.display = this.isWidgetExplainable(widget) ? '' : 'none';
    explainBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    explainBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.explainWidgetMetric(widget.id, { triggerEl: explainBtn });
    });

    const refreshBtn = document.createElement('button');
    refreshBtn.type = 'button';
    refreshBtn.className = 'pd-widget-action pd-widget-refresh';
    refreshBtn.setAttribute('aria-label', `Refresh ${widget.title}`);
    refreshBtn.title = 'Refresh data';
    refreshBtn.textContent = '↻';
    const widgetDsId = widget.query?.datasetId ?? widget.datasetId;
    refreshBtn.style.display =
      widgetDsId && this.asyncSourcesMeta.has(widgetDsId) ? '' : 'none';
    refreshBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    refreshBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.refreshWidget(widget.id);
    });

    const expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.className = 'pd-widget-action pd-widget-expand';
    expandBtn.setAttribute('aria-label', `Expand ${widget.title}`);
    expandBtn.setAttribute('aria-expanded', 'false');
    expandBtn.title = 'Expand widget';
    expandBtn.textContent = '⤢';
    expandBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    expandBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.toggleExpandWidget(widget.id);
    });

    const duplicateBtn = document.createElement('button');
    duplicateBtn.type = 'button';
    duplicateBtn.className = 'pd-widget-action pd-widget-duplicate';
    duplicateBtn.setAttribute('aria-label', `Duplicate ${widget.title}`);
    duplicateBtn.title = 'Duplicate widget';
    duplicateBtn.textContent = '⧉';
    duplicateBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    duplicateBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      const created = this.duplicateWidget(widget.id);
      if (created) {
        this.announce(`Duplicated ${widget.title} widget.`);
      }
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'pd-widget-remove';
    removeBtn.setAttribute('aria-label', `Remove ${widget.title}`);
    removeBtn.textContent = '×';
    removeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    removeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.removeWidgetWithFocusRestore(widget.id);
    });

    actionsWrap.append(explainBtn, refreshBtn, expandBtn, duplicateBtn, removeBtn);
    headerEl.append(titleEl, actionsWrap);

    const bodyEl = document.createElement('div');
    bodyEl.className = 'pd-widget-body';

    const resizeHandleEl = document.createElement('div');
    resizeHandleEl.className = 'pd-widget-resize';
    resizeHandleEl.setAttribute('data-pd-resize-handle', '');
    resizeHandleEl.setAttribute('aria-hidden', 'true');

    cardEl.append(headerEl, bodyEl, resizeHandleEl);
    cardEl.addEventListener('click', () => {
      if (this.store.getMode() === 'edit') {
        this.store.selectWidget(widget.id);
        this.events.emit('widgetSelect', { widgetId: widget.id });
      }
    });
    cardEl.addEventListener('keydown', (event) => {
      if (this.store.getMode() !== 'edit' || event.target !== cardEl) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.store.selectWidget(widget.id);
        this.events.emit('widgetSelect', { widgetId: widget.id });
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        this.removeWidgetWithFocusRestore(widget.id);
        return;
      }
      if (
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight' ||
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown'
      ) {
        event.preventDefault();
        const dx = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        const dy = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
        this.nudgeWidgetByKeyboard(widget.id, dx, dy, event.shiftKey);
      }
    });

    const definition = this.registry.get(widget.type);
    let instance: WidgetInstance | null = null;

    if (definition) {
      const validationErr = definition.validateOptions?.(widget.options ?? {}) ?? null;
      if (validationErr) {
        const errBox = document.createElement('div');
        errBox.className = 'pd-widget-error';
        errBox.setAttribute('data-pd-widget-error', 'true');
        errBox.setAttribute('role', 'alert');
        errBox.textContent = `Widget option error: ${validationErr}`;
        bodyEl.appendChild(errBox);
      } else {
        try {
          const result = definition.mount({
            container: bodyEl,
            widget,
            mode,
            filters: this.store.getConfig().filters,
            getFilters: () => this.store.getConfig().filters,
            parameters: this.getParameterValues(),
            getParameterValues: () => this.getParameterValues(),
            setParameterValue: (paramId, val) => this.setParameterValue(paramId, val),
            getDataset: (id) => this.getDataset(id),
            isAsyncDataset: (id) => this.isAsyncDataset(id),
            query: (spec) => this.query(spec, widget.id),
            queryAsync: (spec, signal) => this.queryAsync(spec, widget.id, signal),
            emitFilter: (rule) => {
              const current = this.store.getConfig().filters.filter((f) => f.id !== widget.id);
              if (rule) {
                current.push({
                  ...rule,
                  id: widget.id,
                  provenance: rule.provenance ?? {
                    source: 'cross-filter',
                    label: widget.title,
                    sourceWidgetId: widget.id,
                  },
                });
              }
              this.setFilters(current);
            },
            hasWidgetAction: (trigger) =>
              resolveMatchingActions(this.store.getConfig().actions, widget.id, trigger).length > 0,
            emitSelect: (detail) => {
              this.executeWidgetActions(widget.id, 'select', detail);
            },
            emitDrillThrough: (detail) => {
              const hasDrillAction =
                resolveMatchingActions(this.store.getConfig().actions, widget.id, 'drillThrough').length > 0;
              this.executeWidgetActions(widget.id, 'drillThrough', detail);
              const event: DeckDrillThroughEvent = {
                widgetId: widget.id,
                ...detail,
              };
              this.events.emit('drillThrough', event);
              this.onDrillThrough?.(event);
              if (!hasDrillAction && this.isWidgetExplainable(widget)) {
                this.explainWidgetMetric(widget.id, {
                  groupValues:
                    detail.field && detail.value !== undefined
                      ? { [detail.field]: detail.value }
                      : undefined,
                  title:
                    detail.field && detail.value !== undefined
                      ? `${widget.title} (${detail.field}: ${String(detail.value)})`
                      : widget.title,
                });
              }
            },
            onExplainSubtotal: (subCtx) => {
              if (!this.isWidgetExplainable(widget)) return;
              this.explainWidgetMetric(widget.id, {
                measureField: subCtx.columnKey || undefined,
                groupValues: { [subCtx.groupField]: subCtx.groupValue },
                title: `${widget.title} (${subCtx.groupField}: ${String(subCtx.groupValue)})`,
              });
            },
            updateOptions: (patch) => {
              this.updateWidget(widget.id, { options: patch });
            },
          });
          instance = result ?? null;
          const savedWidgetState = this.widgetStates.get(widget.id);
          if (savedWidgetState && instance?.setState) {
            instance.setState(cloneConfig(savedWidgetState));
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          const errBox = document.createElement('div');
          errBox.className = 'pd-widget-error';
          errBox.setAttribute('data-pd-widget-error', 'true');
          errBox.setAttribute('role', 'alert');
          errBox.textContent = `Widget failed to render: ${msg}`;
          bodyEl.innerHTML = '';
          bodyEl.appendChild(errBox);
        }
      }
    } else {
      const fallback = document.createElement('div');
      fallback.className = 'pd-widget-unknown';
      fallback.textContent = `Unknown widget type: "${widget.type}"`;
      bodyEl.appendChild(fallback);
    }

    return {
      cardEl,
      bodyEl,
      instance,
      type: widget.type,
    };
  }

  private updateWidgetCardChrome(
    cardEl: HTMLElement,
    widget: WidgetConfig,
    mode: DeckMode,
    selectedWidgetId: string | null
  ): void {
    const titleEl = cardEl.querySelector<HTMLElement>('.pd-widget-title');
    if (titleEl && !titleEl.querySelector('input') && titleEl.textContent !== widget.title) {
      titleEl.textContent = widget.title;
    }
    cardEl.tabIndex = mode === 'edit' ? 0 : -1;
    cardEl.setAttribute(
      'aria-label',
      mode === 'edit'
        ? `${widget.title} widget. Press Enter to edit, Arrow keys to move, Shift plus Arrow keys to resize.`
        : `${widget.title} widget`
    );
    const removeBtn = cardEl.querySelector<HTMLElement>('.pd-widget-remove');
    removeBtn?.setAttribute('aria-label', `Remove ${widget.title}`);
    const dupBtn = cardEl.querySelector<HTMLElement>('.pd-widget-duplicate');
    dupBtn?.setAttribute('aria-label', `Duplicate ${widget.title}`);
    const explainBtn = cardEl.querySelector<HTMLElement>('.pd-widget-explain');
    if (explainBtn) {
      explainBtn.style.display = this.isWidgetExplainable(widget) ? '' : 'none';
      explainBtn.setAttribute('aria-label', `Explain ${widget.title}`);
    }
    const refreshBtn = cardEl.querySelector<HTMLElement>('.pd-widget-refresh');
    if (refreshBtn) {
      const dsId = widget.query?.datasetId ?? widget.datasetId;
      refreshBtn.style.display = dsId && this.asyncSourcesMeta.has(dsId) ? '' : 'none';
      refreshBtn.setAttribute('aria-label', `Refresh ${widget.title}`);
    }
    cardEl.classList.toggle('pd-widget-selected', widget.id === selectedWidgetId);
  }

  private startInlineTitleEdit(widgetId: string, titleEl: HTMLElement): void {
    const widget = this.store.getConfig().widgets.find((w) => w.id === widgetId);
    if (!widget || titleEl.querySelector('input')) return;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'pd-widget-title-input';
    input.value = widget.title;
    input.setAttribute('aria-label', 'Edit widget title');
    input.addEventListener('pointerdown', (e) => e.stopPropagation());
    input.addEventListener('click', (e) => e.stopPropagation());

    let settled = false;
    const finish = (commit: boolean): void => {
      if (settled) return;
      settled = true;
      const next = input.value.trim();
      titleEl.textContent = commit && next ? next : widget.title;
      if (commit && next && next !== widget.title) {
        this.updateWidget(widgetId, { title: next });
      }
    };

    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));

    titleEl.textContent = '';
    titleEl.appendChild(input);
    input.focus();
    input.select();
  }

  private removeWidgetWithFocusRestore(widgetId: string): void {
    const widgets = this.store.getConfig().widgets;
    const removedIdx = widgets.findIndex((w) => w.id === widgetId);
    const removedTitle = widgets[removedIdx]?.title ?? widgetId;
    const nextWidgetId =
      widgets[removedIdx + 1]?.id ?? widgets[removedIdx - 1]?.id ?? null;
    this.removeWidget(widgetId);
    this.announce(`Removed ${removedTitle} widget.`);
    if (nextWidgetId) {
      this.mountedWidgets.get(nextWidgetId)?.cardEl.focus();
    } else {
      this.toolbarEl?.querySelector<HTMLElement>('[data-pd-focus-key="add-widget"]')?.focus();
    }
  }

  private handleRootKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    if (this.explainCurrentExplanation) {
      event.preventDefault();
      this.closeExplainDrawer(true);
      return;
    }
    if (this.expandedWidgetId) {
      event.preventDefault();
      this.collapseExpandedWidget(true);
      return;
    }
    if (this.store.getMode() !== 'edit') return;
    const selectedId = this.store.getState().selectedWidgetId;
    if (!selectedId) return;
    event.preventDefault();
    this.store.selectWidget(null);
    this.events.emit('widgetSelect', { widgetId: null });
    this.announce('Closed widget settings.');
    this.mountedWidgets.get(selectedId)?.cardEl.focus();
  };

  private announce(message: string): void {
    if (!this.liveRegionEl) return;
    this.liveRegionEl.textContent = '';
    this.liveRegionEl.textContent = message;
  }

  private nudgeWidgetByKeyboard(
    widgetId: string,
    dx: number,
    dy: number,
    resize: boolean
  ): void {
    const config = this.store.getConfig();
    const widget = config.widgets.find((w) => w.id === widgetId);
    if (!widget) return;
    const columns = config.layout.columns;
    const items = this.toLayoutItems();
    let nextLayout = resize
      ? resizeItem(items, widgetId, widget.position.w + dx, widget.position.h + dy, columns)
      : moveItem(items, widgetId, widget.position.x + dx, widget.position.y + dy, columns);

    // In a vertically-compacted grid, moving down by 1 row can snap back to the same y.
    // Jump below the nearest overlapping widget underneath so ArrowDown moves cleanly down a row.
    if (!resize && dy > 0) {
      const moved = nextLayout.find((item) => item.id === widgetId);
      if (moved && moved.y <= widget.position.y) {
        const below = items
          .filter(
            (item) =>
              item.id !== widgetId &&
              item.y >= widget.position.y + widget.position.h &&
              item.x < widget.position.x + widget.position.w &&
              item.x + item.w > widget.position.x
          )
          .sort((a, b) => a.y - b.y)[0];
        if (below) {
          nextLayout = moveItem(items, widgetId, widget.position.x, below.y + below.h, columns);
        }
      }
    }

    const updates: Record<string, { x: number; y: number; w: number; h: number }> = {};
    for (const item of nextLayout) {
      updates[item.id] = { x: item.x, y: item.y, w: item.w, h: item.h };
    }
    this.store.updateWidgetPositions(updates);
    const updated = updates[widgetId];
    if (updated) {
      this.announce(
        resize
          ? `Resized ${widget.title} to ${updated.w} columns by ${updated.h} rows.`
          : `Moved ${widget.title} to column ${updated.x + 1}, row ${updated.y + 1}.`
      );
    }
    this.mountedWidgets.get(widgetId)?.cardEl.focus();
  }

  private applyGridPosition(cardEl: HTMLElement, widget: WidgetConfig): void {
    const { x, y, w, h } = widget.position;
    cardEl.style.gridColumn = `${x + 1} / span ${w}`;
    cardEl.style.gridRow = `${y + 1} / span ${h}`;
  }

  private toLayoutItems(): LayoutItem[] {
    return this.store.getConfig().widgets.map((widget) => ({
      id: widget.id,
      x: widget.position.x,
      y: widget.position.y,
      w: widget.position.w,
      h: widget.position.h,
      minW: widget.position.minW,
      minH: widget.position.minH,
    }));
  }

  private applyPreviewLayout(items: LayoutItem[]): void {
    for (const item of items) {
      const mounted = this.mountedWidgets.get(item.id);
      if (!mounted) continue;
      mounted.cardEl.style.gridColumn = `${item.x + 1} / span ${item.w}`;
      mounted.cardEl.style.gridRow = `${item.y + 1} / span ${item.h}`;
      mounted.instance?.resize?.();
    }
  }

  private createButton(
    label: string,
    onClick: () => void,
    disabled = false,
    variant: 'default' | 'primary' = 'default'
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = variant === 'primary' ? 'pd-btn pd-btn-primary' : 'pd-btn';
    btn.textContent = label;
    btn.disabled = disabled;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private createDefaultWidgetOfType(type: string): void {
    const def = this.registry.get(type);
    const id = `w-${type}-${Date.now().toString(36)}`;
    const firstDataset = this.dataEngine.listDatasets()[0];
    const firstDim =
      firstDataset?.schema.find((f) => f.role === 'dimension')?.name ??
      firstDataset?.schema[0]?.name;
    const firstMeasure =
      firstDataset?.schema.find((f) => f.role === 'measure')?.name ??
      firstDataset?.schema[0]?.name;

    let added: WidgetConfig;
    if (type === 'chart' && firstDataset && firstDim && firstMeasure) {
      added = this.addWidget({
        id,
        type: 'chart',
        title: `New ${def?.label ?? 'Chart'}`,
        query: {
          datasetId: firstDataset.id,
          groupBy: [firstDim],
          aggregations: [{ field: firstMeasure, op: 'sum', as: firstMeasure }],
        },
        options: {
          chartType: 'bar',
          xField: firstDim,
          yField: firstMeasure,
        },
      });
    } else if (type === 'kpi' && firstDataset && firstMeasure) {
      added = this.addWidget({
        id,
        type: 'kpi',
        title: `New ${def?.label ?? 'KPI'}`,
        query: {
          datasetId: firstDataset.id,
          aggregations: [{ field: firstMeasure, op: 'sum', as: firstMeasure }],
        },
        options: {
          yField: firstMeasure,
          kpiLabel: firstDataset.name,
        },
      });
    } else if (type === 'table' && firstDataset) {
      added = this.addWidget({
        id,
        type: 'table',
        title: firstDataset.name,
        query: { datasetId: firstDataset.id },
      });
    } else {
      added = this.addWidget({
        id,
        type,
        title: `New ${def?.label ?? type}`,
        options: type === 'text' ? { content: 'Edit this note in the Widget Settings panel.' } : {},
      });
    }

    this.store.selectWidget(added.id);
    this.events.emit('widgetSelect', { widgetId: added.id });
  }
}
