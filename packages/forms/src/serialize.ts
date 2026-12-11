import type { FormDraftPayload } from './types.js';

export const FORMS_SCHEMA_VERSION = 1;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export class FormConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FormConfigError';
  }
}

export function assertNoForbiddenKeys(value: unknown, path = 'draft'): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoForbiddenKeys(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new FormConfigError(`Forbidden property key "${key}" at "${path}".`);
      }
      assertNoForbiddenKeys((value as Record<string, unknown>)[key], `${path}.${key}`);
    }
  }
}

export function cloneFormValue<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (Array.isArray(value)) return value.map((item) => cloneFormValue(item)) as T;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new FormConfigError(`Forbidden property key "${key}".`);
    }
    const prop = (value as Record<string, unknown>)[key];
    if (typeof prop === 'function') continue;
    out[key] = cloneFormValue(prop);
  }
  return out as T;
}

export function serializeFormDraft(draft: FormDraftPayload): string {
  assertNoForbiddenKeys(draft, 'draft');
  return JSON.stringify({
    ...draft,
    schemaVersion: FORMS_SCHEMA_VERSION,
    values: cloneFormValue(draft.values),
  });
}

export function parseFormDraft(json: string): FormDraftPayload {
  let raw: unknown;
  try {
    raw = JSON.parse(json) as unknown;
  } catch (err) {
    throw new FormConfigError(
      err instanceof Error ? `Invalid draft JSON: ${err.message}` : 'Invalid draft JSON.'
    );
  }
  assertNoForbiddenKeys(raw, 'draft');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new FormConfigError('Form draft must be a JSON object.');
  }
  const obj = raw as FormDraftPayload;
  if (obj.schemaVersion !== FORMS_SCHEMA_VERSION) {
    throw new FormConfigError(`Unsupported form draft schemaVersion "${String(obj.schemaVersion)}".`);
  }
  if (!obj.values || typeof obj.values !== 'object' || Array.isArray(obj.values)) {
    throw new FormConfigError('Form draft must include a values object.');
  }
  return {
    schemaVersion: 1,
    ...(typeof obj.formId === 'string' ? { formId: obj.formId } : {}),
    stepIndex: typeof obj.stepIndex === 'number' && obj.stepIndex >= 0 ? Math.floor(obj.stepIndex) : 0,
    values: cloneFormValue(obj.values),
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : Date.now(),
  };
}
