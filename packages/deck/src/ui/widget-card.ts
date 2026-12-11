import { resolveMatchingActions } from '../core/actions.js';
import { cloneConfig } from '../core/config.js';
import type {
  DeckActionTrigger,
  DeckConfig,
  DeckDrillThroughEvent,
  DeckMode,
  DeckParameterValue,
  FilterRule,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  WidgetConditionalTone,
  WidgetConfig,
  WidgetDefinition,
  WidgetInstance,
} from '../core/types.js';

export interface MountedWidget {
  cardEl: HTMLElement;
  bodyEl: HTMLElement;
  instance: WidgetInstance | null;
  type: string;
}

export interface WidgetCardCallbacks {
  getMode: () => DeckMode;
  getConfig: () => DeckConfig;
  getParameterValues: () => Record<string, DeckParameterValue>;
  setParameterValue: (paramId: string, val: DeckParameterValue) => void;
  getDataset: (id: string) => RegisteredDataset | undefined;
  isAsyncDataset: (id: string) => boolean;
  query: (spec: QuerySpec, widgetId: string) => QueryResult;
  queryAsync: (spec: QuerySpec, widgetId: string, signal?: AbortSignal) => Promise<QueryResult>;
  isWidgetExplainable: (widget: WidgetConfig) => boolean;
  onExplainWidget: (widgetId: string, triggerEl: HTMLElement | null) => void;
  onExplainSubtotal: (
    widget: WidgetConfig,
    ctx: { groupField: string; groupValue: unknown; columnKey: string }
  ) => void;
  onRefreshWidget: (widgetId: string) => void;
  onToggleExpandWidget: (widgetId: string) => void;
  onDuplicateWidget: (widgetId: string) => WidgetConfig | null;
  onRemoveWidget: (widgetId: string) => void;
  onSelectWidget: (widgetId: string) => void;
  onNudgeWidget: (widgetId: string, dx: number, dy: number, resize: boolean) => void;
  onUpdateWidget: (widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>) => void;
  onSetFilters: (filters: FilterRule[]) => void;
  onEmitSelect: (widgetId: string, detail: Omit<DeckDrillThroughEvent, 'widgetId'>) => void;
  onEmitDrillThrough: (widget: WidgetConfig, detail: Omit<DeckDrillThroughEvent, 'widgetId'>) => void;
  attachChartSync?: (group: string, target: unknown, widgetId: string) => () => void;
  announce: (message: string) => void;
}

export function startInlineWidgetTitleEdit(
  currentTitle: string,
  titleEl: HTMLElement,
  onCommit: (nextTitle: string) => void
): void {
  if (titleEl.querySelector('input')) return;

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'pd-widget-title-input';
  input.value = currentTitle;
  input.setAttribute('aria-label', 'Edit widget title');
  input.addEventListener('pointerdown', (e) => e.stopPropagation());
  input.addEventListener('click', (e) => e.stopPropagation());

  let settled = false;
  const finish = (commit: boolean): void => {
    if (settled) return;
    settled = true;
    const next = input.value.trim();
    titleEl.textContent = commit && next ? next : currentTitle;
    if (commit && next && next !== currentTitle) {
      onCommit(next);
    }
  };

  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      finish(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      finish(false);
    }
  });
  input.addEventListener('blur', () => finish(true));

  titleEl.textContent = '';
  titleEl.appendChild(input);
  input.focus();
  input.select();
}

