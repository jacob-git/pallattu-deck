import { describe, expect, it } from 'vitest';
import {
  QUERY_SCHEMA_VERSION,
  createRowFilterPredicate,
  toDataFilterRules,
  toTableColumnFilters,
  type QueryAst,
  type QueryFieldSchema,
} from '../src/index.js';

const schema: QueryFieldSchema[] = [
  { name: 'status', label: 'Status', type: 'enum' },
  { name: 'amount', label: 'Amount', type: 'number' },
  { name: 'createdAt', label: 'Created At', type: 'date' },
  { name: 'region', label: 'Region', type: 'string' },
];

describe('@pallattu/query structural adapters', () => {
  it('translates AND rules including relativeDate to @pallattu/data FilterRule shapes without loss', () => {
    const now = Date.UTC(2026, 2, 15, 10, 0, 0);
    const ast: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'and',
        children: [
          { id: 'r1', kind: 'rule', field: 'status', operator: 'eq', value: 'open' },
          { id: 'r2', kind: 'rule', field: 'amount', operator: 'gte', value: 500 },
          { id: 'r3', kind: 'rule', field: 'createdAt', operator: 'relativeDate', value: 'today' },
        ],
      },
    };
    const res = toDataFilterRules(ast, { nowMs: now });
    expect(res.lossy).toBe(false);
    expect(res.rules).toHaveLength(3);
    expect(res.rules[2]?.operator).toBe('between');
  });

  it('translates rules into @pallattu/table TableColumnFilter shapes and merges same-field filters', () => {
    const ast: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'and',
        children: [
          { id: 'r1', kind: 'rule', field: 'amount', operator: 'gte', value: 100 },
          { id: 'r2', kind: 'rule', field: 'amount', operator: 'lte', value: 900 },
          { id: 'r3', kind: 'rule', field: 'region', operator: 'startsWith', value: 'North' },
          { id: 'r4', kind: 'rule', field: 'status', operator: 'in', value: ['open', 'pending'] },
        ],
      },
    };
    const res = toTableColumnFilters(ast, schema);
    expect(res.lossy).toBe(false);
    expect(res.columnFilters.amount).toEqual({
      type: 'and',
      conditions: [
        { type: 'number', operator: 'gte', value: 100 },
        { type: 'number', operator: 'lte', value: 900 },
      ],
    });
    expect(res.columnFilters.region).toEqual({ type: 'text', operator: 'startsWith', value: 'North' });
    expect(res.columnFilters.status).toEqual({ type: 'set', values: ['open', 'pending'] });
  });

  it('flags OR groups as lossy in flat adapters while preserving lossless row predicates', () => {
    const ast: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'or',
        children: [
          { id: 'r1', kind: 'rule', field: 'status', operator: 'eq', value: 'open' },
          { id: 'r2', kind: 'rule', field: 'amount', operator: 'gte', value: 1000 },
        ],
      },
    };
    expect(toDataFilterRules(ast).lossy).toBe(true);
    expect(toTableColumnFilters(ast, schema).lossy).toBe(true);

    const pred = createRowFilterPredicate(ast, schema);
    expect(pred({ status: 'open', amount: 10 })).toBe(true);
    expect(pred({ status: 'closed', amount: 1500 })).toBe(true);
    expect(pred({ status: 'closed', amount: 10 })).toBe(false);
  });
});
