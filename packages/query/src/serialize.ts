import type { QueryAst, QueryFieldSchema, QueryValidationIssue } from './types.js';
import { validateQueryAst } from './validate.js';

export const QUERY_SCHEMA_VERSION = 1;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export class QueryConfigError extends Error {
  readonly issues: QueryValidationIssue[];

  constructor(message: string, issues: QueryValidationIssue[] = []) {
    super(message);
    this.name = 'QueryConfigError';
    this.issues = issues;
  }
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
      throw new QueryConfigError(`Forbidden property key "${key}" at "${path}".`, [
        { path: `${path}.${key}`, code: 'FORBIDDEN_KEY', message: `Property key "${key}" is not allowed.` },
      ]);
    }
    const prop = (value as Record<string, unknown>)[key];
    if (typeof prop === 'function' && !preserveFunctions) continue;
    out[key] = deepCloneValue(prop, preserveFunctions, path ? `${path}.${key}` : key);
  }
  return out as T;
}

function assertNoForbiddenKeys(value: unknown, path: string): void {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoForbiddenKeys(value[i], `${path}[${i}]`);
    }
    return;
  }
  if (value && typeof value === 'object') {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) {
        throw new QueryConfigError(`Forbidden property key "${key}" at "${path}".`, [
          { path: `${path}.${key}`, code: 'FORBIDDEN_KEY', message: `Property key "${key}" is not allowed.` },
        ]);
      }
      assertNoForbiddenKeys((value as Record<string, unknown>)[key], path ? `${path}.${key}` : key);
    }
  }
}

export function cloneQueryAst(ast: QueryAst): QueryAst {
  return deepCloneValue(ast, true, 'ast');
}

export function serializeQueryAst(
  ast: QueryAst,
  schema: readonly QueryFieldSchema[] = []
): string {
  const validation = validateQueryAst(ast, schema);
  if (!validation.valid) {
    const first = validation.issues[0];
    throw new QueryConfigError(
      first ? `Invalid query AST at "${first.path}": ${first.message}` : 'Invalid query AST.',
      validation.issues
    );
  }
  return JSON.stringify(deepCloneValue(ast, false, 'ast'));
}

export function parseQueryAst(
  json: string,
  schema: readonly QueryFieldSchema[] = []
): QueryAst {
  let raw: unknown;
  try {
    raw = JSON.parse(json) as unknown;
  } catch (err) {
    throw new QueryConfigError(
      err instanceof Error ? `Invalid JSON: ${err.message}` : 'Invalid query JSON.'
    );
  }

  assertNoForbiddenKeys(raw, 'ast');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new QueryConfigError('Query AST must be a JSON object.');
  }

  const candidate = raw as QueryAst;
  if (!candidate.root || typeof candidate.root !== 'object') {
    throw new QueryConfigError('Query AST must define a root QueryGroup.');
  }

  const validation = validateQueryAst(candidate, schema);
  if (!validation.valid) {
    const first = validation.issues[0];
    throw new QueryConfigError(
      first ? `Invalid query AST at "${first.path}": ${first.message}` : 'Invalid query AST.',
      validation.issues
    );
  }

  return deepCloneValue(candidate, true, 'ast');
}
