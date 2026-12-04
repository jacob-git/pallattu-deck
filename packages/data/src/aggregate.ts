import type { AggregationOp, AggregationSpec, DatasetRow } from './types.js';

export function getAggregationAlias(spec: AggregationSpec): string {
  if (spec.as && spec.as.trim() !== '') return spec.as;
  if (spec.field === '*' && spec.op === 'count') return 'count';
  return `${spec.op}_${spec.field}`;
}

export function computeAggregation(
  rows: DatasetRow[],
  field: string,
  op: AggregationOp
): number | null {
  if (op === 'count') {
    if (field === '*') return rows.length;
    let count = 0;
    for (const row of rows) {
      const value = row[field];
      if (value !== null && value !== undefined && value !== '') {
        count++;
      }
    }
    return count;
  }

  if (op === 'countDistinct') {
    const distinct = new Set<unknown>();
    for (const row of rows) {
      const value = row[field];
      if (value !== null && value !== undefined && value !== '') {
        distinct.add(value instanceof Date ? value.getTime() : value);
      }
    }
    return distinct.size;
  }

  let sum = 0;
  let numericCount = 0;
  let min = Infinity;
  let max = -Infinity;

  for (const row of rows) {
    const value = row[field];
    if (typeof value === 'number' && !Number.isNaN(value)) {
      sum += value;
      numericCount++;
      if (value < min) min = value;
      if (value > max) max = value;
    }
  }

  if (op === 'sum') return sum;
  if (numericCount === 0) return null;
  if (op === 'avg') return sum / numericCount;
  if (op === 'min') return min;
  if (op === 'max') return max;

  return null;
}

function buildGroupKey(row: DatasetRow, groupBy: string[]): string {
  return JSON.stringify(
    groupBy.map((field) => {
      const value = row[field];
      if (value instanceof Date) return value.toISOString();
      return value ?? null;
    })
  );
}

function filterRowsForAggregation(rows: DatasetRow[], agg: AggregationSpec): DatasetRow[] {
  if (!agg.whereField) return rows;
  const field = agg.whereField;
  return rows.filter((row) => {
    const val = row[field];
    return val !== null && val !== undefined && val !== '';
  });
}

export function groupAndAggregate(
  rows: DatasetRow[],
  groupBy: string[] = [],
  aggregations: AggregationSpec[] = []
): DatasetRow[] {
  if (groupBy.length === 0 && aggregations.length === 0) {
    return rows;
  }

  if (groupBy.length === 0) {
    const summary: DatasetRow = {};
    for (const agg of aggregations) {
      summary[getAggregationAlias(agg)] = computeAggregation(
        filterRowsForAggregation(rows, agg),
        agg.field,
        agg.op
      );
    }
    return [summary];
  }

  const groups = new Map<string, { seed: DatasetRow; rows: DatasetRow[] }>();

  for (const row of rows) {
    const key = buildGroupKey(row, groupBy);
    let bucket = groups.get(key);
    if (!bucket) {
      const seed: DatasetRow = {};
      for (const field of groupBy) {
        seed[field] = row[field] ?? null;
      }
      bucket = { seed, rows: [] };
      groups.set(key, bucket);
    }
    bucket.rows.push(row);
  }

  const output: DatasetRow[] = [];
  for (const bucket of groups.values()) {
    const record: DatasetRow = { ...bucket.seed };
    for (const agg of aggregations) {
      record[getAggregationAlias(agg)] = computeAggregation(
        filterRowsForAggregation(bucket.rows, agg),
        agg.field,
        agg.op
      );
    }
    output.push(record);
  }

  return output;
}
