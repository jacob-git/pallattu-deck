import { sanitizeWidgetState } from './bookmarks.js';
import { cloneConfig } from './config.js';
import { moveWidgetInNarrowLayout as moveNarrowItem, resolveNarrowLayout } from './composition.js';
import { resolveParameterValues, validateParameterValue } from './parameters.js';
import type {
  DeckBookmarkConfig,
  DeckConfig,
  DeckNarrowLayoutItem,
  DeckParameterConfig,
  DeckParameterValue,
  WidgetConfig,
  WidgetInstance,
} from './types.js';

/** Collects and sanitizes live widget states from active and cached widget instances. */
export function collectLiveWidgetStates(
  widgetStates: Map<string, Record<string, unknown>>,
  mountedWidgets: Map<string, { instance?: WidgetInstance | null }>
): Record<string, Record<string, unknown>> {
  const result: Record<string, Record<string, unknown>> = {};
  for (const [id, st] of widgetStates.entries()) {
    const clean = sanitizeWidgetState(st);
    if (clean) result[id] = clean;
  }
  for (const [id, mounted] of mountedWidgets.entries()) {
    const liveState = mounted.instance?.getState?.();
    const clean = sanitizeWidgetState(liveState);
    if (clean) {
      widgetStates.set(id, clean);
      result[id] = clean;
    }
  }
  return result;
}

/** Populates cached widget states from the active bookmark stored in a DeckConfig. */
export function seedBookmarkWidgetStates(
  config: DeckConfig,
  widgetStates: Map<string, Record<string, unknown>>
): void {
  widgetStates.clear();
  if (!config.activeBookmarkId || !config.bookmarks) return;
  const activeBm = config.bookmarks.find((b) => b.id === config.activeBookmarkId);
  if (!activeBm?.widgetStates) return;
  for (const [widgetId, rawState] of Object.entries(activeBm.widgetStates)) {
    const clean = sanitizeWidgetState(rawState);
    if (clean) {
      widgetStates.set(widgetId, clean);
    }
  }
}

/** Validates and merges a batch of parameter updates against configured parameter definitions. */
export function buildParameterUpdates(
  parameters: DeckParameterConfig[] | undefined,
  currentValues: Record<string, DeckParameterValue> | undefined,
  updates: Record<string, DeckParameterValue>
): Record<string, DeckParameterValue> {
  const paramsById = new Map((parameters ?? []).map((p) => [p.id, p]));
  const nextValues = resolveParameterValues(parameters, currentValues);
  for (const [id, raw] of Object.entries(updates)) {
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
  return nextValues;
}

/** Computes a merged narrow layout after moving one widget up or down on the active page. */
export function computeMovedNarrowLayout(
  cfg: DeckConfig,
  activePageId: string | null,
  widgetId: string,
  delta: -1 | 1
): DeckNarrowLayoutItem[] {
  const defaultPageId = cfg.pages?.[0]?.id ?? null;
  const pageWidgets = activePageId
    ? cfg.widgets.filter((w) => (w.pageId ?? defaultPageId) === activePageId)
    : cfg.widgets;
  const pageIds = new Set(pageWidgets.map((w) => w.id));
  const reorderedPageItems = moveNarrowItem(pageWidgets, cfg.narrowLayout, widgetId, delta);
  const otherPageItems = (cfg.narrowLayout ?? []).filter((item) => !pageIds.has(item.widgetId));
  return [...reorderedPageItems, ...cloneConfig(otherPageItems)];
}

/** Computes a merged narrow layout after toggling narrow-screen visibility for a widget. */
export function computeToggledNarrowHiddenLayout(
  cfg: DeckConfig,
  activePageId: string | null,
  widgetId: string
): DeckNarrowLayoutItem[] {
  const defaultPageId = cfg.pages?.[0]?.id ?? null;
  const pageWidgets: WidgetConfig[] = activePageId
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
  return [...updatedPageItems, ...cloneConfig(otherPageItems)];
}

/** Clones and updates bookmark metadata when captureCurrent is false. */
export function buildUpdatedBookmarkMetadata(
  existing: DeckBookmarkConfig,
  patch: { name?: string; description?: string }
): DeckBookmarkConfig {
  return {
    ...cloneConfig(existing),
    ...(patch.name !== undefined && patch.name.trim() ? { name: patch.name.trim() } : {}),
    ...(patch.description !== undefined ? { description: patch.description } : {}),
    updatedAt: new Date().toISOString(),
  };
}
