export { applyComputedFields, evaluateComputedField } from './computed.js';
export { parseCsv, parseCsvMatrix, type ParseCsvOptions } from './csv.js';
export {
  DataEngine,
  type AsyncQueryAdapter,
  type AsyncQueryContext,
  type DatasetChangeListener,
} from './engine.js';
export { applyFilters, matchesFilter } from './filter.js';
export { computeAggregation, getAggregationAlias, groupAndAggregate } from './aggregate.js';
export { pivotRows, type PivotResult } from './pivot.js';
export {
  defaultRoleForType,
  formatFieldLabel,
  inferSchema,
  isDateLike,
  normalizeSchema,
} from './schema.js';
export { sortRows } from './sort.js';

export type {
  AggregationOp,
  AggregationSpec,
  ComputedFieldOp,
  ComputedFieldSpec,
  DatasetDefinition,
  DatasetRow,
  FieldRole,
  FieldSchema,
  FieldType,
  FilterOperator,
  FilterRule,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  SortSpec,
} from './types.js';
