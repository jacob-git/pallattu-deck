import { cloneConfig } from './config.js';
import type {
  DeckBookmarkConfig,
  DeckBookmarkScope,
  DeckConfig,
  DeckParameterValue,
  FilterRule,
} from './types.js';

export function resolveBookmarkScope(
  scope?: DeckBookmarkScope
): Required<DeckBookmarkScope> {
  return {
    includePage: scope?.includePage !== false,
    includeFilters: scope?.includeFilters !== false,
    includeWidgetStates: scope?.includeWidgetStates !== false,
    includeParameters: scope?.includeParameters !== false,
  };
}

function sanitizeJsonValue(value: unknown): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => {
      const sanitized = sanitizeJsonValue(item);
      return sanitized === undefined ? null : sanitized;
    });
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val === undefined || typeof val === 'function' || typeof val === 'symbol') {
        continue;
      }
      const sanitized = sanitizeJsonValue(val);
      if (sanitized !== undefined) {
        out[key] = sanitized;
      }
    }
    return out;
  }
  return undefined;
}

export function sanitizeWidgetState(raw: unknown): Record<string, unknown> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const clean = sanitizeJsonValue(raw);
  if (!clean || typeof clean !== 'object' || Array.isArray(clean)) {
    return undefined;
  }
  return clean as Record<string, unknown>;
}

export function sanitizeWidgetStateMap(
  states: Record<string, unknown> | undefined
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  if (!states) return out;
  for (const [widgetId, rawState] of Object.entries(states)) {
    const clean = sanitizeWidgetState(rawState);
    if (clean) {
      out[widgetId] = clean;
    }
  }
  return out;
}

export function captureBookmarkSnapshot(input: {
  id: string;
  name: string;
  description?: string;
  activePageId: string | null;
  filters: FilterRule[];
  widgetStates: Record<string, Record<string, unknown>>;
  parameterValues?: Record<string, DeckParameterValue>;
  scope?: DeckBookmarkScope;
  nowIso?: string;
  existingCreatedAt?: string;
}): DeckBookmarkConfig {
  const scope = resolveBookmarkScope(input.scope);
  const now = input.nowIso ?? new Date().toISOString();
  return {
    id: input.id,
    name: input.name,
    ...(input.description !== undefined ? { description: input.description } : {}),
    activePageId: scope.includePage ? input.activePageId : null,
    filters: scope.includeFilters ? cloneConfig(input.filters) : [],
    ...(scope.includeWidgetStates
      ? { widgetStates: sanitizeWidgetStateMap(input.widgetStates) }
      : {}),
    ...(scope.includeParameters && input.parameterValues
      ? { parameterValues: cloneConfig(input.parameterValues) }
      : {}),
    scope: {
      includePage: scope.includePage,
      includeFilters: scope.includeFilters,
      includeWidgetStates: scope.includeWidgetStates,
      ...(input.parameterValues !== undefined || input.scope?.includeParameters !== undefined
        ? { includeParameters: scope.includeParameters }
        : {}),
    },
    createdAt: input.existingCreatedAt ?? now,
    updatedAt: now,
  };
}

export function computeBookmarkApplication(
  config: DeckConfig,
  bookmark: DeckBookmarkConfig
): {
  nextActivePageId: string | null;
  nextFilters: FilterRule[];
  nextWidgetStates: Record<string, Record<string, unknown>> | null;
  nextParameterValues?: Record<string, DeckParameterValue>;
} {
  const scope = resolveBookmarkScope(bookmark.scope);
  const currentActivePageId =
    config.activePageId && config.pages?.some((p) => p.id === config.activePageId)
      ? config.activePageId
      : (config.pages?.[0]?.id ?? null);

  let nextActivePageId = currentActivePageId;
  if (scope.includePage && bookmark.activePageId) {
    if (config.pages?.some((p) => p.id === bookmark.activePageId)) {
      nextActivePageId = bookmark.activePageId;
    }
  }

  const nextFilters = scope.includeFilters
    ? cloneConfig(bookmark.filters)
    : cloneConfig(config.filters);

  const nextWidgetStates = scope.includeWidgetStates
    ? sanitizeWidgetStateMap(bookmark.widgetStates)
    : null;

  const nextParameterValues =
    scope.includeParameters && bookmark.parameterValues
      ? cloneConfig(bookmark.parameterValues)
      : null;

  return {
    nextActivePageId,
    nextFilters,
    nextWidgetStates,
    ...(nextParameterValues !== null ? { nextParameterValues } : {}),
  };
}

export function upsertBookmark(
  bookmarks: DeckBookmarkConfig[] | undefined,
  next: DeckBookmarkConfig
): DeckBookmarkConfig[] {
  const list = bookmarks ? cloneConfig(bookmarks) : [];
  const idx = list.findIndex((b) => b.id === next.id);
  const copy = cloneConfig(next);
  if (idx >= 0) {
    list[idx] = copy;
  } else {
    list.push(copy);
  }
  return list;
}

export function deleteBookmark(
  bookmarks: DeckBookmarkConfig[] | undefined,
  bookmarkId: string
): { nextBookmarks: DeckBookmarkConfig[]; removed: boolean } {
  const list = bookmarks ? cloneConfig(bookmarks) : [];
  const nextBookmarks = list.filter((b) => b.id !== bookmarkId);
  return {
    nextBookmarks,
    removed: nextBookmarks.length !== list.length,
  };
}
