import type {
  DeckCapabilities,
  DeckConfig,
  DeckMessages,
  DeckMode,
  DeckNavigationEntry,
  DeckSaveStatus,
  FilterRule,
} from '../core/types.js';
import type { WidgetDefinition } from '../core/types.js';

export function saveStatusText(status: DeckSaveStatus): string {
  switch (status.status) {
    case 'dirty':
      return `Unsaved (rev ${status.revision})`;
    case 'saving':
      return 'Saving...';
    case 'saved':
      return `Saved (rev ${status.revision})`;
    case 'conflict':
      return `Conflict (rev ${status.revision})`;
    case 'error':
      return `Save failed: ${status.error ?? 'error'}`;
    default:
      return '';
  }
}

export function createDeckButton(
  label: string,
  onClick: () => void,
  disabled = false,
  variant: 'default' | 'primary' = 'default'
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = variant === 'primary' ? 'pd-btn pd-btn-primary' : 'pd-btn';
  btn.textContent = label;
  btn.disabled = disabled;
  btn.addEventListener('click', onClick);
  return btn;
}

export function renderDeckToolbar(
  toolbarEl: HTMLElement,
  state: {
    config: DeckConfig;
    mode: DeckMode;
    messages: DeckMessages;
    capabilities: DeckCapabilities;
    widgetDefinitions: WidgetDefinition[];
    canUndo: boolean;
    canRedo: boolean;
    saveStatus: DeckSaveStatus;
    hasOnSave: boolean;
  },
  callbacks: {
    onClearFilters: () => void;
    onAddWidgetOfType: (type: string) => void;
    onUndo: () => void;
    onRedo: () => void;
    onToggleMode: (nextMode: DeckMode) => void;
    onSave: () => void;
  }
): void {
  const { config, mode, messages, capabilities } = state;
  const activeEl =
    typeof document !== 'undefined' && toolbarEl.contains(document.activeElement)
      ? (document.activeElement as HTMLElement)
      : null;
  const activeFocusKey = activeEl?.dataset.pdFocusKey ?? null;
  toolbarEl.innerHTML = '';

  const titleEl = document.createElement('div');
  titleEl.className = 'pd-toolbar-title';
  titleEl.textContent = config.title;

  const actionsEl = document.createElement('div');
  actionsEl.className = 'pd-toolbar-actions';

  if (config.filters.length > 0) {
    for (const rule of config.filters) {
      const pill = document.createElement('span');
      pill.className = 'pd-filter-pill';
      const formattedValue = Array.isArray(rule.value)
        ? rule.operator === 'between'
          ? `${String(rule.value[0])} to ${String(rule.value[1])}`
          : rule.value.map(String).join(', ')
        : `${rule.operator === 'gte' ? '>= ' : rule.operator === 'lte' ? '<= ' : ''}${String(rule.value)}`;
      pill.textContent = `${rule.field}: ${formattedValue}`;
      actionsEl.appendChild(pill);
    }
    const clearBtn = createDeckButton('Clear Filters', callbacks.onClearFilters);
    clearBtn.dataset.pdFocusKey = 'clear-filters';
    actionsEl.appendChild(clearBtn);
  }

  if (mode === 'edit') {
    const addSelect = document.createElement('select');
    addSelect.className = 'pd-select pd-add-widget-select';
    addSelect.dataset.pdFocusKey = 'add-widget';
    addSelect.setAttribute('aria-label', 'Add widget');

    const placeholderOpt = document.createElement('option');
    placeholderOpt.value = '';
    placeholderOpt.textContent = messages.addWidget ?? '+ Add Widget';
    addSelect.appendChild(placeholderOpt);

    for (const def of state.widgetDefinitions) {
      if (
        capabilities.allowedWidgetTypes &&
        !capabilities.allowedWidgetTypes.includes(def.type)
      ) {
        continue;
      }
      const opt = document.createElement('option');
      opt.value = def.type;
      opt.textContent = def.label;
      addSelect.appendChild(opt);
    }

    addSelect.addEventListener('change', () => {
      const type = addSelect.value;
      if (!type) return;
      addSelect.value = '';
      callbacks.onAddWidgetOfType(type);
    });

    const undoBtn = createDeckButton(
      messages.undo ?? 'Undo',
      callbacks.onUndo,
      !state.canUndo
    );
    undoBtn.dataset.pdFocusKey = 'undo';
    const redoBtn = createDeckButton(
      messages.redo ?? 'Redo',
      callbacks.onRedo,
      !state.canRedo
    );
    redoBtn.dataset.pdFocusKey = 'redo';
    actionsEl.append(addSelect, undoBtn, redoBtn);
  }

  const { saveStatus } = state;
  if (saveStatus.status !== 'clean') {
    const statusBadge = document.createElement('span');
    statusBadge.setAttribute('data-pd-save-status', saveStatus.status);
    statusBadge.style.fontSize = '11px';
    statusBadge.style.fontWeight = '600';
    statusBadge.style.padding = '2px 8px';
    statusBadge.style.borderRadius = '999px';
    statusBadge.style.color =
      saveStatus.status === 'error' || saveStatus.status === 'conflict'
        ? 'var(--pd-text)'
        : 'var(--pd-text-muted)';
    statusBadge.textContent = saveStatusText(saveStatus);
    actionsEl.appendChild(statusBadge);
  }

  if (capabilities.allowEdit !== false) {
    const modeBtn = createDeckButton(
      mode === 'edit'
        ? (messages.doneEditing ?? 'Done Editing')
        : (messages.editDashboard ?? 'Edit Dashboard'),
      () => callbacks.onToggleMode(mode === 'edit' ? 'view' : 'edit'),
      false,
      mode === 'edit' ? 'primary' : 'default'
    );
    modeBtn.dataset.pdFocusKey = 'mode';
    actionsEl.appendChild(modeBtn);
  }

  if (state.hasOnSave) {
    const saveBtn = createDeckButton(messages.save ?? 'Save', callbacks.onSave);
    saveBtn.dataset.pdFocusKey = 'save';
    actionsEl.appendChild(saveBtn);
  }

  toolbarEl.append(titleEl, actionsEl);

  if (activeFocusKey) {
    const nextTarget = toolbarEl.querySelector<HTMLElement>(
      `[data-pd-focus-key="${activeFocusKey}"]`
    );
    if (nextTarget && !(nextTarget as HTMLButtonElement).disabled) {
      nextTarget.focus();
    } else {
      toolbarEl.querySelector<HTMLElement>('[data-pd-focus-key="mode"]')?.focus();
    }
  }
}

