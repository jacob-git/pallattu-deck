import {
  PallattuQuery,
  QUERY_SCHEMA_VERSION,
  registerPallattuQueryElement,
  toTableColumnFilters,
  type PallattuQueryElement,
  type QueryAst,
  type QueryFieldSchema,
} from '@pallattu/query';

let initialized = false;

const DEMO_SCHEMA: QueryFieldSchema[] = [
  {
    name: 'status',
    label: 'Status',
    type: 'enum',
    column: 'orders.status',
    options: [
      { value: 'open', label: 'Open' },
      { value: 'pending', label: 'Pending' },
      { value: 'closed', label: 'Closed' },
    ],
  },
  { name: 'amount', label: 'Amount ($)', type: 'number', column: 'orders.amount' },
  { name: 'createdAt', label: 'Created Date', type: 'date', column: 'orders.created_at' },
  { name: 'region', label: 'Region', type: 'string', column: 'orders.region' },
];

const DEMO_RECORDS = [
  { id: 'ORD-101', status: 'open', amount: 1850, createdAt: '2026-03-14T10:00:00Z', region: 'North America' },
  { id: 'ORD-102', status: 'closed', amount: 420, createdAt: '2026-03-09T09:00:00Z', region: 'Europe West' },
  { id: 'ORD-103', status: 'pending', amount: 3100, createdAt: '2026-03-12T15:00:00Z', region: 'North America' },
  { id: 'ORD-104', status: 'open', amount: 950, createdAt: '2026-02-20T12:00:00Z', region: 'Asia Pacific' },
];

const INITIAL_AST: QueryAst = {
  schemaVersion: QUERY_SCHEMA_VERSION,
  root: {
    id: 'root',
    kind: 'group',
    combinator: 'and',
    children: [
      { id: 'r1', kind: 'rule', field: 'status', operator: 'in', value: ['open', 'pending'] },
      { id: 'r2', kind: 'rule', field: 'amount', operator: 'gte', value: 1000 },
    ],
  },
};

export function initStandaloneQuery(): void {
  if (initialized) return;
  const host = document.getElementById('standalone-query-builder');
  const wcHost = document.getElementById('standalone-query-wc');
  if (!host || !wcHost) return;
  initialized = true;

  host.innerHTML = `
    <div id="query-builder-mount"></div>
    <pre id="query-sql-output" class="code-output" style="margin-top:12px;"></pre>
  `;

  const mountEl = document.getElementById('query-builder-mount')!;
  const outEl = document.getElementById('query-sql-output')!;

  const updatePreview = (instance: PallattuQuery): void => {
    let sqlText = '';
    try {
      const sql = instance.toSql({ dialect: 'postgres' });
      sqlText = `SQL: ${sql.sql}\nParams: ${JSON.stringify(sql.params)}`;
    } catch (err) {
      sqlText = `SQL Note: ${err instanceof Error ? err.message : String(err)}`;
    }
    const matched = instance.evaluate(DEMO_RECORDS);
    const tableFilters = toTableColumnFilters(instance.getAst(), DEMO_SCHEMA);
    outEl.textContent = `${sqlText}\nMatched rows (${matched.length}/${DEMO_RECORDS.length}): ${matched.map((r) => r.id).join(', ') || 'none'}\nTable adapter keys: ${Object.keys(tableFilters.columnFilters).join(', ') || 'none'}${tableFilters.lossy ? ' (lossy fallback -> createRowFilterPredicate)' : ''}`;
  };

  const query = new PallattuQuery(mountEl, {
    schema: DEMO_SCHEMA,
    ast: INITIAL_AST,
    onChange: () => updatePreview(query),
  });
  updatePreview(query);

  registerPallattuQueryElement();
  wcHost.innerHTML = `
    <div style="margin-bottom:10px;">
      <span id="query-wc-status" style="font-size:12px;color:var(--text-muted);">Listening for pq-change custom events.</span>
    </div>
    <pallattu-query id="demo-pallattu-query-el" view-mode="compact"></pallattu-query>
  `;
  const wcEl = document.getElementById('demo-pallattu-query-el') as PallattuQueryElement | null;
  const wcStatus = document.getElementById('query-wc-status')!;
  if (wcEl) {
    wcEl.options = {
      schema: DEMO_SCHEMA,
      ast: INITIAL_AST,
      viewMode: 'compact',
    };
    wcEl.addEventListener('pq-change', (e) => {
      const detail = (e as CustomEvent<{ summary: string; action: string }>).detail;
      wcStatus.textContent = `pq-change (${detail.action}): ${detail.summary || 'empty'}`;
    });
  }
}
