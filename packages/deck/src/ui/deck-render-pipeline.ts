import { computeResponsiveColumns, type GridInteractionController } from '@pallattu/layout';
import {
  computePaginatedPages,
  groupWidgetsBySection,
  type PaginatedSheet,
} from '../core/composition.js';
import type { DeckDataFacade } from '../core/deck-data-facade.js';
import {
  evaluateVisibilityRule,
  resolveParameterValues,
  resolveWidgetWithParameters,
} from '../core/parameters.js';
import type {
  DatasetRelationship,
  DeckActionConfig,
  DeckConfig,
  DeckLayoutViewport,
  DeckMode,
  DeckSectionConfig,
  FilterControlConfig,
  FilterRule,
  QueryResult,
  QuerySpec,
  WidgetConfig,
} from '../core/types.js';
import { renderCompositionBar } from './composition-bar.js';
import { renderFilterBar } from './filter-bar.js';
import { renderDeckFormulaBar } from './formula-bar.js';
import type { ResolvedWidgetRenderEntry } from './grid-renderer.js';
import { renderInspector } from './inspector.js';
import { renderParameterBar } from './parameter-bar.js';
import type { MountedWidget } from './widget-card.js';

export interface DeckRenderWorkspaceDeps {
  rootEl: HTMLElement | null;
  gridEl: HTMLElement | null;
  toolbarEl: HTMLElement | null;
  bookmarkBarEl: HTMLElement | null;
  pageTabsEl: HTMLElement | null;
  compositionBarEl: HTMLElement | null;
  drillBarEl: HTMLElement | null;
  paramBarEl: HTMLElement | null;
  filterBarEl: HTMLElement | null;
  formulaBarEl: HTMLElement | null;
  inspectorEl: HTMLElement | null;
  state: { config: DeckConfig; mode: DeckMode; selectedWidgetId: string | null };
  layoutViewport: DeckLayoutViewport;
  printPreview: boolean;
  showFormulaBar: boolean;
  skipInspector: boolean;
  dataFacade: DeckDataFacade;
  layoutController: GridInteractionController | null;
  mountedWidgets: Map<string, MountedWidget>;
  setActiveColumns: (columns: number) => void;
  applyTheme: (config: DeckConfig) => void;
  getActivePageId: () => string | null;
  getConfig: () => DeckConfig;
  getRelationships: () => DatasetRelationship[];
  renderToolbar: (config: DeckConfig, mode: DeckMode) => void;
  renderBookmarkBar: (config: DeckConfig, mode: DeckMode) => void;
  renderPageTabs: (config: DeckConfig, mode: DeckMode) => void;
  renderDrillBar: (config: DeckConfig) => void;
  renderWidgets: (
    resolvedWidgets: ResolvedWidgetRenderEntry[],
    mode: DeckMode,
    selectedWidgetId: string | null,
    effectiveColumns: number,
    visibleGroups: Array<{ section: DeckSectionConfig | null; widgets: WidgetConfig[] }>,
    previewSheets: PaginatedSheet[]
  ) => void;
  onViewportChange: (vp: DeckLayoutViewport) => void;
  onTogglePrintPreview: () => void;
  onAddSection: (section: DeckSectionConfig) => void;
  onParameterChange: (paramId: string, value: string | number | boolean) => void;
  onResetParameters: () => void;
  onAddParameter: (param: NonNullable<DeckConfig['parameters']>[number]) => void;
  onRemoveParameter: (paramId: string) => void;
  onSetFilters: (filters: FilterRule[]) => void;
  onClearFilters: () => void;
  onAddFilterControl: (control: FilterControlConfig) => void;
  onRemoveFilterControl: (controlId: string) => void;
  onUpdateWidget: (widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>) => void;
  onAddAction: (action: DeckActionConfig) => void;
  onRemoveAction: (actionId: string) => void;
  onAddRelationship: (rel: DatasetRelationship) => void;
  previewQuery: (spec: QuerySpec) => { ok: true; result: QueryResult } | { ok: false; error: string };
  onDuplicateWidget: (widgetId: string) => void;
  onRemoveWidgetWithFocusRestore: (widgetId: string) => void;
  onCloseInspector: () => void;
}

