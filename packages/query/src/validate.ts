import type {
  QueryAst,
  QueryFieldSchema,
  QueryFieldType,
  QueryNode,
  QueryOperator,
  QueryValidationIssue,
  QueryValidationResult,
  RelativeDatePreset,
  RelativeDateRange,
} from './types.js';

const OPERATORS_BY_TYPE: Record<QueryFieldType, readonly QueryOperator[]> = {
  string: ['eq', 'neq', 'contains', 'notContains', 'startsWith', 'endsWith', 'in', 'notIn', 'isEmpty', 'isNotEmpty'],
  number: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between', 'in', 'notIn', 'isEmpty', 'isNotEmpty'],
  boolean: ['eq', 'neq', 'isEmpty', 'isNotEmpty'],
  date: ['eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between', 'relativeDate', 'isEmpty', 'isNotEmpty'],
  enum: ['eq', 'neq', 'in', 'notIn', 'isEmpty', 'isNotEmpty'],
};

export const VALID_RELATIVE_DATE_PRESETS: ReadonlySet<RelativeDatePreset> = new Set([
  'today',
  'yesterday',
  'last_7_days',
  'last_30_days',
  'last_90_days',
  'this_month',
  'this_quarter',
  'this_year',
]);

const DAY_MS = 86_400_000;

export function getOperatorsForFieldType(type: QueryFieldType): readonly QueryOperator[] {
  return OPERATORS_BY_TYPE[type];
}

