import { validateFlowGraph } from './validate.js';
import type { FlowGraphConfig, FlowValidationIssue } from './types.js';

export const FLOW_SCHEMA_VERSION = 1;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export class FlowConfigError extends Error {
  readonly issues: FlowValidationIssue[];

  constructor(message: string, issues: FlowValidationIssue[] = []) {
    super(message);
    this.name = 'FlowConfigError';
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
      throw new FlowConfigError(`Forbidden property key "${key}" at "${path}".`, [
        { path: `${path}.${key}`, code: 'FORBIDDEN_KEY', message: `Property key "${key}" is not allowed.` },
      ]);
    }
    const prop = (value as Record<string, unknown>)[key];
    if (typeof prop === 'function' && !preserveFunctions) continue;
    out[key] = deepCloneValue(prop, preserveFunctions, path ? `${path}.${key}` : key);
  }
  return out as T;
}

export function cloneFlowConfig(config: FlowGraphConfig): FlowGraphConfig {
  return deepCloneValue(config, true, 'config');
}

export function serializeFlowConfig(config: FlowGraphConfig): string {
  const validation = validateFlowGraph(config);
  if (!validation.valid) {
    const first = validation.issues[0];
    throw new FlowConfigError(
      first ? `Invalid flow graph at "${first.path}": ${first.message}` : 'Invalid flow graph.',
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
      throw new FlowConfigError(`Forbidden property key "${key}" at "${path}".`, [
        { path: `${path}.${key}`, code: 'FORBIDDEN_KEY', message: `Property key "${key}" is not allowed.` },
      ]);
    }
    assertNoForbiddenKeys(value[key], path ? `${path}.${key}` : key);
  }
}

export function parseFlowConfig(raw: string | unknown): FlowGraphConfig {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw, (key, value) => {
        if (FORBIDDEN_KEYS.has(key)) {
          throw new FlowConfigError(`Forbidden property key "${key}" in JSON input.`, [
            { path: key, code: 'FORBIDDEN_KEY', message: `Property key "${key}" is not allowed.` },
          ]);
        }
        return value;
      });
    } catch (err) {
      if (err instanceof FlowConfigError) throw err;
      const msg = err instanceof Error ? err.message : 'Invalid JSON';
      throw new FlowConfigError(`Failed to parse flow config JSON: ${msg}`, [
        { path: '', code: 'INVALID_JSON', message: msg },
      ]);
    }
  } else {
    assertNoForbiddenKeys(parsed, 'config');
  }

  if (!isPlainRecord(parsed)) {
    throw new FlowConfigError('Flow config must be an object.', [
      { path: '', code: 'INVALID_TYPE', message: 'Expected a JSON object.' },
    ]);
  }

  if (parsed.schemaVersion !== FLOW_SCHEMA_VERSION) {
    throw new FlowConfigError(
      `Unsupported flow schemaVersion "${String(parsed.schemaVersion)}". Expected ${FLOW_SCHEMA_VERSION}.`,
      [
        {
          path: 'schemaVersion',
          code: 'UNSUPPORTED_VERSION',
          message: `Expected schemaVersion ${FLOW_SCHEMA_VERSION}.`,
        },
      ]
    );
  }

  if (!Array.isArray(parsed.nodes)) {
    throw new FlowConfigError('Flow config "nodes" must be an array.', [
      { path: 'nodes', code: 'INVALID_TYPE', message: 'Expected an array of nodes.' },
    ]);
  }

  if (!Array.isArray(parsed.edges)) {
    throw new FlowConfigError('Flow config "edges" must be an array.', [
      { path: 'edges', code: 'INVALID_TYPE', message: 'Expected an array of edges.' },
    ]);
  }

  if (parsed.groups !== undefined && !Array.isArray(parsed.groups)) {
    throw new FlowConfigError('Flow config "groups" must be an array when provided.', [
      { path: 'groups', code: 'INVALID_TYPE', message: 'Expected an array of groups.' },
    ]);
  }

  if (parsed.sequence !== undefined && !isPlainRecord(parsed.sequence)) {
    throw new FlowConfigError('Flow config "sequence" must be an object when provided.', [
      { path: 'sequence', code: 'INVALID_TYPE', message: 'Expected a sequence diagram object.' },
    ]);
  }

  if (parsed.gitGraph !== undefined && !isPlainRecord(parsed.gitGraph)) {
    throw new FlowConfigError('Flow config "gitGraph" must be an object when provided.', [
      { path: 'gitGraph', code: 'INVALID_TYPE', message: 'Expected a gitGraph diagram object.' },
    ]);
  }

  if (parsed.timeline !== undefined && !isPlainRecord(parsed.timeline)) {
    throw new FlowConfigError('Flow config "timeline" must be an object when provided.', [
      { path: 'timeline', code: 'INVALID_TYPE', message: 'Expected a timeline diagram object.' },
    ]);
  }

  if (parsed.journey !== undefined && !isPlainRecord(parsed.journey)) {
    throw new FlowConfigError('Flow config "journey" must be an object when provided.', [
      { path: 'journey', code: 'INVALID_TYPE', message: 'Expected a journey diagram object.' },
    ]);
  }

  if (parsed.packet !== undefined && !isPlainRecord(parsed.packet)) {
    throw new FlowConfigError('Flow config "packet" must be an object when provided.', [
      { path: 'packet', code: 'INVALID_TYPE', message: 'Expected a packet diagram object.' },
    ]);
  }

  if (parsed.quadrant !== undefined && !isPlainRecord(parsed.quadrant)) {
    throw new FlowConfigError('Flow config "quadrant" must be an object when provided.', [
      { path: 'quadrant', code: 'INVALID_TYPE', message: 'Expected a quadrant diagram object.' },
    ]);
  }

  const candidate = parsed as unknown as FlowGraphConfig;
  const validation = validateFlowGraph(candidate);
  if (!validation.valid) {
    const first = validation.issues[0];
    throw new FlowConfigError(
      first ? `Invalid flow graph at "${first.path}": ${first.message}` : 'Invalid flow graph.',
      validation.issues
    );
  }

  return deepCloneValue(candidate, false, 'config');
}