export function renderDeckPageTabs(
  pageTabsEl: HTMLElement,
  config: DeckConfig,
  activePageId: string | null,
  mode: DeckMode,
  callbacks: {
    onSelectPage: (pageId: string) => void;
    onAddPage: (title: string) => void;
  }
): void {
  const pages = config.pages ?? [];
  if (pages.length === 0) {
    pageTabsEl.style.display = 'none';
    pageTabsEl.innerHTML = '';
    return;
  }

  pageTabsEl.style.display = 'flex';
  pageTabsEl.innerHTML = '';

  for (const page of pages) {
    const isActive = page.id === activePageId;
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = isActive ? 'pd-page-tab pd-page-tab-active' : 'pd-page-tab';
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-selected', String(isActive));
    tab.dataset.pdPageId = page.id;
    tab.textContent = page.title;
    tab.addEventListener('click', () => callbacks.onSelectPage(page.id));
    pageTabsEl.appendChild(tab);
  }

  if (mode === 'edit') {
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'pd-page-tab pd-page-tab-add';
    addBtn.textContent = '+ Page';
    addBtn.addEventListener('click', () => callbacks.onAddPage(`Page ${pages.length + 1}`));
    pageTabsEl.appendChild(addBtn);
  }
}

export function renderDeckBookmarkBar(
  bookmarkBarEl: HTMLElement,
  config: DeckConfig,
  mode: DeckMode,
  bookmarkFormOpen: boolean,
  callbacks: {
    onApplyBookmark: (id: string) => void;
    onRemoveBookmark: (id: string) => void;
    onSaveBookmark: (name: string) => void;
    onSetBookmarkFormOpen: (open: boolean) => void;
  }
): void {
  const bookmarks = config.bookmarks ?? [];
  if (bookmarks.length === 0 && mode !== 'edit') {
    bookmarkBarEl.style.display = 'none';
    bookmarkBarEl.innerHTML = '';
    return;
  }

  bookmarkBarEl.style.display = 'flex';
  bookmarkBarEl.innerHTML = '';

  const label = document.createElement('span');
  label.className = 'pd-bookmark-label';
  label.textContent = 'Views';
  bookmarkBarEl.appendChild(label);

  const list = document.createElement('div');
  list.className = 'pd-bookmark-list';
  for (const bm of bookmarks) {
    const itemWrap = document.createElement('div');
    itemWrap.className = 'pd-bookmark-item';

    const isActive = config.activeBookmarkId === bm.id;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = isActive ? 'pd-btn pd-bookmark-pill pd-bookmark-pill-active' : 'pd-btn pd-bookmark-pill';
    btn.setAttribute('data-pd-bookmark-id', bm.id);
    btn.setAttribute('aria-pressed', String(isActive));
    if (bm.description) btn.title = bm.description;
    btn.textContent = bm.name;
    btn.addEventListener('click', () => {
      callbacks.onApplyBookmark(bm.id);
    });
    itemWrap.appendChild(btn);

    if (mode === 'edit') {
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'pd-btn-mini';
      rmBtn.setAttribute('data-pd-bookmark-remove', bm.id);
      rmBtn.setAttribute('aria-label', `Remove view ${bm.name}`);
      rmBtn.textContent = '×';
      rmBtn.addEventListener('click', () => {
        callbacks.onRemoveBookmark(bm.id);
      });
      itemWrap.appendChild(rmBtn);
    }

    list.appendChild(itemWrap);
  }
  bookmarkBarEl.appendChild(list);

  if (bookmarkFormOpen) {
    const form = document.createElement('div');
    form.className = 'pd-bookmark-form';

    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'pd-input pd-bookmark-input';
    nameInput.placeholder = 'View name (e.g. Q3 Exceptions)';
    nameInput.setAttribute('data-pd-bookmark-name-input', 'true');
    nameInput.setAttribute('aria-label', 'New bookmark view name');

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'pd-btn pd-btn-primary pd-bookmark-save-btn';
    confirmBtn.setAttribute('data-pd-bookmark-save-confirm', 'true');
    confirmBtn.textContent = 'Save View';
    const commitSave = () => {
      const name = nameInput.value.trim();
      if (!name) return;
      callbacks.onSaveBookmark(name);
    };
    confirmBtn.addEventListener('click', commitSave);
    nameInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        commitSave();
      } else if (ev.key === 'Escape') {
        ev.preventDefault();
        callbacks.onSetBookmarkFormOpen(false);
      }
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'pd-btn-mini';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => {
      callbacks.onSetBookmarkFormOpen(false);
    });

    form.append(nameInput, confirmBtn, cancelBtn);
    bookmarkBarEl.appendChild(form);
  } else {
    const saveToggle = document.createElement('button');
    saveToggle.type = 'button';
    saveToggle.className = 'pd-btn-mini pd-bookmark-save-toggle';
    saveToggle.setAttribute('data-pd-bookmark-save-toggle', 'true');
    saveToggle.textContent = '+ Save View';
    saveToggle.addEventListener('click', () => {
      callbacks.onSetBookmarkFormOpen(true);
      bookmarkBarEl
        .querySelector<HTMLInputElement>('[data-pd-bookmark-name-input="true"]')
        ?.focus();
    });
    bookmarkBarEl.appendChild(saveToggle);
  }
}

