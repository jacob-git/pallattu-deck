import type { LayoutItem } from '@pallattu/layout';
import { computeKeyboardNudgeLayout } from './action-executor.js';
import type { PaginatedSheet } from './composition.js';
import type {
  DeckConfig,
  DeckDrillThroughEvent,
  DeckLayoutViewport,
  DeckMode,
  DeckParameterValue,
  DeckSectionConfig,
  FilterRule,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  WidgetConfig,
} from './types.js';
import { renderDeckGrid, type ResolvedWidgetRenderEntry } from '../ui/grid-renderer.js';
import {
  applyWidgetCardDecorations,
  mountWidgetCard,
  updateWidgetCardChrome,
  type MountedWidget,
} from '../ui/widget-card.js';
import type { WidgetRegistry } from '../widgets/registry.js';

export interface DeckWidgetHostDeps {
  getRegistry: () => WidgetRegistry;
  getMode: () => DeckMode;
  getConfig: () => DeckConfig;
  getSelectedWidgetId: () => string | null;
  getGridEl: () => HTMLElement | null;
  getLayoutViewport: () => DeckLayoutViewport;
  isPrintPreview: () => boolean;
  getMountedWidgets: () => Map<string, MountedWidget>;
  getWidgetStates: () => Map<string, Record<string, unknown>>;
  hasAsyncMeta: (datasetId: string) => boolean;
  isWidgetExplainable: (widget: WidgetConfig) => boolean;
  getParameterValues: () => Record<string, DeckParameterValue>;
  setParameterValue: (paramId: string, val: DeckParameterValue) => void;
  getDataset: (id: string) => RegisteredDataset | undefined;
  isAsyncDataset: (id: string) => boolean;
  query: (spec: QuerySpec, widgetId?: string) => QueryResult;
  queryAsync: (spec: QuerySpec, widgetId?: string, signal?: AbortSignal) => Promise<QueryResult>;
  explainWidgetMetric: (
    widgetId: string,
    opts: {
      triggerEl?: HTMLElement | null;
      measureField?: string;
      groupValues?: Record<string, unknown>;
      title?: string;
    }
  ) => void;
  refreshWidget: (widgetId: string) => void;
  toggleExpandWidget: (widgetId: string) => void;
  duplicateWidget: (widgetId: string) => WidgetConfig | null;
  removeWidgetWithFocusRestore: (widgetId: string) => void;
  selectWidget: (widgetId: string | null) => void;
  updateWidget: (widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>) => void;
  setFilters: (filters: FilterRule[]) => void;
  executeWidgetActions: (
    widgetId: string,
    trigger: 'select' | 'drillThrough',
    detail: Omit<DeckDrillThroughEvent, 'widgetId'>
  ) => boolean;
  emitDrillThrough: (event: DeckDrillThroughEvent) => void;
  updateWidgetPositions: (updates: Record<string, WidgetConfig['position']>) => void;
  moveWidgetInNarrowLayout: (id: string, delta: -1 | 1) => void;
  toggleWidgetNarrowHidden: (id: string) => void;
  toggleSectionCollapsed: (sectionId: string) => void;
  attachChartSync?: (group: string, target: unknown, widgetId: string) => () => void;
  announce: (message: string) => void;
}

export function applyDeckGridPosition(cardEl: HTMLElement, widget: WidgetConfig): void {
  const { x, y, w, h } = widget.position;
  cardEl.style.gridColumn = `${x + 1} / span ${w}`;
  cardEl.style.gridRow = `${y + 1} / span ${h}`;
}

export function buildDeckLayoutItems(config: DeckConfig): LayoutItem[] {
  return config.widgets.map((widget) => ({
    id: widget.id,
    x: widget.position.x,
    y: widget.position.y,
    w: widget.position.w,
    h: widget.position.h,
    minW: widget.position.minW,
    minH: widget.position.minH,
  }));
}

export function applyDeckPreviewLayout(
  mountedWidgets: Map<string, MountedWidget>,
  items: LayoutItem[]
): void {
  for (const item of items) {
    const mounted = mountedWidgets.get(item.id);
    if (!mounted) continue;
    mounted.cardEl.style.gridColumn = `${item.x + 1} / span ${item.w}`;
    mounted.cardEl.style.gridRow = `${item.y + 1} / span ${item.h}`;
    mounted.instance?.resize?.();
  }
}

export function nudgeDeckWidgetByKeyboard(
  deps: DeckWidgetHostDeps,
  widgetId: string,
  dx: number,
  dy: number,
  resize: boolean
): void {
  const config = deps.getConfig();
  const result = computeKeyboardNudgeLayout(
    config.widgets,
    widgetId,
    config.layout.columns,
    dx,
    dy,
    resize
  );
  if (!result) return;
  deps.updateWidgetPositions(result.updates);
  const updated = result.updates[widgetId];
  if (updated) {
    deps.announce(
      resize
        ? `Resized ${result.widget.title} to ${updated.w} columns by ${updated.h} rows.`
        : `Moved ${result.widget.title} to column ${updated.x + 1}, row ${updated.y + 1}.`
    );
  }
  deps.getMountedWidgets().get(widgetId)?.cardEl.focus();
}

