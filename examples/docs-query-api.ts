import type { DocPage } from './docs-types.js';

export const QUERY_API_PAGES: DocPage[] = [
  {
    id: 'query-api',
    title: 'Query API (@pallattu/query)',
    category: 'API Reference',
    summary:
      'Zero-dependency visual query, filter, and rule builder with typed schemas, recursive AST evaluation, parameterized SQL/REST/URL compilers, structural Table/Data adapters, and <pallattu-query>.',
    keywords: [
      'query',
      'filter',
      'rule builder',
      'sql',
      'PallattuQuery',
      'pallattu-query',
      'compileToSql',
      'evaluateQueryAst',
      'toDataFilterRules',
      'toTableColumnFilters',
    ],
    sections: [
      {
        id: 'query-quickstart',
        heading: 'Quick Start (Interactive Builder or Pure AST Compilers)',
        paragraphs: [
          'Install @pallattu/query standalone with zero runtime dependencies and zero sibling @pallattu/* imports. Use PallattuQuery for an accessible rule editor, or validate/evaluate/compile filter ASTs safely on client or server.',
        ],
        codeTabs: [
          {
            label: 'Interactive Builder',
            language: 'ts',
            content: `import { PallattuQuery, type QueryFieldSchema } from '@pallattu/query';

const schema: QueryFieldSchema[] = [
  { name: 'status', label: 'Status', type: 'enum', column: 'orders.status', options: [{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }] },
  { name: 'amount', label: 'Amount', type: 'number', column: 'orders.amount' },
  { name: 'createdAt', label: 'Created At', type: 'date', column: 'orders.created_at' },
];

const query = new PallattuQuery(document.getElementById('query-host')!, {
  schema,
  theme: 'light',
  onChange: (ev) => {
    console.log(ev.summary);
    console.log(query.toSql({ dialect: 'postgres' }));
  },
});`,
          },
          {
            label: 'Pure AST & SQL',
            language: 'ts',
            content: `import {
  QUERY_SCHEMA_VERSION,
  compileToRestFilter,
  compileToSql,
  evaluateQueryAst,
  parseQueryAst,
  serializeQueryAst,
  validateQueryAst,
} from '@pallattu/query';

const validation = validateQueryAst(ast, schema);
const matched = evaluateQueryAst(ast, records, schema);
const sql = compileToSql(ast, schema, { dialect: 'postgres' });
const rest = compileToRestFilter(ast);
const restored = parseQueryAst(serializeQueryAst(ast, schema), schema);`,
          },
        ],
      },
      {
        id: 'query-exports',
        heading: 'Package Guarantees & Key Exports',
        paragraphs: [
          'compileToSql strictly validates column identifiers against your schema allowlist and places every user value into bound parameters.',
        ],
        apiRows: [
          { name: 'PallattuQuery', type: 'Class', description: 'Accessible nested AND/OR/NOT rule builder with compact chips, async option loaders, drag & Alt+Arrow reordering, undo/redo, i18n/RTL, and light/dark --pd-* themes.' },
          { name: 'PallattuQueryElement', type: 'CustomElement', description: 'SSR-safe <pallattu-query> Web Component with JSON config slots, reconnect snapshot restore, and pq-* events.' },
          { name: 'compileToSql() / compileToRestFilter() / compileToUrlParams()', type: 'Functions', description: 'Parameterized Postgres/MySQL/SQLite SQL compiler, structured REST filter AST, and URL query-string round-tripping.' },
          { name: 'evaluateQueryAst() / validateQueryAst()', type: 'Functions', description: 'Local record evaluator and structural schema validator including UTC relative date ranges.' },
          { name: 'toDataFilterRules() / toTableColumnFilters() / createRowFilterPredicate()', type: 'Functions', description: 'Zero-import structural adapters compatible with @pallattu/data FilterRule and @pallattu/table TableColumnFilter.' },
        ],
      },
    ],
  },
  {
    id: 'query-compilers-adapters-api',
    title: 'Safe Compilers & Structural Adapters',
    category: 'API Reference',
    parentTitle: 'Query API',
    summary:
      'Compile QueryAst into parameterized SQL, URL params, REST JSON filters, @pallattu/data FilterRules, and @pallattu/table TableColumnFilters without runtime dependencies.',
    keywords: ['compileToSql', 'toDataFilterRules', 'toTableColumnFilters', 'createRowFilterPredicate', 'sql injection'],
    sections: [
      {
        id: 'adapters',
        heading: 'Zero-Import Structural Adapters',
        paragraphs: [
          'Bridge visual query builders directly into @pallattu/table column filters or @pallattu/data filter pipelines using structural compatibility without creating package dependencies between foundation packages.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { toDataFilterRules, toTableColumnFilters, createRowFilterPredicate } from '@pallattu/query';

const dataResult = toDataFilterRules(ast);
const tableResult = toTableColumnFilters(ast, schema);
if (!tableResult.lossy) {
  table.setColumnFilters(tableResult.columnFilters);
} else {
  const predicate = createRowFilterPredicate(ast, schema);
  const filteredRows = allRows.filter(predicate);
}`,
        },
      },
    ],
  },
];
