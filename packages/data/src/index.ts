export { applyComputedFields, evaluateComputedField } from './computed.js';
export { parseCsv, parseCsvMatrix, type ParseCsvOptions } from './csv.js';
export {
  DataEngine,
  type AsyncQueryAdapter,
  type AsyncQueryContext,
  type DatasetChangeListener,
} from './engine.js';
export { applyFilters, matchesFilter } from './filter.js';
export {
  applyCalculatedFields,
  applyDateGrains,
  joinDatasets,
  parseSafeExpression,
  truncateDateToGrain,
  validateCalculatedFields,
  type JoinDatasetsOptions,
  type ParsedExpression,
  type ValidatedCalculatedFields,
} from './modeling.js';
export { computeAggregation, getAggregationAlias, groupAndAggregate } from './aggregate.js';
export {
  decodeQuestionFromHash,
  encodeQuestionToHash,
  explainQueryMetric,
  parseMetricQuestion,
  reopenMetricQuestion,
  sanitizeMetricQuestion,
  serializeMetricQuestion,
  type ExplainMetricContext,
  type ExplainRatioComponent,
  type ExplainSplitRow,
  type MetricExplanation,
  type SavedMetricQuestion,
} from './explain.js';
export { pivotRows, type PivotResult } from './pivot.js';
export {
  QUERY_SPEC_JSON_SCHEMA,
  VALID_AGGREGATION_OPS,
  VALID_FILTER_OPERATORS,
  validateQuerySpecAgainstSchemas,
  type QuerySpecValidationResult,
} from './query-schema.js';
export {
  defaultRoleForType,
  formatFieldLabel,
  inferSchema,
  isDateLike,
  normalizeSchema,
} from './schema.js';
export { sortRows } from './sort.js';
export { applyWindowFields } from './windows.js';

export type {
  AggregationOp,
  AggregationSpec,
  CalculatedFieldDefinition,
  ComputedFieldOp,
  ComputedFieldSpec,
  DatasetDefinition,
  DatasetRelationship,
  DatasetRow,
  DateGrain,
  FieldRole,
  FieldSchema,
  FieldType,
  FilterOperator,
  FilterProvenance,
  FilterRule,
  FilterScope,
  MeasureDefinition,
  QueryResult,
  QuerySpec,
  RegisteredDataset,
  RelationshipCardinality,
  SortSpec,
  WindowFieldSpec,
  WindowOp,
} from './types.js';