export function mountWidgetCard(
  widget: WidgetConfig,
  mode: DeckMode,
  definition: WidgetDefinition | undefined,
  savedWidgetState: Record<string, unknown> | undefined,
  cb: WidgetCardCallbacks
): MountedWidget {
  const cardEl = document.createElement('section');
  cardEl.className = 'pd-widget';
  cardEl.dataset.widgetId = widget.id;
  cardEl.tabIndex = mode === 'edit' ? 0 : -1;
  cardEl.setAttribute(
    'aria-label',
    mode === 'edit'
      ? `${widget.title} widget. Press Enter to edit, Arrow keys to move, Shift plus Arrow keys to resize.`
      : `${widget.title} widget`
  );

  const headerEl = document.createElement('div');
  headerEl.className = 'pd-widget-header';
  headerEl.setAttribute('data-pd-drag-handle', '');

  const titleEl = document.createElement('h3');
  titleEl.className = 'pd-widget-title';
  titleEl.textContent = widget.title;
  titleEl.title = 'Double-click in edit mode to rename';
  titleEl.addEventListener('dblclick', (event) => {
    if (cb.getMode() !== 'edit') return;
    event.stopPropagation();
    const currentWidget = cb.getConfig().widgets.find((w) => w.id === widget.id);
    if (!currentWidget) return;
    startInlineWidgetTitleEdit(currentWidget.title, titleEl, (next) => {
      cb.onUpdateWidget(widget.id, { title: next });
    });
  });

  const actionsWrap = document.createElement('div');
  actionsWrap.className = 'pd-widget-actions';

  const explainBtn = document.createElement('button');
  explainBtn.type = 'button';
  explainBtn.className = 'pd-widget-action pd-widget-explain';
  explainBtn.setAttribute('data-pd-widget-explain', widget.id);
  explainBtn.setAttribute('aria-label', `Explain ${widget.title}`);
  explainBtn.title = 'Explain this number';
  explainBtn.textContent = '?';
  explainBtn.style.display = cb.isWidgetExplainable(widget) ? '' : 'none';
  explainBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  explainBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    cb.onExplainWidget(widget.id, explainBtn);
  });

  const refreshBtn = document.createElement('button');
  refreshBtn.type = 'button';
  refreshBtn.className = 'pd-widget-action pd-widget-refresh';
  refreshBtn.setAttribute('aria-label', `Refresh ${widget.title}`);
  refreshBtn.title = 'Refresh data';
  refreshBtn.textContent = '↻';
  const widgetDsId = widget.query?.datasetId ?? widget.datasetId;
  refreshBtn.style.display = widgetDsId && cb.isAsyncDataset(widgetDsId) ? '' : 'none';
  refreshBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  refreshBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    cb.onRefreshWidget(widget.id);
  });

  const expandBtn = document.createElement('button');
  expandBtn.type = 'button';
  expandBtn.className = 'pd-widget-action pd-widget-expand';
  expandBtn.setAttribute('aria-label', `Expand ${widget.title}`);
  expandBtn.setAttribute('aria-expanded', 'false');
  expandBtn.title = 'Expand widget';
  expandBtn.textContent = '⤢';
  expandBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  expandBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    cb.onToggleExpandWidget(widget.id);
  });

  const duplicateBtn = document.createElement('button');
  duplicateBtn.type = 'button';
  duplicateBtn.className = 'pd-widget-action pd-widget-duplicate';
  duplicateBtn.setAttribute('aria-label', `Duplicate ${widget.title}`);
  duplicateBtn.title = 'Duplicate widget';
  duplicateBtn.textContent = '⧉';
  duplicateBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  duplicateBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    const created = cb.onDuplicateWidget(widget.id);
    if (created) {
      cb.announce(`Duplicated ${widget.title} widget.`);
    }
  });

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'pd-widget-remove';
  removeBtn.setAttribute('aria-label', `Remove ${widget.title}`);
  removeBtn.textContent = '×';
  removeBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
  removeBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    cb.onRemoveWidget(widget.id);
  });

  actionsWrap.append(explainBtn, refreshBtn, expandBtn, duplicateBtn, removeBtn);
  headerEl.append(titleEl, actionsWrap);

  const bodyEl = document.createElement('div');
  bodyEl.className = 'pd-widget-body';

  const resizeHandleEl = document.createElement('div');
  resizeHandleEl.className = 'pd-widget-resize';
  resizeHandleEl.setAttribute('data-pd-resize-handle', '');
  resizeHandleEl.setAttribute('aria-hidden', 'true');

  cardEl.append(headerEl, bodyEl, resizeHandleEl);
  cardEl.addEventListener('click', () => {
    if (cb.getMode() === 'edit') {
      cb.onSelectWidget(widget.id);
    }
  });
  cardEl.addEventListener('keydown', (event) => {
    if (cb.getMode() !== 'edit' || event.target !== cardEl) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      cb.onSelectWidget(widget.id);
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      cb.onRemoveWidget(widget.id);
      return;
    }
    if (
      event.key === 'ArrowLeft' ||
      event.key === 'ArrowRight' ||
      event.key === 'ArrowUp' ||
      event.key === 'ArrowDown'
    ) {
      event.preventDefault();
      const dx = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      const dy = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      cb.onNudgeWidget(widget.id, dx, dy, event.shiftKey);
    }
  });

  let instance: WidgetInstance | null = null;
  if (definition) {
    const validationErr = definition.validateOptions?.(widget.options ?? {}) ?? null;
    if (validationErr) {
      const errBox = document.createElement('div');
      errBox.className = 'pd-widget-error';
      errBox.setAttribute('data-pd-widget-error', 'true');
      errBox.setAttribute('role', 'alert');
      errBox.textContent = `Widget option error: ${validationErr}`;
      bodyEl.appendChild(errBox);
    } else {
      try {
        const result = definition.mount({
          container: bodyEl,
          widget,
          mode,
          filters: cb.getConfig().filters,
          getFilters: () => cb.getConfig().filters,
          parameters: cb.getParameterValues(),
          getParameterValues: () => cb.getParameterValues(),
          setParameterValue: (paramId, val) => cb.setParameterValue(paramId, val),
          getDataset: (id) => cb.getDataset(id),
          isAsyncDataset: (id) => cb.isAsyncDataset(id),
          query: (spec) => cb.query(spec, widget.id),
          queryAsync: (spec, signal) => cb.queryAsync(spec, widget.id, signal),
          emitFilter: (rule) => {
            const current = cb.getConfig().filters.filter((f) => f.id !== widget.id);
            if (rule) {
              current.push({
                ...rule,
                id: widget.id,
                provenance: rule.provenance ?? {
                  source: 'cross-filter',
                  label: widget.title,
                  sourceWidgetId: widget.id,
                },
              });
            }
            cb.onSetFilters(current);
          },
          hasWidgetAction: (trigger: DeckActionTrigger) =>
            resolveMatchingActions(cb.getConfig().actions, widget.id, trigger).length > 0,
          emitSelect: (detail) => cb.onEmitSelect(widget.id, detail),
          emitDrillThrough: (detail) => cb.onEmitDrillThrough(widget, detail),
          onExplainSubtotal: (subCtx) => cb.onExplainSubtotal(widget, subCtx),
          attachChartSync: cb.attachChartSync,
          updateOptions: (patch) => cb.onUpdateWidget(widget.id, { options: patch }),
        });
        instance = result ?? null;
        if (savedWidgetState && instance?.setState) {
          instance.setState(cloneConfig(savedWidgetState));
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const errBox = document.createElement('div');
        errBox.className = 'pd-widget-error';
        errBox.setAttribute('data-pd-widget-error', 'true');
        errBox.setAttribute('role', 'alert');
        errBox.textContent = `Widget failed to render: ${msg}`;
        bodyEl.innerHTML = '';
        bodyEl.appendChild(errBox);
      }
    }
  } else {
    const fallback = document.createElement('div');
    fallback.className = 'pd-widget-unknown';
    fallback.textContent = `Unknown widget type: "${widget.type}"`;
    bodyEl.appendChild(fallback);
  }

  return { cardEl, bodyEl, instance, type: widget.type };
}