export function resolveRelativeDateRange(
  preset: RelativeDatePreset,
  nowMs: number = Date.now()
): RelativeDateRange {
  const now = new Date(nowMs);
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  const d = now.getUTCDate();
  const todayStart = Date.UTC(y, m, d, 0, 0, 0, 0);
  const todayEnd = todayStart + DAY_MS - 1;

  let startMs = todayStart;
  let endMs = todayEnd;

  switch (preset) {
    case 'today':
      startMs = todayStart;
      endMs = todayEnd;
      break;
    case 'yesterday':
      startMs = todayStart - DAY_MS;
      endMs = todayStart - 1;
      break;
    case 'last_7_days':
      startMs = todayStart - 6 * DAY_MS;
      endMs = todayEnd;
      break;
    case 'last_30_days':
      startMs = todayStart - 29 * DAY_MS;
      endMs = todayEnd;
      break;
    case 'last_90_days':
      startMs = todayStart - 89 * DAY_MS;
      endMs = todayEnd;
      break;
    case 'this_month':
      startMs = Date.UTC(y, m, 1, 0, 0, 0, 0);
      endMs = Date.UTC(y, m + 1, 1, 0, 0, 0, 0) - 1;
      break;
    case 'this_quarter': {
      const qStartMonth = Math.floor(m / 3) * 3;
      startMs = Date.UTC(y, qStartMonth, 1, 0, 0, 0, 0);
      endMs = Date.UTC(y, qStartMonth + 3, 1, 0, 0, 0, 0) - 1;
      break;
    }
    case 'this_year':
      startMs = Date.UTC(y, 0, 1, 0, 0, 0, 0);
      endMs = Date.UTC(y + 1, 0, 1, 0, 0, 0, 0) - 1;
      break;
  }

  return {
    preset,
    startMs,
    endMs,
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

function isUnaryOperator(op: QueryOperator): boolean {
  return op === 'isEmpty' || op === 'isNotEmpty';
}

export function validateQueryAst(
  ast: QueryAst,
  schema: readonly QueryFieldSchema[],
  options: { maxDepth?: number } = {}
): QueryValidationResult {
  const issues: QueryValidationIssue[] = [];
  const maxDepth = Math.max(1, options.maxDepth ?? 8);

  if (ast.schemaVersion !== 1) {
    issues.push({
      path: 'schemaVersion',
      code: 'UNSUPPORTED_VERSION',
      message: `Unsupported query schemaVersion "${String(ast.schemaVersion)}". Expected 1.`,
    });
  }

  const fieldMap = new Map<string, QueryFieldSchema>();
  for (const field of schema) {
    fieldMap.set(field.name, field);
  }

  const seenIds = new Set<string>();

  const walk = (node: QueryNode, path: string, depth: number): void => {
    if (!node.id || !node.id.trim()) {
      issues.push({ path: `${path}.id`, code: 'MISSING_ID', message: 'Node id must be non-empty.' });
    } else if (seenIds.has(node.id)) {
      issues.push({ path: `${path}.id`, code: 'DUPLICATE_ID', message: `Duplicate node id "${node.id}".` });
    } else {
      seenIds.add(node.id);
    }

    if (depth > maxDepth) {
      issues.push({
        path,
        code: 'MAX_DEPTH_EXCEEDED',
        message: `Query nesting depth exceeds maximum allowed depth (${maxDepth}).`,
      });
      return;
    }

    if (node.kind === 'group') {
      if (node.combinator !== 'and' && node.combinator !== 'or') {
        issues.push({
          path: `${path}.combinator`,
          code: 'INVALID_COMBINATOR',
          message: `Invalid group combinator "${String(node.combinator)}".`,
        });
      }
      for (let i = 0; i < node.children.length; i++) {
        walk(node.children[i]!, `${path}.children[${i}]`, depth + 1);
      }
      return;
    }

    const fieldDef = fieldMap.get(node.field);
    if (!fieldDef) {
      if (schema.length > 0) {
        issues.push({
          path: `${path}.field`,
          code: 'UNKNOWN_FIELD',
          message: `Unknown query field "${node.field}".`,
        });
      }
      return;
    }

    const allowedOps = fieldDef.operators ?? OPERATORS_BY_TYPE[fieldDef.type];
    if (!allowedOps.includes(node.operator)) {
      issues.push({
        path: `${path}.operator`,
        code: 'INCOMPATIBLE_OPERATOR',
        message: `Operator "${node.operator}" is not allowed for field "${node.field}" (${fieldDef.type}).`,
      });
      return;
    }

    if (isUnaryOperator(node.operator)) return;

    if (node.operator === 'in' || node.operator === 'notIn') {
      if (!Array.isArray(node.value) || node.value.length === 0) {
        issues.push({
          path: `${path}.value`,
          code: 'INVALID_ARRAY_VALUE',
          message: `Operator "${node.operator}" requires a non-empty array of values.`,
        });
      }
      return;
    }

    if (node.operator === 'between') {
      if (!Array.isArray(node.value) || node.value.length !== 2) {
        issues.push({
          path: `${path}.value`,
          code: 'INVALID_BETWEEN_VALUE',
          message: 'Operator "between" requires a [min, max] two-element tuple.',
        });
      }
      return;
    }

    if (node.operator === 'relativeDate') {
      if (typeof node.value !== 'string' || !VALID_RELATIVE_DATE_PRESETS.has(node.value as RelativeDatePreset)) {
        issues.push({
          path: `${path}.value`,
          code: 'INVALID_RELATIVE_DATE',
          message: `Invalid relativeDate preset "${String(node.value)}".`,
        });
      }
      return;
    }

    if (node.value === undefined || node.value === null || node.value === '') {
      issues.push({
        path: `${path}.value`,
        code: 'MISSING_VALUE',
        message: `Operator "${node.operator}" on field "${node.field}" requires a value.`,
      });
    } else if (fieldDef.type === 'number' && typeof node.value !== 'number') {
      const num = Number(node.value);
      if (!Number.isFinite(num)) {
        issues.push({
          path: `${path}.value`,
          code: 'INVALID_NUMBER',
          message: `Field "${node.field}" requires a finite numeric value.`,
        });
      }
    }
  };

  walk(ast.root, 'root', 1);
  return { valid: issues.length === 0, issues };
}
