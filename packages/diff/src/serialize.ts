import type { AnyDiffResult } from './types.js';

export const DIFF_SCHEMA_VERSION = 1;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export class DiffConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DiffConfigError';
  }
}

export function assertNoForbiddenKeys(value: unknown, path = 'diff'): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoForbiddenKeys(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new DiffConfigError(`Forbidden property key "${key}" at "${path}".`);
      }
      assertNoForbiddenKeys((value as Record<string, unknown>)[key], `${path}.${key}`);
    }
  }
}

export function cloneDiffValue<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (Array.isArray(value)) {
    return value.map((item) => cloneDiffValue(item)) as T;
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new DiffConfigError(`Forbidden property key "${key}".`);
    }
    out[key] = cloneDiffValue((value as Record<string, unknown>)[key]);
  }
  return out as T;
}

export function serializeDiffResult(result: AnyDiffResult): string {
  assertNoForbiddenKeys(result, 'result');
  return JSON.stringify(result);
}

export function parseDiffResult(json: string): AnyDiffResult {
  let raw: unknown;
  try {
    raw = JSON.parse(json) as unknown;
  } catch (err) {
    throw new DiffConfigError(
      err instanceof Error ? `Invalid diff JSON: ${err.message}` : 'Invalid diff JSON.'
    );
  }
  assertNoForbiddenKeys(raw, 'result');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new DiffConfigError('Diff result must be a JSON object.');
  }
  const obj = raw as AnyDiffResult;
  if (obj.schemaVersion !== DIFF_SCHEMA_VERSION) {
    throw new DiffConfigError(`Unsupported diff schemaVersion "${String(obj.schemaVersion)}".`);
  }
  if (obj.kind !== 'text' && obj.kind !== 'json' && obj.kind !== 'table') {
    throw new DiffConfigError(`Unknown diff kind "${String((obj as { kind?: unknown }).kind)}".`);
  }
  return cloneDiffValue(obj);
}