export function createDeckMountedWidgetCard(
  deps: DeckWidgetHostDeps,
  widget: WidgetConfig,
  mode: DeckMode
): MountedWidget {
  return mountWidgetCard(
    widget,
    mode,
    deps.getRegistry().get(widget.type),
    deps.getWidgetStates().get(widget.id),
    {
      getMode: () => deps.getMode(),
      getConfig: () => deps.getConfig(),
      getParameterValues: () => deps.getParameterValues(),
      setParameterValue: (paramId, val) => deps.setParameterValue(paramId, val),
      getDataset: (id) => deps.getDataset(id),
      isAsyncDataset: (id) => deps.isAsyncDataset(id),
      query: (spec, widgetId) => deps.query(spec, widgetId),
      queryAsync: (spec, widgetId, signal) => deps.queryAsync(spec, widgetId, signal),
      isWidgetExplainable: (w) => deps.isWidgetExplainable(w),
      onExplainWidget: (widgetId, triggerEl) =>
        deps.explainWidgetMetric(widgetId, { triggerEl }),
      onExplainSubtotal: (w, subCtx) => {
        if (!deps.isWidgetExplainable(w)) return;
        deps.explainWidgetMetric(w.id, {
          measureField: subCtx.columnKey || undefined,
          groupValues: { [subCtx.groupField]: subCtx.groupValue },
          title: `${w.title} (${subCtx.groupField}: ${String(subCtx.groupValue)})`,
        });
      },
      onRefreshWidget: (widgetId) => deps.refreshWidget(widgetId),
      onToggleExpandWidget: (widgetId) => deps.toggleExpandWidget(widgetId),
      onDuplicateWidget: (widgetId) => deps.duplicateWidget(widgetId),
      onRemoveWidget: (widgetId) => deps.removeWidgetWithFocusRestore(widgetId),
      onSelectWidget: (widgetId) => deps.selectWidget(widgetId),
      onNudgeWidget: (widgetId, dx, dy, resize) =>
        nudgeDeckWidgetByKeyboard(deps, widgetId, dx, dy, resize),
      onUpdateWidget: (widgetId, patch) => deps.updateWidget(widgetId, patch),
      onSetFilters: (filters) => deps.setFilters(filters),
      onEmitSelect: (widgetId, detail) => {
        deps.executeWidgetActions(widgetId, 'select', detail);
      },
      onEmitDrillThrough: (w, detail) => {
        const hasDrillAction = deps.executeWidgetActions(w.id, 'drillThrough', detail);
        const event: DeckDrillThroughEvent = { widgetId: w.id, ...detail };
        deps.emitDrillThrough(event);
        if (!hasDrillAction && deps.isWidgetExplainable(w)) {
          deps.explainWidgetMetric(w.id, {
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
      attachChartSync: deps.attachChartSync,
      announce: (message) => deps.announce(message),
    }
  );
}

export function ensureDeckMountedWidgetCard(
  deps: DeckWidgetHostDeps,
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
  const mountedWidgets = deps.getMountedWidgets();
  let mounted = mountedWidgets.get(widget.id);

  if (mounted && mounted.type !== widget.type) {
    mounted.instance?.destroy?.();
    mounted.cardEl.remove();
    mountedWidgets.delete(widget.id);
    mounted = undefined;
  }

  if (!mounted) {
    mounted = createDeckMountedWidgetCard(deps, widget, mode);
    mountedWidgets.set(widget.id, mounted);
  } else {
    const dsId = widget.query?.datasetId ?? widget.datasetId;
    updateWidgetCardChrome(mounted.cardEl, widget, mode, selectedWidgetId, {
      explainable: deps.isWidgetExplainable(widget),
      isAsync: Boolean(dsId && deps.hasAsyncMeta(dsId)),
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
      onMoveNarrow: (id, delta) => deps.moveWidgetInNarrowLayout(id, delta),
      onToggleNarrowHidden: (id) => deps.toggleWidgetNarrowHidden(id),
    }
  );
  return mounted;
}

export function renderDeckWidgetsGrid(
  deps: DeckWidgetHostDeps,
  resolvedWidgets: ResolvedWidgetRenderEntry[],
  mode: DeckMode,
  selectedWidgetId: string | null,
  effectiveColumns: number,
  visibleGroups: Array<{ section: DeckSectionConfig | null; widgets: WidgetConfig[] }>,
  previewSheets: PaginatedSheet[]
): void {
  const gridEl = deps.getGridEl();
  if (!gridEl) return;
  const config = deps.getConfig();
  renderDeckGrid(gridEl, {
    config,
    resolvedWidgets,
    mode,
    selectedWidgetId,
    effectiveColumns,
    layoutViewport: deps.getLayoutViewport(),
    printPreview: deps.isPrintPreview(),
    visibleGroups,
    previewSheets,
    mountedWidgets: deps.getMountedWidgets(),
    widgetStates: deps.getWidgetStates(),
    layoutItems: buildDeckLayoutItems(config),
    ensureMountedWidgetCard: (entry, opts) =>
      ensureDeckMountedWidgetCard(deps, entry, mode, selectedWidgetId, opts),
    applyGridPosition: (cardEl, widget) => applyDeckGridPosition(cardEl, widget),
    onToggleSectionCollapsed: (sectionId) => deps.toggleSectionCollapsed(sectionId),
  });
}
