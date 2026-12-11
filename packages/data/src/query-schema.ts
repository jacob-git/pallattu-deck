import { getAggregationAlias } from './aggregate.js';
import type { AggregationOp, FieldSchema, FilterOperator, QuerySpec } from './types.js';

export const VALID_FILTER_OPERATORS: readonly FilterOperator[] = [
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
];

export const VALID_AGGREGATION_OPS: readonly AggregationOp[] = [
  'sum',
  'avg',
  'min',
  'max',
  'count',
  'countDistinct',
];

export const QUERY_SPEC_JSON_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'PallattuQuerySpec',
  type: 'object',
  required: ['datasetId'],
  additionalProperties: true,
  properties: {
    datasetId: { type: 'string', minLength: 1 },
    joinRelationshipIds: { type: 'array', items: { type: 'string' } },
    filters: {
      type: 'array',
      items: {
        type: 'object',
        required: ['id', 'field', 'operator'],
        properties: {
          id: { type: 'string' },
          field: { type: 'string', minLength: 1 },
          operator: { type: 'string', enum: [...VALID_FILTER_OPERATORS] },
          value: {},
          values: { type: 'array' },
          min: {},
          max: {},
          scope: { type: 'string', enum: ['global', 'dataset', 'widget'] },
        },
      },
    },
    groupBy: { type: 'array', items: { type: 'string', minLength: 1 } },
    aggregations: {
      type: 'array',
      items: {
        type: 'object',
        required: ['field', 'op'],
        properties: {
          field: { type: 'string', minLength: 1 },
          op: { type: 'string', enum: [...VALID_AGGREGATION_OPS] },
          as: { type: 'string' },
          measureId: { type: 'string' },
          whereField: { type: 'string' },
        },
      },
    },
    sort: {
      type: 'array',
      items: {
        type: 'object',
        required: ['field', 'direction'],
        properties: {
          field: { type: 'string', minLength: 1 },
          direction: { type: 'string', enum: ['asc', 'desc'] },
        },
      },
    },
    limit: { type: 'integer', minimum: 0 },
    offset: { type: 'integer', minimum: 0 },
    windowFields: { type: 'array', items: { type: 'object' } },
  },
} as const;

export interface QuerySpecValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/**
 * Validates a QuerySpec structure and verifies referenced fields against dataset schemas.
 */
