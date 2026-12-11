import { collectSchemaFields } from './conditions.js';
import { cloneFormValue } from './serialize.js';
import type { FormFieldSchema, FormSchema } from './types.js';

export function getSchemaFields(schema: FormSchema, stepIndex?: number): FormFieldSchema[] {
  if (schema.steps && schema.steps.length > 0) {
    if (stepIndex !== undefined) {
      return [...(schema.steps[stepIndex]?.fields ?? [])];
    }
    return schema.steps.flatMap((s) => s.fields);
  }
  return [...(schema.fields ?? [])];
}

function defaultValueForField(field: FormFieldSchema): unknown {
  if (field.defaultValue !== undefined) return cloneFormValue(field.defaultValue);
  if (field.type === 'checkbox') return false;
  if (field.type === 'array') return [];
  return '';
}

export function createInitialValues(
  schema: FormSchema,
  initialValues: Readonly<Record<string, unknown>> = {}
): Record<string, unknown> {
  const out: Record<string, unknown> = cloneFormValue({ ...initialValues });
  for (const field of collectSchemaFields(schema)) {
    if (out[field.name] === undefined) {
      out[field.name] = defaultValueForField(field);
    }
  }
  return out;
}

export function getDirtyFields(
  initialValues: Readonly<Record<string, unknown>>,
  currentValues: Readonly<Record<string, unknown>>
): string[] {
  const keys = new Set([...Object.keys(initialValues), ...Object.keys(currentValues)]);
  const dirty: string[] = [];
  for (const k of keys) {
    if (JSON.stringify(initialValues[k]) !== JSON.stringify(currentValues[k])) {
      dirty.push(k);
    }
  }
  return dirty;
}

export function isFormDirty(
  initialValues: Readonly<Record<string, unknown>>,
  currentValues: Readonly<Record<string, unknown>>
): boolean {
  return getDirtyFields(initialValues, currentValues).length > 0;
}

export function addArrayItem(
  values: Readonly<Record<string, unknown>>,
  fieldName: string,
  itemFields: readonly FormFieldSchema[]
): Record<string, unknown> {
  const next = cloneFormValue({ ...values });
  const existing = Array.isArray(next[fieldName]) ? [...(next[fieldName] as unknown[])] : [];
  const item: Record<string, unknown> = {};
  for (const sub of itemFields) {
    item[sub.name] = defaultValueForField(sub);
  }
  existing.push(item);
  next[fieldName] = existing;
  return next;
}

export function removeArrayItem(
  values: Readonly<Record<string, unknown>>,
  fieldName: string,
  index: number
): Record<string, unknown> {
  const next = cloneFormValue({ ...values });
  const existing = Array.isArray(next[fieldName]) ? [...(next[fieldName] as unknown[])] : [];
  if (index >= 0 && index < existing.length) {
    existing.splice(index, 1);
  }
  next[fieldName] = existing;
  return next;
}

export function moveArrayItem(
  values: Readonly<Record<string, unknown>>,
  fieldName: string,
  index: number,
  delta: -1 | 1
): Record<string, unknown> {
  const next = cloneFormValue({ ...values });
  const existing = Array.isArray(next[fieldName]) ? [...(next[fieldName] as unknown[])] : [];
  const target = index + delta;
  if (index < 0 || index >= existing.length || target < 0 || target >= existing.length) {
    return next;
  }
  const [moved] = existing.splice(index, 1);
  existing.splice(target, 0, moved);
  next[fieldName] = existing;
  return next;
}
