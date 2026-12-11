import {
  computePaginatedPages,
  groupWidgetsBySection,
  type PaginatedSheet,
} from './composition.js';
import { cloneConfig, validateDeckConfig } from './config.js';
import {
  computeMovedNarrowLayout,
  computeToggledNarrowHiddenLayout,
} from './deck-state-helpers.js';
import type { EventEmitter } from './events.js';
import {
  evaluateVisibilityRule,
  getParameterDisplayLabel,
  resolveParameterValues,
  resolveWidgetWithParameters,
  validateParameterValue,
} from './parameters.js';
import { buildParameterUpdates } from './deck-state-helpers.js';
import type { DeckStore } from './store.js';
import type {
  DeckConfig,
  DeckEventMap,
  DeckLayoutViewport,
  DeckNarrowLayoutItem,
  DeckPaginationConfig,
  DeckParameterConfig,
  DeckParameterValue,
  DeckSectionConfig,
} from './types.js';

export interface DeckCompositionHost {
  store: DeckStore;
  events: EventEmitter<DeckEventMap>;
  getActivePageId: () => string | null;
  getLayoutViewport: () => DeckLayoutViewport;
  setLayoutViewportState: (viewport: DeckLayoutViewport) => void;
  isPrintPreview: () => boolean;
  setPrintPreviewState: (enabled: boolean) => void;
  isMounted: () => boolean;
  render: () => void;
  resizeMountedWidgetsAsync: () => void;
  announce: (message: string) => void;
  onParameterChange?: (event: {
    parameterId?: string;
    values: Record<string, DeckParameterValue>;
  }) => void;
}

export function getDeckParameterValues(config: DeckConfig): Record<string, DeckParameterValue> {
  return resolveParameterValues(config.parameters, config.parameterValues);
}

export function setDeckParameterValue(
  host: DeckCompositionHost,
  id: string,
  value: DeckParameterValue
): void {
  const cfg = host.store.getConfig();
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
  host.store.setParameterValues(nextValues);
  const payload = { parameterId: id, values: cloneConfig(nextValues) };
  host.events.emit('parameterChange', payload);
  host.onParameterChange?.(payload);
  host.events.emit('change', { config: host.store.getConfig() });
  host.announce(`Updated ${param.label} to ${getParameterDisplayLabel(param, check.value)}.`);
}

export function setDeckParameterValues(
  host: DeckCompositionHost,
  values: Record<string, DeckParameterValue>
): void {
  const cfg = host.store.getConfig();
  const nextValues = buildParameterUpdates(cfg.parameters, cfg.parameterValues, values);
  host.store.setParameterValues(nextValues);
  const payload = { values: cloneConfig(nextValues) };
  host.events.emit('parameterChange', payload);
  host.onParameterChange?.(payload);
  host.events.emit('change', { config: host.store.getConfig() });
}

export function resetDeckParameters(host: DeckCompositionHost): void {
  const cfg = host.store.getConfig();
  const defaults = resolveParameterValues(cfg.parameters, undefined);
  host.store.setParameterValues(defaults);
  const payload = { values: cloneConfig(defaults) };
  host.events.emit('parameterChange', payload);
  host.onParameterChange?.(payload);
  host.events.emit('change', { config: host.store.getConfig() });
  host.announce('Reset dashboard parameters to defaults.');
}

export function addDeckParameter(
  host: DeckCompositionHost,
  param: DeckParameterConfig
): DeckParameterConfig {
  const cfg = host.store.getConfig();
  const nextParams = [
    ...(cfg.parameters ?? []).filter((p) => p.id !== param.id),
    cloneConfig(param),
  ];
  const check = validateDeckConfig({ ...cfg, parameters: nextParams });
  if (!check.valid) {
    throw new Error(`Invalid DeckParameterConfig: ${check.errors.join(' ')}`);
  }
  host.store.addParameter(param);
  const payload = {
    parameterId: param.id,
    values: getDeckParameterValues(host.store.getConfig()),
  };
  host.events.emit('parameterChange', payload);
  host.onParameterChange?.(payload);
  host.events.emit('change', { config: host.store.getConfig() });
  return cloneConfig(param);
}

export function removeDeckParameter(host: DeckCompositionHost, id: string): boolean {
  const removed = host.store.removeParameter(id);
  if (removed) {
    const payload = {
      parameterId: id,
      values: getDeckParameterValues(host.store.getConfig()),
    };
    host.events.emit('parameterChange', payload);
    host.onParameterChange?.(payload);
    host.events.emit('change', { config: host.store.getConfig() });
  }
  return removed;
}

