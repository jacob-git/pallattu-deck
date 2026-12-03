import type {
  CalculatedFieldDefinition,
  DatasetRelationship,
  DatasetRow,
  DateGrain,
} from './types.js';

type ExprToken =
  | { kind: 'number'; value: number }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: '+' | '-' | '*' | '/' }
  | { kind: 'lparen' }
  | { kind: 'rparen' }
  | { kind: 'comma' };

type ExprNode =
  | { kind: 'number'; value: number }
  | { kind: 'field'; name: string }
  | { kind: 'unary'; op: '-'; arg: ExprNode }
  | { kind: 'binary'; op: '+' | '-' | '*' | '/'; left: ExprNode; right: ExprNode }
  | { kind: 'call'; fn: string; args: ExprNode[] };

const SAFE_FUNCTIONS = new Set(['abs', 'round', 'min', 'max', 'coalesce', 'ifnull']);

function tokenizeExpression(input: string): ExprToken[] {
  const tokens: ExprToken[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '(') {
      tokens.push({ kind: 'lparen' });
      i += 1;
      continue;
    }
    if (ch === ')') {
      tokens.push({ kind: 'rparen' });
      i += 1;
      continue;
    }
    if (ch === ',') {
      tokens.push({ kind: 'comma' });
      i += 1;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/') {
      tokens.push({ kind: 'op', value: ch });
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let start = i;
      while (i < input.length && /[0-9.]/.test(input[i]!)) i += 1;
      const raw = input.slice(start, i);
      const num = Number(raw);
      if (!Number.isFinite(num)) {
        throw new Error(`Invalid numeric literal "${raw}".`);
      }
      tokens.push({ kind: 'number', value: num });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let start = i;
      while (i < input.length && /[A-Za-z0-9_.]/.test(input[i]!)) i += 1;
      tokens.push({ kind: 'ident', value: input.slice(start, i) });
      continue;
    }
    throw new Error(`Unexpected character "${ch}" in expression "${input}".`);
  }
  return tokens;
}

export interface ParsedExpression {
  ast: ExprNode;
  dependencies: string[];
}

