import {
  DataEngine,
  sanitizeMetricQuestion,
} from '@pallattu/data';
import {
  GridInteractionController,
  computeResponsiveColumns,
  findFirstAvailablePosition,
  type LayoutItem,
} from '@pallattu/layout';
import {
  applyBackResetBehavior,
} from './actions.js';
import {
  buildDefaultWidgetInput,
  computeKeyboardNudgeLayout,
  executeDeckAction,
  executeDeckWidgetActions,
  type ActionExecutionDeps,
} from './action-executor.js';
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
  type DeckExplainDetailProvider,
  type DeckOpenAnalysisEvent,
} from './explain.js';
import { ExplainController } from './explain-controller.js';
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
  FieldSchema,
  FilterControlConfig,
  FilterRule,
  MeasureDefinition,
  MetricExplanation,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  SavedMetricQuestion,
  WidgetConfig,
  WidgetDefinition,
} from './types.js';
import { WidgetRegistry } from '../widgets/registry.js';
import { renderCompositionBar } from '../ui/composition-bar.js';
import {
  renderDeckBookmarkBar,
  renderDeckDrillBar,
  renderDeckPageTabs,
  renderDeckToolbar,
  saveStatusText,
} from '../ui/deck-chrome.js';
import { renderFilterBar } from '../ui/filter-bar.js';
import { renderDeckGrid, type ResolvedWidgetRenderEntry } from '../ui/grid-renderer.js';
import { renderInspector } from '../ui/inspector.js';
import { renderParameterBar } from '../ui/parameter-bar.js';
import {
  applyWidgetCardDecorations,
  mountWidgetCard,
  updateWidgetCardChrome,
  type MountedWidget,
} from '../ui/widget-card.js';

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
  private explainController: ExplainController;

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

    this.explainController = new ExplainController({
      getConfig: () => this.store.getConfig(),
      getParameterValues: () => this.getParameterValues(),
      getDataEngine: () => this.dataEngine,
      filterRulesForWidget: (datasetId, widgetId) =>
        this.filterRulesForWidget(datasetId, widgetId),
      isEnableExplain: () => this.enableExplain,
      getOnExplainDetail: () => this.onExplainDetail,
      getOnOpenAnalysis: () => this.onOpenAnalysis,
      saveMetricQuestion: (question) => this.saveMetricQuestion(question),
      emitExplainMetric: (payload) => this.events.emit('explainMetric', payload),
      emitOpenAnalysis: (event) => this.events.emit('openAnalysis', event),
      announce: (message) => this.announce(message),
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

    const explainBackdropEl = document.createElement('div');
    explainBackdropEl.className = 'pd-explain-backdrop';
    explainBackdropEl.hidden = true;
    explainBackdropEl.style.display = 'none';
    explainBackdropEl.addEventListener('click', (ev) => {
      if (ev.target === explainBackdropEl) {
        this.closeExplainDrawer();
      }
    });
    const explainDrawerEl = document.createElement('div');
    explainDrawerEl.className = 'pd-explain-drawer';
    explainDrawerEl.setAttribute('role', 'dialog');
    explainDrawerEl.setAttribute('aria-modal', 'true');
    explainDrawerEl.setAttribute('aria-label', 'Explain this number');
    explainDrawerEl.setAttribute('data-pd-explain-drawer', 'true');
    explainBackdropEl.appendChild(explainDrawerEl);
    this.explainController.attachElements(explainBackdropEl, explainDrawerEl);

    this.rootEl.append(this.workspaceEl, explainBackdropEl, this.liveRegionEl);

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
              this.render({ skipInspector: true });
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
    this.explainController.unmount();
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
    return this.explainController.isWidgetExplainable(widget);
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
    return this.explainController.explainWidgetMetric(widgetId, selection);
  }

  openSavedQuestion(
    questionOrRaw: SavedMetricQuestion | string,
    triggerEl?: HTMLElement | null
  ): MetricExplanation | null {
    return this.explainController.openSavedQuestion(questionOrRaw, triggerEl);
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
    this.explainController.close(restoreFocus);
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

  private getActionExecutionDeps(): ActionExecutionDeps {
    return {
      getConfig: () => this.store.getConfig(),
      getActivePageId: () => this.getActivePageId(),
      getNavigationStack: () => this.getNavigationStack(),
      pushNavigationEntry: (entry) => this.navigationStack.push(entry),
      setFilters: (filters) => this.setFilters(filters),
      setActivePageWithFilters: (pageId, filters) => this.store.setActivePage(pageId, filters),
      emitFilterChange: (filters) => this.events.emit('filterChange', { filters }),
      emitNavigationChange: (activePageId) =>
        this.events.emit('navigationChange', {
          stack: this.getNavigationStack(),
          activePageId,
        }),
      emitChange: () => this.events.emit('change', { config: this.store.getConfig() }),
      emitActionExecuted: (execEvent) => {
        this.events.emit('actionExecuted', execEvent);
        this.onActionExecuted?.(execEvent);
      },
      announce: (message) => this.announce(message),
    };
  }

  triggerAction(actionId: string, payload: Omit<DeckDrillThroughEvent, 'widgetId'>): boolean {
    const cfg = this.store.getConfig();
    const action = (cfg.actions ?? []).find((a) => a.id === actionId);
    if (!action) return false;
    return executeDeckAction(action, action.sourceWidgetId, payload, this.getActionExecutionDeps());
  }

  private executeWidgetActions(
    widgetId: string,
    trigger: DeckActionTrigger,
    payload: Omit<DeckDrillThroughEvent, 'widgetId'>
  ): boolean {
    return executeDeckWidgetActions(widgetId, trigger, payload, this.getActionExecutionDeps());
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

  private render(options?: { skipInspector?: boolean }): void {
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

    if (this.inspectorEl && !options?.skipInspector) {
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
    renderDeckPageTabs(this.pageTabsEl, config, this.getActivePageId(), mode, {
      onSelectPage: (pageId) => this.setActivePage(pageId),
      onAddPage: (title) => this.addPage(title),
    });
  }

  private renderBookmarkBar(config: DeckConfig, mode: DeckMode): void {
    if (!this.bookmarkBarEl) return;
    renderDeckBookmarkBar(this.bookmarkBarEl, config, mode, this.bookmarkFormOpen, {
      onApplyBookmark: (id) => {
        this.applyBookmark(id);
      },
      onRemoveBookmark: (id) => {
        this.removeBookmark(id);
      },
      onSaveBookmark: (name) => {
        this.saveBookmark({ name });
      },
      onSetBookmarkFormOpen: (open) => {
        this.bookmarkFormOpen = open;
        this.renderBookmarkBar(this.store.getConfig(), this.store.getMode());
      },
    });
  }

  private renderDrillBar(config: DeckConfig): void {
    if (!this.drillBarEl) return;
    renderDeckDrillBar(
      this.drillBarEl,
      config,
      this.navigationStack,
      this.getActivePageId(),
      {
        onNavigateBack: () => {
          this.navigateBack();
        },
        onResetNavigationPath: () => {
          this.resetNavigationPath();
        },
      }
    );
  }

  private renderToolbar(config: DeckConfig, mode: DeckMode): void {
    if (!this.toolbarEl) return;
    renderDeckToolbar(
      this.toolbarEl,
      {
        config,
        mode,
        messages: this.messages,
        capabilities: this.capabilities,
        widgetDefinitions: this.registry.list(),
        canUndo: this.store.canUndo,
        canRedo: this.store.canRedo,
        saveStatus: this.saveCoordinator.getStatus(),
        hasOnSave: Boolean(this.onSave),
      },
      {
        onClearFilters: () => this.setFilters([]),
        onAddWidgetOfType: (type) => this.createDefaultWidgetOfType(type),
        onUndo: () => {
          this.undo();
        },
        onRedo: () => {
          this.redo();
        },
        onToggleMode: (nextMode) => this.setMode(nextMode),
        onSave: () => {
          void this.save().catch(() => {
            // The save coordinator has already reported the failure.
          });
        },
      }
    );
  }

  private ensureMountedWidgetCard(
    entry: ResolvedWidgetRenderEntry,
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
      const dsId = widget.query?.datasetId ?? widget.datasetId;
      updateWidgetCardChrome(mounted.cardEl, widget, mode, selectedWidgetId, {
        explainable: this.isWidgetExplainable(widget),
        isAsync: Boolean(dsId && this.asyncSourcesMeta.has(dsId)),
      });
      mounted.instance?.update?.(widget, mode);
    }

    applyWidgetCardDecorations(
      mounted.cardEl,
      widget,
      mode,
      tone,
      visible,
      selectedWidgetId,
      options,
      {
        onMoveNarrow: (id, delta) => this.moveWidgetInNarrowLayout(id, delta),
        onToggleNarrowHidden: (id) => this.toggleWidgetNarrowHidden(id),
      }
    );
    return mounted;
  }

  private renderWidgets(
    resolvedWidgets: ResolvedWidgetRenderEntry[],
    mode: DeckMode,
    selectedWidgetId: string | null,
    effectiveColumns: number,
    visibleGroups: Array<{ section: DeckSectionConfig | null; widgets: WidgetConfig[] }>,
    previewSheets: PaginatedSheet[]
  ): void {
    if (!this.gridEl) return;
    renderDeckGrid(this.gridEl, {
      config: this.store.getConfig(),
      resolvedWidgets,
      mode,
      selectedWidgetId,
      effectiveColumns,
      layoutViewport: this.layoutViewport,
      printPreview: this.printPreview,
      visibleGroups,
      previewSheets,
      mountedWidgets: this.mountedWidgets,
      widgetStates: this.widgetStates,
      layoutItems: this.toLayoutItems(),
      ensureMountedWidgetCard: (entry, opts) =>
        this.ensureMountedWidgetCard(entry, mode, selectedWidgetId, opts),
      applyGridPosition: (cardEl, widget) => this.applyGridPosition(cardEl, widget),
      onToggleSectionCollapsed: (sectionId) => this.toggleSectionCollapsed(sectionId),
    });
  }

  private mountWidgetCard(widget: WidgetConfig, mode: DeckMode): MountedWidget {
    return mountWidgetCard(
      widget,
      mode,
      this.registry.get(widget.type),
      this.widgetStates.get(widget.id),
      {
        getMode: () => this.store.getMode(),
        getConfig: () => this.store.getConfig(),
        getParameterValues: () => this.getParameterValues(),
        setParameterValue: (paramId, val) => this.setParameterValue(paramId, val),
        getDataset: (id) => this.getDataset(id),
        isAsyncDataset: (id) => this.isAsyncDataset(id),
        query: (spec, widgetId) => this.query(spec, widgetId),
        queryAsync: (spec, widgetId, signal) => this.queryAsync(spec, widgetId, signal),
        isWidgetExplainable: (w) => this.isWidgetExplainable(w),
        onExplainWidget: (widgetId, triggerEl) =>
          this.explainWidgetMetric(widgetId, { triggerEl }),
        onExplainSubtotal: (w, subCtx) => {
          if (!this.isWidgetExplainable(w)) return;
          this.explainWidgetMetric(w.id, {
            measureField: subCtx.columnKey || undefined,
            groupValues: { [subCtx.groupField]: subCtx.groupValue },
            title: `${w.title} (${subCtx.groupField}: ${String(subCtx.groupValue)})`,
          });
        },
        onRefreshWidget: (widgetId) => this.refreshWidget(widgetId),
        onToggleExpandWidget: (widgetId) => this.toggleExpandWidget(widgetId),
        onDuplicateWidget: (widgetId) => this.duplicateWidget(widgetId),
        onRemoveWidget: (widgetId) => this.removeWidgetWithFocusRestore(widgetId),
        onSelectWidget: (widgetId) => {
          this.store.selectWidget(widgetId);
          this.events.emit('widgetSelect', { widgetId });
        },
        onNudgeWidget: (widgetId, dx, dy, resize) =>
          this.nudgeWidgetByKeyboard(widgetId, dx, dy, resize),
        onUpdateWidget: (widgetId, patch) => this.updateWidget(widgetId, patch),
        onSetFilters: (filters) => this.setFilters(filters),
        onEmitSelect: (widgetId, detail) => {
          this.executeWidgetActions(widgetId, 'select', detail);
        },
        onEmitDrillThrough: (w, detail) => {
          const hasDrillAction = this.executeWidgetActions(w.id, 'drillThrough', detail);
          const event: DeckDrillThroughEvent = {
            widgetId: w.id,
            ...detail,
          };
          this.events.emit('drillThrough', event);
          this.onDrillThrough?.(event);
          if (!hasDrillAction && this.isWidgetExplainable(w)) {
            this.explainWidgetMetric(w.id, {
              groupValues:
                detail.field && detail.value !== undefined
                  ? { [detail.field]: detail.value }
                  : undefined,
              title:
                detail.field && detail.value !== undefined
                  ? `${w.title} (${detail.field}: ${String(detail.value)})`
                  : w.title,
            });
          }
        },
        announce: (message) => this.announce(message),
      }
    );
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
    if (this.explainController.hasOpenExplanation()) {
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
    const result = computeKeyboardNudgeLayout(
      config.widgets,
      widgetId,
      config.layout.columns,
      dx,
      dy,
      resize
    );
    if (!result) return;
    this.store.updateWidgetPositions(result.updates);
    const updated = result.updates[widgetId];
    if (updated) {
      this.announce(
        resize
          ? `Resized ${result.widget.title} to ${updated.w} columns by ${updated.h} rows.`
          : `Moved ${result.widget.title} to column ${updated.x + 1}, row ${updated.y + 1}.`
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

  private createDefaultWidgetOfType(type: string): void {
    const added = this.addWidget(buildDefaultWidgetInput(type, this.registry, this.dataEngine));
    this.store.selectWidget(added.id);
    this.events.emit('widgetSelect', { widgetId: added.id });
  }
}