export function updateWidgetCardChrome(
  cardEl: HTMLElement,
  widget: WidgetConfig,
  mode: DeckMode,
  selectedWidgetId: string | null,
  flags: { explainable: boolean; isAsync: boolean }
): void {
  const titleEl = cardEl.querySelector<HTMLElement>('.pd-widget-title');
  if (titleEl && !titleEl.querySelector('input') && titleEl.textContent !== widget.title) {
    titleEl.textContent = widget.title;
  }
  cardEl.tabIndex = mode === 'edit' ? 0 : -1;
  cardEl.setAttribute(
    'aria-label',
    mode === 'edit'
      ? `${widget.title} widget. Press Enter to edit, Arrow keys to move, Shift plus Arrow keys to resize.`
      : `${widget.title} widget`
  );
  cardEl.querySelector<HTMLElement>('.pd-widget-remove')?.setAttribute('aria-label', `Remove ${widget.title}`);
  cardEl.querySelector<HTMLElement>('.pd-widget-duplicate')?.setAttribute('aria-label', `Duplicate ${widget.title}`);
  const explainBtn = cardEl.querySelector<HTMLElement>('.pd-widget-explain');
  if (explainBtn) {
    explainBtn.style.display = flags.explainable ? '' : 'none';
    explainBtn.setAttribute('aria-label', `Explain ${widget.title}`);
  }
  const refreshBtn = cardEl.querySelector<HTMLElement>('.pd-widget-refresh');
  if (refreshBtn) {
    refreshBtn.style.display = flags.isAsync ? '' : 'none';
    refreshBtn.setAttribute('aria-label', `Refresh ${widget.title}`);
  }
  cardEl.classList.toggle('pd-widget-selected', widget.id === selectedWidgetId);
}

