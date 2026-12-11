import type { DataEngine } from '@pallattu/data';
import { findFirstAvailablePosition, type LayoutItem } from '@pallattu/layout';
import {
  cloneConfig,
  createDefaultConfig,
  parseDeckConfig,
  validateDeckConfig,
} from './config.js';
import type { EventEmitter } from './events.js';
import type { DeckStore } from './store.js';
import type { WidgetRegistry } from '../widgets/registry.js';
import type {
  DeckActionConfig,
  DeckBookmarkConfig,
  DeckComment,
  DeckConfig,
  DeckDrillThroughEvent,
  DeckEventMap,
  DeckLayoutViewport,
  DeckNavigationEntry,
  DeckOptions,
  DeckPageConfig,
  DeckParameterValue,
  FilterControlConfig,
  FilterRule,
  WidgetConfig,
} from './types.js';

export interface DeckMutationHost {
  store: DeckStore;
  events: EventEmitter<DeckEventMap>;
  dataEngine: DataEngine;
  registry: WidgetRegistry;
  toLayoutItems: () => LayoutItem[];
  getActivePageId: () => string | null;
  getExpandedWidgetId: () => string | null;
  collapseExpandedWidget: (restoreFocus: boolean) => void;
  setFilters: (filters: FilterRule[]) => void;
  clearNavigationStack: () => void;
  filterNavigationStack: (predicate: (entry: DeckNavigationEntry) => boolean) => void;
  getNavigationStack: () => DeckNavigationEntry[];
  setBookmarkFormOpen: (open: boolean) => void;
  setLayoutViewportState: (viewport: DeckLayoutViewport) => void;
  setPrintPreviewState: (enabled: boolean) => void;
  seedWidgetStates: (config: DeckConfig) => void;
  getBookmarks: () => DeckBookmarkConfig[];
  getActiveBookmarkId: () => string | null;
  getParameterValues: () => Record<string, DeckParameterValue>;
  announce: (message: string) => void;
  onDrillThrough?: (event: DeckDrillThroughEvent) => void;
  onBookmarkChange?: (event: {
    bookmarks: DeckBookmarkConfig[];
    activeBookmarkId: string | null;
  }) => void;
  onParameterChange?: (event: {
    parameterId?: string;
    values: Record<string, DeckParameterValue>;
  }) => void;
}

export function validateAndCloneDeckConfig(config: DeckConfig): DeckConfig {
  const result = validateDeckConfig(config);
  if (!result.valid) {
    throw new Error(`Invalid DeckConfig: ${result.errors.join(' ')}`);
  }
  return cloneConfig(config);
}

export function resolveInitialDeckConfig(options: DeckOptions): DeckConfig {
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
  const cfg = validateAndCloneDeckConfig(options.config);
  if (options.theme) cfg.theme = options.theme;
  if (options.themeTokens) cfg.themeTokens = cloneConfig(options.themeTokens);
  if (options.density) cfg.density = options.density;
  return cfg;
}