/** Renders the Studio chrome bars, responsive grid/sections, formula bar, and inspector. */
export function renderDeckWorkspace(deps: DeckRenderWorkspaceDeps): void {
  if (!deps.rootEl || !deps.gridEl) return;

  const { config, mode, selectedWidgetId } = deps.state;
  deps.rootEl.dataset.mode = mode;
  deps.applyTheme(config);

  const autoColumns = computeResponsiveColumns(deps.gridEl.clientWidth, config.layout.columns);
  const effectiveColumns =
    deps.layoutViewport === 'narrow'
      ? 1
      : deps.layoutViewport === 'desktop'
        ? config.layout.columns
        : autoColumns;
  deps.setActiveColumns(effectiveColumns);

  if (
    deps.layoutViewport === 'narrow' ||
    (deps.layoutViewport === 'auto' && effectiveColumns === 1)
  ) {
    deps.rootEl.dataset.pdViewport = 'narrow';
  } else if (deps.layoutViewport === 'desktop') {
    deps.rootEl.dataset.pdViewport = 'desktop';
  } else {
    delete deps.rootEl.dataset.pdViewport;
  }

  if (deps.printPreview) {
    deps.rootEl.dataset.pdPrintPreview = 'true';
  } else {
    delete deps.rootEl.dataset.pdPrintPreview;
  }

  deps.gridEl.style.setProperty('--pd-columns', String(effectiveColumns));
  deps.gridEl.style.setProperty('--pd-row-height', `${config.layout.rowHeight}px`);
  deps.gridEl.style.setProperty('--pd-gap', `${config.layout.gap}px`);

  const resolvedParams = resolveParameterValues(config.parameters, config.parameterValues);
  const activePageId = deps.getActivePageId();
  const defaultPageId = config.pages?.[0]?.id ?? null;
  const pageSections = (config.sections ?? []).filter(
    (s) => !activePageId || (s.pageId ?? defaultPageId) === activePageId
  );
  const hasPageSections = pageSections.length > 0;

  deps.layoutController?.setMetrics({ ...config.layout, columns: effectiveColumns });
  deps.layoutController?.setEnabled(
    mode === 'edit' && effectiveColumns > 1 && !deps.printPreview && !hasPageSections
  );

  if (deps.toolbarEl) deps.renderToolbar(config, mode);
  if (deps.bookmarkBarEl) deps.renderBookmarkBar(config, mode);
  if (deps.pageTabsEl) deps.renderPageTabs(config, mode);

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
    deps.printPreview || config.pagination
      ? computePaginatedPages({
          title: config.title,
          sections: visibleGroups,
          pagination: config.pagination,
        })
      : [];

  if (deps.compositionBarEl) {
    renderCompositionBar(deps.compositionBarEl, config, {
      mode,
      viewport: deps.layoutViewport,
      printPreview: deps.printPreview,
      pageCount: previewSheets.length || 1,
      onViewportChange: deps.onViewportChange,
      onTogglePrintPreview: deps.onTogglePrintPreview,
      onPrint: () => {
        if (typeof window !== 'undefined' && typeof window.print === 'function') {
          window.print();
        }
      },
      onAddSection: () => {
        const count = (deps.getConfig().sections ?? []).length + 1;
        deps.onAddSection({
          id: `sec-${Date.now().toString(36)}-${count}`,
          title: `Section ${count}`,
          ...(activePageId ? { pageId: activePageId } : {}),
          collapsible: true,
        });
      },
    });
  }

  if (deps.drillBarEl) deps.renderDrillBar(config);

  if (deps.paramBarEl) {
    renderParameterBar(deps.paramBarEl, config.parameters ?? [], resolvedParams, {
      mode,
      onParameterChange: deps.onParameterChange,
      onResetParameters: deps.onResetParameters,
      onAddParameter: deps.onAddParameter,
      onRemoveParameter: deps.onRemoveParameter,
    });
  }

  if (deps.filterBarEl) {
    renderFilterBar(
      deps.filterBarEl,
      config.filterControls ?? [],
      config.filters,
      {
        mode,
        datasets: deps.dataFacade.listAllDatasets(),
        getDistinctValues: (datasetId, field) =>
          deps.dataFacade.getFilterBarDistinctValues(datasetId, field),
        onFilterChange: (controlId, rule) => {
          const next = deps.getConfig().filters.filter((f) => f.id !== controlId);
          if (rule) {
            next.push({
              ...rule,
              provenance: rule.provenance ?? { source: 'filter-bar' },
            });
          }
          deps.onSetFilters(next);
        },
        onRemoveActiveFilter: (rule) => {
          const next = deps
            .getConfig()
            .filters.filter((f) => f !== rule && (!rule.id || f.id !== rule.id));
          deps.onSetFilters(next);
        },
        onClearAllFilters: deps.onClearFilters,
        onAddFilterControl: deps.onAddFilterControl,
        onRemoveFilterControl: deps.onRemoveFilterControl,
      }
    );
  }

  const selectedWidget =
    mode === 'edit' && selectedWidgetId
      ? config.widgets.find((w) => w.id === selectedWidgetId) ?? null
      : null;

  if (deps.formulaBarEl && !deps.skipInspector) {
    renderDeckFormulaBar(
      deps.formulaBarEl,
      {
        enabled: deps.showFormulaBar,
        mode,
        widget: selectedWidget,
        datasets: deps.dataFacade.listAllDatasets(),
        relationships: deps.getRelationships(),
      },
      {
        onUpdateWidget: deps.onUpdateWidget,
      }
    );
  }

  deps.renderWidgets(
    resolvedWidgets,
    mode,
    selectedWidgetId,
    effectiveColumns,
    visibleGroups,
    previewSheets
  );

  if (deps.inspectorEl && !deps.skipInspector) {
    renderInspector(deps.inspectorEl, selectedWidget, {
      datasets: deps.dataFacade.listAllDatasets(),
      relationships: deps.getRelationships(),
      pages: config.pages ?? [],
      sections: pageSections,
      parameters: config.parameters ?? [],
      actions: config.actions ?? [],
      onAddAction: deps.onAddAction,
      onRemoveAction: deps.onRemoveAction,
      onAddRelationship: deps.onAddRelationship,
      previewQuery: deps.previewQuery,
      onUpdate: deps.onUpdateWidget,
      onDuplicate: deps.onDuplicateWidget,
      onRemove: deps.onRemoveWidgetWithFocusRestore,
      onClose: deps.onCloseInspector,
    });
  }
}