export function applyWidgetCardDecorations(
  cardEl: HTMLElement,
  widget: WidgetConfig,
  mode: DeckMode,
  tone: WidgetConditionalTone,
  visible: boolean,
  selectedWidgetId: string | null,
  options:
    | {
        isNarrowEdit?: boolean;
        hiddenOnNarrow?: boolean;
        canMoveUp?: boolean;
        canMoveDown?: boolean;
      }
    | undefined,
  callbacks: {
    onMoveNarrow: (widgetId: string, delta: -1 | 1) => void;
    onToggleNarrowHidden: (widgetId: string) => void;
  }
): void {
  if (tone !== 'default') {
    cardEl.dataset.pdTone = tone;
  } else {
    delete cardEl.dataset.pdTone;
  }

  const hiddenOnNarrow = Boolean(options?.hiddenOnNarrow);
  const isHiddenInEdit = mode === 'edit' && (!visible || hiddenOnNarrow);
  cardEl.classList.toggle('pd-widget-conditional-hidden', isHiddenInEdit);
  let badge = cardEl.querySelector<HTMLElement>('[data-pd-conditional-hidden="true"]');
  if (isHiddenInEdit) {
    const badgeLabel = hiddenOnNarrow ? 'Hidden on narrow screens' : 'Hidden in view mode';
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'pd-conditional-badge';
      badge.setAttribute('data-pd-conditional-hidden', 'true');
      const actionsWrap = cardEl.querySelector('.pd-widget-actions');
      const headerEl = cardEl.querySelector('.pd-widget-header');
      if (headerEl && actionsWrap) {
        headerEl.insertBefore(badge, actionsWrap);
      } else if (headerEl) {
        headerEl.appendChild(badge);
      }
    }
    badge.textContent = badgeLabel;
  } else {
    badge?.remove();
  }

  const actionsWrap = cardEl.querySelector<HTMLElement>('.pd-widget-actions');
  if (actionsWrap) {
    actionsWrap.querySelector('.pd-narrow-controls')?.remove();
    if (options?.isNarrowEdit) {
      const narrowWrap = document.createElement('span');
      narrowWrap.className = 'pd-narrow-controls';

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = 'pd-btn-mini';
      upBtn.textContent = '↑';
      upBtn.disabled = options.canMoveUp === false;
      upBtn.setAttribute('data-pd-narrow-up', widget.id);
      upBtn.setAttribute('aria-label', `Move ${widget.title} up on narrow screens`);
      upBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      upBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        callbacks.onMoveNarrow(widget.id, -1);
      });

      const downBtn = document.createElement('button');
      downBtn.type = 'button';
      downBtn.className = 'pd-btn-mini';
      downBtn.textContent = '↓';
      downBtn.disabled = options.canMoveDown === false;
      downBtn.setAttribute('data-pd-narrow-down', widget.id);
      downBtn.setAttribute('aria-label', `Move ${widget.title} down on narrow screens`);
      downBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      downBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        callbacks.onMoveNarrow(widget.id, 1);
      });

      const hideBtn = document.createElement('button');
      hideBtn.type = 'button';
      hideBtn.className = 'pd-btn-mini';
      hideBtn.textContent = hiddenOnNarrow ? 'Show' : 'Hide';
      hideBtn.setAttribute('data-pd-narrow-hide', widget.id);
      hideBtn.setAttribute(
        'aria-label',
        `${hiddenOnNarrow ? 'Show' : 'Hide'} ${widget.title} on narrow screens`
      );
      hideBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      hideBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        callbacks.onToggleNarrowHidden(widget.id);
      });

      narrowWrap.append(upBtn, downBtn, hideBtn);
      actionsWrap.insertBefore(narrowWrap, actionsWrap.firstChild);
    }
  }

  cardEl.classList.toggle('pd-widget-selected', widget.id === selectedWidgetId);
}
