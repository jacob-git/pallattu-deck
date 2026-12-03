export type DatasetRow = Record<string, unknown>;

export type FieldType = 'string' | 'number' | 'date' | 'boolean';

export type FieldRole = 'dimension' | 'measure';

export interface FieldSchema {
  name: string;
  type: FieldType;
  role?: FieldRole;
  label?: string;
  nullable?: boolean;
}

export interface DatasetDefinition {
  id: string;
  name?: string;
  rows: DatasetRow[];
  schema?: FieldSchema[];
}

export interface RegisteredDataset {
  id: string;
  name: string;
  rows: DatasetRow[];
  schema: FieldSchema[];
}

export type FilterOperator =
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

export interface FilterRule {
  id?: string;
  field: string;
  operator: FilterOperator;
  value: unknown;
  datasetId?: string;
}

export type AggregationOp =
  | 'sum'
  | 'avg'
  | 'min'
  | 'max'
  | 'count'
  | 'countDistinct';

export interface AggregationSpec {
  field: string;
  op: AggregationOp;
  as?: string;
}

export interface SortSpec {
  field: string;
  direction: 'asc' | 'desc';
}

export type ComputedFieldOp = 'add' | 'sub' | 'mul' | 'div';

export interface ComputedFieldSpec {
  as: string;
  label?: string;
  op?: ComputedFieldOp;
  left?: string | number;
  right?: string | number;
  compute?: (row: DatasetRow) => unknown;
}

export interface QuerySpec {
  datasetId: string;
  computedFields?: ComputedFieldSpec[];
  filters?: FilterRule[];
  groupBy?: string[];
  aggregations?: AggregationSpec[];
  sort?: SortSpec[];
  limit?: number;
  offset?: number;
}

export interface QueryResult {
  rows: DatasetRow[];
  totalRows: number;
  schema: FieldSchema[];
}
