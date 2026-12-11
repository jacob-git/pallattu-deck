import { createChartSync, type ChartSyncController, type ChartSyncTarget } from '@pallattu/charts';
import type { DataEngine } from '@pallattu/data';
import { GridInteractionController, computeResponsiveColumns, type LayoutItem } from '@pallattu/layout';
import { buildDefaultWidgetInput } from './action-executor.js';
import type { DeckDataFacade } from './deck-data-facade.js';
import { applyDeckPreviewLayout, buildDeckLayoutItems, renderDeckWidgetsGrid, type DeckWidgetHostDeps } from './deck-widget-host.js';
import type { EventEmitter } from './events.js';
import type { ExplainController } from './explain-controller.js';
import type { SaveCoordinator } from './save-coordinator.js';
import type { DeckStore } from './store.js';
import { applyThemeTokensToElement, resolveThemeAppearance } from './themes.js';
import type {
  DatasetRelationship, DeckActionConfig, DeckActionTrigger, DeckCapabilities, DeckConfig,
  DeckDirection, DeckDrillThroughEvent, DeckEventMap, DeckLayoutViewport, DeckMessages, DeckMode,
  DeckNavigationEntry, DeckParameterConfig, DeckParameterValue, DeckSectionConfig,
  FilterControlConfig, FilterRule, WidgetConfig,
} from './types.js';
import type { WidgetRegistry } from '../widgets/registry.js';
import { renderDeckBookmarkBar, renderDeckDrillBar, renderDeckPageTabs, renderDeckToolbar } from '../ui/deck-chrome.js';
import { createDeckDomScaffold, type DeckDomScaffold } from '../ui/deck-dom-scaffold.js';
import { renderDeckWorkspace } from '../ui/deck-render-pipeline.js';
import type { MountedWidget } from '../ui/widget-card.js';

function syncExpandButton(mounted: MountedWidget, expanded: boolean): void {
  mounted.cardEl.classList.toggle('pd-widget-expanded', expanded);
  if (expanded) mounted.cardEl.setAttribute('data-expanded', 'true');
  else mounted.cardEl.removeAttribute('data-expanded');
  const expandBtn = mounted.cardEl.querySelector<HTMLButtonElement>('.pd-widget-expand');
  if (!expandBtn) return;
  expandBtn.textContent = expanded ? '⤡' : '⤢';
  expandBtn.setAttribute('aria-label', expanded ? 'Exit fullscreen' : 'Expand widget');
  expandBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
}

export interface DeckMountHost {
  store: DeckStore;
  events: EventEmitter<DeckEventMap>;
  registry: WidgetRegistry;
  dataEngine: DataEngine;
  dataFacade: DeckDataFacade;
  saveCoordinator: SaveCoordinator;
  explainController: ExplainController;
  capabilities: DeckCapabilities;
  messages: DeckMessages;
  dir?: DeckDirection;
  showToolbar: boolean;
  showFormulaBar: boolean;
  hasOnSave: boolean;
  getLayoutViewport: () => DeckLayoutViewport;
  isPrintPreview: () => boolean;
  getNavigationStack: () => DeckNavigationEntry[];
  getWidgetStates: () => Map<string, Record<string, unknown>>;
  getActivePageId: () => string | null;
  getParameterValues: () => Record<string, DeckParameterValue>;
  isWidgetExplainable: (w: WidgetConfig) => boolean;
  onSetMode: (mode: DeckMode) => void;
  onUndo: () => boolean;
  onRedo: () => boolean;
  onSave: () => Promise<DeckConfig>;
  onSetFilters: (filters: FilterRule[]) => void;
  onClearFilters: () => void;
  onAddFilterControl: (control: FilterControlConfig) => void;
  onRemoveFilterControl: (controlId: string) => boolean;
  onAddWidget: (widget: Omit<WidgetConfig, 'position'> & { position?: WidgetConfig['position'] }) => WidgetConfig;
  onUpdateWidget: (widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>) => WidgetConfig;
  onRemoveWidget: (widgetId: string) => boolean;
  onDuplicateWidget: (widgetId: string) => WidgetConfig | null;
  onAddAction: (action: DeckActionConfig) => DeckActionConfig;
  onRemoveAction: (actionId: string) => boolean;
  onAddRelationship: (rel: DatasetRelationship) => void;
  onSetParameterValue: (paramId: string, value: DeckParameterValue) => void;
  onResetParameters: () => void;
  onAddParameter: (param: DeckParameterConfig) => DeckParameterConfig;
  onRemoveParameter: (paramId: string) => boolean;
  onAddSection: (section: DeckSectionConfig) => DeckSectionConfig;
  onToggleSectionCollapsed: (sectionId: string) => boolean;
  onMoveWidgetInNarrowLayout: (widgetId: string, delta: -1 | 1) => void;
  onToggleWidgetNarrowHidden: (widgetId: string) => void;
  onSetLayoutViewport: (viewport: DeckLayoutViewport) => void;
  onSetPrintPreview: (enabled: boolean) => void;
  onSetActivePage: (pageId: string) => void;
  onAddPage: (title: string) => unknown;
  onApplyBookmark: (id: string) => unknown;
  onRemoveBookmark: (id: string) => boolean;
  onSaveBookmark: (input: { name: string }) => unknown;
  onNavigateBack: () => DeckNavigationEntry | null;
  onResetNavigationPath: () => void;
  onExplainWidgetMetric: (widgetId: string, opts?: Parameters<DeckWidgetHostDeps['explainWidgetMetric']>[1]) => unknown;
  onExecuteWidgetActions: (widgetId: string, trigger: DeckActionTrigger, payload: Omit<DeckDrillThroughEvent, 'widgetId'>) => boolean;
  onEmitDrillThrough: (event: DeckDrillThroughEvent) => void;
}