export function addDeckComment(
  host: DeckMutationHost,
  input: Omit<DeckComment, 'id' | 'createdAt'> & { id?: string; createdAt?: string }
): DeckComment {
  const comment: DeckComment = {
    id: input.id ?? `cmt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    widgetId: input.widgetId,
    author: input.author,
    text: input.text,
    createdAt: input.createdAt ?? new Date().toISOString(),
    ...(input.resolved !== undefined ? { resolved: input.resolved } : {}),
  };
  host.store.addComment(comment);
  host.events.emit('change', { config: host.store.getConfig() });
  return comment;
}

export function resolveDeckComment(
  host: DeckMutationHost,
  commentId: string,
  resolved = true
): boolean {
  const ok = host.store.resolveComment(commentId, resolved);
  if (ok) host.events.emit('change', { config: host.store.getConfig() });
  return ok;
}

export function removeDeckComment(host: DeckMutationHost, commentId: string): boolean {
  const ok = host.store.removeComment(commentId);
  if (ok) host.events.emit('change', { config: host.store.getConfig() });
  return ok;
}

export function addDeckWidget(
  host: DeckMutationHost,
  widget: Omit<WidgetConfig, 'position'> & { position?: WidgetConfig['position'] }
): WidgetConfig {
  let position = widget.position;
  if (!position) {
    const def = host.registry.get(widget.type);
    const w = def?.defaultSize?.w ?? 4;
    const h = def?.defaultSize?.h ?? 3;
    const slot = findFirstAvailablePosition(
      host.toLayoutItems(),
      w,
      h,
      host.store.getConfig().layout.columns
    );
    position = { x: slot.x, y: slot.y, w, h };
  }
  const added = host.store.addWidget({ ...widget, position });
  host.events.emit('widgetAdd', { widget: added });
  host.events.emit('change', { config: host.store.getConfig() });
  return added;
}

export function updateDeckWidget(
  host: DeckMutationHost,
  widgetId: string,
  patch: Partial<Omit<WidgetConfig, 'id'>>
): WidgetConfig {
  const updated = host.store.updateWidget(widgetId, patch);
  host.events.emit('widgetUpdate', { widget: updated });
  host.events.emit('change', { config: host.store.getConfig() });
  return updated;
}

export function removeDeckWidget(host: DeckMutationHost, widgetId: string): boolean {
  if (host.getExpandedWidgetId() === widgetId) {
    host.collapseExpandedWidget(false);
  }
  const removed = host.store.removeWidget(widgetId);
  if (removed) {
    host.events.emit('widgetRemove', { widgetId });
    host.events.emit('change', { config: host.store.getConfig() });
  }
  return removed;
}

export function duplicateDeckWidget(
  host: DeckMutationHost,
  widgetId: string
): WidgetConfig | null {
  const source = host.store.getConfig().widgets.find((w) => w.id === widgetId);
  if (!source) return null;
  const copy = cloneConfig(source);
  const id = `${source.type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const pos = findFirstAvailablePosition(
    host.toLayoutItems(),
    copy.position.w,
    copy.position.h,
    host.store.getConfig().layout.columns
  );
  const created = addDeckWidget(host, {
    ...copy,
    id,
    title: `${source.title} (Copy)`,
    position: { ...copy.position, ...pos },
  });
  host.store.selectWidget(created.id);
  host.events.emit('widgetSelect', { widgetId: created.id });
  host.announce(`Duplicated ${source.title}.`);
  return created;
}

export function drillDownDeckWidget(
  host: DeckMutationHost,
  widgetId: string,
  field: string,
  value: unknown,
  options?: { scope?: 'global' | 'dataset' | 'widget'; targetDatasetId?: string; targetWidgetIds?: string[] }
): void {
  const widget = host.store.getConfig().widgets.find((w) => w.id === widgetId);
  const datasetId = options?.targetDatasetId ?? widget?.query?.datasetId ?? widget?.datasetId;
  const ruleId = `drill:${widgetId}:${field}`;
  const current = host.store.getConfig().filters.filter((f) => f.id !== ruleId);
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
  host.setFilters(current);
  const event: DeckDrillThroughEvent = { widgetId, datasetId, field, value };
  host.events.emit('drillThrough', event);
  host.onDrillThrough?.(event);
}

export function addDeckAction(
  host: DeckMutationHost,
  action: DeckActionConfig
): DeckActionConfig {
  const cfg = host.store.getConfig();
  const nextActions = [
    ...(cfg.actions ?? []).filter((a) => a.id !== action.id),
    cloneConfig(action),
  ];
  const check = validateDeckConfig({ ...cfg, actions: nextActions });
  if (!check.valid) {
    throw new Error(`Invalid DeckActionConfig: ${check.errors.join(' ')}`);
  }
  host.store.addAction(action);
  host.events.emit('change', { config: host.store.getConfig() });
  return cloneConfig(action);
}

export function removeDeckAction(host: DeckMutationHost, actionId: string): boolean {
  const removed = host.store.removeAction(actionId);
  if (removed) {
    host.events.emit('change', { config: host.store.getConfig() });
  }
  return removed;
}

export function loadDeckConfig(host: DeckMutationHost, input: DeckConfig | string): void {
  const nextConfig =
    typeof input === 'string' ? parseDeckConfig(input) : validateAndCloneDeckConfig(input);
  host.clearNavigationStack();
  host.setBookmarkFormOpen(false);
  host.setLayoutViewportState('auto');
  host.setPrintPreviewState(false);
  host.seedWidgetStates(nextConfig);
  if (nextConfig.relationships) {
    for (const rel of nextConfig.relationships) {
      host.dataEngine.registerRelationship(rel);
    }
  }
  host.store.replaceConfig(nextConfig, false);
  host.events.emit('navigationChange', {
    stack: [],
    activePageId: host.getActivePageId(),
  });
  const bmEvent = {
    bookmarks: host.getBookmarks(),
    activeBookmarkId: host.getActiveBookmarkId(),
  };
  host.events.emit('bookmarkChange', bmEvent);
  host.onBookmarkChange?.(bmEvent);
  const paramPayload = { values: host.getParameterValues() };
  host.events.emit('parameterChange', paramPayload);
  host.onParameterChange?.(paramPayload);
  host.events.emit('change', { config: host.store.getConfig() });
}

export function addDeckFilterControl(
  host: DeckMutationHost,
  control: FilterControlConfig
): void {
  host.store.addFilterControl(control);
  host.events.emit('change', { config: host.store.getConfig() });
}

export function removeDeckFilterControl(
  host: DeckMutationHost,
  controlId: string
): boolean {
  const removed = host.store.removeFilterControl(controlId);
  if (removed) {
    host.events.emit('change', { config: host.store.getConfig() });
  }
  return removed;
}

export function setActiveDeckPage(host: DeckMutationHost, pageId: string): void {
  const cfg = host.store.getConfig();
  if (!cfg.pages || !cfg.pages.some((p) => p.id === pageId)) return;
  if (cfg.activePageId === pageId) return;
  host.store.setActivePage(pageId);
  host.events.emit('navigationChange', {
    stack: host.getNavigationStack(),
    activePageId: pageId,
  });
  host.events.emit('change', { config: host.store.getConfig() });
}

export function addDeckPage(host: DeckMutationHost, title: string): DeckPageConfig {
  const cfg = host.store.getConfig();
  const existingPages = cfg.pages ? [...cfg.pages] : [{ id: 'page-1', title: 'Page 1' }];
  const page: DeckPageConfig = {
    id: `page-${Date.now().toString(36)}-${existingPages.length + 1}`,
    title: title.trim() || `Page ${existingPages.length + 1}`,
  };
  const nextWidgets = cfg.pages
    ? cfg.widgets
    : cfg.widgets.map((w) => ({ ...w, pageId: w.pageId ?? existingPages[0]!.id }));
  host.store.replaceConfig(
    {
      ...cfg,
      pages: [...existingPages, page],
      activePageId: page.id,
      widgets: nextWidgets,
    },
    true
  );
  host.events.emit('change', { config: host.store.getConfig() });
  return page;
}

export function removeDeckPage(host: DeckMutationHost, pageId: string): boolean {
  const cfg = host.store.getConfig();
  if (!cfg.pages || cfg.pages.length <= 1) return false;
  const nextPages = cfg.pages.filter((p) => p.id !== pageId);
  if (nextPages.length === cfg.pages.length) return false;
  const nextActive = cfg.activePageId === pageId ? nextPages[0]!.id : cfg.activePageId;
  const nextWidgets = cfg.widgets.filter((w) => w.pageId !== pageId);
  const nextActions = cfg.actions
    ? cfg.actions.filter((a) => a.targetPageId !== pageId)
    : undefined;
  const nextBookmarks = cfg.bookmarks
    ? cfg.bookmarks.map((bm) => (bm.activePageId === pageId ? { ...bm, activePageId: null } : bm))
    : undefined;
  host.filterNavigationStack((entry) => entry.toPageId !== pageId && entry.fromPageId !== pageId);
  host.store.replaceConfig(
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
  host.events.emit('navigationChange', {
    stack: host.getNavigationStack(),
    activePageId: nextActive ?? null,
  });
  host.events.emit('change', { config: host.store.getConfig() });
  return true;
}
