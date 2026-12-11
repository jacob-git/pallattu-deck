import type {
  ParameterizedSqlResult,
  QueryAst,
  QueryFieldSchema,
  QueryGroup,
  QueryNode,
  QueryOperator,
  QueryRule,
  QueryRuleValue,
  RelativeDatePreset,
  RestFilterNode,
  RestFilterResult,
  SqlCompileOptions,
  SqlDialect,
} from './types.js';
import { resolveRelativeDateRange, VALID_RELATIVE_DATE_PRESETS } from './validate.js';

const SAFE_IDENTIFIER_RE = /^[a-zA-Z_][a-zA-Z0-9_]*(\.[a-zA-Z_][a-zA-Z0-9_]*)?$/;

function quoteSqlIdentifier(raw: string, dialect: SqlDialect): string {
  if (!SAFE_IDENTIFIER_RE.test(raw)) {
    throw new Error(`Unsafe SQL column identifier "${raw}".`);
  }
  const quote = dialect === 'mysql' ? '`' : '"';
  return raw
    .split('.')
    .map((part) => `${quote}${part}${quote}`)
    .join('.');
}

function escapeSqlLike(raw: string): string {
  return raw.replace(/[\\%_]/g, (m) => `\\${m}`);
}

export function compileToSql(
  ast: QueryAst,
  schema: readonly QueryFieldSchema[],
  options: SqlCompileOptions = {}
): ParameterizedSqlResult {
  if (schema.length === 0) {
    throw new Error('compileToSql requires a non-empty QueryFieldSchema allowlist.');
  }

  const dialect: SqlDialect = options.dialect ?? 'postgres';
  const paramOffset = Math.max(0, options.paramOffset ?? 0);
  const nowMs = options.nowMs ?? Date.now();
  const schemaMap = new Map(schema.map((f) => [f.name, f]));
  const params: unknown[] = [];

  const nextPlaceholder = (val: unknown): string => {
    params.push(val);
    const idx = paramOffset + params.length;
    return dialect === 'postgres' ? `$${idx}` : '?';
  };

  const compileRule = (rule: QueryRule): string => {
    const fieldDef = schemaMap.get(rule.field);
    if (!fieldDef) {
      throw new Error(`Field "${rule.field}" is not defined in schema allowlist.`);
    }
    const col = quoteSqlIdentifier(fieldDef.column ?? fieldDef.name, dialect);

    let expr: string;
    switch (rule.operator) {
      case 'isEmpty':
        expr = fieldDef.type === 'string' ? `(${col} IS NULL OR ${col} = '')` : `${col} IS NULL`;
        break;
      case 'isNotEmpty':
        expr = fieldDef.type === 'string' ? `(${col} IS NOT NULL AND ${col} <> '')` : `${col} IS NOT NULL`;
        break;
      case 'eq':
        expr = `${col} = ${nextPlaceholder(rule.value ?? null)}`;
        break;
      case 'neq':
        expr = `${col} <> ${nextPlaceholder(rule.value ?? null)}`;
        break;
      case 'gt':
        expr = `${col} > ${nextPlaceholder(rule.value ?? null)}`;
        break;
      case 'gte':
        expr = `${col} >= ${nextPlaceholder(rule.value ?? null)}`;
        break;
      case 'lt':
        expr = `${col} < ${nextPlaceholder(rule.value ?? null)}`;
        break;
      case 'lte':
        expr = `${col} <= ${nextPlaceholder(rule.value ?? null)}`;
        break;
      case 'contains':
        expr = `LOWER(${col}) LIKE LOWER(${nextPlaceholder(`%${escapeSqlLike(String(rule.value ?? ''))}%`)})`;
        break;
      case 'notContains':
        expr = `LOWER(${col}) NOT LIKE LOWER(${nextPlaceholder(`%${escapeSqlLike(String(rule.value ?? ''))}%`)})`;
        break;
      case 'startsWith':
        expr = `LOWER(${col}) LIKE LOWER(${nextPlaceholder(`${escapeSqlLike(String(rule.value ?? ''))}%`)})`;
        break;
      case 'endsWith':
        expr = `LOWER(${col}) LIKE LOWER(${nextPlaceholder(`%${escapeSqlLike(String(rule.value ?? ''))}`)})`;
        break;
      case 'in':
      case 'notIn': {
        const list = Array.isArray(rule.value) ? rule.value : [];
        if (list.length === 0) {
          expr = rule.operator === 'in' ? '1 = 0' : '1 = 1';
        } else {
          const placeholders = list.map((v) => nextPlaceholder(v)).join(', ');
          expr = `${col} ${rule.operator === 'in' ? 'IN' : 'NOT IN'} (${placeholders})`;
        }
        break;
      }
      case 'between': {
        const tuple = Array.isArray(rule.value) ? rule.value : [null, null];
        const p1 = nextPlaceholder(tuple[0] ?? null);
        const p2 = nextPlaceholder(tuple[1] ?? null);
        expr = `${col} BETWEEN ${p1} AND ${p2}`;
        break;
      }
      case 'relativeDate': {
        const preset =
          typeof rule.value === 'string' && VALID_RELATIVE_DATE_PRESETS.has(rule.value as RelativeDatePreset)
            ? (rule.value as RelativeDatePreset)
            : 'today';
        const range = resolveRelativeDateRange(preset, nowMs);
        const p1 = nextPlaceholder(range.startIso);
        const p2 = nextPlaceholder(range.endIso);
        expr = `${col} BETWEEN ${p1} AND ${p2}`;
        break;
      }
    }

    return rule.not ? `NOT (${expr})` : expr;
  };

  const compileGroup = (group: QueryGroup): string => {
    const active = group.children.filter((c) => !c.disabled);
    if (active.length === 0) return '';
    const compiled = active
      .map((child) => compileNode(child))
      .filter((s) => s.length > 0);
    if (compiled.length === 0) return '';
    const joiner = group.combinator === 'or' ? ' OR ' : ' AND ';
    const inner = compiled.length === 1 ? compiled[0]! : `(${compiled.join(joiner)})`;
    return group.not ? `NOT (${inner})` : inner;
  };

  const compileNode = (node: QueryNode): string => {
    if (node.disabled) return '';
    return node.kind === 'rule' ? compileRule(node) : compileGroup(node);
  };

  return {
    sql: compileNode(ast.root),
    params,
  };
}

