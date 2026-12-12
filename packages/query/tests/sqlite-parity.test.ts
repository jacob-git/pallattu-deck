import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import {
  QUERY_SCHEMA_VERSION,
  compileToSql,
  evaluateQueryAst,
  type QueryAst,
  type QueryFieldSchema,
  type QueryNode,
} from '../src/index.js';

interface TestRow extends Record<string, unknown> {
  id: number;
  name: string | null;
  code: string | null;
  status: string | null;
  amount: number | null;
  active: number | boolean | null;
  createdAt: string | null;
}

const ROWS: TestRow[] = [
  { id: 1, name: 'North', code: 'A_B', status: 'Open', amount: 100, active: 1, createdAt: '2026-03-14T10:00:00.000Z' },
  { id: 2, name: 'north', code: 'A1B', status: 'open', amount: 250, active: 0, createdAt: '2026-03-15T08:00:00.000Z' },
  { id: 3, name: 'SOUTH', code: '100%_off', status: 'Closed', amount: 500, active: 1, createdAt: '2026-02-01T12:00:00.000Z' },
  { id: 4, name: '', code: 'a\\b', status: 'Pending', amount: 0, active: 0, createdAt: '2026-03-10T00:00:00.000Z' },
  { id: 5, name: '   ', code: 'star*q?br[k]', status: null, amount: null, active: null, createdAt: null },
  { id: 6, name: null, code: 'plain', status: 'open', amount: 75, active: 1, createdAt: '2026-03-15T23:59:59.000Z' },
];

const SCHEMA_INSENSITIVE: QueryFieldSchema[] = [
  { name: 'name', label: 'Name', type: 'string' },
  { name: 'code', label: 'Code', type: 'string' },
  { name: 'status', label: 'Status', type: 'enum' },
  { name: 'amount', label: 'Amount', type: 'number' },
  { name: 'active', label: 'Active', type: 'boolean' },
  { name: 'createdAt', label: 'Created At', type: 'date' },
];

const SCHEMA_SENSITIVE: QueryFieldSchema[] = SCHEMA_INSENSITIVE.map((f) =>
  f.type === 'string' || f.type === 'enum' ? { ...f, caseSensitive: true } : f
);

function createSqliteDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE items (
      id INTEGER PRIMARY KEY,
      name TEXT,
      code TEXT,
      status TEXT,
      amount REAL,
      active INTEGER,
      createdAt TEXT
    );
  `);
  const insert = db.prepare(
    'INSERT INTO items (id, name, code, status, amount, active, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const row of ROWS) {
    insert.run(
      row.id,
      row.name,
      row.code,
      row.status,
      row.amount,
      row.active === null ? null : Number(row.active),
      row.createdAt
    );
  }
  return db;
}

describe('@pallattu/query JS evaluator vs SQLite parity', () => {
  const nowMs = Date.UTC(2026, 2, 15, 12, 0, 0);

  function assertMatchesSqlite(
    db: DatabaseSync,
    node: QueryNode,
    schema: readonly QueryFieldSchema[] = SCHEMA_INSENSITIVE
  ): number[] {
    const ast: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: node.kind === 'group' ? node : { id: 'root', kind: 'group', combinator: 'and', children: [node] },
    };
    const jsIds = evaluateQueryAst(ast, ROWS, schema, nowMs).map((r) => r.id);
    const compiled = compileToSql(ast, schema, { dialect: 'sqlite', nowMs });
    const whereClause = compiled.sql ? `WHERE ${compiled.sql}` : '';
    const sqlRows = db
      .prepare(`SELECT id FROM items ${whereClause} ORDER BY id ASC`)
      .all(...(compiled.params as Array<string | number | null>)) as Array<{ id: number }>;
    const sqlIds = sqlRows.map((r) => r.id);
    expect(sqlIds).toEqual(jsIds);
    return jsIds;
  }

  it('matches case-insensitive eq, neq, in, notIn, and escaped wildcards in SQLite', () => {
    const db = createSqliteDb();
    try {
      expect(
        assertMatchesSqlite(db, { id: '1', kind: 'rule', field: 'name', operator: 'eq', value: 'north' })
      ).toEqual([1, 2]);
      expect(
        assertMatchesSqlite(db, { id: '2', kind: 'rule', field: 'name', operator: 'neq', value: 'north' })
      ).toEqual([3, 4, 5, 6]);
      expect(
        assertMatchesSqlite(db, { id: '3', kind: 'rule', field: 'code', operator: 'contains', value: 'A_B' })
      ).toEqual([1]);
      expect(
        assertMatchesSqlite(db, { id: '4', kind: 'rule', field: 'code', operator: 'contains', value: '100%_' })
      ).toEqual([3]);
      expect(
        assertMatchesSqlite(db, { id: '5', kind: 'rule', field: 'code', operator: 'startsWith', value: 'a\\' })
      ).toEqual([4]);
      expect(
        assertMatchesSqlite(db, { id: '6', kind: 'rule', field: 'code', operator: 'endsWith', value: '_b' })
      ).toEqual([1]);
      expect(
        assertMatchesSqlite(db, { id: '7', kind: 'rule', field: 'code', operator: 'notContains', value: 'a_b' })
      ).toEqual([2, 3, 4, 5, 6]);
      expect(
        assertMatchesSqlite(db, { id: '8', kind: 'rule', field: 'status', operator: 'in', value: ['OPEN', null] })
      ).toEqual([1, 2, 5, 6]);
      expect(
        assertMatchesSqlite(db, { id: '9', kind: 'rule', field: 'status', operator: 'notIn', value: ['open'] })
      ).toEqual([3, 4, 5]);
    } finally {
      db.close();
    }
  });

  it('matches case-sensitive operators including GLOB special characters in SQLite', () => {
    const db = createSqliteDb();
    try {
      expect(
        assertMatchesSqlite(
          db,
          { id: '1', kind: 'rule', field: 'name', operator: 'eq', value: 'north' },
          SCHEMA_SENSITIVE
        )
      ).toEqual([2]);
      expect(
        assertMatchesSqlite(
          db,
          { id: '2', kind: 'rule', field: 'code', operator: 'contains', value: 'A_B' },
          SCHEMA_SENSITIVE
        )
      ).toEqual([1]);
      expect(
        assertMatchesSqlite(
          db,
          { id: '3', kind: 'rule', field: 'code', operator: 'contains', value: 'star*q?br[k]' },
          SCHEMA_SENSITIVE
        )
      ).toEqual([5]);
      expect(
        assertMatchesSqlite(
          db,
          { id: '4', kind: 'rule', field: 'code', operator: 'notContains', value: 'star*q?br[k]' },
          SCHEMA_SENSITIVE
        )
      ).toEqual([1, 2, 3, 4, 6]);
    } finally {
      db.close();
    }
  });

  it('matches null, emptiness, booleans, dates, ranges, and negated groups/rules in SQLite', () => {
    const db = createSqliteDb();
    try {
      expect(
        assertMatchesSqlite(db, { id: '1', kind: 'rule', field: 'name', operator: 'isEmpty' })
      ).toEqual([4, 5, 6]);
      expect(
        assertMatchesSqlite(db, { id: '2', kind: 'rule', field: 'name', operator: 'isNotEmpty' })
      ).toEqual([1, 2, 3]);
      expect(
        assertMatchesSqlite(db, { id: '3', kind: 'rule', field: 'amount', operator: 'isEmpty' })
      ).toEqual([5]);
      expect(
        assertMatchesSqlite(db, { id: '4', kind: 'rule', field: 'active', operator: 'eq', value: true })
      ).toEqual([1, 3, 6]);
      expect(
        assertMatchesSqlite(db, { id: '5', kind: 'rule', field: 'amount', operator: 'between', value: [75, 250] })
      ).toEqual([1, 2, 6]);
      expect(
        assertMatchesSqlite(db, { id: '6', kind: 'rule', field: 'createdAt', operator: 'relativeDate', value: 'last_7_days' })
      ).toEqual([1, 2, 4, 6]);
      expect(
        assertMatchesSqlite(db, { id: '7', kind: 'rule', field: 'amount', operator: 'gt', value: 100, not: true })
      ).toEqual([1, 4, 5, 6]);
      expect(
        assertMatchesSqlite(db, {
          id: 'g1',
          kind: 'group',
          combinator: 'or',
          not: true,
          children: [
            { id: 'r1', kind: 'rule', field: 'amount', operator: 'gte', value: 250 },
            { id: 'r2', kind: 'rule', field: 'name', operator: 'eq', value: 'north' },
          ],
        })
      ).toEqual([4, 5, 6]);
    } finally {
      db.close();
    }
  });
});
