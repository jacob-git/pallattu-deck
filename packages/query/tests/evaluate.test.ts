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

  it('matches null/undefined consistently for eq, neq, in, notIn, and string operators', () => {
    const nullRows = [
      { id: 1, region: null, amount: null },
      { id: 2, region: '', amount: 0 },
      { id: 3, region: 'North', amount: 50 },
    ];
    const nullSchema: QueryFieldSchema[] = [
      { name: 'region', label: 'Region', type: 'string' },
      { name: 'amount', label: 'Amount', type: 'number' },
    ];
    const run = (rule: QueryAst['root']['children'][number]) =>
      evaluateQueryAst(
        {
          schemaVersion: QUERY_SCHEMA_VERSION,
          root: { id: 'root', kind: 'group', combinator: 'and', children: [rule] },
        },
        nullRows,
        nullSchema
      ).map((r) => r.id);

    expect(run({ id: '1', kind: 'rule', field: 'region', operator: 'eq', value: null })).toEqual([1]);
    expect(run({ id: '2', kind: 'rule', field: 'region', operator: 'neq', value: 'north' })).toEqual([1, 2]);
    expect(run({ id: '3', kind: 'rule', field: 'region', operator: 'notIn', value: ['north'] })).toEqual([1, 2]);
    expect(run({ id: '4', kind: 'rule', field: 'region', operator: 'contains', value: '' })).toEqual([2, 3]);
    expect(run({ id: '5', kind: 'rule', field: 'region', operator: 'notContains', value: 'x' })).toEqual([1, 2, 3]);
    expect(run({ id: '6', kind: 'rule', field: 'amount', operator: 'gt', value: 10, not: true })).toEqual([1, 2]);
    expect(run({ id: '7', kind: 'rule', field: 'amount', operator: 'lte', value: 0 })).toEqual([2]);
    expect(run({ id: '8', kind: 'rule', field: 'amount', operator: 'lt', value: 10 })).toEqual([2]);
    expect(run({ id: '9', kind: 'rule', field: 'amount', operator: 'between', value: [-5, 0] })).toEqual([2]);
  });
});
