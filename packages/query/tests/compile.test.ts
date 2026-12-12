import { describe, expect, it } from 'vitest';
import {
  QUERY_SCHEMA_VERSION,
  compileToRestFilter,
  compileToSql,
  compileToUrlParams,
  formatQuerySummary,
  parseUrlParamsToQuery,
  type QueryAst,
  type QueryFieldSchema,
} from '../src/index.js';

const schema: QueryFieldSchema[] = [
  { name: 'status', label: 'Status', type: 'enum', column: 'orders.status' },
  { name: 'amount', label: 'Amount', type: 'number', column: 'orders.amount' },
  { name: 'note', label: 'Note', type: 'string', column: 'orders.note' },
];

describe('@pallattu/query safe compilers', () => {
  it('compiles parameterized SQL without interpolating hostile values', () => {
    const hostileValue = "open'; DROP TABLE orders; --";
    const ast: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'and',
        children: [
          { id: 'r1', kind: 'rule', field: 'status', operator: 'eq', value: hostileValue },
          { id: 'r2', kind: 'rule', field: 'amount', operator: 'between', value: [100, 500] },
          { id: 'r3', kind: 'rule', field: 'note', operator: 'contains', value: '100%_off' },
        ],
      },
    };

    const pg = compileToSql(ast, schema, { dialect: 'postgres' });
    expect(pg.sql).toBe(
      '(LOWER("orders"."status") = LOWER($1) AND "orders"."amount" BETWEEN $2 AND $3 AND LOWER("orders"."note") LIKE LOWER($4) ESCAPE \'\\\')'
    );
    expect(pg.sql).not.toContain('DROP TABLE');
    expect(pg.params).toEqual([hostileValue, 100, 500, '%100\\%\\_off%']);

    const mysql = compileToSql(ast, schema, { dialect: 'mysql' });
    expect(mysql.sql).toContain('LOWER(`orders`.`status`) = LOWER(?)');
    expect(mysql.sql).toContain("ESCAPE '\\\\'");
    expect(mysql.params).toHaveLength(4);
  });

  it('rejects unknown fields or unsafe SQL column identifiers in schema', () => {
    const ast: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'and',
        children: [{ id: 'r1', kind: 'rule', field: 'unknown_field', operator: 'eq', value: 'x' }],
      },
    };
    expect(() => compileToSql(ast, schema)).toThrow(/allowlist/);

    const unsafeSchema: QueryFieldSchema[] = [
      { name: 'bad', label: 'Bad', type: 'string', column: 'col; DROP TABLE x' },
    ];
    expect(() =>
      compileToSql(
        {
          schemaVersion: 1,
          root: {
            id: 'r',
            kind: 'group',
            combinator: 'and',
            children: [{ id: '1', kind: 'rule', field: 'bad', operator: 'eq', value: 'a' }],
          },
        },
        unsafeSchema
      )
    ).toThrow(/Unsafe SQL column identifier/);
  });

  it('round-trips URL params, compiles REST filter, and formats human summary', () => {
    const ast: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'and',
        children: [
          { id: 'r1', kind: 'rule', field: 'status', operator: 'eq', value: 'open' },
          { id: 'r2', kind: 'rule', field: 'amount', operator: 'gte', value: 1000 },
        ],
      },
    };

    const qs = compileToUrlParams(ast);
    const parsed = parseUrlParamsToQuery(qs);
    expect(parsed.root.children).toHaveLength(2);

    const rest = compileToRestFilter(ast);
    expect(rest?.combinator).toBe('and');
    expect(rest?.children).toHaveLength(2);

    expect(formatQuerySummary(ast, schema)).toBe('(Status is "open" AND Amount >= 1000)');
  });

  it('compiles dialect-specific whitespace isEmpty checks', () => {
    const emptyAst: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'and',
        children: [{ id: 'r1', kind: 'rule', field: 'note', operator: 'isEmpty' }],
      },
    };
    expect(compileToSql(emptyAst, schema, { dialect: 'postgres' }).sql).toContain('BTRIM("orders"."note"');
    expect(compileToSql(emptyAst, schema, { dialect: 'mysql' }).sql).toContain('CHAR(9)');
    const sqliteSql = compileToSql(emptyAst, schema, { dialect: 'sqlite' }).sql;
    expect(sqliteSql).toContain('CHAR(9,10');
    expect(sqliteSql).toContain('8195');
  });
});