export function renderDeckDrillBar(
  drillBarEl: HTMLElement,
  config: DeckConfig,
  navigationStack: DeckNavigationEntry[],
  activePageId: string | null,
  callbacks: {
    onNavigateBack: () => void;
    onResetNavigationPath: () => void;
  }
): void {
  if (navigationStack.length === 0) {
    drillBarEl.style.display = 'none';
    drillBarEl.innerHTML = '';
    return;
  }

  const topEntry = navigationStack[navigationStack.length - 1]!;
  const fromTitle =
    config.pages?.find((p) => p.id === topEntry.fromPageId)?.title ?? 'Origin';
  const currentTitle =
    config.pages?.find((p) => p.id === activePageId)?.title ?? topEntry.actionLabel;

  drillBarEl.style.display = 'flex';
  drillBarEl.innerHTML = '';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'pd-btn pd-drill-back-btn';
  backBtn.setAttribute('data-pd-drill-back', 'true');
  backBtn.textContent = `← Back to ${fromTitle}`;
  backBtn.addEventListener('click', callbacks.onNavigateBack);
  drillBarEl.appendChild(backBtn);

  const crumb = document.createElement('span');
  crumb.className = 'pd-drill-crumb';
  crumb.textContent = `${fromTitle} / ${currentTitle}`;
  drillBarEl.appendChild(crumb);

  if (topEntry.parameterSummary) {
    const ctxPill = document.createElement('span');
    ctxPill.className = 'pd-drill-context';
    ctxPill.setAttribute('data-pd-drill-context', 'true');
    ctxPill.textContent = topEntry.parameterSummary;
    drillBarEl.appendChild(ctxPill);
  }

  const resetLabel =
    topEntry.resetBehavior === 'restoreOrigin'
      ? 'Restores original context on back'
      : topEntry.resetBehavior === 'clearActionFilters'
        ? 'Clears drill filter on back'
        : 'Keeps filters on back';
  const meta = document.createElement('span');
  meta.className = 'pd-drill-meta';
  meta.textContent = resetLabel;
  drillBarEl.appendChild(meta);

  if (navigationStack.length > 1) {
    const resetPathBtn = document.createElement('button');
    resetPathBtn.type = 'button';
    resetPathBtn.className = 'pd-btn-mini';
    resetPathBtn.setAttribute('data-pd-drill-reset', 'true');
    resetPathBtn.textContent = 'Reset Path';
    resetPathBtn.addEventListener('click', callbacks.onResetNavigationPath);
    drillBarEl.appendChild(resetPathBtn);
  }
}

export function formatFilterPillRules(filters: FilterRule[]): string[] {
  return filters.map((rule) => {
    const formattedValue = Array.isArray(rule.value)
      ? rule.operator === 'between'
        ? `${String(rule.value[0])} to ${String(rule.value[1])}`
        : rule.value.map(String).join(', ')
      : `${rule.operator === 'gte' ? '>= ' : rule.operator === 'lte' ? '<= ' : ''}${String(rule.value)}`;
    return `${rule.field}: ${formattedValue}`;
  });
}
