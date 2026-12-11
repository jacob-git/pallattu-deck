import type {
  DeckActionConfig,
  DeckActionKind,
  DeckActionResetBehavior,
  DeckActionTrigger,
  DeckConditionOperator,
  DeckConditionRule,
  DeckPageConfig,
  DeckParameterConfig,
  DeckParameterValue,
  FilterScope,
  WidgetConfig,
} from '../core/types.js';
import type { TableInspectorUiHelpers } from './inspector-table.js';

interface ActionFormDraft {
  widgetId: string;
  label: string;
  trigger: string;
  kind: string;
  targetPage: string;
  sourceField: string;
  targetField: string;
  scope: string;
  reset: string;
}

const inspectorActionDrafts = new WeakMap<HTMLElement, ActionFormDraft>();

export interface ActionsConditionsContext {
  container: HTMLElement;
  widget: WidgetConfig;
  pages?: DeckPageConfig[];
  parameters?: DeckParameterConfig[];
  actions?: DeckActionConfig[];
  onAddAction?: (action: DeckActionConfig) => void;
  onRemoveAction?: (actionId: string) => void;
  onUpdate: (widgetId: string, patch: Partial<Omit<WidgetConfig, 'id'>>) => void;
}

/** Captures transient Action builder inputs before the Inspector subtree rebuilds. */
export function saveInspectorActionDraft(container: HTMLElement, widgetId: string): void {
  const existingLabel = container.querySelector<HTMLInputElement>('[data-pd-action-label="true"]');
  if (existingLabel && container.dataset.pdInspectorWidgetId === widgetId) {
    inspectorActionDrafts.set(container, {
      widgetId,
      label: existingLabel.value,
      trigger: container.querySelector<HTMLSelectElement>('[data-pd-action-trigger="true"]')?.value ?? 'select',
      kind: container.querySelector<HTMLSelectElement>('[data-pd-action-kind="true"]')?.value ?? 'navigatePage',
      targetPage: container.querySelector<HTMLSelectElement>('[data-pd-action-target-page="true"]')?.value ?? '',
      sourceField: container.querySelector<HTMLInputElement>('[data-pd-action-source-field="true"]')?.value ?? '',
      targetField: container.querySelector<HTMLInputElement>('[data-pd-action-target-field="true"]')?.value ?? '',
      scope: container.querySelector<HTMLSelectElement>('[data-pd-action-scope="true"]')?.value ?? 'dataset',
      reset: container.querySelector<HTMLSelectElement>('[data-pd-action-reset="true"]')?.value ?? 'restoreOrigin',
    });
  }
}

/** Clears transient Action builder drafts when the Inspector closes. */
export function clearInspectorActionDraft(container: HTMLElement): void {
  inspectorActionDrafts.delete(container);
  delete container.dataset.pdInspectorWidgetId;
}

