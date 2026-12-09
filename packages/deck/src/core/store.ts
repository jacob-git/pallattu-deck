import { cloneConfig } from './config.js';
import type {
  DeckActionConfig,
  DeckBookmarkConfig,
  DeckConfig,
  DeckMode,
  DeckNarrowLayoutItem,
  DeckPaginationConfig,
  DeckParameterConfig,
  DeckParameterValue,
  DeckSectionConfig,
  FilterControlConfig,
  FilterRule,
  GridPosition,
  SavedMetricQuestion,
  WidgetConfig,
} from './types.js';

export interface StoreListener {
  (state: DeckState): void;
}

export interface DeckState {
  config: DeckConfig;
  mode: DeckMode;
  selectedWidgetId: string | null;
}

export class DeckStore {
  private state: DeckState;
  private past: DeckConfig[] = [];
  private future: DeckConfig[] = [];
  private listeners = new Set<StoreListener>();
  private maxHistory: number;

  constructor(initialConfig: DeckConfig, mode: DeckMode = 'view', maxHistory = 50) {
    this.state = {
      config: cloneConfig(initialConfig),
      mode,
      selectedWidgetId: null,
    };
    this.maxHistory = Math.max(1, maxHistory);
  }

  getState(): DeckState {
    return {
      config: cloneConfig(this.state.config),
      mode: this.state.mode,
      selectedWidgetId: this.state.selectedWidgetId,
    };
  }

  getConfig(): DeckConfig {
    return cloneConfig(this.state.config);
  }

  getMode(): DeckMode {
    return this.state.mode;
  }

  getSelectedWidgetId(): string | null {
    return this.state.selectedWidgetId;
  }

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  setMode(mode: DeckMode): void {
    if (this.state.mode === mode) return;
    this.state = {
      ...this.state,
      mode,
      selectedWidgetId: mode === 'view' ? null : this.state.selectedWidgetId,
    };
    this.notify();
  }

  selectWidget(widgetId: string | null): void {
    if (this.state.selectedWidgetId === widgetId) return;
    this.state = {
      ...this.state,
      selectedWidgetId: widgetId,
    };
    this.notify();
  }

  replaceConfig(nextConfig: DeckConfig, recordHistory = false): void {
    if (recordHistory) {
      this.pushHistory();
    } else {
      this.past = [];
      this.future = [];
    }
    this.state = {
      ...this.state,
      config: cloneConfig(nextConfig),
      selectedWidgetId: null,
    };
    this.notify();
  }