export function addDeckSection(
  host: DeckCompositionHost,
  section: DeckSectionConfig
): DeckSectionConfig {
  const cfg = host.store.getConfig();
  const nextSections = [
    ...(cfg.sections ?? []).filter((s) => s.id !== section.id),
    cloneConfig(section),
  ];
  const check = validateDeckConfig({ ...cfg, sections: nextSections });
  if (!check.valid) {
    throw new Error(`Invalid DeckSectionConfig: ${check.errors.join(' ')}`);
  }
  host.store.addSection(section);
  host.events.emit('change', { config: host.store.getConfig() });
  return cloneConfig(section);
}

export function updateDeckSection(
  host: DeckCompositionHost,
  sectionId: string,
  patch: Partial<Omit<DeckSectionConfig, 'id'>>
): DeckSectionConfig | null {
  const updated = host.store.updateSection(sectionId, patch);
  if (updated) {
    host.events.emit('change', { config: host.store.getConfig() });
  }
  return updated;
}

export function removeDeckSection(host: DeckCompositionHost, sectionId: string): boolean {
  const removed = host.store.removeSection(sectionId);
  if (removed) {
    host.events.emit('change', { config: host.store.getConfig() });
  }
  return removed;
}

export function toggleDeckSectionCollapsed(host: DeckCompositionHost, sectionId: string): boolean {
  const toggled = host.store.toggleSectionCollapsed(sectionId);
  if (toggled) {
    const sec = host.store.getConfig().sections?.find((s) => s.id === sectionId);
    if (sec) {
      host.announce(`${sec.title} ${sec.collapsed ? 'collapsed' : 'expanded'}.`);
    }
    host.events.emit('change', { config: host.store.getConfig() });
  }
  return toggled;
}

export function setDeckNarrowLayout(
  host: DeckCompositionHost,
  items: DeckNarrowLayoutItem[]
): void {
  const cfg = host.store.getConfig();
  const check = validateDeckConfig({ ...cfg, narrowLayout: items });
  if (!check.valid) {
    throw new Error(`Invalid narrowLayout: ${check.errors.join(' ')}`);
  }
  host.store.setNarrowLayout(items);
  host.events.emit('change', { config: host.store.getConfig() });
}

export function moveDeckWidgetInNarrowLayout(
  host: DeckCompositionHost,
  widgetId: string,
  delta: -1 | 1
): DeckNarrowLayoutItem[] {
  const cfg = host.store.getConfig();
  const merged = computeMovedNarrowLayout(cfg, host.getActivePageId(), widgetId, delta);
  host.store.setNarrowLayout(merged);
  const widget = cfg.widgets.find((w) => w.id === widgetId);
  if (widget) {
    host.announce(`Moved ${widget.title} ${delta < 0 ? 'up' : 'down'} in narrow layout.`);
  }
  host.events.emit('change', { config: host.store.getConfig() });
  return cloneConfig(merged);
}

export function toggleDeckWidgetNarrowHidden(
  host: DeckCompositionHost,
  widgetId: string
): DeckNarrowLayoutItem[] {
  const cfg = host.store.getConfig();
  const merged = computeToggledNarrowHiddenLayout(cfg, host.getActivePageId(), widgetId);
  host.store.setNarrowLayout(merged);
  host.events.emit('change', { config: host.store.getConfig() });
  return cloneConfig(merged);
}

export function setDeckPaginationConfig(
  host: DeckCompositionHost,
  pagination: DeckPaginationConfig | undefined
): void {
  const cfg = host.store.getConfig();
  const check = validateDeckConfig({ ...cfg, pagination });
  if (!check.valid) {
    throw new Error(`Invalid pagination config: ${check.errors.join(' ')}`);
  }
  host.store.setPagination(pagination);
  host.events.emit('change', { config: host.store.getConfig() });
}

export function setDeckLayoutViewport(
  host: DeckCompositionHost,
  viewport: DeckLayoutViewport
): void {
  if (host.getLayoutViewport() === viewport) return;
  host.setLayoutViewportState(viewport);
  host.events.emit('layoutViewportChange', {
    viewport,
    printPreview: host.isPrintPreview(),
  });
  host.announce(`Switched layout viewport to ${viewport}.`);
  if (host.isMounted()) {
    host.render();
    host.resizeMountedWidgetsAsync();
  }
}

export function setDeckPrintPreview(host: DeckCompositionHost, enabled: boolean): void {
  if (host.isPrintPreview() === enabled) return;
  host.setPrintPreviewState(enabled);
  host.events.emit('layoutViewportChange', {
    viewport: host.getLayoutViewport(),
    printPreview: enabled,
  });
  host.announce(enabled ? 'Enabled page break preview.' : 'Exited page break preview.');
  if (host.isMounted()) {
    host.render();
    host.resizeMountedWidgetsAsync();
  }
}

export function computeDeckPaginatedPreview(host: DeckCompositionHost): PaginatedSheet[] {
  const config = host.store.getConfig();
  const mode = host.store.getMode();
  const resolvedParams = resolveParameterValues(config.parameters, config.parameterValues);
  const activePageId = host.getActivePageId();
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
