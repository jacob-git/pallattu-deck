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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function validateSummary(raw: unknown): void {
  if (!isPlainObject(raw)) {
    throw new DiffConfigError('Diff result must include a summary object.');
  }
  for (const key of ['added', 'removed', 'modified', 'unchanged', 'totalChanges'] as const) {
    if (!isNonNegativeInt(raw[key])) {
      throw new DiffConfigError(`Diff summary.${key} must be a non-negative integer.`);
    }
  }
}

function validateTextDiff(obj: Record<string, unknown>): void {
  if (typeof obj.oldText !== 'string' || typeof obj.newText !== 'string') {
    throw new DiffConfigError('Text diff must include string oldText and newText fields.');
  }
  if (!Array.isArray(obj.hunks)) {
    throw new DiffConfigError('Text diff must include a hunks array.');
  }
  for (let i = 0; i < obj.hunks.length; i++) {
    const hunk = obj.hunks[i];
    if (!isPlainObject(hunk) || typeof hunk.id !== 'string' || typeof hunk.header !== 'string') {
      throw new DiffConfigError(`Text diff hunk[${i}] must be an object with string id and header.`);
    }
    for (const numKey of ['oldStart', 'oldCount', 'newStart', 'newCount'] as const) {
      if (!isNonNegativeInt(hunk[numKey])) {
        throw new DiffConfigError(`Text diff hunk[${i}].${numKey} must be a non-negative integer.`);
      }
    }
    if (!Array.isArray(hunk.lines)) {
      throw new DiffConfigError(`Text diff hunk[${i}].lines must be an array.`);
    }
    for (let j = 0; j < hunk.lines.length; j++) {
      const line = hunk.lines[j];
      if (!isPlainObject(line) || typeof line.text !== 'string') {
        throw new DiffConfigError(`Text diff hunk[${i}].lines[${j}] must include string text.`);
      }
      if (line.type !== 'context' && line.type !== 'added' && line.type !== 'removed') {
        throw new DiffConfigError(`Text diff hunk[${i}].lines[${j}].type is invalid.`);
      }
      if (line.oldLineNumber !== null && !isNonNegativeInt(line.oldLineNumber)) {
        throw new DiffConfigError(`Text diff hunk[${i}].lines[${j}].oldLineNumber is invalid.`);
      }
      if (line.newLineNumber !== null && !isNonNegativeInt(line.newLineNumber)) {
        throw new DiffConfigError(`Text diff hunk[${i}].lines[${j}].newLineNumber is invalid.`);
      }
    }
  }
}

function validateJsonDiff(obj: Record<string, unknown>): void {
  if (!Array.isArray(obj.entries)) {
    throw new DiffConfigError('JSON diff must include an entries array.');
  }
  for (let i = 0; i < obj.entries.length; i++) {
    const entry = obj.entries[i];
    if (
      !isPlainObject(entry) ||
      typeof entry.id !== 'string' ||
      typeof entry.path !== 'string' ||
      !Array.isArray(entry.segments) ||
      entry.segments.some((s) => typeof s !== 'string' && typeof s !== 'number')
    ) {
      throw new DiffConfigError(`JSON diff entry[${i}] must include id, path, and segments.`);
    }
    if (entry.status !== 'added' && entry.status !== 'removed' && entry.status !== 'modified') {
      throw new DiffConfigError(`JSON diff entry[${i}].status is invalid.`);
    }
  }
}

function validateTableDiff(obj: Record<string, unknown>): void {
  if (
    !Array.isArray(obj.keyFields) ||
    obj.keyFields.length === 0 ||
    obj.keyFields.some((k) => typeof k !== 'string' || k.trim() === '')
  ) {
    throw new DiffConfigError('Table diff must include a non-empty keyFields string array.');
  }
  if (!Array.isArray(obj.columns) || obj.columns.some((c) => typeof c !== 'string')) {
    throw new DiffConfigError('Table diff must include a columns string array.');
  }
  if (!Array.isArray(obj.rows)) {
    throw new DiffConfigError('Table diff must include a rows array.');
  }
  for (let i = 0; i < obj.rows.length; i++) {
    const row = obj.rows[i];
    if (!isPlainObject(row) || typeof row.id !== 'string' || typeof row.key !== 'string') {
      throw new DiffConfigError(`Table diff rows[${i}] must be an object with string id and key.`);
    }
    if (
      row.status !== 'added' &&
      row.status !== 'removed' &&
      row.status !== 'modified' &&
      row.status !== 'unchanged'
    ) {
      throw new DiffConfigError(`Table diff rows[${i}].status is invalid.`);
    }
    if (!Array.isArray(row.cells)) {
      throw new DiffConfigError(`Table diff rows[${i}].cells must be an array.`);
    }
    for (let j = 0; j < row.cells.length; j++) {
      const cell = row.cells[j];
      if (!isPlainObject(cell) || typeof cell.column !== 'string') {
        throw new DiffConfigError(`Table diff rows[${i}].cells[${j}] must include string column.`);
      }
      if (cell.status !== 'added' && cell.status !== 'removed' && cell.status !== 'modified') {
        throw new DiffConfigError(`Table diff rows[${i}].cells[${j}].status is invalid.`);
      }
    }
    if (row.status === 'added' && !isPlainObject(row.newRow)) {
      throw new DiffConfigError(`Table diff rows[${i}] with status "added" must include newRow.`);
    }
    if (row.status === 'removed' && !isPlainObject(row.oldRow)) {
      throw new DiffConfigError(`Table diff rows[${i}] with status "removed" must include oldRow.`);
    }
    if (row.status === 'modified' && (!isPlainObject(row.oldRow) || !isPlainObject(row.newRow))) {
      throw new DiffConfigError(
        `Table diff rows[${i}] with status "modified" must include oldRow and newRow.`
      );
    }
    if (row.oldRow !== undefined && !isPlainObject(row.oldRow)) {
      throw new DiffConfigError(`Table diff rows[${i}].oldRow must be an object.`);
    }
    if (row.newRow !== undefined && !isPlainObject(row.newRow)) {
      throw new DiffConfigError(`Table diff rows[${i}].newRow must be an object.`);
    }
  }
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
  if (!isPlainObject(raw)) {
    throw new DiffConfigError('Diff result must be a JSON object.');
  }
  if (raw.schemaVersion !== DIFF_SCHEMA_VERSION) {
    throw new DiffConfigError(`Unsupported diff schemaVersion "${String(raw.schemaVersion)}".`);
  }
  validateSummary(raw.summary);
  if (raw.kind === 'text') {
    validateTextDiff(raw);
  } else if (raw.kind === 'json') {
    validateJsonDiff(raw);
  } else if (raw.kind === 'table') {
    validateTableDiff(raw);
  } else {
    throw new DiffConfigError(`Unknown diff kind "${String(raw.kind)}".`);
  }
  return cloneDiffValue(raw as unknown as AnyDiffResult);
}
