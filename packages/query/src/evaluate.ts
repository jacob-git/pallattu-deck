import type {
  QueryAst,
  QueryFieldSchema,
  QueryGroup,
  QueryNode,
  QueryRule,
  RelativeDatePreset,
} from './types.js';
import { foldQueryCase } from './text-fold.js';
import { VALID_RELATIVE_DATE_PRESETS, resolveRelativeDateRange } from './validate.js';

function isValueEmpty(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') return val.trim().length === 0;
  if (Array.isArray(val)) return val.length === 0;
  return false;
}

function toTimestampMs(val: unknown): number | null {
  if (val instanceof Date) {
    const ms = val.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string' && val.trim().length > 0) {
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function toFiniteNumber(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.length === 0) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function compareValues(left: unknown, right: unknown, fieldType?: QueryFieldSchema['type']): number | null {
  if (left === null || left === undefined || right === null || right === undefined) return null;
  if (fieldType === 'date') {
    const lMs = toTimestampMs(left);
    const rMs = toTimestampMs(right);
    if (lMs === null || rMs === null) return null;
    return lMs - rMs;
  }
  if (fieldType === 'number' || (typeof left === 'number' && typeof right === 'number')) {
    const ln = toFiniteNumber(left);
    const rn = toFiniteNumber(right);
    if (ln === null || rn === null) return null;
    return ln - rn;
  }
  const ls = String(left);
  const rs = String(right);
  return ls < rs ? -1 : ls > rs ? 1 : 0;
}

function equalsValue(
  left: unknown,
  right: unknown,
  fieldDef?: QueryFieldSchema
): boolean {
  const leftNull = left === null || left === undefined;
  const rightNull = right === null || right === undefined;
  if (leftNull && rightNull) return true;
  if (leftNull || rightNull) return false;
  if (fieldDef?.type === 'date') {
    const lMs = toTimestampMs(left);
    const rMs = toTimestampMs(right);
    return lMs !== null && rMs !== null && lMs === rMs;
  }
  if (fieldDef?.type === 'number') {
    const ln = toFiniteNumber(left);
    const rn = toFiniteNumber(right);
    return ln !== null && rn !== null && ln === rn;
  }
  if (fieldDef?.type === 'boolean') {
    const lb = typeof left === 'boolean' ? left : left === 'true' || left === 1;
    const rb = typeof right === 'boolean' ? right : right === 'true' || right === 1;
    return lb === rb;
  }
  if (typeof left === 'string' && typeof right === 'string' && !(fieldDef?.caseSensitive ?? false)) {
    return foldQueryCase(left) === foldQueryCase(right);
  }
  return left === right;
}

function matchesRule(
  rule: QueryRule,
  record: Readonly<Record<string, unknown>>,
  schemaMap: ReadonlyMap<string, QueryFieldSchema>,
  nowMs: number
): boolean {
  const fieldDef = schemaMap.get(rule.field);
  const raw = record[rule.field];
  const caseSensitive = fieldDef?.caseSensitive ?? false;

  let result = false;

  switch (rule.operator) {
    case 'isEmpty':
      result = isValueEmpty(raw);
      break;
    case 'isNotEmpty':
      result = !isValueEmpty(raw);
      break;
    case 'eq':
      result = equalsValue(raw, rule.value, fieldDef);
      break;
    case 'neq':
      result = !equalsValue(raw, rule.value, fieldDef);
      break;
    case 'gt': {
      const cmp = compareValues(raw, rule.value, fieldDef?.type);
      result = cmp !== null && cmp > 0;
      break;
    }
    case 'gte': {
      const cmp = compareValues(raw, rule.value, fieldDef?.type);
      result = cmp !== null && cmp >= 0;
      break;
    }
    case 'lt': {
      const cmp = compareValues(raw, rule.value, fieldDef?.type);
      result = cmp !== null && cmp < 0;
      break;
    }
    case 'lte': {
      const cmp = compareValues(raw, rule.value, fieldDef?.type);
      result = cmp !== null && cmp <= 0;
      break;
    }
    case 'contains':
    case 'notContains':
    case 'startsWith':
    case 'endsWith': {
      if (raw === null || raw === undefined || rule.value === undefined || rule.value === null) {
        result = rule.operator === 'notContains';
        break;
      }
      const haystack = caseSensitive ? String(raw) : foldQueryCase(String(raw));
      const needle = caseSensitive ? String(rule.value) : foldQueryCase(String(rule.value));
      if (rule.operator === 'contains') result = haystack.includes(needle);
      else if (rule.operator === 'notContains') result = !haystack.includes(needle);
      else if (rule.operator === 'startsWith') result = haystack.startsWith(needle);
      else result = haystack.endsWith(needle);
      break;
    }
    case 'in': {
      const list = Array.isArray(rule.value) ? rule.value : [];
      result = list.some((item) => equalsValue(raw, item, fieldDef));
      break;
    }
    case 'notIn': {
      const list = Array.isArray(rule.value) ? rule.value : [];
      result = !list.some((item) => equalsValue(raw, item, fieldDef));
      break;
    }
    case 'between': {
      if (!Array.isArray(rule.value) || rule.value.length !== 2) {
        result = false;
        break;
      }
      const [minVal, maxVal] = rule.value;
      const cmpMin = compareValues(raw, minVal, fieldDef?.type);
      const cmpMax = compareValues(raw, maxVal, fieldDef?.type);
      result = cmpMin !== null && cmpMax !== null && cmpMin >= 0 && cmpMax <= 0;
      break;
    }
    case 'relativeDate': {
      if (typeof rule.value !== 'string' || !VALID_RELATIVE_DATE_PRESETS.has(rule.value as RelativeDatePreset)) {
        result = false;
        break;
      }
      const range = resolveRelativeDateRange(rule.value as RelativeDatePreset, nowMs);
      const ms = toTimestampMs(raw);
      result = ms !== null && ms >= range.startMs && ms <= range.endMs;
      break;
    }
  }

  return rule.not ? !result : result;
}

function matchesGroup(
  group: QueryGroup,
  record: Readonly<Record<string, unknown>>,
  schemaMap: ReadonlyMap<string, QueryFieldSchema>,
  nowMs: number
): boolean {
  const activeChildren = group.children.filter((c) => !c.disabled);
  if (activeChildren.length === 0) return true;

  let groupResult: boolean;
  if (group.combinator === 'and') {
    groupResult = activeChildren.every((child) => evaluateNode(child, record, schemaMap, nowMs));
  } else {
    groupResult = activeChildren.some((child) => evaluateNode(child, record, schemaMap, nowMs));
  }
  return group.not ? !groupResult : groupResult;
}

function evaluateNode(
  node: QueryNode,
  record: Readonly<Record<string, unknown>>,
  schemaMap: ReadonlyMap<string, QueryFieldSchema>,
  nowMs: number
): boolean {
  if (node.disabled) return true;
  if (node.kind === 'rule') return matchesRule(node, record, schemaMap, nowMs);
  return matchesGroup(node, record, schemaMap, nowMs);
}

export function matchesQueryNode(
  node: QueryNode,
  record: Readonly<Record<string, unknown>>,
  schema: readonly QueryFieldSchema[] = [],
  nowMs: number = Date.now()
): boolean {
  const schemaMap = new Map(schema.map((f) => [f.name, f]));
  return evaluateNode(node, record, schemaMap, nowMs);
}

export function evaluateQueryAst<T extends Record<string, unknown>>(
  ast: QueryAst,
  records: readonly T[],
  schema: readonly QueryFieldSchema[] = [],
  nowMs: number = Date.now()
): T[] {
  const schemaMap = new Map(schema.map((f) => [f.name, f]));
  return records.filter((row) => evaluateNode(ast.root, row, schemaMap, nowMs));
}
