# @pallattu/query

Zero-dependency TypeScript visual query, filter, and rule builder UI (`PallattuQuery`) and pure AST engine with typed schemas, recursive AND/OR/NOT evaluation, parameterized SQL/REST/URL compilers, async option loaders, compact chip view, undo/redo, i18n/RTL, and JSON serialization.

## Install

```bash
npm install @pallattu/query
```

Runs cleanly in browsers, Node, Bun, and edge runtimes with `"dependencies": {}` and zero sibling `@pallattu/*` imports.

## Interactive Builder Quick Start (`PallattuQuery`)

```ts
import { PallattuQuery, type QueryFieldSchema } from '@pallattu/query';

const schema: QueryFieldSchema[] = [
  {
    name: 'status',
    label: 'Status',
    type: 'enum',
    column: 'orders.status',
    options: [
      { value: 'open', label: 'Open' },
      { value: 'closed', label: 'Closed' },
    ],
  },
  { name: 'amount', label: 'Amount', type: 'number', column: 'orders.amount' },
  { name: 'createdAt', label: 'Created At', type: 'date', column: 'orders.created_at' },
];

const query = new PallattuQuery(document.getElementById('query-host')!, {
  schema,
  theme: 'light',
  loadFieldOptions: async (field) => {
    if (field === 'status') {
      return [
        { value: 'open', label: 'Open' },
        { value: 'pending', label: 'Pending' },
        { value: 'closed', label: 'Closed' },
      ];
    }
    return [];
  },
  onChange: (ev) => {
    console.log('Summary:', ev.summary);
    console.log('SQL:', query.toSql({ dialect: 'postgres' }));
  },
});
```

## Headless Engine Quick Start

```ts
import {
  QUERY_SCHEMA_VERSION,
  compileToRestFilter,
  compileToSql,
  compileToUrlParams,
  evaluateQueryAst,
  formatQuerySummary,
  parseQueryAst,
  serializeQueryAst,
  validateQueryAst,
  type QueryAst,
} from '@pallattu/query';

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
const urlQuery = compileToUrlParams(ast);
const restFilter = compileToRestFilter(ast);
const summary = formatQuerySummary(ast, schema);
const restored = parseQueryAst(serializeQueryAst(ast));
```

## Zero-Import Table & Data Adapters + Web Component

```ts
import {
  createRowFilterPredicate,
  registerPallattuQueryElement,
  toDataFilterRules,
  toTableColumnFilters,
} from '@pallattu/query';

const dataRules = toDataFilterRules(ast);
const tableFilters = toTableColumnFilters(ast, schema);
const predicate = createRowFilterPredicate(ast, schema);

registerPallattuQueryElement();
```

Optional thin adapters are also available from `@pallattu/react/query`, `@pallattu/vue/query`, `@pallattu/angular/query`, and `@pallattu/svelte/query`.

## Key Exports

- **Interactive Builder (`query.ts`, `tree-ops.ts`, `history.ts`)**: `PallattuQuery`, `QueryHistoryStack`, `ensureQueryStyles`, `defaultQueryMessages`, `addNodeToGroup`, `removeNodeFromAst`, `reorderNodeInAst`, `moveNodeRelativeToTarget`.
- **Validation & Date Presets (`validate.ts`)**: `getOperatorsForFieldType`, `resolveRelativeDateRange`, `validateQueryAst`.
- **Evaluator (`evaluate.ts`)**: `evaluateQueryAst`, `matchesQueryNode`.
- **Safe Compilers (`compile.ts`)**: `compileToSql`, `compileToUrlParams`, `parseUrlParamsToQuery`, `compileToRestFilter`, `formatQuerySummary`.
- **Serialization (`serialize.ts`)**: `QUERY_SCHEMA_VERSION`, `QueryConfigError`, `cloneQueryAst`, `serializeQueryAst`, `parseQueryAst`.

## Shared Evaluation & SQL Semantics

`evaluateQueryAst` and `compileToSql` share the same query semantics:

- **Case sensitivity:** `string` and `enum` fields default to case-insensitive comparisons (`caseSensitive: false`) using Unicode `toLowerCase()` folding for `eq`, `neq`, `in`, `notIn`, `contains`, `notContains`, `startsWith`, and `endsWith`. For SQLite without ICU, non-ASCII and asymmetric Unicode pairs (such as `Éclair`/`éclair` and `STRAẞE`/`straße`) are folded automatically via `REPLACE(LOWER(...))` when present in the queried value. ASCII `'k'` does not fold to Kelvin sign `'K'`, and locale-specific rules (such as Turkish dotted `'İ'`) follow standard JS `toLowerCase()`. Set `caseSensitive: true` on the field schema for exact-case matching (SQLite `GLOB`, Postgres `LIKE`, MySQL `BINARY LIKE`).
- **Wildcard escaping:** `contains`, `notContains`, `startsWith`, and `endsWith` treat `%`, `_`, and `\` (plus `*`, `?`, `[` in SQLite `GLOB`) as literal characters rather than SQL wildcards.
- **Nulls, numeric comparisons & emptiness:** Numeric relational operators (`gt`, `gte`, `lt`, `lte`, `between`) exclude `null`, `undefined`, and blank strings rather than coercing to `0`. `isEmpty` matches `null`, `undefined`, and all 25 ECMAScript `trim()` whitespace characters (including space, `\t`, `\n`, `\r`, `\v`, `\f`, `\u00a0`, `\u2003` em-space, `\u3000`, and `\ufeff`) in JS, SQLite, and Postgres (and ASCII control whitespace ` `, `\t`, `\n`, `\r`, `\v`, `\f` in MySQL); `neq`, `notIn`, `notContains`, and `not: true` treat SQL `NULL` / `UNKNOWN` consistently with JS exclusion.

## Host Integration Boundary

`@pallattu/query` compiles parameterized SQL fragments (strictly allowlisting columns defined in `schema`) and structured filters without executing database calls. Async value pickers call host-supplied `loadFieldOptions` callbacks; the host application owns authentication and authorization.