export function compileToRestFilter(ast: QueryAst): RestFilterResult {
  const convert = (node: QueryNode): RestFilterNode | null => {
    if (node.disabled) return null;
    if (node.kind === 'rule') {
      return {
        field: node.field,
        operator: node.operator,
        ...(node.value !== undefined ? { value: node.value } : {}),
        ...(node.not ? { not: true } : {}),
      };
    }
    const children = node.children
      .map(convert)
      .filter((c): c is RestFilterNode => c !== null);
    if (children.length === 0) return null;
    return {
      combinator: node.combinator,
      ...(node.not ? { not: true } : {}),
      children,
    };
  };

  return convert(ast.root);
}

export function compileToUrlParams(ast: QueryAst): string {
  const params = new URLSearchParams();
  params.set('q', JSON.stringify(ast.root));
  return params.toString();
}

export function parseUrlParamsToQuery(queryString: string): QueryAst {
  const clean = queryString.startsWith('?') ? queryString.slice(1) : queryString;
  const params = new URLSearchParams(clean);
  const rawRoot = params.get('q');
  if (!rawRoot) {
    return {
      schemaVersion: 1,
      root: { id: 'root', kind: 'group', combinator: 'and', children: [] },
    };
  }
  const parsed = JSON.parse(rawRoot) as QueryGroup;
  return {
    schemaVersion: 1,
    root: parsed,
  };
}

const OP_LABELS: Record<QueryOperator, string> = {
  eq: 'is',
  neq: 'is not',
  gt: '>',
  gte: '>=',
  lt: '<',
  lte: '<=',
  contains: 'contains',
  notContains: 'does not contain',
  startsWith: 'starts with',
  endsWith: 'ends with',
  in: 'in',
  notIn: 'not in',
  between: 'between',
  isEmpty: 'is empty',
  isNotEmpty: 'is not empty',
  relativeDate: 'within',
};

function formatRuleValue(val: QueryRuleValue | undefined): string {
  if (val === undefined || val === null) return '';
  if (Array.isArray(val)) return `[${val.map((v) => JSON.stringify(v)).join(', ')}]`;
  if (typeof val === 'string') return `"${val}"`;
  return String(val);
}

export function formatQuerySummary(
  ast: QueryAst,
  schema: readonly QueryFieldSchema[] = []
): string {
  const labelMap = new Map(schema.map((f) => [f.name, f.label]));

  const formatNode = (node: QueryNode): string => {
    if (node.disabled) return '';
    if (node.kind === 'rule') {
      const label = labelMap.get(node.field) ?? node.field;
      const opText = OP_LABELS[node.operator] ?? node.operator;
      const valText =
        node.operator === 'isEmpty' || node.operator === 'isNotEmpty'
          ? ''
          : ` ${formatRuleValue(node.value)}`;
      const base = `${label} ${opText}${valText}`;
      return node.not ? `NOT (${base})` : base;
    }

    const parts = node.children.map(formatNode).filter((p) => p.length > 0);
    if (parts.length === 0) return '';
    const joiner = node.combinator === 'or' ? ' OR ' : ' AND ';
    const joined = parts.length === 1 ? parts[0]! : `(${parts.join(joiner)})`;
    return node.not ? `NOT ${joined}` : joined;
  };

  return formatNode(ast.root);
}
