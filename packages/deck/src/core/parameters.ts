import { cloneConfig } from './config.js';
import type {
  DeckConditionGroup,
  DeckConditionOperator,
  DeckConditionRule,
  DeckParameterConfig,
  DeckParameterValue,
  QuerySpec,
  WidgetConditionalTone,
  WidgetConfig,
  WidgetVisibilityRule,
} from './types.js';

export const PARAM_TOKEN_RE = /^\$param\.([A-Za-z0-9_-]+)$/;
const TEMPLATE_TOKEN_RE = /\{\{(param|paramLabel)\.([A-Za-z0-9_-]+)\}\}/g;
const EXPR_PARAM_RE = /(?<![A-Za-z0-9_])\$?param\.([A-Za-z0-9_-]+)(?![A-Za-z0-9_])/g;
const SAFE_EXPR_IDENT_RE = /^[A-Za-z_][A-Za-z0-9_.]*$/;

export function isParamToken(value: unknown): value is string {
  return typeof value === 'string' && PARAM_TOKEN_RE.test(value.trim());
}

export function extractParamTokenId(value: string): string | null {
  const match = PARAM_TOKEN_RE.exec(value.trim());
  return match ? match[1]! : null;
}

export function normalizeParameterOptions(
  param: DeckParameterConfig
): Array<{ value: DeckParameterValue; label: string }> {
  if (!param.allowedValues || param.allowedValues.length === 0) {
    return [];
  }
  return param.allowedValues.map((item) => {
    if (item !== null && typeof item === 'object' && 'value' in item) {
      return {
        value: item.value,
        label: item.label !== undefined && item.label !== '' ? item.label : String(item.value),
      };
    }
    return {
      value: item,
      label: String(item),
    };
  });
}

export function validateParameterValue(
  param: DeckParameterConfig,
  value: unknown
): { valid: true; value: DeckParameterValue } | { valid: false; error: string } {
  switch (param.type) {
    case 'string':
      if (typeof value !== 'string') {
        return { valid: false, error: `${param.label} must be a string.` };
      }
      break;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return { valid: false, error: `${param.label} must be a finite number.` };
      }
      if (param.min !== undefined && value < param.min) {
        return { valid: false, error: `${param.label} must be at least ${param.min}.` };
      }
      if (param.max !== undefined && value > param.max) {
        return { valid: false, error: `${param.label} must be at most ${param.max}.` };
      }
      break;
    case 'boolean':
      if (typeof value !== 'boolean') {
        return { valid: false, error: `${param.label} must be a boolean.` };
      }
      break;
    case 'date':
      if (typeof value !== 'string' || value.trim() === '' || Number.isNaN(Date.parse(value))) {
        return { valid: false, error: `${param.label} must be a valid date string.` };
      }
      break;
  }

  const options = normalizeParameterOptions(param);
  if (options.length > 0 && !options.some((opt) => opt.value === value)) {
    return {
      valid: false,
      error: `${param.label} must be one of the permitted values (${options.map((o) => o.label).join(', ')}).`,
    };
  }

  return { valid: true, value: value as DeckParameterValue };
}

export function resolveParameterValues(
  parameters: DeckParameterConfig[] | undefined,
  currentValues: Record<string, DeckParameterValue> | undefined
): Record<string, DeckParameterValue> {
  const resolved: Record<string, DeckParameterValue> = {};
  if (!parameters || parameters.length === 0) return resolved;

  for (const param of parameters) {
    const candidate = currentValues?.[param.id];
    if (candidate !== undefined) {
      const check = validateParameterValue(param, candidate);
      if (check.valid) {
        resolved[param.id] = check.value;
        continue;
      }
    }
    resolved[param.id] = param.defaultValue;
  }

  return resolved;
}

export function getParameterDisplayLabel(
  param: DeckParameterConfig | undefined,
  value: DeckParameterValue | undefined
): string {
  if (value === undefined) return '';
  if (param) {
    const options = normalizeParameterOptions(param);
    const matched = options.find((opt) => opt.value === value);
    if (matched) return matched.label;
  }
  return String(value);
}

