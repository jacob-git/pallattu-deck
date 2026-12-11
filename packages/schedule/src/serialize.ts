import { validateScheduleData } from './validate.js';
import type { ScheduleConfig, ScheduleValidationIssue } from './types.js';

export const SCHEDULE_SCHEMA_VERSION = 1;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export class ScheduleConfigError extends Error {
  readonly issues: ScheduleValidationIssue[];

  constructor(message: string, issues: ScheduleValidationIssue[] = []) {
    super(message);
    this.name = 'ScheduleConfigError';
    this.issues = issues;
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function deepCloneValue<T>(value: T, preserveFunctions: boolean, path: string): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'function') {
    return (preserveFunctions ? value : undefined) as T;
  }
  if (typeof value !== 'object') return value;
  if (value instanceof Date) return new Date(value.getTime()) as T;
  if (Array.isArray(value)) {
    return value.map((item, idx) => deepCloneValue(item, preserveFunctions, `${path}[${idx}]`)) as T;
  }

  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new ScheduleConfigError(`Forbidden property key "${key}" at "${path}".`, [
        { path: `${path}.${key}`, code: 'FORBIDDEN_KEY', message: `Property key "${key}" is not allowed.` },
      ]);
    }
    const prop = (value as Record<string, unknown>)[key];
    if (typeof prop === 'function' && !preserveFunctions) continue;
    out[key] = deepCloneValue(prop, preserveFunctions, path ? `${path}.${key}` : key);
  }
  return out as T;
}

export function cloneScheduleConfig(config: ScheduleConfig): ScheduleConfig {
  return deepCloneValue(config, true, 'config');
}

export function serializeScheduleConfig(config: ScheduleConfig): string {
  const validation = validateScheduleData(config);
  if (!validation.valid) {
    const first = validation.issues[0];
    throw new ScheduleConfigError(
      first ? `Invalid schedule config at "${first.path}": ${first.message}` : 'Invalid schedule config.',
      validation.issues
    );
  }
  const clean = deepCloneValue(config, false, 'config');
  return JSON.stringify(clean);
}

function assertNoForbiddenKeys(value: unknown, path: string): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoForbiddenKeys(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (!isPlainRecord(value)) return;
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) {
      throw new ScheduleConfigError(`Forbidden property key "${key}" at "${path}".`, [
        { path: `${path}.${key}`, code: 'FORBIDDEN_KEY', message: `Property key "${key}" is not allowed.` },
      ]);
    }
    assertNoForbiddenKeys(value[key], path ? `${path}.${key}` : key);
  }
}

export function parseScheduleConfig(raw: string | unknown): ScheduleConfig {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw, (key, value) => {
        if (FORBIDDEN_KEYS.has(key)) {
          throw new ScheduleConfigError(`Forbidden property key "${key}" in JSON input.`, [
            { path: key, code: 'FORBIDDEN_KEY', message: `Property key "${key}" is not allowed.` },
          ]);
        }
        return value;
      });
    } catch (err) {
      if (err instanceof ScheduleConfigError) throw err;
      const msg = err instanceof Error ? err.message : 'Invalid JSON';
      throw new ScheduleConfigError(`Failed to parse schedule config JSON: ${msg}`, [
        { path: '', code: 'INVALID_JSON', message: msg },
      ]);
    }
  } else {
    assertNoForbiddenKeys(parsed, 'config');
  }

  if (!isPlainRecord(parsed)) {
    throw new ScheduleConfigError('Schedule config must be an object.', [
      { path: '', code: 'INVALID_TYPE', message: 'Expected a JSON object.' },
    ]);
  }

  if (parsed.schemaVersion !== SCHEDULE_SCHEMA_VERSION) {
    throw new ScheduleConfigError(
      `Unsupported schedule schemaVersion "${String(parsed.schemaVersion)}". Expected ${SCHEDULE_SCHEMA_VERSION}.`,
      [
        {
          path: 'schemaVersion',
          code: 'UNSUPPORTED_VERSION',
          message: `Expected schemaVersion ${SCHEDULE_SCHEMA_VERSION}.`,
        },
      ]
    );
  }

  if (!Array.isArray(parsed.resources)) {
    throw new ScheduleConfigError('Schedule config "resources" must be an array.', [
      { path: 'resources', code: 'INVALID_TYPE', message: 'Expected an array of resources.' },
    ]);
  }

  if (!Array.isArray(parsed.tasks)) {
    throw new ScheduleConfigError('Schedule config "tasks" must be an array.', [
      { path: 'tasks', code: 'INVALID_TYPE', message: 'Expected an array of tasks.' },
    ]);
  }

  if (parsed.dependencies !== undefined && !Array.isArray(parsed.dependencies)) {
    throw new ScheduleConfigError('Schedule config "dependencies" must be an array when provided.', [
      { path: 'dependencies', code: 'INVALID_TYPE', message: 'Expected an array of dependencies.' },
    ]);
  }

  const candidate = parsed as unknown as ScheduleConfig;
  const validation = validateScheduleData(candidate);
  if (!validation.valid) {
    const first = validation.issues[0];
    throw new ScheduleConfigError(
      first ? `Invalid schedule config at "${first.path}": ${first.message}` : 'Invalid schedule config.',
      validation.issues
    );
  }

  return deepCloneValue(candidate, false, 'config');
}
