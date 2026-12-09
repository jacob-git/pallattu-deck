import { cloneConfig } from './config.js';
import type {
  DeckActionConfig,
  DeckActionParameterMapping,
  DeckActionResetBehavior,
  DeckActionTrigger,
  DeckDrillThroughEvent,
  DeckNavigationEntry,
  FilterRule,
  WidgetConfig,
} from './types.js';

export function resolveMatchingActions(
  actions: DeckActionConfig[] | undefined,
  widgetId: string,
  trigger: DeckActionTrigger
): DeckActionConfig[] {
  if (!actions || actions.length === 0) return [];
  return actions.filter(
    (action) =>
      (action.sourceWidgetId === widgetId || action.sourceWidgetId === '*') &&
      action.trigger === trigger
  );
}

export function resolveActionParameterValue(
  mapping: DeckActionParameterMapping,
  payload: Omit<DeckDrillThroughEvent, 'widgetId'>
): unknown {
  if (mapping.sourceField === '$value') {
    return payload.value;
  }
  if (mapping.sourceField === '$seriesKey') {
    return payload.seriesKey;
  }
  if (
    payload.datum &&
    Object.prototype.hasOwnProperty.call(payload.datum, mapping.sourceField)
  ) {
    return payload.datum[mapping.sourceField];
  }
  if (mapping.sourceField === payload.field) {
    return payload.value;
  }
  return undefined;
}

export function buildActionFilters(
  action: DeckActionConfig,
  sourceWidget: WidgetConfig | undefined,
  payload: Omit<DeckDrillThroughEvent, 'widgetId'>
): { rules: FilterRule[]; summary: string } {
  if (action.kind === 'resetFilters') {
    return { rules: [], summary: '' };
  }

  const mappings: DeckActionParameterMapping[] =
    action.parameterMappings && action.parameterMappings.length > 0
      ? action.parameterMappings
      : payload.field && payload.value !== undefined
        ? [{ sourceField: payload.field, targetField: payload.field, operator: 'eq' }]
        : [];

  const rules: FilterRule[] = [];
  const summaryParts: string[] = [];
  const scope = action.filterScope ?? 'dataset';
  const defaultDatasetId =
    payload.datasetId ?? sourceWidget?.query?.datasetId ?? sourceWidget?.datasetId;

  for (const mapping of mappings) {
    const val = resolveActionParameterValue(mapping, payload);
    if (val === undefined) continue;

    const targetDs = mapping.targetDatasetId ?? action.targetDatasetId ?? defaultDatasetId;
    const rule: FilterRule = {
      id: `action:${action.id}:${mapping.targetField}`,
      field: mapping.targetField,
      operator: mapping.operator ?? 'eq',
      value: cloneConfig(val),
      scope,
      ...(targetDs ? { datasetId: targetDs } : {}),
      ...(scope === 'dataset' && targetDs ? { targetDatasetId: targetDs } : {}),
      ...(scope === 'widget' && action.targetWidgetIds
        ? { targetWidgetIds: [...action.targetWidgetIds] }
        : {}),
      provenance: {
        source: 'drill-down',
        label: action.label ?? (sourceWidget ? `Drill: ${sourceWidget.title}` : 'Action'),
        ...(sourceWidget ? { sourceWidgetId: sourceWidget.id } : {}),
      },
    };
    rules.push(rule);
    const valStr = Array.isArray(val) ? val.map(String).join(', ') : String(val);
    summaryParts.push(`${mapping.targetField} = ${valStr}`);
  }

  return { rules, summary: summaryParts.join(', ') };
}

export function mergeActionFilters(
  currentFilters: FilterRule[],
  actionRules: FilterRule[]
): FilterRule[] {
  if (actionRules.length === 0) return cloneConfig(currentFilters);
  const incomingIds = new Set(
    actionRules.map((r) => r.id).filter((id): id is string => typeof id === 'string' && id.length > 0)
  );
  const retained = currentFilters.filter((rule) => !rule.id || !incomingIds.has(rule.id));
  return [...cloneConfig(retained), ...cloneConfig(actionRules)];
}

export function applyBackResetBehavior(
  currentFilters: FilterRule[],
  entry: DeckNavigationEntry,
  override?: DeckActionResetBehavior
): FilterRule[] {
  const mode = override ?? entry.resetBehavior;
  if (mode === 'keepFilters') {
    return cloneConfig(currentFilters);
  }
  if (mode === 'clearActionFilters') {
    const actionIds = new Set(entry.appliedFilterIds);
    return cloneConfig(currentFilters.filter((rule) => !rule.id || !actionIds.has(rule.id)));
  }
  return cloneConfig(entry.originFilters);
}
