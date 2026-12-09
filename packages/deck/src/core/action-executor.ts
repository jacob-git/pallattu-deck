import type { DataEngine } from '@pallattu/data';
import { moveItem, resizeItem, type LayoutItem } from '@pallattu/layout';
import type { WidgetRegistry } from '../widgets/registry.js';
import { buildActionFilters, mergeActionFilters, resolveMatchingActions } from './actions.js';
import { cloneConfig } from './config.js';
import type {
  DeckActionConfig,
  DeckActionExecutedEvent,
  DeckActionTrigger,
  DeckConfig,
  DeckDrillThroughEvent,
  DeckNavigationEntry,
  FilterRule,
  WidgetConfig,
} from './types.js';

export interface ActionExecutionDeps {
  getConfig: () => DeckConfig;
  getActivePageId: () => string | null;
  getNavigationStack: () => DeckNavigationEntry[];
  pushNavigationEntry: (entry: DeckNavigationEntry) => void;
  setFilters: (filters: FilterRule[]) => void;
  setActivePageWithFilters: (pageId: string, filters: FilterRule[]) => void;
  emitFilterChange: (filters: FilterRule[]) => void;
  emitNavigationChange: (activePageId: string) => void;
  emitChange: () => void;
  emitActionExecuted: (event: DeckActionExecutedEvent) => void;
  announce: (message: string) => void;
}

export function executeDeckWidgetActions(
  widgetId: string,
  trigger: DeckActionTrigger,
  payload: Omit<DeckDrillThroughEvent, 'widgetId'>,
  deps: ActionExecutionDeps
): boolean {
  const cfg = deps.getConfig();
  const matched = resolveMatchingActions(cfg.actions, widgetId, trigger);
  if (matched.length === 0) return false;
  let executedAny = false;
  for (const action of matched) {
    if (executeDeckAction(action, widgetId, payload, deps)) {
      executedAny = true;
    }
  }
  return executedAny;
}

export function executeDeckAction(
  action: DeckActionConfig,
  widgetId: string,
  payload: Omit<DeckDrillThroughEvent, 'widgetId'>,
  deps: ActionExecutionDeps
): boolean {
  const cfg = deps.getConfig();
  const sourceWidget = cfg.widgets.find((w) => w.id === widgetId);
  const fromPageId = deps.getActivePageId();

  if (action.kind === 'resetFilters') {
    const targetDs = action.targetDatasetId;
    const nextFilters =
      action.filterScope === 'dataset' && targetDs
        ? cfg.filters.filter(
            (f) => f.datasetId !== targetDs && f.targetDatasetId !== targetDs
          )
        : [];
    deps.setFilters(nextFilters);
    deps.emitActionExecuted({
      action: cloneConfig(action),
      sourceWidgetId: widgetId,
      fromPageId,
      toPageId: fromPageId,
      appliedFilters: [],
      navigationDepth: deps.getNavigationStack().length,
    });
    return true;
  }

  const { rules, summary } = buildActionFilters(action, sourceWidget, payload);

  if (action.kind === 'filter') {
    const nextFilters = mergeActionFilters(cfg.filters, rules);
    deps.setFilters(nextFilters);
    deps.emitActionExecuted({
      action: cloneConfig(action),
      sourceWidgetId: widgetId,
      fromPageId,
      toPageId: fromPageId,
      appliedFilters: cloneConfig(rules),
      navigationDepth: deps.getNavigationStack().length,
    });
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
    deps.pushNavigationEntry(entry);
    deps.setActivePageWithFilters(targetPage.id, nextFilters);
    deps.emitFilterChange(nextFilters);
    deps.emitNavigationChange(targetPage.id);
    deps.emitChange();
    deps.announce(
      summary ? `Opened ${targetPage.title} filtered by ${summary}.` : `Opened ${targetPage.title}.`
    );
    deps.emitActionExecuted({
      action: cloneConfig(action),
      sourceWidgetId: widgetId,
      fromPageId,
      toPageId: targetPage.id,
      appliedFilters: cloneConfig(rules),
      navigationDepth: deps.getNavigationStack().length,
    });
    return true;
  }

  return false;
}

export function buildDefaultWidgetInput(
  type: string,
  registry: WidgetRegistry,
  dataEngine: DataEngine
): Omit<WidgetConfig, 'position'> {
  const def = registry.get(type);
  const id = `w-${type}-${Date.now().toString(36)}`;
  const firstDataset = dataEngine.listDatasets()[0];
  const firstDim =
    firstDataset?.schema.find((f) => f.role === 'dimension')?.name ??
    firstDataset?.schema[0]?.name;
  const firstMeasure =
    firstDataset?.schema.find((f) => f.role === 'measure')?.name ??
    firstDataset?.schema[0]?.name;

  if (type === 'chart' && firstDataset && firstDim && firstMeasure) {
    return {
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
    };
  }
  if (type === 'kpi' && firstDataset && firstMeasure) {
    return {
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
    };
  }
  if (type === 'table' && firstDataset) {
    return {
      id,
      type: 'table',
      title: firstDataset.name,
      query: { datasetId: firstDataset.id },
    };
  }
  return {
    id,
    type,
    title: `New ${def?.label ?? type}`,
    options: type === 'text' ? { content: 'Edit this note in the Widget Settings panel.' } : {},
  };
}

export function computeKeyboardNudgeLayout(
  widgets: WidgetConfig[],
  widgetId: string,
  columns: number,
  dx: number,
  dy: number,
  resize: boolean
): {
  widget: WidgetConfig;
  updates: Record<string, { x: number; y: number; w: number; h: number }>;
} | null {
  const widget = widgets.find((w) => w.id === widgetId);
  if (!widget) return null;
  const items: LayoutItem[] = widgets.map((w) => ({
    id: w.id,
    x: w.position.x,
    y: w.position.y,
    w: w.position.w,
    h: w.position.h,
    minW: w.position.minW,
    minH: w.position.minH,
  }));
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
  return { widget, updates };
}
