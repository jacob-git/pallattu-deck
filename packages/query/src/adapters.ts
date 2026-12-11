import { matchesQueryNode } from './evaluate.js';
import type {
  QueryAst,
  QueryFieldSchema,
  QueryGroup,
  QueryNode,
  QueryRule,
  RelativeDatePreset,
} from './types.js';
import { VALID_RELATIVE_DATE_PRESETS, resolveRelativeDateRange } from './validate.js';

export type DataFilterOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'in'
  | 'notIn'
  | 'contains'
  | 'between';

export interface DataFilterRuleShape {
  id?: string;
  field: string;
  operator: DataFilterOperator;
  value: unknown;
}

export interface DataFilterConversionResult {
  rules: DataFilterRuleShape[];
  unsupportedNodeIds: string[];
  lossy: boolean;
}

export type TableColumnFilterShape =
  | string
  | {
      type: 'text';
      operator: 'contains' | 'notContains' | 'eq' | 'notEquals' | 'startsWith' | 'endsWith' | 'blank' | 'notBlank';
      value?: string;
    }
  | {
      type: 'number';
      operator: 'eq' | 'neq' | 'gt' | 'gte' | 'lt' | 'lte' | 'between' | 'blank' | 'notBlank';
      value?: number | [number | null, number | null];
    }
  | {
      type: 'date';
      operator: 'eq' | 'neq' | 'after' | 'before' | 'between' | 'blank' | 'notBlank';
      value?: string | [string | null, string | null];
    }
  | {
      type: 'set';
      values: Array<string | number | boolean>;
      includeBlank?: boolean;
    }
  | {
      type: 'and' | 'or';
      conditions: TableColumnFilterShape[];
    };

export interface TableFilterConversionResult {
  columnFilters: Record<string, TableColumnFilterShape>;
  unsupportedNodeIds: string[];
  lossy: boolean;
}

const DIRECT_DATA_OPS = new Set<string>([
  'eq',
  'neq',
  'gt',
  'gte',
  'lt',
  'lte',
  'in',
  'notIn',
  'contains',
  'between',
]);

export function toDataFilterRules(
  ast: QueryAst,
  options: { nowMs?: number } = {}
): DataFilterConversionResult {
  const nowMs = options.nowMs ?? Date.now();
  const rules: DataFilterRuleShape[] = [];
  const unsupportedNodeIds: string[] = [];
  let lossy = false;

  const visitGroup = (group: QueryGroup): void => {
    if (group.disabled) return;
    if (group.not || group.combinator === 'or') {
      unsupportedNodeIds.push(group.id);
      lossy = true;
      return;
    }
    for (const child of group.children) {
      if (child.disabled) continue;
      if (child.kind === 'group') {
        visitGroup(child);
      } else {
        visitRule(child);
      }
    }
  };

  const visitRule = (rule: QueryRule): void => {
    if (rule.not) {
      unsupportedNodeIds.push(rule.id);
      lossy = true;
      return;
    }
    if (rule.operator === 'relativeDate') {
      const preset =
        typeof rule.value === 'string' && VALID_RELATIVE_DATE_PRESETS.has(rule.value as RelativeDatePreset)
          ? (rule.value as RelativeDatePreset)
          : 'today';
      const range = resolveRelativeDateRange(preset, nowMs);
      rules.push({
        id: rule.id,
        field: rule.field,
        operator: 'between',
        value: [range.startIso, range.endIso],
      });
      return;
    }
    if (DIRECT_DATA_OPS.has(rule.operator)) {
      rules.push({
        id: rule.id,
        field: rule.field,
        operator: rule.operator as DataFilterOperator,
        value: rule.value,
      });
      return;
    }
    unsupportedNodeIds.push(rule.id);
    lossy = true;
  };

  visitGroup(ast.root);
  return { rules, unsupportedNodeIds, lossy };
}

