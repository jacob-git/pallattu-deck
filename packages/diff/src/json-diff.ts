import { assertNoForbiddenKeys, cloneDiffValue } from './serialize.js';
import type {
  DiffApprovalDecision,
  JsonDiffEntry,
  JsonDiffOptions,
  JsonDiffResult,
} from './types.js';

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date);
}

export function isDeepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!isDeepEqual(a[i], b[i])) return false;
    }
    return true;
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (const k of ka) {
      if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
      if (!isDeepEqual(a[k], b[k])) return false;
    }
    return true;
  }
  return false;
}

function formatPath(segments: ReadonlyArray<string | number>): string {
  if (segments.length === 0) return '$';
  let out = '';
  for (const seg of segments) {
    if (typeof seg === 'number') {
      out += `[${seg}]`;
    } else if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(seg)) {
      out += out.length === 0 ? seg : `.${seg}`;
    } else {
      out += `[${JSON.stringify(seg)}]`;
    }
  }
  return out;
}

export function diffJson(
  oldValue: unknown,
  newValue: unknown,
  options: JsonDiffOptions = {}
): JsonDiffResult {
  assertNoForbiddenKeys(oldValue, 'oldValue');
  assertNoForbiddenKeys(newValue, 'newValue');

  const ignoreKeys = new Set(options.ignoreKeys ?? []);
  const entries: JsonDiffEntry[] = [];
  let added = 0;
  let removed = 0;
  let modified = 0;
  let unchanged = 0;

  const pushEntry = (
    segments: Array<string | number>,
    status: JsonDiffEntry['status'],
    oldV: unknown,
    newV: unknown
  ): void => {
    if (status === 'added') added += 1;
    else if (status === 'removed') removed += 1;
    else modified += 1;
    const path = formatPath(segments);
    entries.push({
      id: `json-${entries.length + 1}`,
      path,
      segments: [...segments],
      status,
      ...(oldV !== undefined ? { oldValue: cloneDiffValue(oldV) } : {}),
      ...(newV !== undefined ? { newValue: cloneDiffValue(newV) } : {}),
    });
  };

  const walk = (a: unknown, b: unknown, segments: Array<string | number>): void => {
    if (isDeepEqual(a, b)) {
      unchanged += 1;
      return;
    }

    if (isPlainObject(a) && isPlainObject(b)) {
      const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
      const sortedKeys = [...keys].sort();
      for (const k of sortedKeys) {
        if (ignoreKeys.has(k)) continue;
        const hasA = Object.prototype.hasOwnProperty.call(a, k);
        const hasB = Object.prototype.hasOwnProperty.call(b, k);
        if (!hasA && hasB) {
          pushEntry([...segments, k], 'added', undefined, b[k]);
        } else if (hasA && !hasB) {
          pushEntry([...segments, k], 'removed', a[k], undefined);
        } else {
          walk(a[k], b[k], [...segments, k]);
        }
      }
      return;
    }

    if (Array.isArray(a) && Array.isArray(b)) {
      const maxLen = Math.max(a.length, b.length);
      for (let i = 0; i < maxLen; i++) {
        if (i >= a.length) {
          pushEntry([...segments, i], 'added', undefined, b[i]);
        } else if (i >= b.length) {
          pushEntry([...segments, i], 'removed', a[i], undefined);
        } else {
          walk(a[i], b[i], [...segments, i]);
        }
      }
      return;
    }

    pushEntry(segments, 'modified', a, b);
  };

  walk(oldValue, newValue, []);

  return {
    schemaVersion: 1,
    kind: 'json',
    entries,
    summary: {
      added,
      removed,
      modified,
      unchanged,
      totalChanges: added + removed + modified,
    },
  };
}

function applyAtPath(
  target: unknown,
  segments: ReadonlyArray<string | number>,
  status: JsonDiffEntry['status'],
  newValue: unknown
): unknown {
  if (segments.length === 0) {
    return status === 'removed' ? undefined : cloneDiffValue(newValue);
  }
  const head = segments[0]!;
  if (typeof head === 'string' && (head === '__proto__' || head === 'constructor' || head === 'prototype')) {
    return target;
  }

  if (segments.length === 1) {
    if (Array.isArray(target) && typeof head === 'number') {
      const next = [...target];
      if (status === 'removed') {
        next.splice(head, 1);
      } else {
        next[head] = cloneDiffValue(newValue);
      }
      return next;
    }
    if (isPlainObject(target) && typeof head === 'string') {
      const next = { ...target };
      if (status === 'removed') {
        delete next[head];
      } else {
        next[head] = cloneDiffValue(newValue);
      }
      return next;
    }
    return target;
  }

  const tail = segments.slice(1);
  if (Array.isArray(target) && typeof head === 'number') {
    const next = [...target];
    next[head] = applyAtPath(next[head] ?? {}, tail, status, newValue);
    return next;
  }
  if (isPlainObject(target) && typeof head === 'string') {
    const next = { ...target };
    next[head] = applyAtPath(next[head] ?? {}, tail, status, newValue);
    return next;
  }
  return target;
}

export function applyJsonDiffDecisions<T>(
  baseValue: T,
  diff: JsonDiffResult,
  decisions: Readonly<Record<string, DiffApprovalDecision>>
): T {
  let current: unknown = cloneDiffValue(baseValue);
  // Apply removals from higher array indices downward so index shifts don't corrupt earlier removals
  const accepted = diff.entries.filter((e) => decisions[e.id] === 'accepted');
  const sorted = [...accepted].sort((a, b) => {
    const aLast = a.segments[a.segments.length - 1];
    const bLast = b.segments[b.segments.length - 1];
    if (a.status === 'removed' && b.status === 'removed' && typeof aLast === 'number' && typeof bLast === 'number') {
      return bLast - aLast;
    }
    return 0;
  });

  for (const entry of sorted) {
    current = applyAtPath(current, entry.segments, entry.status, entry.newValue);
  }
  return current as T;
}
