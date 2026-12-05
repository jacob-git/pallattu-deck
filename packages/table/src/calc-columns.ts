import { defaultTableMessages, type ResolvedTableMessages } from './messages.js';
import { getTableCellValue } from './row-model.js';
import type { TableCalculatedColumn, TableColumn, TableRow } from './types.js';

type Node =
  | { t: 'num'; v: number }
  | { t: 'field'; name: string }
  | { t: 'neg'; a: Node }
  | { t: 'bin'; op: '+' | '-' | '*' | '/'; a: Node; b: Node }
  | { t: 'call'; fn: string; args: Node[] };

const FUNCS: Record<string, (args: Array<number | null>) => number | null> = {
  abs: ([a]) => (a === null || a === undefined ? null : Math.abs(a)),
  round: ([a, d]) => {
    if (a === null || a === undefined) return null;
    const f = 10 ** (d ?? 0);
    return Math.round(a * f) / f;
  },
  min: (a) => {
    const v = a.filter((x): x is number => x !== null);
    return v.length ? Math.min(...v) : null;
  },
  max: (a) => {
    const v = a.filter((x): x is number => x !== null);
    return v.length ? Math.max(...v) : null;
  },
  coalesce: (a) => a.find((x) => x !== null && x !== undefined) ?? null,
};

export interface CompiledFormula {
  evaluate: (readField: (name: string) => unknown) => number | null;
}

export type CompileResult =
  | { ok: true; formula: CompiledFormula }
  | { ok: false; error: string };

/** Parses a safe arithmetic expression (no eval). Division by zero and missing values yield null. */
export const identifierPattern = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function compileFormula(
  source: string,
  knownFields: ReadonlyMap<string, TableColumn>,
  messages: ResolvedTableMessages
): CompileResult {
  if (typeof source !== 'string') return { ok: false, error: messages.formulaInvalid };
  const text = source.trim();
  if (!text) return { ok: false, error: messages.formulaEmpty };
  if (text.length > 1024) return { ok: false, error: messages.formulaTooLong };
  let pos = 0;
  let error: string | null = null;
  const fail = (m: string): never => {
    error = m;
    throw new Error(m);
  };
  const ws = () => {
    while (pos < text.length && /\s/.test(text[pos]!)) pos++;
  };

  function parseExpr(): Node {
    let left = parseTerm();
    for (;;) {
      ws();
      const c = text[pos];
      if (c === '+' || c === '-') {
        pos++;
        left = { t: 'bin', op: c, a: left, b: parseTerm() };
      } else return left;
    }
  }
  function parseTerm(): Node {
    let left = parseUnary();
    for (;;) {
      ws();
      const c = text[pos];
      if (c === '*' || c === '/') {
        pos++;
        left = { t: 'bin', op: c, a: left, b: parseUnary() };
      } else return left;
    }
  }
  function parseUnary(): Node {
    ws();
    if (text[pos] === '-') {
      pos++;
      return { t: 'neg', a: parseUnary() };
    }
    return parsePrimary();
  }
  function parsePrimary(): Node {
    ws();
    const c = text[pos];
    if (c === undefined) return fail(messages.formulaUnexpectedEnd);
    if (c === '(') {
      pos++;
      const e = parseExpr();
      ws();
      if (text[pos] !== ')') fail(messages.formulaMissingParenthesis);
      pos++;
      return e;
    }
    const num = /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(text.slice(pos));
    if (num) {
      pos += num[0].length;
      return { t: 'num', v: Number(num[0]) };
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(pos));
    if (id) {
      const name = id[0];
      pos += name.length;
      ws();
      if (text[pos] === '(') {
        if (!Object.hasOwn(FUNCS, name)) return fail(messages.formulaUnknownFunction(name));
        pos++;
        const args: Node[] = [];
        ws();
        if (text[pos] !== ')') {
          for (;;) {
            args.push(parseExpr());
            ws();
            if (text[pos] === ',') {
              pos++;
              continue;
            }
            break;
          }
        }
        if (text[pos] !== ')') fail(messages.formulaMissingParenthesis);
        pos++;
        const count = args.length;
        if (count === 0 || (name === 'abs' && count !== 1) || (name === 'round' && count > 2)) {
          return fail(messages.formulaWrongArguments(name));
        }
        return { t: 'call', fn: name, args };
      }
      if (!knownFields.has(name)) return fail(messages.formulaUnknownField(name));
      return { t: 'field', name };
    }
    return fail(messages.formulaUnexpectedCharacter(c));
  }

  let ast: Node;
  try {
    ast = parseExpr();
    ws();
    if (pos < text.length) fail(messages.formulaUnexpectedCharacter(text[pos]!));
  } catch {
    return { ok: false, error: error ?? messages.formulaInvalid };
  }

  const num = (v: unknown): number | null => {
    if (typeof v !== 'number' && (typeof v !== 'string' || !v.trim())) return null;
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const run = (n: Node, readField: (name: string) => unknown): number | null => {
    switch (n.t) {
      case 'num':
        return num(n.v);
      case 'field':
        return num(readField(n.name));
      case 'neg': {
        const a = run(n.a, readField);
        return a === null ? null : -a;
      }
      case 'call':
        return num(FUNCS[n.fn]!(n.args.map((a) => run(a, readField))));
      case 'bin': {
        const a = run(n.a, readField);
        const b = run(n.b, readField);
        if (a === null || b === null) return null;
        if (n.op === '+') return num(a + b);
        if (n.op === '-') return num(a - b);
        if (n.op === '*') return num(a * b);
        return b === 0 ? null : num(a / b);
      }
    }
  };
  return { ok: true, formula: { evaluate: (readField) => run(ast, readField) } };
}

/** Builds table columns for calculated definitions; invalid formulas produce empty columns plus an error entry. */
export function buildCalculatedColumns(
  defs: TableCalculatedColumn[] | undefined,
  baseColumns: TableColumn[],
  messages: ResolvedTableMessages = defaultTableMessages
): { columns: TableColumn[]; errors: Map<string, string> } {
  const columns: TableColumn[] = [];
  const errors = new Map<string, string>();
  if (!defs?.length) return { columns, errors };
  const known = new Map(baseColumns.map((c) => [c.key, c]));
  for (const def of defs) {
    if (typeof def?.key !== 'string' || !identifierPattern.test(def.key) || def.key === '__proto__') {
      errors.set(def?.key ?? '', messages.invalidCalculatedKey);
      continue;
    }
    if (known.has(def.key)) {
      errors.set(def.key, messages.duplicateColumn(def.key));
      continue;
    }
    const res = compileFormula(def.formula, known, messages);
    if (!res.ok) errors.set(def.key, res.error);
    const valueGetter = res.ok
      ? (row: TableRow) => res.formula.evaluate((name) => getTableCellValue(row, known.get(name)!))
      : () => null;
    const column: TableColumn = {
      key: def.key,
      label: def.label ?? def.key,
      width: def.width ?? 120,
      align: def.align ?? 'right',
      sortable: true,
      editable: false,
      filterType: 'number',
      valueFormat: def.valueFormat,
      valueGetter,
    };
    columns.push(column);
    known.set(def.key, column);
  }
  return { columns, errors };
}