export function parseSafeExpression(expression: string): ParsedExpression {
  const trimmed = expression.trim();
  if (!trimmed) {
    throw new Error('Expression cannot be empty.');
  }
  const tokens = tokenizeExpression(trimmed);
  let pos = 0;
  const deps = new Set<string>();

  const peek = (): ExprToken | undefined => tokens[pos];
  const consume = (): ExprToken => tokens[pos++]!;

  const parseAdditive = (): ExprNode => {
    let left = parseMultiplicative();
    while (peek()?.kind === 'op' && (peek() as { value: string }).value.match(/^[+-]$/)) {
      const op = (consume() as { kind: 'op'; value: '+' | '-' }).value;
      const right = parseMultiplicative();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  };

  const parseMultiplicative = (): ExprNode => {
    let left = parseUnary();
    while (peek()?.kind === 'op' && (peek() as { value: string }).value.match(/^[*/]$/)) {
      const op = (consume() as { kind: 'op'; value: '*' | '/' }).value;
      const right = parseUnary();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  };

  const parseUnary = (): ExprNode => {
    if (peek()?.kind === 'op' && (peek() as { value: string }).value === '-') {
      consume();
      return { kind: 'unary', op: '-', arg: parseUnary() };
    }
    if (peek()?.kind === 'op' && (peek() as { value: string }).value === '+') {
      consume();
      return parseUnary();
    }
    return parsePrimary();
  };

  const parsePrimary = (): ExprNode => {
    const tok = peek();
    if (!tok) throw new Error('Unexpected end of expression.');
    if (tok.kind === 'number') {
      consume();
      return { kind: 'number', value: tok.value };
    }
    if (tok.kind === 'lparen') {
      consume();
      const inner = parseAdditive();
      if (peek()?.kind !== 'rparen') {
        throw new Error('Missing closing parenthesis ")" in expression.');
      }
      consume();
      return inner;
    }
    if (tok.kind === 'ident') {
      consume();
      if (peek()?.kind === 'lparen') {
        const fn = tok.value.toLowerCase();
        if (!SAFE_FUNCTIONS.has(fn)) {
          throw new Error(`Unsupported function "${tok.value}" in expression.`);
        }
        consume();
        const args: ExprNode[] = [];
        if (peek()?.kind !== 'rparen') {
          args.push(parseAdditive());
          while (peek()?.kind === 'comma') {
            consume();
            args.push(parseAdditive());
          }
        }
        if (peek()?.kind !== 'rparen') {
          throw new Error(`Missing ")" after arguments to ${tok.value}.`);
        }
        consume();
        if (args.length === 0) {
          throw new Error(`Function ${tok.value} requires at least one argument.`);
        }
        return { kind: 'call', fn, args };
      }
      deps.add(tok.value);
      return { kind: 'field', name: tok.value };
    }
    throw new Error(`Unexpected token in expression "${trimmed}".`);
  };

  const ast = parseAdditive();
  if (pos < tokens.length) {
    throw new Error(`Unexpected trailing tokens in expression "${trimmed}".`);
  }
  return { ast, dependencies: Array.from(deps) };
}

function toNullableNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function evalNode(node: ExprNode, row: DatasetRow): number | null {
  switch (node.kind) {
    case 'number':
      return node.value;
    case 'field':
      return toNullableNumber(row[node.name]);
    case 'unary': {
      const v = evalNode(node.arg, row);
      return v === null ? null : -v;
    }
    case 'binary': {
      const l = evalNode(node.left, row);
      const r = evalNode(node.right, row);
      if (l === null || r === null) return null;
      if (node.op === '+') return l + r;
      if (node.op === '-') return l - r;
      if (node.op === '*') return l * r;
      return r === 0 ? null : l / r;
    }
    case 'call': {
      const vals = node.args.map((a) => evalNode(a, row));
      if (node.fn === 'coalesce' || node.fn === 'ifnull') {
        for (const v of vals) {
          if (v !== null) return v;
        }
        return null;
      }
      if (node.fn === 'abs') {
        return vals[0] === null || vals[0] === undefined ? null : Math.abs(vals[0]);
      }
      if (node.fn === 'round') {
        const v = vals[0];
        if (v === null || v === undefined) return null;
        const decimals = vals[1] ?? 0;
        const mult = Math.pow(10, Math.max(0, Math.min(8, Math.floor(decimals))));
        return Math.round(v * mult) / mult;
      }
      const nonNull = vals.filter((v): v is number => v !== null);
      if (nonNull.length === 0) return null;
      return node.fn === 'min' ? Math.min(...nonNull) : Math.max(...nonNull);
    }
  }
}

export interface ValidatedCalculatedFields {
  ordered: Array<{ def: CalculatedFieldDefinition; parsed: ParsedExpression }>;
}

/**
 * Parses and topologically sorts calculated fields, rejecting dependency cycles
 * and invalid syntax before evaluating any rows.
 */
export function validateCalculatedFields(
  defs: CalculatedFieldDefinition[]
): ValidatedCalculatedFields {
  const parsedMap = new Map<string, { def: CalculatedFieldDefinition; parsed: ParsedExpression }>();
  for (const def of defs) {
    if (!def.as || !def.as.trim()) {
      throw new Error('Calculated field must define a non-empty "as" name.');
    }
    if (parsedMap.has(def.as)) {
      throw new Error(`Duplicate calculated field "${def.as}".`);
    }
    parsedMap.set(def.as, { def, parsed: parseSafeExpression(def.expression) });
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const ordered: Array<{ def: CalculatedFieldDefinition; parsed: ParsedExpression }> = [];

  const visit = (name: string, stack: string[]) => {
    if (visited.has(name)) return;
    if (visiting.has(name)) {
      const cycle = [...stack.slice(stack.indexOf(name)), name].join(' -> ');
      throw new Error(`Circular calculated field dependency detected: ${cycle}`);
    }
    const entry = parsedMap.get(name);
    if (!entry) return;
    visiting.add(name);
    for (const dep of entry.parsed.dependencies) {
      if (parsedMap.has(dep)) {
        visit(dep, [...stack, name]);
      }
    }
    visiting.delete(name);
    visited.add(name);
    ordered.push(entry);
  };

  for (const def of defs) {
    visit(def.as, []);
  }

  return { ordered };
}

export function applyCalculatedFields(
  rows: DatasetRow[],
  defs: CalculatedFieldDefinition[] | undefined
): DatasetRow[] {
  if (!defs || defs.length === 0) return rows;
  const { ordered } = validateCalculatedFields(defs);
  return rows.map((row) => {
    const next: DatasetRow = { ...row };
    for (const { def, parsed } of ordered) {
      next[def.as] = evalNode(parsed.ast, next);
    }
    return next;
  });
}

/**
 * Truncates a Date or ISO date string to a canonical UTC date-grain bucket string.
 */
export function truncateDateToGrain(value: unknown, grain: DateGrain): string | null {
  if (value === null || value === undefined || value === '') return null;
  const ms = value instanceof Date ? value.getTime() : Date.parse(String(value));
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth(); // 0..11
  const day = d.getUTCDate();

  if (grain === 'year') return String(year);
  if (grain === 'quarter') return `${year}-Q${Math.floor(month / 3) + 1}`;
  if (grain === 'month') return `${year}-${String(month + 1).padStart(2, '0')}`;
  if (grain === 'day') {
    return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  // ISO week start (Monday in UTC)
  const utcDay = d.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  const monday = new Date(Date.UTC(year, month, day + diffToMonday));
  return `${monday.getUTCFullYear()}-${String(monday.getUTCMonth() + 1).padStart(2, '0')}-${String(monday.getUTCDate()).padStart(2, '0')}`;
}

export function applyDateGrains(
  rows: DatasetRow[],
  dateGrains: Record<string, DateGrain> | undefined
): DatasetRow[] {
  if (!dateGrains) return rows;
  const entries = Object.entries(dateGrains);
  if (entries.length === 0) return rows;
  return rows.map((row) => {
    const next: DatasetRow = { ...row };
    for (const [field, grain] of entries) {
      const truncated = truncateDateToGrain(row[field], grain);
      if (truncated !== null) {
        next[field] = truncated;
      }
    }
    return next;
  });
}

export interface JoinDatasetsOptions {
  /** How to handle unexpected duplicate keys on the "one" side of a many-to-one or one-to-one join (default 'error'). */
  onFanOut?: 'error' | 'first';
}

/**
 * Joins two datasets under explicit cardinality rules so many-to-one and
 * one-to-one joins never silently fan out rows and duplicate aggregate totals.
 */
export function joinDatasets(
  leftRows: DatasetRow[],
  rightRows: DatasetRow[],
  relationship: DatasetRelationship,
  options: JoinDatasetsOptions = {}
): DatasetRow[] {
  const onFanOut = options.onFanOut ?? 'error';
  const prefix = relationship.rightPrefix ?? `${relationship.toDataset}_`;
  const rightIndex = new Map<string, DatasetRow[]>();

  for (const r of rightRows) {
    const raw = r[relationship.toField];
    if (raw === null || raw === undefined) continue;
    const key = String(raw);
    const bucket = rightIndex.get(key) ?? [];
    bucket.push(r);
    rightIndex.set(key, bucket);
  }

  if (relationship.cardinality === 'many-to-one' || relationship.cardinality === 'one-to-one') {
    for (const [key, matches] of rightIndex.entries()) {
      if (matches.length > 1 && onFanOut === 'error') {
        throw new Error(
          `Relationship "${relationship.id}" (${relationship.cardinality}) fan-out detected: right dataset "${relationship.toDataset}" has ${matches.length} rows for key "${key}".`
        );
      }
    }
  }

  if (relationship.cardinality === 'one-to-one') {
    const seenLeft = new Set<string>();
    for (const l of leftRows) {
      const raw = l[relationship.fromField];
      if (raw === null || raw === undefined) continue;
      const key = String(raw);
      if (seenLeft.has(key) && onFanOut === 'error') {
        throw new Error(
          `Relationship "${relationship.id}" (one-to-one) violation: left dataset "${relationship.fromDataset}" has duplicate key "${key}".`
        );
      }
      seenLeft.add(key);
    }
  }

  const mergeRow = (left: DatasetRow, right: DatasetRow | undefined): DatasetRow => {
    if (!right) return { ...left };
    const merged: DatasetRow = { ...left };
    for (const [k, v] of Object.entries(right)) {
      if (k === relationship.toField && k in merged) continue;
      if (k in merged) {
        merged[`${prefix}${k}`] = v;
      } else {
        merged[k] = v;
      }
    }
    return merged;
  };

  const output: DatasetRow[] = [];
  for (const l of leftRows) {
    const raw = l[relationship.fromField];
    const matches = raw === null || raw === undefined ? undefined : rightIndex.get(String(raw));
    if (!matches || matches.length === 0) {
      output.push(mergeRow(l, undefined));
    } else if (relationship.cardinality === 'one-to-many') {
      for (const r of matches) {
        output.push(mergeRow(l, r));
      }
    } else {
      output.push(mergeRow(l, matches[0]));
    }
  }
  return output;
}
