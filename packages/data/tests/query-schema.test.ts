import { describe, expect, it } from 'vitest';
import {
  QUERY_SPEC_JSON_SCHEMA,
  inferSchema,
  validateQuerySpecAgainstSchemas,
} from '../src/index.js';

describe('QUERY_SPEC_JSON_SCHEMA and validateQuerySpecAgainstSchemas', () => {
  const schemas = {
    orders: inferSchema([
      { id: 'O-1', region: 'North', revenue: 120, orderDate: '2026-01-05' },
    ]),
  };

  it('exposes a valid JSON Schema 2020-12 contract with datasetId and operators', () => {
    expect(QUERY_SPEC_JSON_SCHEMA.$schema).toContain('2020-12');
    expect(QUERY_SPEC_JSON_SCHEMA.required).toEqual(['datasetId']);
    expect(QUERY_SPEC_JSON_SCHEMA.properties.filters.items.properties.operator.enum).toContain('between');
    expect(QUERY_SPEC_JSON_SCHEMA.properties.aggregations.items.properties.op.enum).toContain('countDistinct');
  });

  it('accepts valid grouped/sorted queries including computed and aggregation aliases', () => {
    const res = validateQuerySpecAgainstSchemas(
      {
        datasetId: 'orders',
        filters: [{ id: 'f1', field: 'region', operator: 'eq', value: 'North' }],
        groupBy: ['region'],
        aggregations: [{ field: 'revenue', op: 'sum', as: 'totalRev' }],
        sort: [{ field: 'totalRev', direction: 'desc' }],
        limit: 25,
      },
      schemas
    );
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('rejects unknown datasets, nonexistent fields, invalid operators, and negative limits', () => {
    const unknownDs = validateQuerySpecAgainstSchemas(
      { datasetId: 'missing_ds' },
      schemas
    );
    expect(unknownDs.valid).toBe(false);
    expect(unknownDs.errors.join(' ')).toContain('Unknown datasetId');

    const badFields = validateQuerySpecAgainstSchemas(
      {
        datasetId: 'orders',
        filters: [{ id: 'f1', field: 'nonexistent', operator: 'badOp' }],
        groupBy: ['missingGroup'],
        aggregations: [{ field: 'missingAgg', op: 'median' }],
        sort: [{ field: 'missingSort', direction: 'sideways' }],
        limit: -1,
      },
      schemas
    );
    expect(badFields.valid).toBe(false);
    expect(badFields.errors.length).toBeGreaterThanOrEqual(7);
  });
});