  addWidget(widget: WidgetConfig): WidgetConfig {
    if (this.state.config.widgets.some((w) => w.id === widget.id)) {
      throw new Error(`Widget with id "${widget.id}" already exists.`);
    }
    this.pushHistory();
    const copy = cloneConfig(widget);
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        widgets: [...this.state.config.widgets, copy],
      },
    };
    this.notify();
    return cloneConfig(copy);
  }

  updateWidget(widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>): WidgetConfig {
    const index = this.state.config.widgets.findIndex((w) => w.id === widgetId);
    if (index === -1) {
      throw new Error(`Widget with id "${widgetId}" not found.`);
    }
    this.pushHistory();
    const current = this.state.config.widgets[index]!;
    const updated: WidgetConfig = cloneConfig({
      ...current,
      ...patch,
      id: current.id,
      position: patch.position ? { ...current.position, ...patch.position } : current.position,
      options: patch.options ? { ...(current.options ?? {}), ...patch.options } : current.options,
    });
    const nextWidgets = [...this.state.config.widgets];
    nextWidgets[index] = updated;
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        widgets: nextWidgets,
      },
    };
    this.notify();
    return cloneConfig(updated);
  }

  removeWidget(widgetId: string): boolean {
    const exists = this.state.config.widgets.some((w) => w.id === widgetId);
    if (!exists) return false;
    this.pushHistory();
    const existingActions = this.state.config.actions;
    const nextActions = existingActions
      ? existingActions.filter((a) => a.sourceWidgetId !== widgetId)
      : undefined;
    this.state = {
      ...this.state,
      selectedWidgetId:
        this.state.selectedWidgetId === widgetId ? null : this.state.selectedWidgetId,
      config: {
        ...this.state.config,
        widgets: this.state.config.widgets.filter((w) => w.id !== widgetId),
        ...(nextActions !== undefined ? { actions: nextActions } : {}),
      },
    };
    this.notify();
    return true;
  }

  updateWidgetPositions(positions: Record<string, Partial<GridPosition>>): void {
    const ids = Object.keys(positions);
    if (ids.length === 0) return;

    let anyChanged = false;
    const nextWidgets = this.state.config.widgets.map((widget) => {
      const patch = positions[widget.id];
      if (!patch) return widget;
      const nextPos: GridPosition = {
        ...widget.position,
        ...patch,
      };
      if (
        nextPos.x !== widget.position.x ||
        nextPos.y !== widget.position.y ||
        nextPos.w !== widget.position.w ||
        nextPos.h !== widget.position.h
      ) {
        anyChanged = true;
        return cloneConfig({ ...widget, position: nextPos });
      }
      return widget;
    });

    if (!anyChanged) return;

    this.pushHistory();
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        widgets: nextWidgets,
      },
    };
    this.notify();
  }

  setTheme(theme: DeckConfig['theme']): void {
    if (this.state.config.theme === theme) return;
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        theme,
      },
    };
    this.notify();
  }

  setThemeTokens(themeTokens: DeckConfig['themeTokens']): void {
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        ...(themeTokens ? { themeTokens: cloneConfig(themeTokens) } : { themeTokens: undefined }),
      },
    };
    this.notify();
  }

  setDensity(density: DeckConfig['density']): void {
    if (this.state.config.density === density) return;
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        density,
      },
    };
    this.notify();
  }

  applyConfigSnapshot(nextConfig: DeckConfig): void {
    this.pushHistory();
    this.state = {
      ...this.state,
      config: cloneConfig(nextConfig),
      selectedWidgetId: null,
    };
    this.notify();
  }

  addRelationship(relationship: NonNullable<DeckConfig['relationships']>[number]): void {
    this.pushHistory();
    const existing = this.state.config.relationships ?? [];
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        relationships: [
          ...existing.filter((r) => r.id !== relationship.id),
          cloneConfig(relationship),
        ],
      },
    };
    this.notify();
  }

  addComment(comment: NonNullable<DeckConfig['comments']>[number]): void {
    this.pushHistory();
    const existing = this.state.config.comments ?? [];
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        comments: [...existing, cloneConfig(comment)],
      },
    };
    this.notify();
  }

  resolveComment(commentId: string, resolved = true): boolean {
    const existing = this.state.config.comments ?? [];
    if (!existing.some((c) => c.id === commentId)) return false;
    this.pushHistory();
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        comments: existing.map((c) => (c.id === commentId ? { ...c, resolved } : c)),
      },
    };
    this.notify();
    return true;
  }

  removeComment(commentId: string): boolean {
    const existing = this.state.config.comments ?? [];
    const next = existing.filter((c) => c.id !== commentId);
    if (next.length === existing.length) return false;
    this.pushHistory();
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        comments: next,
      },
    };
    this.notify();
    return true;
  }

  setFilters(filters: FilterRule[]): void {
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        filters: cloneConfig(filters),
      },
    };
    this.notify();
  }

  setParameterValues(values: Record<string, DeckParameterValue>): void {
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        parameterValues: cloneConfig(values),
      },
    };
    this.notify();
  }

  addParameter(param: DeckParameterConfig): void {
    this.pushHistory();
    const existing = this.state.config.parameters ?? [];
    const nextParams = [
      ...existing.filter((p) => p.id !== param.id),
      cloneConfig(param),
    ];
    const nextValues = { ...(this.state.config.parameterValues ?? {}) };
    if (nextValues[param.id] === undefined) {
      nextValues[param.id] = param.defaultValue;
    }
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        parameters: nextParams,
        parameterValues: nextValues,
      },
    };
    this.notify();
  }

  removeParameter(paramId: string): boolean {
    const existing = this.state.config.parameters ?? [];
    const nextParams = existing.filter((p) => p.id !== paramId);
    if (nextParams.length === existing.length) return false;
    this.pushHistory();
    const nextValues = { ...(this.state.config.parameterValues ?? {}) };
    delete nextValues[paramId];
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        parameters: nextParams,
        parameterValues: nextValues,
      },
    };
    this.notify();
    return true;
  }

  addSection(section: DeckSectionConfig): void {
    this.pushHistory();
    const existing = this.state.config.sections ?? [];
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        sections: [...existing.filter((s) => s.id !== section.id), cloneConfig(section)],
      },
    };
    this.notify();
  }

  updateSection(
    sectionId: string,
    patch: Partial<Omit<DeckSectionConfig, 'id'>>
  ): DeckSectionConfig | null {
    const existing = this.state.config.sections ?? [];
    const idx = existing.findIndex((s) => s.id === sectionId);
    if (idx === -1) return null;
    this.pushHistory();
    const updated: DeckSectionConfig = cloneConfig({
      ...existing[idx]!,
      ...patch,
      id: sectionId,
    });
    const next = [...existing];
    next[idx] = updated;
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        sections: next,
      },
    };
    this.notify();
    return cloneConfig(updated);
  }

  removeSection(sectionId: string): boolean {
    const existing = this.state.config.sections ?? [];
    const nextSections = existing.filter((s) => s.id !== sectionId);
    if (nextSections.length === existing.length) return false;
    this.pushHistory();
    const nextWidgets = this.state.config.widgets.map((w) =>
      w.sectionId === sectionId ? { ...w, sectionId: undefined } : w
    );
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        sections: nextSections,
        widgets: nextWidgets,
      },
    };
    this.notify();
    return true;
  }

  toggleSectionCollapsed(sectionId: string): boolean {
    const existing = this.state.config.sections ?? [];
    const idx = existing.findIndex((s) => s.id === sectionId);
    if (idx === -1) return false;
    const next = [...existing];
    next[idx] = { ...existing[idx]!, collapsed: !existing[idx]!.collapsed };
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        sections: next,
      },
    };
    this.notify();
    return true;
  }

  setNarrowLayout(items: DeckNarrowLayoutItem[]): void {
    this.pushHistory();
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        narrowLayout: cloneConfig(items),
      },
    };
    this.notify();
  }

  setPagination(pagination: DeckPaginationConfig | undefined): void {
    this.pushHistory();
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        ...(pagination ? { pagination: cloneConfig(pagination) } : { pagination: undefined }),
      },
    };
    this.notify();
  }

  setActivePage(pageId: string, filters?: FilterRule[]): void {
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        ...(pageId ? { activePageId: pageId } : {}),
        ...(filters !== undefined ? { filters: cloneConfig(filters) } : {}),
      },
    };
    this.notify();
  }

  addAction(action: DeckActionConfig): void {
    this.pushHistory();
    const existing = this.state.config.actions ?? [];
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        actions: [...existing.filter((a) => a.id !== action.id), cloneConfig(action)],
      },
    };
    this.notify();
  }

  removeAction(actionId: string): boolean {
    const existing = this.state.config.actions ?? [];
    const next = existing.filter((a) => a.id !== actionId);
    if (next.length === existing.length) return false;
    this.pushHistory();
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        actions: next,
      },
    };
    this.notify();
    return true;
  }

  setBookmarks(bookmarks: DeckBookmarkConfig[], activeBookmarkId?: string): void {
    this.pushHistory();
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        bookmarks: cloneConfig(bookmarks),
        ...(activeBookmarkId ? { activeBookmarkId } : { activeBookmarkId: undefined }),
      },
    };
    this.notify();
  }

  saveQuestion(question: SavedMetricQuestion): void {
    this.pushHistory();
    const existing = this.state.config.savedQuestions ?? [];
    const next = [
      ...existing.filter((q) => q.id !== question.id),
      cloneConfig(question),
    ];
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        savedQuestions: next,
      },
    };
    this.notify();
  }

  applyBookmarkState(
    activePageId: string | null,
    filters: FilterRule[],
    activeBookmarkId: string | undefined,
    parameterValues?: Record<string, DeckParameterValue> | null
  ): void {
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        ...(activePageId !== null ? { activePageId } : {}),
        filters: cloneConfig(filters),
        ...(parameterValues !== undefined && parameterValues !== null
          ? { parameterValues: cloneConfig(parameterValues) }
          : {}),
        ...(activeBookmarkId ? { activeBookmarkId } : { activeBookmarkId: undefined }),
      },
    };
    this.notify();
  }

  addFilterControl(control: FilterControlConfig): void {
    this.pushHistory();
    const existing = this.state.config.filterControls ?? [];
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        filterControls: [...existing, cloneConfig(control)],
      },
    };
    this.notify();
  }

  removeFilterControl(controlId: string): boolean {
    const existing = this.state.config.filterControls ?? [];
    const next = existing.filter((c) => c.id !== controlId);
    if (next.length === existing.length) return false;
    this.pushHistory();
    this.state = {
      ...this.state,
      config: {
        ...this.state.config,
        filterControls: next,
        filters: this.state.config.filters.filter((f) => f.id !== controlId),
      },
    };
    this.notify();
    return true;
  }

  undo(): boolean {
    const previous = this.past.pop();
    if (!previous) return false;
    this.future.push(cloneConfig(this.state.config));
    this.state = {
      ...this.state,
      config: previous,
    };
    this.notify();
    return true;
  }

  redo(): boolean {
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(cloneConfig(this.state.config));
    this.state = {
      ...this.state,
      config: next,
    };
    this.notify();
    return true;
  }

  private pushHistory(): void {
    this.past.push(cloneConfig(this.state.config));
    if (this.past.length > this.maxHistory) {
      this.past.shift();
    }
    this.future = [];
  }

  private notify(): void {
    const snapshot = this.getState();
    for (const listener of [...this.listeners]) {
      listener(snapshot);
    }
  }
}
