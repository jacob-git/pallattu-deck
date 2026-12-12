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
import { foldQueryCase } from './text-fold.js';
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

function escapeSqlGlob(raw: string): string {
  return raw.replace(/[[*?]/g, (m) => `[${m}]`);
}

const ECMASCRIPT_TRIM_WHITESPACE_CPS = [
  0x9, 0xa, 0xb, 0xc, 0xd, 0x20, 0xa0, 0x1680, 0x2000, 0x2001, 0x2002, 0x2003,
  0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a, 0x2028, 0x2029, 0x202f,
  0x205f, 0x3000, 0xfeff,
] as const;

const POSTGRES_TRIM_WHITESPACE =
  " \\t\\n\\r\\f\\v\\u00a0\\u1680\\u2000\\u2001\\u2002\\u2003\\u2004\\u2005\\u2006\\u2007\\u2008\\u2009\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff";

const SQLITE_ASYMMETRIC_UPPER_FOR_LOWER: Readonly<Record<string, readonly string[]>> = {
  k: ['K'],
  ß: ['ẞ'],
  σ: ['Σ', 'ς'],
  θ: ['ϴ'],
  ω: ['Ω'],
  å: ['Å'],
  ǆ: ['ǅ'],
  ǉ: ['ǈ'],
  ǌ: ['ǋ'],
  ǳ: ['ǲ'],
  ᾀ: ['ᾈ'],
  ᾁ: ['ᾉ'],
  ᾂ: ['ᾊ'],
  ᾃ: ['ᾋ'],
  ᾄ: ['ᾌ'],
  ᾅ: ['ᾍ'],
  ᾆ: ['ᾎ'],
  ᾇ: ['ᾏ'],
  ᾐ: ['ᾘ'],
  ᾑ: ['ᾙ'],
  ᾒ: ['ᾚ'],
  ᾓ: ['ᾛ'],
  ᾔ: ['ᾜ'],
  ᾕ: ['ᾝ'],
  ᾖ: ['ᾞ'],
  ᾗ: ['ᾟ'],
  ᾠ: ['ᾨ'],
  ᾡ: ['ᾩ'],
  ᾢ: ['ᾪ'],
  ᾣ: ['ᾫ'],
  ᾤ: ['ᾬ'],
  ᾥ: ['ᾭ'],
  ᾦ: ['ᾮ'],
  ᾧ: ['ᾯ'],
  ᾳ: ['ᾼ'],
  ῃ: ['ῌ'],
  ῳ: ['ῼ'],
};

function trimmedBlankExpr(col: string, dialect: SqlDialect): string {
  if (dialect === 'sqlite') {
    return `TRIM(${col}, CHAR(${ECMASCRIPT_TRIM_WHITESPACE_CPS.join(',')}))`;
  }
  if (dialect === 'mysql') {
    return `TRIM(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(${col}, CHAR(9), ''), CHAR(10), ''), CHAR(11), ''), CHAR(12), ''), CHAR(13), ''))`;
  }
  return `BTRIM(${col}, E'${POSTGRES_TRIM_WHITESPACE}')`;
}

function collectSqliteNonAsciiFoldPairs(values: readonly string[]): Array<[string, string]> {
  const seen = new Map<string, string>();
  for (const val of values) {
    for (const ch of val) {
      const lower = foldQueryCase(ch);
      const upper = ch.toUpperCase();
      if ((ch.codePointAt(0) ?? 0) > 0x7f) {
        if (lower !== ch && !seen.has(ch)) {
          seen.set(ch, lower);
        }
        if (upper !== ch && [...upper].length === 1 && [...lower].length === 1 && !seen.has(upper)) {
          seen.set(upper, lower);
        }
      }
      const extraUppers = SQLITE_ASYMMETRIC_UPPER_FOR_LOWER[lower];
      if (extraUppers) {
        for (const altUpper of extraUppers) {
          if (!seen.has(altUpper)) {
            seen.set(altUpper, lower);
          }
        }
      }
      if ((lower === 'i' || lower === '\u0307') && !seen.has('İ')) {
        seen.set('İ', 'i\u0307');
      }
    }
  }
  return [...seen.entries()];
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
    const normalized = dialect === 'sqlite' && typeof val === 'boolean' ? (val ? 1 : 0) : val;
    params.push(normalized);
    const idx = paramOffset + params.length;
    return dialect === 'postgres' ? `$${idx}` : '?';
  };

  const wrapNegation = (inner: string): string =>
    dialect === 'sqlite' ? `NOT COALESCE((${inner}), 0)` : `NOT COALESCE((${inner}), FALSE)`;

  const isTextLikeField = (fieldDef: QueryFieldSchema): boolean =>
    fieldDef.type === 'string' || fieldDef.type === 'enum';

  const foldSqliteColumn = (col: string, values: readonly string[]): string => {
    let expr = `LOWER(${col})`;
    if (dialect !== 'sqlite') return expr;
    for (const [upper, lower] of collectSqliteNonAsciiFoldPairs(values)) {
      const pUp = nextPlaceholder(upper);
      const pLow = nextPlaceholder(lower);
      expr = `REPLACE(${expr}, ${pUp}, ${pLow})`;
    }
    return expr;
  };

  const compileLikeMatch = (
    col: string,
    fieldDef: QueryFieldSchema,
    rawPattern: string,
    position: 'contains' | 'startsWith' | 'endsWith',
    negate: boolean
  ): string => {
    const caseSensitive = fieldDef.caseSensitive ?? false;
    if (caseSensitive && dialect === 'sqlite') {
      const escaped = escapeSqlGlob(rawPattern);
      const pattern =
        position === 'contains'
          ? `*${escaped}*`
          : position === 'startsWith'
            ? `${escaped}*`
            : `*${escaped}`;
      const p = nextPlaceholder(pattern);
      return negate ? `(${col} IS NULL OR ${col} NOT GLOB ${p})` : `${col} GLOB ${p}`;
    }

    const useSqliteUnicodeFold =
      !caseSensitive &&
      dialect === 'sqlite' &&
      collectSqliteNonAsciiFoldPairs([rawPattern]).length > 0;
    const escaped = escapeSqlLike(useSqliteUnicodeFold ? foldQueryCase(rawPattern) : rawPattern);
    const pattern =
      position === 'contains'
        ? `%${escaped}%`
        : position === 'startsWith'
          ? `${escaped}%`
          : `%${escaped}`;
    const escapeClause = dialect === 'mysql' ? "ESCAPE '\\\\'" : "ESCAPE '\\'";

    if (useSqliteUnicodeFold) {
      const lhs = foldSqliteColumn(col, [rawPattern]);
      const p = nextPlaceholder(pattern);
      return negate
        ? `(${col} IS NULL OR ${lhs} NOT LIKE ${p} ${escapeClause})`
        : `${lhs} LIKE ${p} ${escapeClause}`;
    }

    const p = nextPlaceholder(pattern);
    if (!caseSensitive) {
      return negate
        ? `(${col} IS NULL OR LOWER(${col}) NOT LIKE LOWER(${p}) ${escapeClause})`
        : `LOWER(${col}) LIKE LOWER(${p}) ${escapeClause}`;
    }

    const lhs = dialect === 'mysql' ? `BINARY ${col}` : col;
    return negate
      ? `(${col} IS NULL OR ${lhs} NOT LIKE ${p} ${escapeClause})`
      : `${lhs} LIKE ${p} ${escapeClause}`;
  };

  const compileRule = (rule: QueryRule): string => {
    const fieldDef = schemaMap.get(rule.field);
    if (!fieldDef) {
      throw new Error(`Field "${rule.field}" is not defined in schema allowlist.`);
    }
    const col = quoteSqlIdentifier(fieldDef.column ?? fieldDef.name, dialect);
    const isTextLike = isTextLikeField(fieldDef);
    const caseInsensitiveText = isTextLike && !(fieldDef.caseSensitive ?? false);

    let expr: string;
    switch (rule.operator) {
      case 'isEmpty': {
        const blank = trimmedBlankExpr(col, dialect);
        expr = isTextLike ? `(${col} IS NULL OR ${blank} = '')` : `${col} IS NULL`;
        break;
      }
      case 'isNotEmpty': {
        const blank = trimmedBlankExpr(col, dialect);
        expr = isTextLike ? `(${col} IS NOT NULL AND ${blank} <> '')` : `${col} IS NOT NULL`;
        break;
      }
      case 'eq': {
        if (rule.value === null || rule.value === undefined) {
          expr = `${col} IS NULL`;
        } else if (caseInsensitiveText && typeof rule.value === 'string') {
          if (dialect === 'sqlite' && collectSqliteNonAsciiFoldPairs([rule.value]).length > 0) {
            const lhs = foldSqliteColumn(col, [rule.value]);
            expr = `${lhs} = ${nextPlaceholder(foldQueryCase(rule.value))}`;
          } else {
            expr = `LOWER(${col}) = LOWER(${nextPlaceholder(rule.value)})`;
          }
        } else {
          expr = `${col} = ${nextPlaceholder(rule.value)}`;
        }
        break;
      }
      case 'neq': {
        if (rule.value === null || rule.value === undefined) {
          expr = `${col} IS NOT NULL`;
        } else if (caseInsensitiveText && typeof rule.value === 'string') {
          if (dialect === 'sqlite' && collectSqliteNonAsciiFoldPairs([rule.value]).length > 0) {
            const lhs = foldSqliteColumn(col, [rule.value]);
            expr = `(${col} IS NULL OR ${lhs} <> ${nextPlaceholder(foldQueryCase(rule.value))})`;
          } else {
            expr = `(${col} IS NULL OR LOWER(${col}) <> LOWER(${nextPlaceholder(rule.value)}))`;
          }
        } else {
          expr = `(${col} IS NULL OR ${col} <> ${nextPlaceholder(rule.value)})`;
        }
        break;
      }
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
        expr =
          rule.value === null || rule.value === undefined
            ? '1 = 0'
            : compileLikeMatch(col, fieldDef, String(rule.value), 'contains', false);
        break;
      case 'notContains':
        expr =
          rule.value === null || rule.value === undefined
            ? '1 = 1'
            : compileLikeMatch(col, fieldDef, String(rule.value), 'contains', true);
        break;
      case 'startsWith':
        expr =
          rule.value === null || rule.value === undefined
            ? '1 = 0'
            : compileLikeMatch(col, fieldDef, String(rule.value), 'startsWith', false);
        break;
      case 'endsWith':
        expr =
          rule.value === null || rule.value === undefined
            ? '1 = 0'
            : compileLikeMatch(col, fieldDef, String(rule.value), 'endsWith', false);
        break;
      case 'in':
      case 'notIn': {
        const list = Array.isArray(rule.value) ? rule.value : [];
        if (list.length === 0) {
          expr = rule.operator === 'in' ? '1 = 0' : '1 = 1';
          break;
        }
        const hasNull = list.some((v) => v === null || v === undefined);
        const nonNull = list.filter((v) => v !== null && v !== undefined);
        if (nonNull.length === 0) {
          expr = rule.operator === 'in' ? `${col} IS NULL` : `${col} IS NOT NULL`;
          break;
        }
        const stringItems = nonNull.filter((v): v is string => typeof v === 'string');
        const useSqliteUnicodeFold =
          caseInsensitiveText &&
          dialect === 'sqlite' &&
          stringItems.length > 0 &&
          collectSqliteNonAsciiFoldPairs(stringItems).length > 0;
        const useLower = caseInsensitiveText && stringItems.length > 0;
        const lhs = useSqliteUnicodeFold
          ? foldSqliteColumn(col, stringItems)
          : useLower
            ? `LOWER(${col})`
            : col;
        const placeholders = nonNull
          .map((v) => {
            if (useSqliteUnicodeFold && typeof v === 'string') {
              return nextPlaceholder(foldQueryCase(v));
            }
            const p = nextPlaceholder(v);
            return useLower && typeof v === 'string' ? `LOWER(${p})` : p;
          })
          .join(', ');
        if (rule.operator === 'in') {
          const inExpr = `${lhs} IN (${placeholders})`;
          expr = hasNull ? `(${col} IS NULL OR ${inExpr})` : inExpr;
        } else {
          const notInExpr = `${lhs} NOT IN (${placeholders})`;
          expr = hasNull
            ? `(${col} IS NOT NULL AND ${notInExpr})`
            : `(${col} IS NULL OR ${notInExpr})`;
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

    return rule.not ? wrapNegation(expr) : expr;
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
    return group.not ? wrapNegation(inner) : inner;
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