export class DeckMountController {
  private readonly host: DeckMountHost;
  private mountedWidgets = new Map<string, MountedWidget>();
  private chartSyncGroups = new Map<string, ChartSyncController>();
  private dom: DeckDomScaffold | null = null;
  private bookmarkFormOpen = false;
  private unsubscribeStore: (() => void) | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private resizeRafId: number | null = null;
  private layoutController: GridInteractionController | null = null;
  private activeColumns: number | null = null;
  private appliedThemeProps: string[] = [];
  private lastThemeSignature = '';
  private expandedWidgetId: string | null = null;
  private expandBackdropEl: HTMLElement | null = null;
  private showToolbar: boolean;

  constructor(host: DeckMountHost) {
    this.host = host;
    this.showToolbar = host.showToolbar;
  }

  isMounted(): boolean { return Boolean(this.dom); }
  hasToolbar(): boolean { return Boolean(this.dom?.toolbarEl); }
  getShowToolbar(): boolean { return this.showToolbar; }
  getExpandedWidgetId(): string | null { return this.expandedWidgetId; }
  getDrillBarEl(): HTMLElement | null { return this.dom?.drillBarEl ?? null; }
  getPageTabsEl(): HTMLElement | null { return this.dom?.pageTabsEl ?? null; }
  getMountedWidgets(): Map<string, MountedWidget> { return this.mountedWidgets; }
  setBookmarkFormOpen(open: boolean): void { this.bookmarkFormOpen = open; }

  setShowToolbar(show: boolean): void {
    if (this.showToolbar === show) return;
    this.showToolbar = show;
    if (!this.dom) return;
    if (show) {
      if (!this.dom.toolbarEl) {
        this.dom.toolbarEl = document.createElement('header');
        this.dom.toolbarEl.className = 'pd-toolbar';
        this.dom.rootEl.insertBefore(this.dom.toolbarEl, this.dom.rootEl.firstChild);
      }
      const { config, mode } = this.host.store.getState();
      this.renderToolbar(config, mode);
    } else if (this.dom.toolbarEl) {
      this.dom.toolbarEl.remove();
      this.dom.toolbarEl = null;
    }
  }

