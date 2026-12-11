import type {
  FormConditionExpr,
  FormConditionRule,
  FormFieldRuntimeState,
  FormFieldSchema,
  FormSchema,
} from './types.js';

function isValueEmpty(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') return val.trim().length === 0;
  if (Array.isArray(val)) return val.length === 0;
  if (typeof val === 'boolean') return val === false;
  return false;
}

function evaluateRule(
  rule: FormConditionRule,
  values: Readonly<Record<string, unknown>>
): boolean {
  const actual = values[rule.field];
  switch (rule.op) {
    case 'empty':
      return isValueEmpty(actual);
    case 'notEmpty':
      return !isValueEmpty(actual);
    case 'eq':
      return actual === rule.value;
    case 'neq':
      return actual !== rule.value;
    case 'gt':
      return typeof actual === 'number' && typeof rule.value === 'number' && actual > rule.value;
    case 'gte':
      return typeof actual === 'number' && typeof rule.value === 'number' && actual >= rule.value;
    case 'lt':
      return typeof actual === 'number' && typeof rule.value === 'number' && actual < rule.value;
    case 'lte':
      return typeof actual === 'number' && typeof rule.value === 'number' && actual <= rule.value;
    case 'in':
      return Array.isArray(rule.value) && rule.value.includes(actual);
  }
}

export function evaluateCondition(
  expr: FormConditionExpr | undefined,
  values: Readonly<Record<string, unknown>>
): boolean {
  if (!expr) return true;
  if ('all' in expr) {
    return expr.all.every((sub) => evaluateCondition(sub, values));
  }
  if ('any' in expr) {
    return expr.any.some((sub) => evaluateCondition(sub, values));
  }
  if ('not' in expr) {
    return !evaluateCondition(expr.not, values);
  }
  return evaluateRule(expr, values);
}

export function collectSchemaFields(schema: FormSchema): FormFieldSchema[] {
  if (schema.steps && schema.steps.length > 0) {
    return schema.steps.flatMap((s) => s.fields);
  }
  return [...(schema.fields ?? [])];
}

export function resolveFieldStates(
  schema: FormSchema,
  values: Readonly<Record<string, unknown>>
): Record<string, FormFieldRuntimeState> {
  const result: Record<string, FormFieldRuntimeState> = {};
  for (const field of collectSchemaFields(schema)) {
    const visible = field.visibleWhen ? evaluateCondition(field.visibleWhen, values) : true;
    const disabled = field.disabledWhen ? evaluateCondition(field.disabledWhen, values) : false;
    result[field.name] = { visible, disabled };
  }
  return result;
}