export function interpolateParameterTemplate(
  text: string,
  parameters: DeckParameterConfig[] | undefined,
  values: Record<string, DeckParameterValue>
): string {
  if (!text.includes('{{')) return text;
  const paramMap = new Map<string, DeckParameterConfig>();
  if (parameters) {
    for (const p of parameters) paramMap.set(p.id, p);
  }
  return text.replace(TEMPLATE_TOKEN_RE, (full, kind: string, id: string) => {
    const val = values[id];
    if (val === undefined) return full;
    if (kind === 'paramLabel') {
      return getParameterDisplayLabel(paramMap.get(id), val);
    }
    return String(val);
  });
}

export function substituteExpressionParameters(
  expression: string,
  values: Record<string, DeckParameterValue>
): string {
  return expression.replace(EXPR_PARAM_RE, (full, id: string) => {
    const val = values[id];
    if (val === undefined) return full;
    if (typeof val === 'number') {
      return val < 0 ? `(${val})` : String(val);
    }
    if (typeof val === 'boolean') {
      return val ? '1' : '0';
    }
    if (SAFE_EXPR_IDENT_RE.test(val)) {
      return val;
    }
    throw new Error(
      `Parameter "${id}" value "${val}" cannot be substituted as an expression identifier.`
    );
  });
}

function isConditionGroup(rule: WidgetVisibilityRule): rule is DeckConditionGroup {
  return 'rules' in rule && Array.isArray(rule.rules);
}

function compareConditionValues(
  actual: DeckParameterValue | undefined,
  operator: DeckConditionOperator,
  expected: DeckParameterValue | DeckParameterValue[] | undefined
): boolean {
  if (operator === 'isTrue') return actual === true;
  if (operator === 'isFalse') return actual === false;
  if (actual === undefined) return false;

  if (operator === 'eq') return actual === expected;
  if (operator === 'neq') return actual !== expected;

  if (operator === 'in') {
    return Array.isArray(expected) && expected.includes(actual);
  }
  if (operator === 'notIn') {
    return !Array.isArray(expected) || !expected.includes(actual);
  }

  if (expected === undefined || Array.isArray(expected)) return false;

  if (typeof actual === 'number' && typeof expected === 'number') {
    if (operator === 'gt') return actual > expected;
    if (operator === 'gte') return actual >= expected;
    if (operator === 'lt') return actual < expected;
    if (operator === 'lte') return actual <= expected;
  }

  if (typeof actual === 'string' && typeof expected === 'string') {
    const leftTime = Date.parse(actual);
    const rightTime = Date.parse(expected);
    const leftVal = !Number.isNaN(leftTime) && !Number.isNaN(rightTime) ? leftTime : actual;
    const rightVal = !Number.isNaN(leftTime) && !Number.isNaN(rightTime) ? rightTime : expected;
    if (operator === 'gt') return leftVal > rightVal;
    if (operator === 'gte') return leftVal >= rightVal;
    if (operator === 'lt') return leftVal < rightVal;
    if (operator === 'lte') return leftVal <= rightVal;
  }

  return false;
}

function evaluateSingleCondition(
  rule: DeckConditionRule,
  values: Record<string, DeckParameterValue>
): boolean {
  return compareConditionValues(values[rule.parameterId], rule.operator, rule.value);
}

export function evaluateVisibilityRule(
  rule: WidgetVisibilityRule | undefined,
  values: Record<string, DeckParameterValue>
): boolean {
  if (!rule) return true;
  if (isConditionGroup(rule)) {
    if (rule.rules.length === 0) return true;
    const match = rule.match ?? 'and';
    return match === 'or'
      ? rule.rules.some((r) => evaluateSingleCondition(r, values))
      : rule.rules.every((r) => evaluateSingleCondition(r, values));
  }
  return evaluateSingleCondition(rule, values);
}

function resolveValueRecursively(
  value: unknown,
  parameters: DeckParameterConfig[] | undefined,
  values: Record<string, DeckParameterValue>
): unknown {
  if (typeof value === 'string') {
    const paramId = extractParamTokenId(value);
    if (paramId && values[paramId] !== undefined) {
      return values[paramId];
    }
    return interpolateParameterTemplate(value, parameters, values);
  }
  if (value === null || typeof value !== 'object' || value instanceof Date) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveValueRecursively(item, parameters, values));
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = resolveValueRecursively(v, parameters, values);
  }
  return out;
}

