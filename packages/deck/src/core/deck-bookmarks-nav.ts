import { applyBackResetBehavior } from './actions.js';
import {
  captureBookmarkSnapshot,
  computeBookmarkApplication,
  deleteBookmark,
  upsertBookmark,
} from './bookmarks.js';
import { cloneConfig } from './config.js';
import { buildUpdatedBookmarkMetadata, collectLiveWidgetStates } from './deck-state-helpers.js';
import type {
  DeckActionResetBehavior,
  DeckBookmarkConfig,
  DeckBookmarkScope,
  DeckConfig,
  DeckNavigationEntry,
  DeckParameterValue,
  FilterRule,
} from './types.js';
import type { MountedWidget } from '../ui/widget-card.js';

export interface DeckBookmarksDeps {
  getConfig: () => DeckConfig;
  getActivePageId: () => string | null;
  getParameterValues: () => Record<string, DeckParameterValue>;
  getBookmarks: () => DeckBookmarkConfig[];
  getActiveBookmarkId: () => string | null;
  getWidgetStatesMap: () => Map<string, Record<string, unknown>>;
  getMountedWidgets: () => Map<string, MountedWidget>;
  closeBookmarkForm: () => void;
  setBookmarksStore: (bookmarks: DeckBookmarkConfig[], activeId: string | undefined) => void;
  applyBookmarkStoreState: (
    pageId: string | null,
    filters: FilterRule[],
    bookmarkId: string,
    parameterValues: Record<string, DeckParameterValue> | undefined
  ) => void;
  clearNavigationStack: () => void;
  emitBookmarkChange: (event: {
    bookmarks: DeckBookmarkConfig[];
    activeBookmarkId: string | null;
  }) => void;
  emitFilterChange: (filters: FilterRule[]) => void;
  emitParameterChange: (values: Record<string, DeckParameterValue>) => void;
  emitNavigationChange: (stack: DeckNavigationEntry[], activePageId: string | null) => void;
  emitChange: () => void;
  announce: (message: string) => void;
}

export interface DeckNavigationDeps {
  getConfig: () => DeckConfig;
  getActivePageId: () => string | null;
  getNavigationStack: () => DeckNavigationEntry[];
  popNavigationEntry: () => DeckNavigationEntry | undefined;
  clearNavigationStack: () => void;
  peekFirstNavigationEntry: () => DeckNavigationEntry | undefined;
  setActivePageStore: (pageId: string, filters: FilterRule[]) => void;
  getDrillBarEl: () => HTMLElement | null;
  getPageTabsEl: () => HTMLElement | null;
  getMountedWidgets: () => Map<string, MountedWidget>;
  emitFilterChange: (filters: FilterRule[]) => void;
  emitNavigationChange: (stack: DeckNavigationEntry[], activePageId: string | null) => void;
  emitChange: () => void;
  announce: (message: string) => void;
}

