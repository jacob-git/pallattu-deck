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

export type FilterScope = 'global' | 'dataset' | 'widget';

export interface FilterProvenance {
  source: 'filter-bar' | 'cross-filter' | 'drill-down' | 'api';
  label?: string;
  sourceWidgetId?: string;
}

export interface FilterRule {
  id?: string;
  field: string;
  operator: FilterOperator;
  value: unknown;
  datasetId?: string;
  scope?: FilterScope;
  targetDatasetId?: string;
  targetWidgetIds?: string[];
  provenance?: FilterProvenance;
}

export type DateGrain = 'year' | 'quarter' | 'month' | 'week' | 'day';

export interface MeasureDefinition {
  id: string;
  label?: string;
  field: string;
  op: AggregationOp;
  format?: string;
}

export interface CalculatedFieldDefinition {
  as: string;
  label?: string;
  /** Safe arithmetic expression (e.g. "(revenue - cost) / revenue" or "coalesce(discount, 0)"). */
  expression: string;
}

export type RelationshipCardinality = 'many-to-one' | 'one-to-one' | 'one-to-many';

export interface DatasetRelationship {
  id: string;
  fromDataset: string;
  fromField: string;
  toDataset: string;
  toField: string;
  cardinality: RelationshipCardinality;
  /** Prefix applied to colliding fields from the right dataset (default `${toDataset}_`). */
  rightPrefix?: string;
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
  measureId?: string;
  /** Optional field that must be non-null/non-empty on a row for it to be included in this aggregation. */
  whereField?: string;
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

export type WindowOp =
  | 'lag'
  | 'lead'
  | 'diff'
  | 'pctChange'
  | 'rollingAvg'
  | 'rollingSum'
  | 'runningSum'
  | 'rank'
  | 'denseRank'
  | 'shareOfTotal';

export interface WindowFieldSpec {
  as: string;
  label?: string;
  op: WindowOp;
  field: string;
  partitionBy?: string[];
  orderBy?: SortSpec[];
  offset?: number;
  frameSize?: number;
}

export interface QuerySpec {
  datasetId: string;
  /** Optional relationship IDs to join before filtering/aggregating. */
  joinRelationshipIds?: string[];
  computedFields?: ComputedFieldSpec[];
  calculatedFields?: CalculatedFieldDefinition[];
  /** Calculated expressions evaluated after grouping and aggregation (e.g. "returnedOrders / totalOrders"). */
  postCalculatedFields?: CalculatedFieldDefinition[];
  /** Prior-period and window calculations evaluated after grouping and post-aggregation calculations. */
  windowFields?: WindowFieldSpec[];
  /** Optional filters evaluated after window calculations (e.g., isolate a single period KPI without dropping prior periods). */
  postWindowFilters?: FilterRule[];
  dateGrains?: Record<string, DateGrain>;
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