  mount(target: HTMLElement | string): void {
    const container = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
    if (!container) throw new Error(`PallattuDeck mount target not found: ${String(target)}`);
    if (this.dom) this.unmount();
    this.host.saveCoordinator.resume();
    this.dom = createDeckDomScaffold(this.showToolbar, () => this.host.explainController.close(false));
    this.applyTheme(this.host.store.getConfig());
    this.dom.rootEl.addEventListener('keydown', this.handleRootKeyDown);
    this.host.explainController.attachElements(this.dom.explainBackdropEl, this.dom.explainDrawerEl);
    container.appendChild(this.dom.rootEl);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.resizeRafId !== null) cancelAnimationFrame(this.resizeRafId);
        this.resizeRafId = requestAnimationFrame(() => {
          this.resizeRafId = null;
          if (!this.dom) return;
          if (this.host.getLayoutViewport() === 'auto') {
            const baseCols = this.host.store.getConfig().layout.columns;
            const nextCols = computeResponsiveColumns(this.dom.gridEl.clientWidth, baseCols);
            if (this.activeColumns !== nextCols) {
              this.activeColumns = nextCols;
              this.render({ skipInspector: true });
              return;
            }
          }
          for (const mounted of this.mountedWidgets.values()) mounted.instance?.resize?.();
        });
      });
      this.resizeObserver.observe(this.dom.gridEl);
    }

    this.layoutController = new GridInteractionController({
      container: this.dom.gridEl,
      metrics: this.host.store.getConfig().layout,
      enabled: this.host.store.getMode() === 'edit',
      itemSelector: '.pd-widget',
      itemIdAttribute: 'data-widget-id',
      dragHandleSelector: '[data-pd-drag-handle]',
      resizeHandleSelector: '[data-pd-resize-handle]',
      getItems: () => this.toLayoutItems(),
      onPreview: (items) => applyDeckPreviewLayout(this.mountedWidgets, items),
      onCommit: (items) => {
        const patch: Record<string, { x: number; y: number; w: number; h: number }> = {};
        for (const item of items) patch[item.id] = { x: item.x, y: item.y, w: item.w, h: item.h };
        this.host.store.updateWidgetPositions(patch);
        this.host.events.emit('change', { config: this.host.store.getConfig() });
      },
    });
    this.unsubscribeStore = this.host.store.subscribe(() => this.render());
    this.render();
  }

  unmount(): void {
    this.unsubscribeStore?.();
    this.layoutController?.destroy();
    this.expandBackdropEl?.remove();
    this.host.explainController.unmount();
    if (this.resizeRafId !== null) cancelAnimationFrame(this.resizeRafId);
    this.resizeObserver?.disconnect();
    this.unsubscribeStore = this.layoutController = this.expandBackdropEl = this.expandedWidgetId = this.resizeRafId = this.resizeObserver = null;
    this.appliedThemeProps = [];
    this.lastThemeSignature = '';
    for (const mounted of this.mountedWidgets.values()) mounted.instance?.destroy?.();
    this.mountedWidgets.clear();
    for (const groupCtrl of this.chartSyncGroups.values()) groupCtrl.destroy();
    this.chartSyncGroups.clear();
    this.dom?.rootEl.removeEventListener('keydown', this.handleRootKeyDown);
    this.dom?.rootEl.remove();
    this.dom = null;
  }

  refreshWidget(id: string): void {
    const widget = this.host.store.getConfig().widgets.find((w) => w.id === id);
    const mounted = this.mountedWidgets.get(id);
    if (!widget || !mounted) return;
    const dsId = widget.query?.datasetId ?? widget.datasetId;
    if (dsId) this.host.dataFacade.invalidateDatasetQueryCacheForWidget(dsId);
    mounted.instance?.update?.(widget, this.host.store.getMode());
    this.announce(`Refreshed ${widget.title} widget.`);
  }

  toggleExpandWidget(id: string): void {
    if (this.expandedWidgetId === id) {
      this.collapseExpandedWidget(true);
      return;
    }
    if (this.expandedWidgetId) this.collapseExpandedWidget(false);
    const mounted = this.mountedWidgets.get(id);
    if (!mounted || !this.dom) return;
    this.expandedWidgetId = id;
    if (!this.expandBackdropEl) {
      this.expandBackdropEl = document.createElement('div');
      this.expandBackdropEl.className = 'pd-expand-backdrop';
      this.expandBackdropEl.addEventListener('click', () => this.collapseExpandedWidget(true));
      this.dom.rootEl.appendChild(this.expandBackdropEl);
    }
    syncExpandButton(mounted, true);
    requestAnimationFrame(() => mounted.instance?.resize?.());
  }

  collapseExpandedWidget(restoreFocus: boolean): void {
    const prevId = this.expandedWidgetId;
    this.expandedWidgetId = null;
    this.expandBackdropEl?.remove();
    this.expandBackdropEl = null;
    if (!prevId) return;
    const mounted = this.mountedWidgets.get(prevId);
    if (!mounted) return;
    syncExpandButton(mounted, false);
    if (restoreFocus) mounted.cardEl.querySelector<HTMLButtonElement>('.pd-widget-expand')?.focus();
    requestAnimationFrame(() => mounted.instance?.resize?.());
  }

  resizeMountedWidgetsAsync(): void {
    requestAnimationFrame(() => {
      for (const mounted of this.mountedWidgets.values()) mounted.instance?.resize?.();
    });
  }

  toLayoutItems(): LayoutItem[] { return buildDeckLayoutItems(this.host.store.getConfig()); }

  announce(message: string): void {
    if (!this.dom) return;
    this.dom.liveRegionEl.textContent = '';
    this.dom.liveRegionEl.textContent = message;
  }

  render(options?: { skipInspector?: boolean }): void {
    const dom = this.dom;
    if (!dom) return;
    const renderBookmarkBar = (cfg: DeckConfig, mode: DeckMode): void =>
      renderDeckBookmarkBar(dom.bookmarkBarEl, cfg, mode, this.bookmarkFormOpen, {
        onApplyBookmark: (id) => { this.host.onApplyBookmark(id); },
        onRemoveBookmark: (id) => { this.host.onRemoveBookmark(id); },
        onSaveBookmark: (name) => { this.host.onSaveBookmark({ name }); },
        onSetBookmarkFormOpen: (open) => {
          this.bookmarkFormOpen = open;
          renderBookmarkBar(this.host.store.getConfig(), this.host.store.getMode());
        },
      });
    renderDeckWorkspace({
      rootEl: dom.rootEl,
      gridEl: dom.gridEl,
      toolbarEl: dom.toolbarEl,
      bookmarkBarEl: dom.bookmarkBarEl,
      pageTabsEl: dom.pageTabsEl,
      compositionBarEl: dom.compositionBarEl,
      drillBarEl: dom.drillBarEl,
      paramBarEl: dom.paramBarEl,
      filterBarEl: dom.filterBarEl,
      formulaBarEl: dom.formulaBarEl,
      inspectorEl: dom.inspectorEl,
      state: this.host.store.getState(),
      layoutViewport: this.host.getLayoutViewport(),
      printPreview: this.host.isPrintPreview(),
      showFormulaBar: this.host.showFormulaBar,
      skipInspector: Boolean(options?.skipInspector),
      dataFacade: this.host.dataFacade,
      layoutController: this.layoutController,
      mountedWidgets: this.mountedWidgets,
      setActiveColumns: (columns) => { this.activeColumns = columns; },
      applyTheme: (cfg) => this.applyTheme(cfg),
      getActivePageId: this.host.getActivePageId,
      getConfig: () => this.host.store.getConfig(),
      getRelationships: () => this.host.dataEngine.getRelationships(),
      renderToolbar: (cfg, mode) => this.renderToolbar(cfg, mode),
      renderBookmarkBar,
      renderPageTabs: (cfg, mode) =>
        renderDeckPageTabs(dom.pageTabsEl, cfg, this.host.getActivePageId(), mode, {
          onSelectPage: this.host.onSetActivePage,
          onAddPage: (title) => { this.host.onAddPage(title); },
        }),
      renderDrillBar: (cfg) =>
        renderDeckDrillBar(dom.drillBarEl, cfg, this.host.getNavigationStack(), this.host.getActivePageId(), {
          onNavigateBack: () => { this.host.onNavigateBack(); },
          onResetNavigationPath: this.host.onResetNavigationPath,
        }),
      renderWidgets: (resolved, mode, selId, cols, groups, sheets) =>
        renderDeckWidgetsGrid(this.getWidgetHostDeps(), resolved, mode, selId, cols, groups, sheets),
      onViewportChange: this.host.onSetLayoutViewport,
      onTogglePrintPreview: () => this.host.onSetPrintPreview(!this.host.isPrintPreview()),
      onAddSection: this.host.onAddSection,
      onParameterChange: this.host.onSetParameterValue,
      onResetParameters: this.host.onResetParameters,
      onAddParameter: this.host.onAddParameter,
      onRemoveParameter: this.host.onRemoveParameter,
      onSetFilters: this.host.onSetFilters,
      onClearFilters: this.host.onClearFilters,
      onAddFilterControl: this.host.onAddFilterControl,
      onRemoveFilterControl: this.host.onRemoveFilterControl,
      onUpdateWidget: this.host.onUpdateWidget,
      onAddAction: this.host.onAddAction,
      onRemoveAction: this.host.onRemoveAction,
      onAddRelationship: this.host.onAddRelationship,
      previewQuery: (spec) => {
        try {
          return { ok: true as const, result: this.host.dataEngine.query(spec) };
        } catch (err) {
          return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
        }
      },
      onDuplicateWidget: (widgetId) => { this.host.onDuplicateWidget(widgetId); },
      onRemoveWidgetWithFocusRestore: (widgetId) => this.removeWidgetWithFocusRestore(widgetId),
      onCloseInspector: () => {
        const prevId = this.host.store.getState().selectedWidgetId;
        this.host.store.selectWidget(null);
        this.host.events.emit('widgetSelect', { widgetId: null });
        if (prevId) this.mountedWidgets.get(prevId)?.cardEl.focus();
      },
    });
  }

  renderToolbar(config: DeckConfig, mode: DeckMode): void {
    if (!this.dom?.toolbarEl) return;
    renderDeckToolbar(
      this.dom.toolbarEl,
      {
        config,
        mode,
        messages: this.host.messages,
        capabilities: this.host.capabilities,
        widgetDefinitions: this.host.registry.list(),
        canUndo: this.host.store.canUndo,
        canRedo: this.host.store.canRedo,
        saveStatus: this.host.saveCoordinator.getStatus(),
        hasOnSave: this.host.hasOnSave,
      },
      {
        onClearFilters: () => this.host.onSetFilters([]),
        onAddWidgetOfType: (type) => {
          const added = this.host.onAddWidget(buildDefaultWidgetInput(type, this.host.registry, this.host.dataEngine));
          this.host.store.selectWidget(added.id);
          this.host.events.emit('widgetSelect', { widgetId: added.id });
        },
        onUndo: () => { this.host.onUndo(); },
        onRedo: () => { this.host.onRedo(); },
        onToggleMode: this.host.onSetMode,
        onSave: () => {
          void this.host.onSave().catch(() => {
            // The save coordinator has already reported the failure.
          });
        },
      }
    );
  }

  private applyTheme(config: DeckConfig): void {
    if (!this.dom) return;
    const resolved = resolveThemeAppearance(config.theme, config.themeTokens, config.density);
    this.dom.rootEl.dataset.theme = resolved.base;
    this.dom.rootEl.dataset.themeName = resolved.themeName;
    this.dom.rootEl.dataset.density = resolved.density;
    if (this.host.dir) this.dom.rootEl.setAttribute('dir', this.host.dir);
    else this.dom.rootEl.removeAttribute('dir');
    this.appliedThemeProps = applyThemeTokensToElement(this.dom.rootEl, resolved.tokens, this.appliedThemeProps);
    const sig = JSON.stringify(resolved);
    if (this.lastThemeSignature && this.lastThemeSignature !== sig) {
      for (const mounted of this.mountedWidgets.values()) mounted.instance?.resize?.();
    }
    this.lastThemeSignature = sig;
  }

  private getWidgetHostDeps(): DeckWidgetHostDeps {
    return {
      getRegistry: () => this.host.registry,
      getMode: () => this.host.store.getMode(),
      getConfig: () => this.host.store.getConfig(),
      getSelectedWidgetId: () => this.host.store.getState().selectedWidgetId,
      getGridEl: () => this.dom?.gridEl ?? null,
      getLayoutViewport: this.host.getLayoutViewport,
      isPrintPreview: this.host.isPrintPreview,
      getMountedWidgets: () => this.mountedWidgets,
      getWidgetStates: this.host.getWidgetStates,
      hasAsyncMeta: (dsId) => this.host.dataFacade.hasAsyncMeta(dsId),
      isWidgetExplainable: this.host.isWidgetExplainable,
      getParameterValues: this.host.getParameterValues,
      setParameterValue: this.host.onSetParameterValue,
      getDataset: (id) => this.host.dataFacade.getDataset(id),
      isAsyncDataset: (id) => this.host.dataFacade.isAsyncDataset(id),
      query: (spec, widgetId) => this.host.dataFacade.query(spec, widgetId),
      queryAsync: (spec, widgetId, signal) => this.host.dataFacade.queryAsync(spec, widgetId, signal),
      explainWidgetMetric: (widgetId, opts) => { this.host.onExplainWidgetMetric(widgetId, opts); },
      refreshWidget: (widgetId) => this.refreshWidget(widgetId),
      toggleExpandWidget: (widgetId) => this.toggleExpandWidget(widgetId),
      duplicateWidget: this.host.onDuplicateWidget,
      removeWidgetWithFocusRestore: (widgetId) => this.removeWidgetWithFocusRestore(widgetId),
      selectWidget: (widgetId) => {
        this.host.store.selectWidget(widgetId);
        this.host.events.emit('widgetSelect', { widgetId });
      },
      updateWidget: this.host.onUpdateWidget,
      setFilters: this.host.onSetFilters,
      executeWidgetActions: this.host.onExecuteWidgetActions,
      emitDrillThrough: this.host.onEmitDrillThrough,
      updateWidgetPositions: (updates) => this.host.store.updateWidgetPositions(updates),
      moveWidgetInNarrowLayout: (id, delta) => { this.host.onMoveWidgetInNarrowLayout(id, delta); },
      toggleWidgetNarrowHidden: (id) => { this.host.onToggleWidgetNarrowHidden(id); },
      toggleSectionCollapsed: (sectionId) => { this.host.onToggleSectionCollapsed(sectionId); },
      attachChartSync: (group, target, widgetId) => this.attachChartSyncToGroup(group, target as ChartSyncTarget, widgetId),
      announce: (message) => this.announce(message),
    };
  }

  private attachChartSyncToGroup(group: string, target: ChartSyncTarget, widgetId: string): () => void {
    const key = group.trim();
    if (!key) return () => {};
    let ctrl = this.chartSyncGroups.get(key);
    if (!ctrl) {
      ctrl = createChartSync();
      this.chartSyncGroups.set(key, ctrl);
    }
    const detach = ctrl.attach(target, widgetId);
    return () => {
      detach();
      if (ctrl && ctrl.getMemberIds().length === 0) {
        ctrl.destroy();
        if (this.chartSyncGroups.get(key) === ctrl) this.chartSyncGroups.delete(key);
      }
    };
  }

  private removeWidgetWithFocusRestore(widgetId: string): void {
    const widgets = this.host.store.getConfig().widgets;
    const removedIdx = widgets.findIndex((w) => w.id === widgetId);
    const removedTitle = widgets[removedIdx]?.title ?? widgetId;
    const nextWidgetId = widgets[removedIdx + 1]?.id ?? widgets[removedIdx - 1]?.id ?? null;
    this.host.onRemoveWidget(widgetId);
    this.announce(`Removed ${removedTitle} widget.`);
    if (nextWidgetId) this.mountedWidgets.get(nextWidgetId)?.cardEl.focus();
    else this.dom?.toolbarEl?.querySelector<HTMLElement>('[data-pd-focus-key="add-widget"]')?.focus();
  }

  private handleRootKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    if (this.host.explainController.hasOpenExplanation()) {
      event.preventDefault();
      this.host.explainController.close(true);
      return;
    }
    if (this.expandedWidgetId) {
      event.preventDefault();
      this.collapseExpandedWidget(true);
      return;
    }
    if (this.host.store.getMode() !== 'edit') return;
    const selectedId = this.host.store.getState().selectedWidgetId;
    if (!selectedId) return;
    event.preventDefault();
    this.host.store.selectWidget(null);
    this.host.events.emit('widgetSelect', { widgetId: null });
    this.announce('Closed widget settings.');
    this.mountedWidgets.get(selectedId)?.cardEl.focus();
  };
}