/** Captures and persists a named dashboard bookmark view. */
export function executeSaveBookmark(
  input: {
    id?: string;
    name: string;
    description?: string;
    scope?: DeckBookmarkScope;
  },
  deps: DeckBookmarksDeps
): DeckBookmarkConfig {
  const trimmed = input.name.trim();
  if (!trimmed) {
    throw new Error('Bookmark name must be a non-empty string.');
  }
  const cfg = deps.getConfig();
  const id =
    input.id?.trim() ||
    `view-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const existing = cfg.bookmarks?.find((b) => b.id === id);
  const snapshot = captureBookmarkSnapshot({
    id,
    name: trimmed,
    description: input.description ?? existing?.description,
    activePageId: deps.getActivePageId(),
    filters: cfg.filters,
    widgetStates: collectLiveWidgetStates(deps.getWidgetStatesMap(), deps.getMountedWidgets()),
    ...(cfg.parameters && cfg.parameters.length > 0
      ? { parameterValues: deps.getParameterValues() }
      : {}),
    scope: input.scope ?? existing?.scope,
    existingCreatedAt: existing?.createdAt,
  });
  const nextBookmarks = upsertBookmark(cfg.bookmarks, snapshot);
  deps.closeBookmarkForm();
  deps.setBookmarksStore(nextBookmarks, snapshot.id);
  deps.emitBookmarkChange({
    bookmarks: deps.getBookmarks(),
    activeBookmarkId: snapshot.id,
  });
  deps.emitChange();
  deps.announce(`Saved view ${snapshot.name}.`);
  return cloneConfig(snapshot);
}

/** Restores page, filters, parameters, and widget states from a saved bookmark view. */
export function executeApplyBookmark(
  bookmarkId: string,
  deps: DeckBookmarksDeps
): DeckBookmarkConfig | null {
  const cfg = deps.getConfig();
  const bookmark = cfg.bookmarks?.find((b) => b.id === bookmarkId);
  if (!bookmark) return null;

  deps.clearNavigationStack();
  const { nextActivePageId, nextFilters, nextWidgetStates, nextParameterValues } =
    computeBookmarkApplication(cfg, bookmark);

  const widgetStates = deps.getWidgetStatesMap();
  const mountedWidgets = deps.getMountedWidgets();
  if (nextWidgetStates !== null) {
    widgetStates.clear();
    for (const [wId, st] of Object.entries(nextWidgetStates)) {
      widgetStates.set(wId, cloneConfig(st));
    }
  }

  deps.applyBookmarkStoreState(
    nextActivePageId,
    nextFilters,
    bookmark.id,
    nextParameterValues
  );

  if (nextWidgetStates !== null) {
    for (const [wId, mounted] of mountedWidgets.entries()) {
      const targetState = nextWidgetStates[wId];
      if (targetState) {
        mounted.instance?.setState?.(cloneConfig(targetState));
      } else {
        mounted.instance?.resetState?.();
      }
    }
  }

  deps.emitFilterChange(cloneConfig(nextFilters));
  if (nextParameterValues) {
    deps.emitParameterChange(deps.getParameterValues());
  }
  deps.emitNavigationChange([], deps.getActivePageId());
  deps.emitBookmarkChange({
    bookmarks: deps.getBookmarks(),
    activeBookmarkId: bookmark.id,
  });
  deps.emitChange();
  deps.announce(`Switched to view ${bookmark.name}.`);
  return cloneConfig(bookmark);
}

/** Updates an existing bookmark either by re-capturing live state or patching metadata. */
export function executeUpdateBookmark(
  bookmarkId: string,
  patch: { name?: string; description?: string; captureCurrent?: boolean },
  deps: DeckBookmarksDeps
): DeckBookmarkConfig | null {
  const cfg = deps.getConfig();
  const existing = cfg.bookmarks?.find((b) => b.id === bookmarkId);
  if (!existing) return null;
  if (patch.captureCurrent !== false) {
    return executeSaveBookmark(
      {
        id: existing.id,
        name: patch.name?.trim() || existing.name,
        description: patch.description ?? existing.description,
        scope: existing.scope,
      },
      deps
    );
  }
  const updated = buildUpdatedBookmarkMetadata(existing, patch);
  const nextBookmarks = upsertBookmark(cfg.bookmarks, updated);
  deps.setBookmarksStore(nextBookmarks, cfg.activeBookmarkId);
  deps.emitBookmarkChange({
    bookmarks: deps.getBookmarks(),
    activeBookmarkId: deps.getActiveBookmarkId(),
  });
  deps.emitParameterChange(deps.getParameterValues());
  deps.emitChange();
  return cloneConfig(updated);
}

/** Removes a saved bookmark by ID and clears activeBookmarkId if it matched. */
export function executeRemoveBookmark(bookmarkId: string, deps: DeckBookmarksDeps): boolean {
  const cfg = deps.getConfig();
  const { nextBookmarks, removed } = deleteBookmark(cfg.bookmarks, bookmarkId);
  if (!removed) return false;
  const nextActive = cfg.activeBookmarkId === bookmarkId ? undefined : cfg.activeBookmarkId;
  deps.setBookmarksStore(nextBookmarks, nextActive);
  deps.emitBookmarkChange({
    bookmarks: deps.getBookmarks(),
    activeBookmarkId: nextActive ?? null,
  });
  deps.emitChange();
  return true;
}

/** Steps back one drill navigation entry and restores page, filters, and focus. */
export function executeNavigateBack(
  overrideResetBehavior: DeckActionResetBehavior | undefined,
  deps: DeckNavigationDeps
): DeckNavigationEntry | null {
  const entry = deps.popNavigationEntry();
  if (!entry) return null;

  const cfg = deps.getConfig();
  const nextFilters = applyBackResetBehavior(cfg.filters, entry, overrideResetBehavior);
  const hasOriginPage =
    entry.fromPageId !== null && Boolean(cfg.pages?.some((p) => p.id === entry.fromPageId));
  const targetPageId = hasOriginPage ? entry.fromPageId! : '';

  deps.setActivePageStore(targetPageId, nextFilters);
  const nextActiveId = deps.getActivePageId();
  deps.emitFilterChange(nextFilters);
  deps.emitNavigationChange(deps.getNavigationStack(), nextActiveId);
  deps.emitChange();

  const fromPageTitle =
    cfg.pages?.find((p) => p.id === nextActiveId)?.title ?? 'origin page';
  deps.announce(`Returned to ${fromPageTitle}.`);

  const stack = deps.getNavigationStack();
  const mountedWidgets = deps.getMountedWidgets();
  if (stack.length > 0) {
    deps.getDrillBarEl()?.querySelector<HTMLElement>('[data-pd-drill-back="true"]')?.focus();
  } else if (entry.sourceWidgetId && mountedWidgets.has(entry.sourceWidgetId)) {
    mountedWidgets.get(entry.sourceWidgetId)?.cardEl.focus();
  } else if (nextActiveId) {
    deps.getPageTabsEl()?.querySelector<HTMLElement>(`[data-pd-page-id="${nextActiveId}"]`)?.focus();
  }

  return cloneConfig(entry);
}

/** Clears the entire drill stack back to the root origin page and filters. */
export function executeResetNavigationPath(deps: DeckNavigationDeps): void {
  const rootEntry = deps.peekFirstNavigationEntry();
  if (!rootEntry) return;
  deps.clearNavigationStack();
  const cfg = deps.getConfig();
  const nextFilters = cloneConfig(rootEntry.originFilters);
  const hasRootPage =
    rootEntry.fromPageId !== null &&
    Boolean(cfg.pages?.some((p) => p.id === rootEntry.fromPageId));
  deps.setActivePageStore(hasRootPage ? rootEntry.fromPageId! : '', nextFilters);
  const nextActiveId = deps.getActivePageId();
  deps.emitFilterChange(nextFilters);
  deps.emitNavigationChange([], nextActiveId);
  deps.emitChange();
  deps.announce('Reset drill path and restored original context.');
}
