import { isParamToken } from './parameters.js';

export const FILTER_OPERATORS = new Set([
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

const AGGREGATION_OPS = new Set(['sum', 'avg', 'min', 'max', 'count', 'countDistinct']);

const WINDOW_OPS = new Set([
  'lag',
  'lead',
  'diff',
  'pctChange',
  'rollingAvg',
  'rollingSum',
  'runningSum',
  'rank',
  'denseRank',
  'shareOfTotal',
]);

const COMPUTED_FIELD_OPS = new Set(['add', 'sub', 'mul', 'div']);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function validateFilterRule(input: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(input)) {
    errors.push(`${path}: must be an object.`);
    return;
  }

  if (input.id !== undefined && !isNonEmptyString(input.id)) {
    errors.push(`${path}.id: must be a non-empty string if provided.`);
  }

  if (!isNonEmptyString(input.field)) {
    errors.push(`${path}.field: must be a non-empty string.`);
  }

  if (typeof input.operator !== 'string' || !FILTER_OPERATORS.has(input.operator)) {
    errors.push(`${path}.operator: must be a supported filter operator.`);
  } else if (input.operator === 'in' || input.operator === 'notIn') {
    if (!Array.isArray(input.value)) {
      errors.push(`${path}.value: must be an array for "${input.operator}" filters.`);
    }
  } else if (input.operator === 'between') {
    if (!Array.isArray(input.value) || input.value.length !== 2) {
      errors.push(`${path}.value: must be a 2-element [min, max] array for "between" filters.`);
    }
  }

  if (input.datasetId !== undefined && !isNonEmptyString(input.datasetId)) {
    errors.push(`${path}.datasetId: must be a non-empty string if provided.`);
  }
}

export function validateQuerySpec(input: unknown, path: string, errors: string[]): void {
  if (!isPlainObject(input)) {
    errors.push(`${path}: must be an object.`);
    return;
  }

  if (!isNonEmptyString(input.datasetId)) {
    errors.push(`${path}.datasetId: must be a non-empty string.`);
  }

  if (input.computedFields !== undefined) {
    if (!Array.isArray(input.computedFields)) {
      errors.push(`${path}.computedFields: must be an array.`);
    } else {
      input.computedFields.forEach((cf, idx) => {
        const cfPath = `${path}.computedFields[${idx}]`;
        if (!isPlainObject(cf)) {
          errors.push(`${cfPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(cf.as)) {
          errors.push(`${cfPath}.as: must be a non-empty string.`);
        }
        if (cf.label !== undefined && typeof cf.label !== 'string') {
          errors.push(`${cfPath}.label: must be a string if provided.`);
        }
        const hasCompute = typeof cf.compute === 'function';
        if (cf.compute !== undefined && !hasCompute) {
          errors.push(`${cfPath}.compute: must be a function if provided.`);
        }
        if (cf.op !== undefined && (typeof cf.op !== 'string' || !COMPUTED_FIELD_OPS.has(cf.op))) {
          errors.push(`${cfPath}.op: must be one of add, sub, mul, div.`);
        }
        if (!hasCompute && cf.op === undefined) {
          errors.push(`${cfPath}: must define either "op" or "compute".`);
        }
        if (
          cf.left !== undefined &&
          !isNonEmptyString(cf.left) &&
          !isFiniteNumber(cf.left)
        ) {
          errors.push(`${cfPath}.left: must be a non-empty string or finite number.`);
        }
        if (
          cf.right !== undefined &&
          !isNonEmptyString(cf.right) &&
          !isFiniteNumber(cf.right)
        ) {
          errors.push(`${cfPath}.right: must be a non-empty string or finite number.`);
        }
      });
    }
  }

  if (input.filters !== undefined) {
    if (!Array.isArray(input.filters)) {
      errors.push(`${path}.filters: must be an array.`);
    } else {
      input.filters.forEach((rule, idx) => {
        validateFilterRule(rule, `${path}.filters[${idx}]`, errors);
      });
    }
  }

  if (input.groupBy !== undefined) {
    if (!Array.isArray(input.groupBy)) {
      errors.push(`${path}.groupBy: must be an array.`);
    } else {
      input.groupBy.forEach((field, idx) => {
        if (!isNonEmptyString(field)) {
          errors.push(`${path}.groupBy[${idx}]: must be a non-empty string.`);
        }
      });
    }
  }

  if (input.aggregations !== undefined) {
    if (!Array.isArray(input.aggregations)) {
      errors.push(`${path}.aggregations: must be an array.`);
    } else {
      input.aggregations.forEach((agg, idx) => {
        const aggPath = `${path}.aggregations[${idx}]`;
        if (!isPlainObject(agg)) {
          errors.push(`${aggPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(agg.field)) {
          errors.push(`${aggPath}.field: must be a non-empty string.`);
        }
        if (
          typeof agg.op !== 'string' ||
          (!AGGREGATION_OPS.has(agg.op) && !isParamToken(agg.op))
        ) {
          errors.push(`${aggPath}.op: must be a supported aggregation operator.`);
        }
        if (agg.as !== undefined && !isNonEmptyString(agg.as)) {
          errors.push(`${aggPath}.as: must be a non-empty string if provided.`);
        }
      });
    }
  }

  if (input.windowFields !== undefined) {
    if (!Array.isArray(input.windowFields)) {
      errors.push(`${path}.windowFields: must be an array.`);
    } else {
      input.windowFields.forEach((wf, idx) => {
        const wfPath = `${path}.windowFields[${idx}]`;
        if (!isPlainObject(wf)) {
          errors.push(`${wfPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(wf.as)) {
          errors.push(`${wfPath}.as: must be a non-empty string.`);
        }
        if (typeof wf.op !== 'string' || !WINDOW_OPS.has(wf.op)) {
          errors.push(`${wfPath}.op: must be a supported window operator.`);
        }
        if (!isNonEmptyString(wf.field)) {
          errors.push(`${wfPath}.field: must be a non-empty string.`);
        }
        if (wf.offset !== undefined && (!isFiniteNumber(wf.offset) || wf.offset < 1)) {
          errors.push(`${wfPath}.offset: must be a finite number >= 1.`);
        }
        if (wf.frameSize !== undefined && (!isFiniteNumber(wf.frameSize) || wf.frameSize < 1)) {
          errors.push(`${wfPath}.frameSize: must be a finite number >= 1.`);
        }
      });
    }
  }

  if (input.postWindowFilters !== undefined) {
    if (!Array.isArray(input.postWindowFilters)) {
      errors.push(`${path}.postWindowFilters: must be an array.`);
    } else {
      input.postWindowFilters.forEach((rule, idx) => {
        validateFilterRule(rule, `${path}.postWindowFilters[${idx}]`, errors);
      });
    }
  }

  if (input.sort !== undefined) {
    if (!Array.isArray(input.sort)) {
      errors.push(`${path}.sort: must be an array.`);
    } else {
      input.sort.forEach((sort, idx) => {
        const sortPath = `${path}.sort[${idx}]`;
        if (!isPlainObject(sort)) {
          errors.push(`${sortPath}: must be an object.`);
          return;
        }
        if (!isNonEmptyString(sort.field)) {
          errors.push(`${sortPath}.field: must be a non-empty string.`);
        }
        if (sort.direction !== 'asc' && sort.direction !== 'desc') {
          errors.push(`${sortPath}.direction: must be "asc" or "desc".`);
        }
      });
    }
  }

  if (
    input.limit !== undefined &&
    (!isFiniteNumber(input.limit) || !Number.isInteger(input.limit) || input.limit < 0)
  ) {
    errors.push(`${path}.limit: must be a non-negative integer.`);
  }

  if (
    input.offset !== undefined &&
    (!isFiniteNumber(input.offset) || !Number.isInteger(input.offset) || input.offset < 0)
  ) {
    errors.push(`${path}.offset: must be a non-negative integer.`);
  }
}
