import { describe, expect, it } from 'vitest';
import {
  QUERY_SCHEMA_VERSION,
  getOperatorsForFieldType,
  resolveRelativeDateRange,
  validateQueryAst,
  type QueryAst,
  type QueryFieldSchema,
} from '../src/index.js';

const schema: QueryFieldSchema[] = [
  { name: 'status', label: 'Status', type: 'enum' },
  { name: 'amount', label: 'Amount', type: 'number' },
  { name: 'createdAt', label: 'Created At', type: 'date' },
  { name: 'customer', label: 'Customer', type: 'string' },
];

describe('@pallattu/query validateQueryAst & relative dates', () => {
  it('returns typed operator allowlists per field type', () => {
    expect(getOperatorsForFieldType('string')).toContain('contains');
    expect(getOperatorsForFieldType('number')).toContain('between');
    expect(getOperatorsForFieldType('boolean')).toEqual(['eq', 'neq', 'isEmpty', 'isNotEmpty']);
    expect(getOperatorsForFieldType('date')).toContain('relativeDate');
    expect(getOperatorsForFieldType('enum')).toContain('in');
  });

  it('resolves deterministic UTC relative date windows', () => {
    const now = Date.UTC(2026, 2, 15, 14, 30, 0); // 2026-03-15
    const last7 = resolveRelativeDateRange('last_7_days', now);
    expect(last7.startIso).toBe('2026-03-09T00:00:00.000Z');
    expect(last7.endIso).toBe('2026-03-15T23:59:59.999Z');

    const month = resolveRelativeDateRange('this_month', now);
    expect(month.startIso).toBe('2026-03-01T00:00:00.000Z');
    expect(month.endIso).toBe('2026-03-31T23:59:59.999Z');

    const quarter = resolveRelativeDateRange('this_quarter', now);
    expect(quarter.startIso).toBe('2026-01-01T00:00:00.000Z');
    expect(quarter.endIso).toBe('2026-03-31T23:59:59.999Z');
  });

  it('flags unknown fields, incompatible operators, bad arity, and duplicate IDs', () => {
    const badAst: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'and',
        children: [
          { id: 'r1', kind: 'rule', field: 'unknown_col', operator: 'eq', value: 'x' },
          { id: 'r1', kind: 'rule', field: 'amount', operator: 'contains', value: '12' },
          { id: 'r3', kind: 'rule', field: 'amount', operator: 'between', value: [10] as unknown as [number, number] },
          { id: 'r4', kind: 'rule', field: 'createdAt', operator: 'relativeDate', value: 'bad_preset' },
        ],
      },
    };
    const res = validateQueryAst(badAst, schema);
    expect(res.valid).toBe(false);
    expect(res.issues.map((i) => i.code)).toEqual(
      expect.arrayContaining(['UNKNOWN_FIELD', 'DUPLICATE_ID', 'INCOMPATIBLE_OPERATOR', 'INVALID_BETWEEN_VALUE', 'INVALID_RELATIVE_DATE'])
    );
  });
});
