export type QueryFieldType = 'string' | 'number' | 'boolean' | 'date' | 'enum';

export type QueryCombinator = 'and' | 'or';

export type QueryOperator =
  | 'eq'
  | 'neq'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'contains'
  | 'notContains'
  | 'startsWith'
  | 'endsWith'
  | 'in'
  | 'notIn'
  | 'between'
  | 'isEmpty'
  | 'isNotEmpty'
  | 'relativeDate';

export type RelativeDatePreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'last_90_days'
  | 'this_month'
  | 'this_quarter'
  | 'this_year';

export type QueryPrimitiveValue = string | number | boolean | null;

export type QueryRuleValue =
  | QueryPrimitiveValue
  | readonly QueryPrimitiveValue[]
  | readonly [string | number, string | number];

export interface QueryFieldOption {
  value: string | number | boolean;
  label: string;
}

export interface QueryFieldSchema {
  name: string;
  label: string;
  type: QueryFieldType;
  column?: string;
  operators?: readonly QueryOperator[];
  options?: readonly QueryFieldOption[];
  caseSensitive?: boolean;
}

export interface QueryRule {
  id: string;
  kind: 'rule';
  field: string;
  operator: QueryOperator;
  value?: QueryRuleValue;
  not?: boolean;
  disabled?: boolean;
}

export interface QueryGroup {
  id: string;
  kind: 'group';
  combinator: QueryCombinator;
  not?: boolean;
  disabled?: boolean;
  children: QueryNode[];
}

export type QueryNode = QueryRule | QueryGroup;

export interface QueryAst {
  schemaVersion: 1;
  id?: string;
  title?: string;
  root: QueryGroup;
}

export interface QueryValidationIssue {
  path: string;
  code: string;
  message: string;
}

export interface QueryValidationResult {
  valid: boolean;
  issues: QueryValidationIssue[];
}

export interface RelativeDateRange {
  preset: RelativeDatePreset;
  startMs: number;
  endMs: number;
  startIso: string;
  endIso: string;
}

export type SqlDialect = 'postgres' | 'mysql' | 'sqlite';

export interface SqlCompileOptions {
  dialect?: SqlDialect;
  paramOffset?: number;
  nowMs?: number;
}

export interface ParameterizedSqlResult {
  sql: string;
  params: unknown[];
}

export interface RestFilterNode {
  combinator?: QueryCombinator;
  not?: boolean;
  field?: string;
  operator?: QueryOperator;
  value?: unknown;
  children?: RestFilterNode[];
}

export type RestFilterResult = RestFilterNode | null;
