# @pallattu/query

Zero-dependency TypeScript visual query, filter, and rule builder engine with typed field/operator schemas, recursive AND/OR rule validation, local JavaScript evaluation, parameterized SQL/REST/URL compilers, human-readable summaries, and schema-validated JSON serialization.

## Install

```bash
npm install @pallattu/query
```

Runs cleanly in browsers, Node, Bun, and edge runtimes with `"dependencies": {}` and zero sibling `@pallattu/*` imports.

## Quick Start

```ts
import {
  QUERY_SCHEMA_VERSION,
  compileToRestFilter,
  compileToSql,
  compileToUrlParams,
  evaluateQueryAst,
  formatQuerySummary,
  parseQueryAst,
  parseUrlParamsToQuery,
  serializeQueryAst,
  validateQueryAst,
  type QueryAst,
  type QueryFieldSchema,
} from '@pallattu/query';

const schema: QueryFieldSchema[] = [
  { name: 'status', label: 'Status', type: 'enum', column: 'orders.status', options: [{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }] },
  { name: 'amount', label: 'Amount', type: 'number', column: 'orders.amount' },
  { name: 'createdAt', label: 'Created At', type: 'date', column: 'orders.created_at' },
];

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

const validation = validateQueryAst(ast, schema);
const matched = evaluateQueryAst(ast, [{ status: 'open', amount: 1500 }], schema);
const sql = compileToSql(ast, schema, { dialect: 'postgres' });
// -> { sql: '("orders"."status" = $1 AND "orders"."amount" >= $2)', params: ['open', 1000] }
const urlQuery = compileToUrlParams(ast);
const restFilter = compileToRestFilter(ast, schema);
const summary = formatQuerySummary(ast, schema);
const restored = parseQueryAst(serializeQueryAst(ast));
```

## Key Exports (`Q1`)

- **Validation & Date Presets (`validate.ts`)**: `getOperatorsForFieldType`, `resolveRelativeDateRange`, `validateQueryAst`.
- **Evaluator (`evaluate.ts`)**: `evaluateQueryAst`, `matchesQueryNode`.
- **Safe Compilers (`compile.ts`)**: `compileToSql`, `compileToUrlParams`, `parseUrlParamsToQuery`, `compileToRestFilter`, `formatQuerySummary`.
- **Serialization (`serialize.ts`)**: `QUERY_SCHEMA_VERSION`, `QueryConfigError`, `cloneQueryAst`, `serializeQueryAst`, `parseQueryAst`.

## Host Integration Boundary

`@pallattu/query` compiles parameterized SQL fragments (strictly allowlisting columns defined in `schema`) and structured filters without executing database calls or network requests. The host application owns query execution, authorization, and tenant isolation.