function resolveParamTokenOrKeep<T>(
  raw: T,
  values: Record<string, DeckParameterValue>
): T {
  if (typeof raw !== 'string') return raw;
  const id = extractParamTokenId(raw);
  if (!id || values[id] === undefined) return raw;
  return values[id] as unknown as T;
}

export function resolveQueryWithParameters(
  query: QuerySpec,
  values: Record<string, DeckParameterValue>
): QuerySpec {
  const next = cloneConfig(query);

  if (next.groupBy) {
    next.groupBy = next.groupBy.map((field) => String(resolveParamTokenOrKeep(field, values)));
  }

  if (next.aggregations) {
    next.aggregations = next.aggregations.map((agg) => ({
      ...agg,
      field: String(resolveParamTokenOrKeep(agg.field, values)),
      op: resolveParamTokenOrKeep(agg.op, values),
    }));
  }

  if (next.sort) {
    next.sort = next.sort.map((s) => ({
      ...s,
      field: String(resolveParamTokenOrKeep(s.field, values)),
    }));
  }

  if (next.filters) {
    next.filters = next.filters.map((f) => ({
      ...f,
      field: String(resolveParamTokenOrKeep(f.field, values)),
      value: Array.isArray(f.value)
        ? f.value.map((item) => resolveParamTokenOrKeep(item, values))
        : resolveParamTokenOrKeep(f.value, values),
    }));
  }

  if (next.postWindowFilters) {
    next.postWindowFilters = next.postWindowFilters.map((f) => ({
      ...f,
      field: String(resolveParamTokenOrKeep(f.field, values)),
      value: Array.isArray(f.value)
        ? f.value.map((item) => resolveParamTokenOrKeep(item, values))
        : resolveParamTokenOrKeep(f.value, values),
    }));
  }

  if (next.computedFields) {
    next.computedFields = next.computedFields.map((cf) => ({
      ...cf,
      ...(cf.left !== undefined ? { left: resolveParamTokenOrKeep(cf.left, values) } : {}),
      ...(cf.right !== undefined ? { right: resolveParamTokenOrKeep(cf.right, values) } : {}),
    }));
  }

  if (next.calculatedFields) {
    next.calculatedFields = next.calculatedFields.map((cf) => ({
      ...cf,
      expression: substituteExpressionParameters(cf.expression, values),
    }));
  }

  if (next.postCalculatedFields) {
    next.postCalculatedFields = next.postCalculatedFields.map((cf) => ({
      ...cf,
      expression: substituteExpressionParameters(cf.expression, values),
    }));
  }

  return next;
}

export function resolveWidgetWithParameters(
  widget: WidgetConfig,
  parameters: DeckParameterConfig[] | undefined,
  values: Record<string, DeckParameterValue>
): { widget: WidgetConfig; visible: boolean; tone: WidgetConditionalTone } {
  const visible = evaluateVisibilityRule(widget.visibleWhen, values);
  const cloned = cloneConfig(widget);

  let title = cloned.title;
  let options: Record<string, unknown> = cloned.options ? { ...cloned.options } : {};
  let tone: WidgetConditionalTone = 'default';

  if (cloned.conditionalPresentation) {
    for (const rule of cloned.conditionalPresentation) {
      if (!evaluateVisibilityRule(rule.when, values)) continue;
      if (rule.title !== undefined) {
        title = rule.title;
      }
      if (rule.options) {
        options = { ...options, ...cloneConfig(rule.options) };
      }
      if (rule.tone) {
        tone = rule.tone;
      }
    }
  }

  const resolvedTitle = interpolateParameterTemplate(title, parameters, values);
  const resolvedOptions = resolveValueRecursively(options, parameters, values) as Record<
    string,
    unknown
  >;
  const resolvedQuery = cloned.query
    ? resolveQueryWithParameters(cloned.query, values)
    : undefined;

  return {
    widget: {
      ...cloned,
      title: resolvedTitle,
      ...(cloned.options !== undefined || Object.keys(resolvedOptions).length > 0
        ? { options: resolvedOptions }
        : {}),
      ...(resolvedQuery !== undefined ? { query: resolvedQuery } : {}),
    },
    visible,
    tone,
  };
}
