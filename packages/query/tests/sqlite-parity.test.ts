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
import { foldQueryCase } from '../src/text-fold.js';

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
  { id: 7, name: 'Éclair', code: 'Cafe', status: 'open', amount: -5, active: 1, createdAt: '2026-03-14T12:00:00.000Z' },
  { id: 8, name: 'éclair', code: 'café', status: 'Open', amount: 15, active: 0, createdAt: '2026-03-14T15:00:00.000Z' },
  { id: 9, name: '\t', code: 'tabs', status: 'Pending', amount: null, active: 1, createdAt: '2026-03-12T09:00:00.000Z' },
  { id: 10, name: '\r\n', code: 'crlf', status: 'Closed', amount: 0, active: 0, createdAt: '2026-03-12T10:00:00.000Z' },
  { id: 11, name: 'STRAẞE', code: 'de-up', status: 'open', amount: 12, active: 1, createdAt: '2026-03-13T10:00:00.000Z' },
  { id: 12, name: 'straße', code: 'de-low', status: 'open', amount: 18, active: 1, createdAt: '2026-03-13T11:00:00.000Z' },
  { id: 13, name: '\u2003', code: 'emspace', status: 'Pending', amount: 5, active: 0, createdAt: '2026-03-13T12:00:00.000Z' },
  { id: 14, name: 'ΟΣ', code: 'gr-up', status: 'Pending', amount: 22, active: 0, createdAt: '2026-03-13T13:00:00.000Z' },
  { id: 15, name: 'οσ', code: 'gr-low', status: 'Pending', amount: 24, active: 0, createdAt: '2026-03-13T14:00:00.000Z' },
  { id: 16, name: 'ος', code: 'gr-fin', status: 'Pending', amount: 26, active: 0, createdAt: '2026-03-13T15:00:00.000Z' },
  { id: 17, name: '\u212aelvin', code: 'unit-k', status: 'Pending', amount: 28, active: 0, createdAt: '2026-03-13T16:00:00.000Z' },
  { id: 18, name: 'kelvin', code: 'unit-ascii', status: 'Pending', amount: 30, active: 0, createdAt: '2026-03-13T17:00:00.000Z' },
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
      ).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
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
      ).toEqual([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
      expect(
        assertMatchesSqlite(db, { id: '8', kind: 'rule', field: 'status', operator: 'in', value: ['OPEN', null] })
      ).toEqual([1, 2, 5, 6, 7, 8, 11, 12]);
      expect(
        assertMatchesSqlite(db, { id: '9', kind: 'rule', field: 'status', operator: 'notIn', value: ['open'] })
      ).toEqual([3, 4, 5, 9, 10, 13, 14, 15, 16, 17, 18]);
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
      ).toEqual([1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
    } finally {
      db.close();
    }
  });

  it('matches Unicode case-insensitive strings, numeric NULL exclusion, and tab/newline emptiness in SQLite', () => {
    const db = createSqliteDb();
    try {
      // Unicode case-insensitive eq, neq, contains, startsWith, endsWith, in, notIn
      expect(
        assertMatchesSqlite(db, { id: 'u1', kind: 'rule', field: 'name', operator: 'eq', value: 'éclair' })
      ).toEqual([7, 8]);
      expect(
        assertMatchesSqlite(db, { id: 'u2', kind: 'rule', field: 'name', operator: 'eq', value: 'Éclair' })
      ).toEqual([7, 8]);
      expect(
        assertMatchesSqlite(db, { id: 'u3', kind: 'rule', field: 'name', operator: 'contains', value: 'Écl' })
      ).toEqual([7, 8]);
      expect(
        assertMatchesSqlite(db, { id: 'u4', kind: 'rule', field: 'code', operator: 'in', value: ['CAFÉ', 'cafe'] })
      ).toEqual([7, 8]);
      expect(
        assertMatchesSqlite(db, { id: 'u5', kind: 'rule', field: 'name', operator: 'neq', value: 'Éclair' })
      ).toEqual([1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
      // Asymmetric Unicode case folding: STRAẞE / straße, plus negative non-match ('strasse')
      expect(
        assertMatchesSqlite(db, { id: 'u5b', kind: 'rule', field: 'name', operator: 'eq', value: 'straße' })
      ).toEqual([11, 12]);
      expect(
        assertMatchesSqlite(db, { id: 'u5c', kind: 'rule', field: 'name', operator: 'eq', value: 'STRAẞE' })
      ).toEqual([11, 12]);
      expect(
        assertMatchesSqlite(db, { id: 'u5d', kind: 'rule', field: 'name', operator: 'contains', value: 'aß' })
      ).toEqual([11, 12]);
      expect(
        assertMatchesSqlite(db, { id: 'u5e', kind: 'rule', field: 'name', operator: 'startsWith', value: 'straẞ' })
      ).toEqual([11, 12]);
      expect(
        assertMatchesSqlite(db, { id: 'u5neg', kind: 'rule', field: 'name', operator: 'eq', value: 'strasse' })
      ).toEqual([]);
      expect(
        assertMatchesSqlite(
          db,
          { id: 'u5f', kind: 'rule', field: 'name', operator: 'eq', value: 'straße' },
          SCHEMA_SENSITIVE
        )
      ).toEqual([12]);
      // Greek final sigma (ΟΣ / οσ / ος) and Kelvin sign (Kelvin / kelvin)
      expect(
        assertMatchesSqlite(db, { id: 'g-eq1', kind: 'rule', field: 'name', operator: 'eq', value: 'οσ' })
      ).toEqual([14, 15, 16]);
      expect(
        assertMatchesSqlite(db, { id: 'g-eq2', kind: 'rule', field: 'name', operator: 'eq', value: 'ΟΣ' })
      ).toEqual([14, 15, 16]);
      expect(
        assertMatchesSqlite(db, { id: 'g-eq3', kind: 'rule', field: 'name', operator: 'contains', value: 'σ' })
      ).toEqual([14, 15, 16]);
      expect(
        assertMatchesSqlite(
          db,
          { id: 'g-sens', kind: 'rule', field: 'name', operator: 'eq', value: 'οσ' },
          SCHEMA_SENSITIVE
        )
      ).toEqual([15]);
      expect(
        assertMatchesSqlite(db, { id: 'k-eq1', kind: 'rule', field: 'name', operator: 'eq', value: 'kelvin' })
      ).toEqual([17, 18]);
      expect(
        assertMatchesSqlite(db, { id: 'k-eq2', kind: 'rule', field: 'name', operator: 'eq', value: '\u212aelvin' })
      ).toEqual([17, 18]);
      expect(
        assertMatchesSqlite(db, { id: 'k-con', kind: 'rule', field: 'name', operator: 'startsWith', value: 'kelv' })
      ).toEqual([17, 18]);
      expect(
        assertMatchesSqlite(
          db,
          { id: 'k-sens', kind: 'rule', field: 'name', operator: 'eq', value: 'kelvin' },
          SCHEMA_SENSITIVE
        )
      ).toEqual([18]);
      // Case-sensitive Unicode remains exact
      expect(
        assertMatchesSqlite(
          db,
          { id: 'u6', kind: 'rule', field: 'name', operator: 'eq', value: 'éclair' },
          SCHEMA_SENSITIVE
        )
      ).toEqual([8]);
      expect(
        assertMatchesSqlite(
          db,
          { id: 'u7', kind: 'rule', field: 'name', operator: 'contains', value: 'Écl' },
          SCHEMA_SENSITIVE
        )
      ).toEqual([7]);

      // Numeric comparisons exclude NULL (id 5 and 9 have amount: null)
      expect(
        assertMatchesSqlite(db, { id: 'n1', kind: 'rule', field: 'amount', operator: 'lte', value: 0 })
      ).toEqual([4, 7, 10]);
      expect(
        assertMatchesSqlite(db, { id: 'n2', kind: 'rule', field: 'amount', operator: 'lt', value: 10 })
      ).toEqual([4, 7, 10, 13]);
      expect(
        assertMatchesSqlite(db, { id: 'n3', kind: 'rule', field: 'amount', operator: 'gte', value: 0 })
      ).toEqual([1, 2, 3, 4, 6, 8, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
      expect(
        assertMatchesSqlite(db, { id: 'n4', kind: 'rule', field: 'amount', operator: 'between', value: [-10, 10] })
      ).toEqual([4, 7, 10, 13]);

      // Whitespace-only strings (\t, \r\n, spaces, em-space \u2003, empty string, null)
      expect(
        assertMatchesSqlite(db, { id: 'e1', kind: 'rule', field: 'name', operator: 'isEmpty' })
      ).toEqual([4, 5, 6, 9, 10, 13]);
      expect(
        assertMatchesSqlite(db, { id: 'e2', kind: 'rule', field: 'name', operator: 'isNotEmpty' })
      ).toEqual([1, 2, 3, 7, 8, 11, 12, 14, 15, 16, 17, 18]);
    } finally {
      db.close();
    }
  });

  it('matches all Unicode cased codepoints identically between JS evaluator and SQLite compiler', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE chars (id INTEGER PRIMARY KEY, ch TEXT)');
    const singleSchema: QueryFieldSchema[] = [{ name: 'ch', label: 'Char', type: 'string' }];
    const insert = db.prepare('INSERT INTO chars (id, ch) VALUES (?, ?)');
    const stmtCache = new Map<string, ReturnType<DatabaseSync['prepare']>>();

    try {
      const sampleRows: Array<{ id: number; ch: string }> = [];
      const jsIdsByFolded = new Map<string, number[]>();
      const queryValues = new Set<string>();
      let nextId = 1;

      const addRow = (ch: string): void => {
        const id = nextId++;
        sampleRows.push({ id, ch });
        insert.run(id, ch);
        const folded = foldQueryCase(ch);
        let ids = jsIdsByFolded.get(folded);
        if (!ids) {
          ids = [];
          jsIdsByFolded.set(folded, ids);
        }
        ids.push(id);
      };

      for (let cp = 0; cp <= 0x10ffff; cp++) {
        if (cp >= 0xd800 && cp <= 0xdfff) continue;
        const ch = String.fromCodePoint(cp);
        const lower = ch.toLowerCase();
        const upper = ch.toUpperCase();
        if (ch !== lower || ch !== upper || foldQueryCase(ch) !== ch) {
          addRow(ch);
          queryValues.add(ch);
          queryValues.add(lower);
          queryValues.add(upper);
        }
      }
      addRow('i\u0307');
      queryValues.add('i\u0307');

      const buildEqAst = (val: string): QueryAst => ({
        schemaVersion: QUERY_SCHEMA_VERSION,
        root: {
          id: 'root',
          kind: 'group',
          combinator: 'and',
          children: [{ id: 'r1', kind: 'rule', field: 'ch', operator: 'eq', value: val }],
        },
      });

      // Verify JS evaluator against the full dataset on key asymmetric and colliding characters
      for (const spotlight of [
        'µ', 'Μ', 'μ', 'ϴ', 'Θ', 'θ', 'Ω', 'Ω', 'ω', 'Å', 'Å', 'å',
        'ϐ', 'Β', 'ᲀ', 'В', 'ẛ', 'Ṡ', 'İ', 'i\u0307', 'K', 'k', 'ẞ', 'ß', 'ς', 'Σ', 'σ',
      ]) {
        const directJsIds = evaluateQueryAst(buildEqAst(spotlight), sampleRows, singleSchema).map(
          (r) => r.id
        );
        expect(directJsIds).toEqual(jsIdsByFolded.get(foldQueryCase(spotlight)) ?? []);
      }

      // Exhaustively verify all 3,110+ case-related equality filters against SQLite
      expect(queryValues.size).toBeGreaterThanOrEqual(3100);
      for (const queryVal of queryValues) {
        const expectedIds = jsIdsByFolded.get(foldQueryCase(queryVal)) ?? [];
        const compiled = compileToSql(buildEqAst(queryVal), singleSchema, { dialect: 'sqlite' });
        let stmt = stmtCache.get(compiled.sql);
        if (!stmt) {
          stmt = db.prepare(`SELECT id FROM chars WHERE ${compiled.sql} ORDER BY id ASC`);
          stmtCache.set(compiled.sql, stmt);
        }
        const sqlIds = (stmt.all(...(compiled.params as string[])) as Array<{ id: number }>).map(
          (r) => r.id
        );
        expect(sqlIds, `Mismatch for query ${JSON.stringify(queryVal)}`).toEqual(expectedIds);
      }

      // Also verify neq, contains, and in parity on key asymmetric & colliding characters
      const runSqlCheck = (operator: 'neq' | 'contains' | 'in', value: string | string[]): void => {
        const ast: QueryAst = {
          schemaVersion: QUERY_SCHEMA_VERSION,
          root: {
            id: 'root',
            kind: 'group',
            combinator: 'and',
            children: [{ id: 'r1', kind: 'rule', field: 'ch', operator, value }],
          },
        };
        const jsIds = evaluateQueryAst(ast, sampleRows, singleSchema).map((r) => r.id);
        const compiled = compileToSql(ast, singleSchema, { dialect: 'sqlite' });
        const sqlIds = (
          db
            .prepare(`SELECT id FROM chars WHERE ${compiled.sql} ORDER BY id ASC`)
            .all(...(compiled.params as string[])) as Array<{ id: number }>
        ).map((r) => r.id);
        expect(sqlIds, `Mismatch for ${operator}(${JSON.stringify(value)})`).toEqual(jsIds);
      };

      for (const ch of ['µ', 'Μ', 'μ', 'ϴ', 'Θ', 'θ', 'Ω', 'Ω', 'ω', 'Å', 'Å', 'İ', 'i\u0307', 'K', 'ẞ', 'ς']) {
        runSqlCheck('neq', ch);
        runSqlCheck('contains', ch);
      }
      runSqlCheck('in', ['µ', 'ϴ', 'Ω', 'Å', 'İ', 'K', 'ẞ', 'ς']);
    } finally {
      db.close();
    }
  });

  it('matches null, emptiness, booleans, dates, ranges, and negated groups/rules in SQLite', () => {
    const db = createSqliteDb();
    try {
      expect(
        assertMatchesSqlite(db, { id: '1', kind: 'rule', field: 'name', operator: 'isEmpty' })
      ).toEqual([4, 5, 6, 9, 10, 13]);
      expect(
        assertMatchesSqlite(db, { id: '2', kind: 'rule', field: 'name', operator: 'isNotEmpty' })
      ).toEqual([1, 2, 3, 7, 8, 11, 12, 14, 15, 16, 17, 18]);
      expect(
        assertMatchesSqlite(db, { id: '3', kind: 'rule', field: 'amount', operator: 'isEmpty' })
      ).toEqual([5, 9]);
      expect(
        assertMatchesSqlite(db, { id: '4', kind: 'rule', field: 'active', operator: 'eq', value: true })
      ).toEqual([1, 3, 6, 7, 9, 11, 12]);
      expect(
        assertMatchesSqlite(db, { id: '5', kind: 'rule', field: 'amount', operator: 'between', value: [75, 250] })
      ).toEqual([1, 2, 6]);
      expect(
        assertMatchesSqlite(db, { id: '6', kind: 'rule', field: 'createdAt', operator: 'relativeDate', value: 'last_7_days' })
      ).toEqual([1, 2, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
      expect(
        assertMatchesSqlite(db, { id: '7', kind: 'rule', field: 'amount', operator: 'gt', value: 100, not: true })
      ).toEqual([1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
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
      ).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18]);
    } finally {
      db.close();
    }
  });
});
