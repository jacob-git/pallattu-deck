import { describe, expect, it } from 'vitest';
import {
  QUERY_SCHEMA_VERSION,
  evaluateQueryAst,
  type QueryAst,
  type QueryFieldSchema,
} from '../src/index.js';

const schema: QueryFieldSchema[] = [
  { name: 'region', label: 'Region', type: 'string' },
  { name: 'status', label: 'Status', type: 'enum' },
  { name: 'amount', label: 'Amount', type: 'number' },
  { name: 'createdAt', label: 'Created At', type: 'date' },
  { name: 'vip', label: 'VIP', type: 'boolean' },
];

const rows = [
  { id: 1, region: 'North America', status: 'open', amount: 1500, createdAt: '2026-03-14T10:00:00Z', vip: true },
  { id: 2, region: 'Europe West', status: 'closed', amount: 400, createdAt: '2026-03-10T08:00:00Z', vip: false },
  { id: 3, region: 'Asia Pacific', status: 'pending', amount: 2200, createdAt: '2026-02-01T12:00:00Z', vip: true },
  { id: 4, region: '', status: 'open', amount: 800, createdAt: '2026-03-15T01:00:00Z', vip: false },
];

describe('@pallattu/query evaluateQueryAst', () => {
  it('evaluates nested AND/OR groups, negation, ranges, and relative dates accurately', () => {
    const now = Date.UTC(2026, 2, 15, 12, 0, 0);
    const ast: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'and',
        children: [
          { id: 'r1', kind: 'rule', field: 'createdAt', operator: 'relativeDate', value: 'last_7_days' },
          {
            id: 'g-sub',
            kind: 'group',
            combinator: 'or',
            children: [
              { id: 'r2', kind: 'rule', field: 'amount', operator: 'between', value: [1000, 2000] },
              { id: 'r3', kind: 'rule', field: 'region', operator: 'isEmpty' },
            ],
          },
          { id: 'r4', kind: 'rule', field: 'status', operator: 'eq', value: 'closed', not: true },
        ],
      },
    };

    const result = evaluateQueryAst(ast, rows, schema, now);
    expect(result.map((r) => r.id)).toEqual([1, 4]);
  });

  it('supports case-insensitive string operators, in/notIn, and disabled rules', () => {
    const ast: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'and',
        children: [
          { id: 'r1', kind: 'rule', field: 'region', operator: 'contains', value: 'america' },
          { id: 'r2', kind: 'rule', field: 'status', operator: 'in', value: ['open', 'pending'] },
          { id: 'r3', kind: 'rule', field: 'vip', operator: 'eq', value: false, disabled: true },
        ],
      },
    };
    const result = evaluateQueryAst(ast, rows, schema);
    expect(result.map((r) => r.id)).toEqual([1]);
  });
});