function ruleToTableFilter(
  rule: QueryRule,
  fieldDef: QueryFieldSchema | undefined,
  nowMs: number
): TableColumnFilterShape | null {
  if (rule.not) return null;
  const fieldType = fieldDef?.type ?? 'string';

  if (rule.operator === 'in') {
    const vals = Array.isArray(rule.value) ? rule.value : [];
    return {
      type: 'set',
      values: vals.filter(
        (v): v is string | number | boolean =>
          typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
      ),
    };
  }

  if (fieldType === 'number') {
    if (rule.operator === 'isEmpty') return { type: 'number', operator: 'blank' };
    if (rule.operator === 'isNotEmpty') return { type: 'number', operator: 'notBlank' };
    if (rule.operator === 'between') {
      const tuple = Array.isArray(rule.value) ? rule.value : [null, null];
      return {
        type: 'number',
        operator: 'between',
        value: [
          tuple[0] === null || tuple[0] === undefined ? null : Number(tuple[0]),
          tuple[1] === null || tuple[1] === undefined ? null : Number(tuple[1]),
        ],
      };
    }
    if (
      rule.operator === 'eq' ||
      rule.operator === 'neq' ||
      rule.operator === 'gt' ||
      rule.operator === 'gte' ||
      rule.operator === 'lt' ||
      rule.operator === 'lte'
    ) {
      return {
        type: 'number',
        operator: rule.operator,
        value: Number(rule.value),
      };
    }
    return null;
  }

  if (fieldType === 'date') {
    if (rule.operator === 'isEmpty') return { type: 'date', operator: 'blank' };
    if (rule.operator === 'isNotEmpty') return { type: 'date', operator: 'notBlank' };
    if (rule.operator === 'relativeDate') {
      const preset =
        typeof rule.value === 'string' && VALID_RELATIVE_DATE_PRESETS.has(rule.value as RelativeDatePreset)
          ? (rule.value as RelativeDatePreset)
          : 'today';
      const range = resolveRelativeDateRange(preset, nowMs);
      return { type: 'date', operator: 'between', value: [range.startIso, range.endIso] };
    }
    if (rule.operator === 'between') {
      const tuple = Array.isArray(rule.value) ? rule.value : [null, null];
      return {
        type: 'date',
        operator: 'between',
        value: [tuple[0] ? String(tuple[0]) : null, tuple[1] ? String(tuple[1]) : null],
      };
    }
    if (rule.operator === 'eq' || rule.operator === 'neq') {
      return { type: 'date', operator: rule.operator, value: String(rule.value ?? '') };
    }
    if (rule.operator === 'gt' || rule.operator === 'gte') {
      return { type: 'date', operator: 'after', value: String(rule.value ?? '') };
    }
    if (rule.operator === 'lt' || rule.operator === 'lte') {
      return { type: 'date', operator: 'before', value: String(rule.value ?? '') };
    }
    return null;
  }

  if (rule.operator === 'isEmpty') return { type: 'text', operator: 'blank' };
  if (rule.operator === 'isNotEmpty') return { type: 'text', operator: 'notBlank' };
  if (rule.operator === 'neq') {
    return { type: 'text', operator: 'notEquals', value: String(rule.value ?? '') };
  }
  if (
    rule.operator === 'contains' ||
    rule.operator === 'notContains' ||
    rule.operator === 'eq' ||
    rule.operator === 'startsWith' ||
    rule.operator === 'endsWith'
  ) {
    return { type: 'text', operator: rule.operator, value: String(rule.value ?? '') };
  }
  return null;
}

export function toTableColumnFilters(
  ast: QueryAst,
  schema: readonly QueryFieldSchema[] = [],
  options: { nowMs?: number } = {}
): TableFilterConversionResult {
  const nowMs = options.nowMs ?? Date.now();
  const schemaMap = new Map(schema.map((f) => [f.name, f]));
  const perField = new Map<string, TableColumnFilterShape[]>();
  const unsupportedNodeIds: string[] = [];
  let lossy = false;

  const visit = (node: QueryNode): void => {
    if (node.disabled) return;
    if (node.kind === 'group') {
      if (node.not || node.combinator === 'or') {
        unsupportedNodeIds.push(node.id);
        lossy = true;
        return;
      }
      for (const child of node.children) visit(child);
      return;
    }

    const mapped = ruleToTableFilter(node, schemaMap.get(node.field), nowMs);
    if (!mapped) {
      unsupportedNodeIds.push(node.id);
      lossy = true;
      return;
    }
    const bucket = perField.get(node.field) ?? [];
    bucket.push(mapped);
    perField.set(node.field, bucket);
  };

  visit(ast.root);

  const columnFilters: Record<string, TableColumnFilterShape> = {};
  for (const [field, filters] of perField.entries()) {
    columnFilters[field] =
      filters.length === 1 ? filters[0]! : { type: 'and', conditions: filters };
  }

  return { columnFilters, unsupportedNodeIds, lossy };
}

export function createRowFilterPredicate<T extends Record<string, unknown>>(
  ast: QueryAst,
  schema: readonly QueryFieldSchema[] = [],
  nowMs?: number
): (row: T) => boolean {
  return (row: T) => matchesQueryNode(ast.root, row, schema, nowMs);
}