/** Renders Actions & Drill Paths and Conditional Visibility controls in the Studio Inspector. */
export function appendActionsAndConditionsControls(
  form: HTMLElement,
  ctx: ActionsConditionsContext,
  helpers: TableInspectorUiHelpers
): void {
  const { container, widget, pages, parameters, actions, onAddAction, onRemoveAction, onUpdate } = ctx;
  const { createSelect } = helpers;

  if ((widget.type === 'chart' || widget.type === 'kpi' || widget.type === 'table') && onAddAction) {
    const actionsSection = document.createElement('div');
    actionsSection.className = 'pd-inspector-field pd-actions-section';
    actionsSection.setAttribute('data-pd-actions-section', 'true');

    const sectionTitle = document.createElement('div');
    sectionTitle.className = 'pd-inspector-label';
    sectionTitle.textContent = 'Actions & Drill Paths';
    actionsSection.appendChild(sectionTitle);

    const widgetActions = (actions ?? []).filter(
      (a) => a.sourceWidgetId === widget.id || a.sourceWidgetId === '*'
    );

    if (widgetActions.length > 0) {
      const list = document.createElement('div');
      list.className = 'pd-action-list';
      for (const act of widgetActions) {
        const item = document.createElement('div');
        item.className = 'pd-action-item';
        const desc = document.createElement('div');
        desc.className = 'pd-action-desc';
        const pageTitle = act.targetPageId
          ? pages?.find((p) => p.id === act.targetPageId)?.title ?? act.targetPageId
          : '';
        const mappingDesc =
          act.parameterMappings && act.parameterMappings.length > 0
            ? act.parameterMappings.map((m) => `${m.sourceField} -> ${m.targetField}`).join(', ')
            : 'auto field';
        desc.textContent = `${act.label ?? act.id} (${act.trigger} -> ${act.kind}${pageTitle ? `: ${pageTitle}` : ''}, ${mappingDesc}, ${act.filterScope ?? 'dataset'}, ${act.resetBehavior ?? 'restoreOrigin'})`;
        item.appendChild(desc);

        if (onRemoveAction) {
          const rmBtn = document.createElement('button');
          rmBtn.type = 'button';
          rmBtn.className = 'pd-btn-mini';
          rmBtn.setAttribute('data-pd-remove-action', act.id);
          rmBtn.textContent = '×';
          rmBtn.setAttribute('aria-label', `Remove action ${act.label ?? act.id}`);
          rmBtn.addEventListener('click', () => onRemoveAction(act.id));
          item.appendChild(rmBtn);
        }
        list.appendChild(item);
      }
      actionsSection.appendChild(list);
    }

    const savedDraft = inspectorActionDrafts.get(container);
    const activeDraft = savedDraft && savedDraft.widgetId === widget.id ? savedDraft : undefined;

    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'pd-input';
    labelInput.placeholder = 'Action label (e.g. Open Orders)';
    labelInput.setAttribute('data-pd-action-label', 'true');
    labelInput.setAttribute('aria-label', 'Action label');
    if (activeDraft) labelInput.value = activeDraft.label;

    const triggerSel = createSelect(
      [
        { value: 'select', label: 'Trigger: Click / Select' },
        { value: 'drillThrough', label: 'Trigger: Double-click / Drill' },
      ],
      activeDraft?.trigger || 'select',
      () => {}
    );
    triggerSel.setAttribute('data-pd-action-trigger', 'true');
    triggerSel.setAttribute('aria-label', 'Action trigger');

    const kindSel = createSelect(
      [
        { value: 'navigatePage', label: 'Action: Open Page' },
        { value: 'filter', label: 'Action: Apply Filter' },
        { value: 'resetFilters', label: 'Action: Reset Filters' },
      ],
      activeDraft?.kind || 'navigatePage',
      () => {}
    );
    kindSel.setAttribute('data-pd-action-kind', 'true');
    kindSel.setAttribute('aria-label', 'Action kind');

    const pageOptions = (pages ?? []).map((p) => ({ value: p.id, label: `Page: ${p.title}` }));
    const targetPageSel = createSelect(
      pageOptions.length > 0 ? pageOptions : [{ value: '', label: '(No target pages)' }],
      activeDraft?.targetPage || pageOptions.find((p) => p.value !== widget.pageId)?.value || pageOptions[0]?.value || '',
      () => {}
    );
    targetPageSel.setAttribute('data-pd-action-target-page', 'true');
    targetPageSel.setAttribute('aria-label', 'Action target page');

    const sourceFieldInput = document.createElement('input');
    sourceFieldInput.type = 'text';
    sourceFieldInput.className = 'pd-input';
    sourceFieldInput.placeholder = 'Source field (e.g. quarter or $value)';
    sourceFieldInput.setAttribute('data-pd-action-source-field', 'true');
    sourceFieldInput.setAttribute('aria-label', 'Parameter source field');
    const defaultSrcField =
      typeof widget.options?.xField === 'string' && widget.options.xField
        ? widget.options.xField
        : widget.query?.groupBy?.[0] ?? '$value';
    sourceFieldInput.value = activeDraft ? activeDraft.sourceField : defaultSrcField;

    const targetFieldInput = document.createElement('input');
    targetFieldInput.type = 'text';
    targetFieldInput.className = 'pd-input';
    targetFieldInput.placeholder = 'Target field (e.g. quarter)';
    targetFieldInput.setAttribute('data-pd-action-target-field', 'true');
    targetFieldInput.setAttribute('aria-label', 'Parameter target field');
    targetFieldInput.value = activeDraft
      ? activeDraft.targetField
      : defaultSrcField === '$value'
        ? ''
        : defaultSrcField;

    const scopeSel = createSelect(
      [
        { value: 'dataset', label: 'Scope: Dataset' },
        { value: 'global', label: 'Scope: All Widgets (Global)' },
        { value: 'widget', label: 'Scope: Target Widgets' },
      ],
      activeDraft?.scope || 'dataset',
      () => {}
    );
    scopeSel.setAttribute('data-pd-action-scope', 'true');
    scopeSel.setAttribute('aria-label', 'Action filter scope');

    const resetSel = createSelect(
      [
        { value: 'restoreOrigin', label: 'Back: Restore Original Context' },
        { value: 'clearActionFilters', label: 'Back: Clear Action Filter Only' },
        { value: 'keepFilters', label: 'Back: Keep Applied Filters' },
      ],
      activeDraft?.reset || 'restoreOrigin',
      () => {}
    );
    resetSel.setAttribute('data-pd-action-reset', 'true');
    resetSel.setAttribute('aria-label', 'Back navigation reset behavior');

    const syncPageVisibility = () => {
      targetPageSel.style.display = kindSel.value === 'navigatePage' ? '' : 'none';
    };
    syncPageVisibility();
    kindSel.addEventListener('change', syncPageVisibility);

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'pd-btn';
    addBtn.setAttribute('data-pd-add-action', 'true');
    addBtn.textContent = '+ Add Action';
    addBtn.addEventListener('click', () => {
      const kind = kindSel.value as DeckActionKind;
      if (kind === 'navigatePage' && !targetPageSel.value) return;
      const srcField = sourceFieldInput.value.trim();
      const tgtField = targetFieldInput.value.trim();
      const datasetId = widget.query?.datasetId ?? widget.datasetId;
      const action: DeckActionConfig = {
        id: `action-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        label: labelInput.value.trim() || undefined,
        sourceWidgetId: widget.id,
        trigger: triggerSel.value as DeckActionTrigger,
        kind,
        ...(kind === 'navigatePage' ? { targetPageId: targetPageSel.value } : {}),
        ...(kind !== 'resetFilters' && srcField && tgtField
          ? { parameterMappings: [{ sourceField: srcField, targetField: tgtField, operator: 'eq' }] }
          : {}),
        filterScope: scopeSel.value as FilterScope,
        ...(scopeSel.value === 'dataset' && datasetId ? { targetDatasetId: datasetId } : {}),
        resetBehavior: resetSel.value as DeckActionResetBehavior,
      };
      labelInput.value = '';
      inspectorActionDrafts.delete(container);
      onAddAction(action);
    });

    actionsSection.append(
      labelInput,
      triggerSel,
      kindSel,
      targetPageSel,
      sourceFieldInput,
      targetFieldInput,
      scopeSel,
      resetSel,
      addBtn
    );
    form.appendChild(actionsSection);
  }

  if (parameters && parameters.length > 0) {
    const visSection = document.createElement('div');
    visSection.className = 'pd-inspector-field pd-visibility-section';
    visSection.setAttribute('data-pd-visibility-section', 'true');

    const sectionTitle = document.createElement('div');
    sectionTitle.className = 'pd-inspector-label';
    sectionTitle.textContent = 'Conditional Visibility';
    visSection.appendChild(sectionTitle);

    const existingRule =
      widget.visibleWhen && !('rules' in widget.visibleWhen)
        ? (widget.visibleWhen as DeckConditionRule)
        : undefined;

    const paramSel = createSelect(
      [{ value: '', label: 'Always visible' }, ...parameters.map((p) => ({ value: p.id, label: `When ${p.label}` }))],
      existingRule?.parameterId ?? '',
      () => {}
    );
    paramSel.setAttribute('data-pd-visibility-param', 'true');
    paramSel.setAttribute('aria-label', 'Visibility parameter');

    const opSel = createSelect(
      [
        { value: 'isTrue', label: 'is true' },
        { value: 'isFalse', label: 'is false' },
        { value: 'eq', label: 'equals' },
        { value: 'neq', label: 'does not equal' },
        { value: 'gt', label: 'greater than' },
        { value: 'gte', label: 'at least' },
        { value: 'lt', label: 'less than' },
        { value: 'lte', label: 'at most' },
      ],
      existingRule?.operator ?? 'isTrue',
      () => {}
    );
    opSel.setAttribute('data-pd-visibility-operator', 'true');
    opSel.setAttribute('aria-label', 'Visibility operator');

    const valInput = document.createElement('input');
    valInput.type = 'text';
    valInput.className = 'pd-input';
    valInput.placeholder = 'Comparison value';
    valInput.setAttribute('data-pd-visibility-value', 'true');
    valInput.setAttribute('aria-label', 'Visibility value');
    valInput.value =
      existingRule?.value !== undefined && !Array.isArray(existingRule.value) ? String(existingRule.value) : '';

    const syncVisibilityInputs = () => {
      const hasParam = paramSel.value !== '';
      const needsVal = opSel.value !== 'isTrue' && opSel.value !== 'isFalse';
      opSel.style.display = hasParam ? '' : 'none';
      valInput.style.display = hasParam && needsVal ? '' : 'none';
    };
    syncVisibilityInputs();

    const applyVisibility = () => {
      const paramId = paramSel.value;
      if (!paramId) {
        onUpdate(widget.id, { visibleWhen: undefined });
        return;
      }
      const paramDef = parameters.find((p) => p.id === paramId);
      let op = opSel.value as DeckConditionOperator;
      if (paramDef?.type === 'boolean' && op !== 'isTrue' && op !== 'isFalse') {
        op = 'isTrue';
        opSel.value = 'isTrue';
      } else if (paramDef && paramDef.type !== 'boolean' && (op === 'isTrue' || op === 'isFalse')) {
        op = 'eq';
        opSel.value = 'eq';
      }
      syncVisibilityInputs();

      if (op === 'isTrue' || op === 'isFalse') {
        onUpdate(widget.id, { visibleWhen: { parameterId: paramId, operator: op } });
        return;
      }

      const rawVal = valInput.value.trim();
      let typedVal: DeckParameterValue = rawVal;
      if (paramDef?.type === 'number') {
        const parsed = Number(rawVal);
        if (!Number.isFinite(parsed)) return;
        typedVal = parsed;
      } else if (paramDef?.type === 'boolean') {
        typedVal = rawVal.toLowerCase() === 'true';
      }
      onUpdate(widget.id, { visibleWhen: { parameterId: paramId, operator: op, value: typedVal } });
    };

    paramSel.addEventListener('change', () => {
      const paramDef = parameters.find((p) => p.id === paramSel.value);
      if (paramDef?.type === 'boolean') {
        opSel.value = 'isTrue';
      } else if (paramDef) {
        opSel.value = 'eq';
        if (!valInput.value.trim()) valInput.value = String(paramDef.defaultValue);
      }
      applyVisibility();
    });
    opSel.addEventListener('change', applyVisibility);
    valInput.addEventListener('change', applyVisibility);

    visSection.append(paramSel, opSel, valInput);
    form.appendChild(visSection);
  }
}