export function validateQuerySpecAgainstSchemas(
  spec: unknown,
  schemas: Record<string, FieldSchema[]>
): QuerySpecValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isPlainRecord(spec)) {
    return { valid: false, errors: ['QuerySpec must be a plain object.'], warnings };
  }

  if (typeof spec.datasetId !== 'string' || spec.datasetId.trim() === '') {
    errors.push('QuerySpec.datasetId must be a non-empty string.');
    return { valid: false, errors, warnings };
  }

  const q = spec as unknown as QuerySpec;
  const schemaEntries = Object.keys(schemas);
  const hasJoinedSchemas = Array.isArray(q.joinRelationshipIds) && q.joinRelationshipIds.length > 0;
  const datasetFields = schemas[q.datasetId];
  const baseFieldSet = datasetFields ? new Set(datasetFields.map((f) => f.name)) : null;

  if (schemaEntries.length > 0 && !baseFieldSet) {
    errors.push(`Unknown datasetId "${q.datasetId}".`);
  }

  const computedAliases = new Set<string>();
  if (Array.isArray(q.computedFields)) {
    for (const cf of q.computedFields) {
      if (cf && typeof cf.as === 'string' && cf.as) computedAliases.add(cf.as);
    }
  }
  if (Array.isArray(q.calculatedFields)) {
    for (const cf of q.calculatedFields) {
      if (cf && typeof cf.as === 'string' && cf.as) computedAliases.add(cf.as);
    }
  }
  if (Array.isArray(q.postCalculatedFields)) {
    for (const cf of q.postCalculatedFields) {
      if (cf && typeof cf.as === 'string' && cf.as) computedAliases.add(cf.as);
    }
  }
  if (Array.isArray(q.windowFields)) {
    for (const wf of q.windowFields) {
      if (wf && typeof wf.as === 'string' && wf.as) computedAliases.add(wf.as);
    }
  }
  if (q.dateGrains && typeof q.dateGrains === 'object') {
    for (const grainField of Object.keys(q.dateGrains)) {
      computedAliases.add(grainField);
    }
  }

  if (Array.isArray(q.filters)) {
    q.filters.forEach((f, idx) => {
      if (!isPlainRecord(f) || typeof f.field !== 'string' || f.field.trim() === '') {
        errors.push(`filters[${idx}].field must be a non-empty string.`);
        return;
      }
      if (!VALID_FILTER_OPERATORS.includes(f.operator as FilterOperator)) {
        errors.push(`filters[${idx}].operator "${String(f.operator)}" is invalid.`);
      }
      if (baseFieldSet && !hasJoinedSchemas && !baseFieldSet.has(f.field) && !computedAliases.has(f.field)) {
        errors.push(`filters[${idx}].field "${f.field}" does not exist on dataset "${q.datasetId}".`);
      }
    });
  }

  if (Array.isArray(q.groupBy)) {
    q.groupBy.forEach((field, idx) => {
      if (typeof field !== 'string' || field.trim() === '') {
        errors.push(`groupBy[${idx}] must be a non-empty string.`);
        return;
      }
      if (baseFieldSet && !hasJoinedSchemas && !baseFieldSet.has(field) && !computedAliases.has(field)) {
        errors.push(`groupBy[${idx}] "${field}" does not exist on dataset "${q.datasetId}".`);
      }
    });
  }

  const aggAliases = new Set<string>();
  if (Array.isArray(q.aggregations)) {
    q.aggregations.forEach((agg, idx) => {
      if (!isPlainRecord(agg) || typeof agg.field !== 'string' || agg.field.trim() === '') {
        errors.push(`aggregations[${idx}].field must be a non-empty string.`);
        return;
      }
      if (!VALID_AGGREGATION_OPS.includes(agg.op as AggregationOp)) {
        errors.push(`aggregations[${idx}].op "${String(agg.op)}" is invalid.`);
      }
      if (
        baseFieldSet &&
        !hasJoinedSchemas &&
        !baseFieldSet.has(agg.field) &&
        !computedAliases.has(agg.field)
      ) {
        errors.push(
          `aggregations[${idx}].field "${agg.field}" does not exist on dataset "${q.datasetId}".`
        );
      }
      aggAliases.add(getAggregationAlias(agg));
      if (agg.as) aggAliases.add(agg.as);
    });
  }

  if (Array.isArray(q.sort)) {
    q.sort.forEach((s, idx) => {
      if (!isPlainRecord(s) || typeof s.field !== 'string' || s.field.trim() === '') {
        errors.push(`sort[${idx}].field must be a non-empty string.`);
        return;
      }
      if (s.direction !== 'asc' && s.direction !== 'desc') {
        errors.push(`sort[${idx}].direction must be "asc" or "desc".`);
      }
      if (
        baseFieldSet &&
        !hasJoinedSchemas &&
        !baseFieldSet.has(s.field) &&
        !computedAliases.has(s.field) &&
        !aggAliases.has(s.field)
      ) {
        errors.push(`sort[${idx}].field "${s.field}" does not exist on dataset "${q.datasetId}".`);
      }
    });
  }

  if (q.limit !== undefined && (!Number.isInteger(q.limit) || q.limit < 0)) {
    errors.push('QuerySpec.limit must be a non-negative integer.');
  }
  if (q.offset !== undefined && (!Number.isInteger(q.offset) || q.offset < 0)) {
    errors.push('QuerySpec.offset must be a non-negative integer.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
