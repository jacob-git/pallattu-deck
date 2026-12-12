# Pallattu Recipes

Copy-pasteable recipes for common production workflows across `@pallattu/table`, `@pallattu/charts`, `@pallattu/deck`, and `@pallattu/react`. Every symbol and option below matches the `v1.4.0` TypeScript declarations.

- [1. Editable Admin Table with Validation, Optimistic Rollback, and `.xlsx` Export (React)](#1-editable-admin-table-with-validation-optimistic-rollback-and-xlsx-export-react)
- [2. User-Customizable SaaS Dashboards Saved as JSON to Your Backend](#2-user-customizable-saas-dashboards-saved-as-json-to-your-backend)
- [3. 100K-Row Server-Side Filtered, Sorted, and Grouped Remote Table](#3-100k-row-server-side-filtered-sorted-and-grouped-remote-table)
- [4. Interactive Pivot Table with Saved Views and Linked Range Chart](#4-interactive-pivot-table-with-saved-views-and-linked-range-chart)
- [5. Resilient Remote Table, Async Deck Queries, and Live SSE Telemetry with `@pallattu/transport`](#5-resilient-remote-table-async-deck-queries-and-live-sse-telemetry-with-pallattutransport)
- [6. Client-side CSV/XLSX import wizard with schema validation, failed-row export, and chunked upload using `@pallattu/ingest`](#6-client-side-csvxlsx-import-wizard-with-schema-validation-failed-row-export-and-chunked-upload-using-pallattuingest)
- [7. Instant PPTX, PDF, and Print HTML export using `@pallattu/export`](#7-instant-pptx-pdf-and-print-html-export-using-pallattuexport)
- [8. Zero-Dependency Node.js Server-Side PPTX & PDF Generation (`@pallattu/export`)](#8-zero-dependency-nodejs-server-side-pptx--pdf-generation-pallattuexport)
- [9. Reusable Templates, Existing `.pptx` Filling & Scheduled Host Workers](#9-reusable-templates-existing-pptx-filling--scheduled-host-workers)
- [10. Filter Popovers, Header Menus & Rich Cell Editors with Value Parsers](#10-filter-popovers-header-menus--rich-cell-editors-with-value-parsers)
- [11. Full-Row Edit, Inline CRUD, Workspace Panels, Sparklines & Streaming](#11-full-row-edit-inline-crud-workspace-panels-sparklines--streaming)
- [14. Interactive Gantt & Resource Timeline (`@pallattu/schedule`)](#14-interactive-gantt--resource-timeline-pallattuschedule)
- [15. Visual Pipeline & Node Flow Canvas (`@pallattu/flow`)](#15-visual-pipeline--node-flow-canvas-pallattuflow)
- [16. Visual Query Builder, Parameterized SQL & Table Sync (`@pallattu/query`)](#16-visual-query-builder-parameterized-sql--table-sync-pallattuquery)
- [17. Import Change Review & Structured Approval Diffs (`@pallattu/diff`)](#17-import-change-review--structured-approval-diffs-pallattudiff)
- [18. Multi-Step Onboarding Wizard & Draft Persistence (`@pallattu/forms`)](#18-multi-step-onboarding-wizard--draft-persistence-pallattuforms)
- [20. Single-Chart Subpath Bundle (`@pallattu/charts/pie` + `PallattuChartCore`)](#20-single-chart-subpath-bundle-pallattuchartspie--pallattuchartcore)

---

## 1. Editable Admin Table with Validation, Optimistic Rollback, and `.xlsx` Export (React)

Install only what this screen needs:

```bash
npm install @pallattu/table @pallattu/react
```

Use `editable`, `editMode: 'immediate'`, per-column `validate`, and `onBeforeEditCommit`. Returning `false` (or throwing) from `onBeforeEditCommit` rolls the cell back automatically and surfaces a built-in Retry banner. Calling `downloadXlsx()` exports typed dates, currency, and totals without third-party dependencies.

```tsx
import { useRef, useState } from 'react';
import { PallattuTableView } from '@pallattu/react/table';
import type { PallattuTable, TableCellChange, TableRow } from '@pallattu/table';

interface OrderRow extends TableRow {
  id: string;
  account: string;
  status: 'Active' | 'Paused';
  budget: number;
}

export function OrdersAdminTable({ initialRows }: { initialRows: OrderRow[] }) {
  const tableRef = useRef<PallattuTable | null>(null);
  const [rows, setRows] = useState<OrderRow[]>(initialRows);
  const [saveError, setSaveError] = useState<string | null>(null);

  async function commitChanges(changes: TableCellChange[]): Promise<boolean> {
    setSaveError(null);
    const res = await fetch('/api/orders/bulk-update', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        updates: changes.map((c) => ({
          id: c.rowKey,
          field: c.columnKey,
          value: c.nextValue,
        })),
      }),
    });

    if (!res.ok) {
      // Returning false triggers automatic rollback + inline Retry button in the grid.
      setSaveError(`Save rejected (${res.status}). Fix or click Retry in the grid.`);
      return false;
    }
    return true;
  }

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ color: '#b91c1c', fontSize: 13 }}>{saveError ?? ''}</span>
        <button
          type="button"
          onClick={() => tableRef.current?.downloadXlsx('orders-export.xlsx', { includeTotals: true })}
        >
          Export XLSX
        </button>
      </div>

      <div style={{ height: 420 }}>
        <PallattuTableView
          ref={tableRef}
          rows={rows}
          rowKey="id"
          searchable
          columnFilters
          editable
          editMode="immediate"
          pinnedTotals
          columns={[
            { key: 'id', label: 'Order ID', width: 110, pinned: 'left' },
            { key: 'account', label: 'Account', width: 180 },
            {
              key: 'status',
              label: 'Status',
              width: 130,
              editable: true,
              editor: 'select',
              editorOptions: ['Active', 'Paused'],
            },
            {
              key: 'budget',
              label: 'Budget',
              width: 150,
              align: 'right',
              valueFormat: 'currency',
              aggFunc: 'sum',
              editable: true,
              editor: 'number',
              validate: (value) => {
                const n = Number(value);
                if (!Number.isFinite(n) || n < 0) return 'Budget must be 0 or greater.';
                return null;
              },
            },
          ]}
          onBeforeEditCommit={commitChanges}
          onCellEdit={(changes) => {
            setRows((prev) =>
              prev.map((row) => {
                const match = changes.find((c) => c.rowKey === row.id);
                return match ? ({ ...row, [match.columnKey]: match.nextValue } as OrderRow) : row;
              })
            );
          }}
        />
      </div>
    </div>
  );
}
```

---

## 2. User-Customizable SaaS Dashboards Saved as JSON to Your Backend

Install Studio (plus `@pallattu/react` if using React):

```bash
npm install @pallattu/deck
```

Persist only the validated JSON configuration (`serializeDeckConfig` / `parseDeckConfig`), and supply tenant data from your backend via `datasets` or `asyncSources`. Note that JSON serialization preserves strings, finite numbers, booleans, null, plain objects, and arrays; keep custom formatters declarative (`valueFormat`) so saved dashboards reopen cleanly across sessions.

```ts
import {
  PallattuDeck,
  createDefaultConfig,
  parseDeckConfig,
  serializeDeckConfig,
  type DeckConfig,
} from '@pallattu/deck';
import '@pallattu/deck/style.css';

export async function mountTenantDashboard(
  container: HTMLElement,
  dashboardId: string,
  canEdit: boolean
): Promise<PallattuDeck> {
  const [configRes, dataRes] = await Promise.all([
    fetch(`/api/dashboards/${encodeURIComponent(dashboardId)}`),
    fetch('/api/analytics/sales-rows'),
  ]);

  const initialConfig: DeckConfig = configRes.ok
    ? parseDeckConfig(await configRes.text())
    : createDefaultConfig({
        id: dashboardId,
        title: 'Sales Overview',
        widgets: [
          {
            id: 'kpi-rev',
            type: 'kpi',
            title: 'Total Revenue',
            position: { x: 0, y: 0, w: 4, h: 2 },
            query: {
              datasetId: 'sales',
              aggregations: [{ field: 'revenue', op: 'sum', as: 'totalRevenue' }],
            },
            options: { yField: 'totalRevenue', valueFormat: 'currency' },
          },
          {
            id: 'chart-region',
            type: 'chart',
            title: 'Revenue by Region',
            position: { x: 4, y: 0, w: 8, h: 4 },
            query: {
              datasetId: 'sales',
              groupBy: ['region'],
              aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
            },
            options: { chartType: 'bar', xField: 'region', yField: 'revenue', valueFormat: 'currency' },
          },
        ],
      });

  const salesRows = (await dataRes.json()) as Record<string, unknown>[];

  const deck = new PallattuDeck({
    config: initialConfig,
    datasets: [{ id: 'sales', rows: salesRows }],
    capabilities: {
      // Capability flags control UI affordances only; always enforce permissions on the server.
      allowEdit: canEdit,
      allowExport: true,
      allowShare: false,
    },
    onSave: async (nextConfig, { revision }) => {
      const res = await fetch(`/api/dashboards/${encodeURIComponent(dashboardId)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          revision,
          configJson: serializeDeckConfig(nextConfig),
        }),
      });

      if (res.status === 409) {
        return { conflict: true };
      }
      if (!res.ok) {
        throw new Error(`Save failed with status ${res.status}`);
      }
      const saved = (await res.json()) as { revision: number };
      return { revision: saved.revision };
    },
  });

  return deck.mount(container);
}
```

---

## 3. 100K-Row Server-Side Filtered, Sorted, and Grouped Remote Table

Install only `@pallattu/table`:

```bash
npm install @pallattu/table
```

Implement `TableRemoteRowSource.getRows(request)` to forward viewport windows, sorts, column filters, search queries, and `AbortSignal` directly to your API. Use `getSelectionDescriptor()` when running bulk actions so "Select all matching" works across unloaded pages without downloading 100,000 rows to the browser.

```ts
import {
  PallattuTable,
  type TableRemoteBlockRequest,
  type TableRemoteBlockResult,
} from '@pallattu/table';

export function mountRemoteAuditTable(container: HTMLElement): {
  table: PallattuTable;
  runBulkArchive: () => Promise<void>;
} {
  const table = new PallattuTable(container, {
    rows: [],
    rowKey: 'id',
    searchable: true,
    columnFilters: true,
    selectable: true,
    pinnedTotals: true,
    columns: [
      { key: 'id', label: 'Event ID', width: 120, pinned: 'left' },
      { key: 'account', label: 'Account', width: 180, filterType: 'text' },
      { key: 'region', label: 'Region', width: 120, filterType: 'set' },
      { key: 'amount', label: 'Amount', width: 140, align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
      { key: 'createdAt', label: 'Created', width: 150, filterType: 'date' },
    ],
    remoteRowSource: {
      blockSize: 100,
      maxCachedBlocks: 12,
      getRows: async (request: TableRemoteBlockRequest): Promise<TableRemoteBlockResult> => {
        const res = await fetch('/api/audit-events/query', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: request.signal,
          body: JSON.stringify({
            startRow: request.startRow,
            endRow: request.endRow,
            sorts: request.sorts,
            searchQuery: request.searchQuery,
            columnFilters: request.columnFilters,
            filterExpression: request.filterExpression ?? null,
            groupKeys: request.groupKeys ?? [],
            groupPath: request.groupPath ?? [],
            measures: [{ field: 'amount', aggFunc: 'sum' }],
          }),
        });

        if (!res.ok) {
          throw new Error(`Remote query failed (${res.status})`);
        }
        return (await res.json()) as TableRemoteBlockResult;
      },
    },
  });

  async function runBulkArchive(): Promise<void> {
    const descriptor = table.getSelectionDescriptor();
    if (descriptor.selectedCount === 0) return;

    // Sends either explicit row keys or query + excludedRowKeys for allMatching selections.
    await fetch('/api/audit-events/bulk-archive', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(descriptor),
    });
    await table.refreshRemote();
  }

  return { table, runBulkArchive };
}
```

---

## 4. Interactive Pivot Table with Saved Views and Linked Range Chart

Install `@pallattu/table` and `@pallattu/charts` (neither imports the other):

```bash
npm install @pallattu/table @pallattu/charts
```

Enable `pivotable: true` on `PallattuTable`, persist full `TableState` (including active `pivot`, sorts, filters, and column order) via `getState()` / `setState()`, and connect selected cells to a live chart with `createRangeChartAdapter()`.

```ts
import { PallattuTable, type TableState } from '@pallattu/table';
import { createRangeChartAdapter, type PallattuChartCore } from '@pallattu/charts/core';
import { createChart, cartesianChartRenderers } from '@pallattu/charts/cartesian';

const VIEW_STORAGE_KEY = 'pallattu-pivot-named-views';

export function mountPivotAndRangeChart(
  tableHost: HTMLElement,
  chartHost: HTMLElement,
  rows: Record<string, unknown>[]
) {
  let chart: PallattuChartCore | null = null;
  let rangeAdapter: ReturnType<typeof createRangeChartAdapter> | null = null;

  const table = new PallattuTable(tableHost, {
    rows,
    rowKey: 'id',
    searchable: true,
    columnFilters: true,
    pivotable: true,
    pivot: {
      enabled: true,
      rowFields: ['region'],
      columnFields: ['quarter'],
      values: [{ field: 'revenue', aggFunc: 'sum', label: 'Revenue' }],
      showRowTotals: true,
      showGrandTotals: true,
    },
    onCellSelectionChange: () => {
      // Automatically refreshes the linked chart when selected cells or edits change.
      rangeAdapter?.refresh();
    },
  });

  rangeAdapter = createRangeChartAdapter({
    chartType: 'bar',
    mode: 'linked',
    getRangeData: () => table.getSelectedRangeData(),
    onOptions: (options) => {
      if (!chart) {
        chart = createChart(chartHost, options, { renderers: cartesianChartRenderers });
      } else {
        chart.update(options);
      }
    },
  });

  function saveNamedView(name: string): void {
    const existing = JSON.parse(localStorage.getItem(VIEW_STORAGE_KEY) ?? '{}') as Record<string, TableState>;
    existing[name] = table.getState();
    localStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify(existing));
  }

  function loadNamedView(name: string): boolean {
    const existing = JSON.parse(localStorage.getItem(VIEW_STORAGE_KEY) ?? '{}') as Record<string, TableState>;
    const saved = existing[name];
    if (!saved) return false;
    table.setState(saved);
    return true;
  }

  return {
    table,
    rangeAdapter,
    saveNamedView,
    loadNamedView,
    destroy: () => {
      chart?.destroy();
      table.destroy();
    },
  };
}
```

---

## 5. Resilient Remote Table, Async Deck Queries, and Live SSE Telemetry with `@pallattu/transport`

Install `@pallattu/transport` alongside any product package you use:

```bash
npm install @pallattu/transport @pallattu/table @pallattu/charts @pallattu/deck
```

Use `createTransport()` with `createTransportCache()` to build one shared `fetch`-compatible pipeline with base URL resolution, fresh per-request host auth headers, TTL + stale-while-revalidate caching, in-flight deduplication, concurrency limits, retries with `Retry-After`, and timeouts. Then pass it into `createHttpRemoteRowSource()`, `createHttpAsyncQueryAdapter()`, and `connectStreamToSink()` with `streamSse()`.

```ts
import { createLineChart } from '@pallattu/charts/cartesian';
import { PallattuDeck, createDefaultConfig } from '@pallattu/deck';
import { PallattuTable } from '@pallattu/table';
import {
  connectStreamToSink,
  createHttpAsyncQueryAdapter,
  createHttpRemoteRowSource,
  createTransport,
  createTransportCache,
  streamSse,
} from '@pallattu/transport';

export function mountConnectedAnalytics(
  hosts: { tableEl: HTMLElement; chartEl: HTMLElement; deckEl: HTMLElement },
  getToken: () => string
) {
  const cache = createTransportCache({
    ttlMs: 30_000,
    staleWhileRevalidateMs: 60_000,
    maxEntries: 100,
  });

  const apiFetch = createTransport({
    baseUrl: 'https://api.example.com/v1',
    headers: () => ({ Authorization: `Bearer ${getToken()}` }),
    cache,
    dedupe: true,
    concurrency: { maxConcurrent: 6, maxQueue: 64 },
    retry: { maxRetries: 2, baseDelayMs: 250 },
    timeoutMs: 10_000,
  });

  // 1. Remote virtualized Table
  const table = new PallattuTable(hosts.tableEl, {
    columns: [
      { key: 'id', label: 'Order ID', width: 120, pinned: 'left' },
      { key: 'region', label: 'Region', width: 120 },
      { key: 'revenue', label: 'Revenue', width: 140, valueFormat: 'currency' },
    ],
    remoteRowSource: createHttpRemoteRowSource({
      url: '/orders/blocks',
      fetch: apiFetch,
      blockSize: 100,
      maxCachedBlocks: 20,
    }),
  });

  // 2. Async Studio data source
  const deck = new PallattuDeck({
    config: createDefaultConfig({ id: 'live-ops', title: 'Live Operations' }),
    asyncSources: [
      {
        id: 'orders',
        query: createHttpAsyncQueryAdapter({
          url: '/analytics/query',
          fetch: apiFetch,
        }),
      },
    ],
  }).mount(hosts.deckEl);

  // 3. POST SSE telemetry stream micro-batched into a live chart
  const chart = createLineChart(hosts.chartEl, {
    xField: 'ts',
    yField: 'throughput',
    streaming: { maxPoints: 300, viewportPolicy: 'follow', keyField: 'ts' },
    data: [],
  });

  const subscription = connectStreamToSink(
    (signal) =>
      streamSse<{ ts: string; throughput: number }>(apiFetch, '/telemetry/sse', {
        method: 'POST',
        body: { stream: 'orders-throughput' },
        signal,
        parseData: (raw) => JSON.parse(raw) as { ts: string; throughput: number },
        heartbeatTimeoutMs: 15_000,
        reconnect: { maxRetries: 5 },
      }),
    {
      batchWindowMs: 100,
      maxBatchSize: 50,
      onBatch: (events) => chart.appendPoints(events.map((ev) => ev.data)),
      onError: (err) => console.error('Telemetry stream failed:', err),
    }
  );

  return {
    destroy: () => {
      subscription.stop();
      chart.destroy();
      table.destroy();
      deck.destroy();
    },
  };
}
```

## 6. Client-side CSV/XLSX import wizard with schema validation, failed-row export, and chunked upload using `@pallattu/ingest`

Embed `PallattuIngest` to let end users upload CSV, TSV, or multi-sheet `.xlsx` files, adjust column mappings, fix invalid cells inline, download formula-safe error CSVs, and commit validated rows over `@pallattu/transport`:

```ts
import { PallattuIngest, registerPallattuIngestElement, type IngestSchema } from '@pallattu/ingest';
import { createTransport, fetchJson } from '@pallattu/transport';

const apiFetch = createTransport({
  baseUrl: 'https://api.example.com/v1',
  retry: { maxRetries: 2, baseDelayMs: 250 },
  timeoutMs: 15_000,
});

const ordersSchema: IngestSchema = {
  fields: [
    { key: 'orderId', label: 'Order ID', type: 'string', required: true, unique: true, aliases: ['Order #'] },
    { key: 'customer', label: 'Customer', type: 'string', required: true, aliases: ['Client'] },
    { key: 'amount', label: 'Amount', type: 'number', required: true, min: 0, aliases: ['Total ($)'] },
    { key: 'orderDate', label: 'Order Date', type: 'date', required: true, aliases: ['Date'] },
  ],
};

export function mountOrdersImporter(hostEl: HTMLElement) {
  const wizard = new PallattuIngest(hostEl, {
    schema: ordersSchema,
    batchSize: 200,
    maxConcurrent: 2,
    onCommit: async ({ rows, rowIndexes, signal }) =>
      fetchJson<{ acceptedRowIndexes?: number[]; rejectedRows?: Record<number, string> }>(
        apiFetch,
        '/orders/import',
        {
          method: 'POST',
          body: { rows, rowIndexes },
          signal,
        }
      ),
    onComplete: (result) => {
      console.log('Accepted rows:', result.acceptedRowIndexes.length);
    },
  });

  // Or register <pallattu-ingest> to use declaratively in HTML/React/Vue:
  registerPallattuIngestElement();

  return wizard;
}
```

---

## 7. Instant PPTX, PDF, and Print HTML export using `@pallattu/export`

Build an `ExportDocument` directly or translate a dashboard snapshot with `buildExportDocumentFromDeckSnapshot()`, then trigger instant PPTX or PDF downloads or mount the accessible `PallattuExport` UI / `<pallattu-export>` Web Component:

```ts
import {
  PallattuExport,
  buildExportDocumentFromDeckSnapshot,
  registerPallattuExportElement,
} from '@pallattu/export';
import { exportPptx } from '@pallattu/export/pptx';
import { buildExportPrintHtml, exportPdfAsync } from '@pallattu/export/pdf';

const doc = buildExportDocumentFromDeckSnapshot({
  title: 'Quarterly Revenue Review',
  activeFilters: [{ field: 'region', label: 'Region', value: 'North America' }],
  widgets: [
    {
      id: 'kpi-rev',
      title: 'Net Revenue',
      type: 'kpi',
      position: { x: 0, y: 0, w: 4, h: 2 },
      kpi: { value: '$4.2M', delta: '+14%', tone: 'positive' },
    },
    {
      id: 'tbl-regions',
      title: 'Regional Breakdown',
      type: 'table',
      position: { x: 0, y: 2, w: 12, h: 4 },
      table: {
        columns: [
          { key: 'region', label: 'Region' },
          { key: 'revenue', label: 'Revenue', align: 'right', format: 'currency' },
        ],
        rows: [
          { region: 'North America', revenue: 2400000 },
          { region: 'Europe', revenue: 1800000 },
        ],
        totalsRow: { region: 'Total', revenue: 4200000 },
      },
    },
  ],
});

// Headless generation in Browser or Node.js
const pptxArtifact = exportPptx(doc);
const pdfArtifact = await exportPdfAsync(doc);
const printHtml = buildExportPrintHtml(doc);
console.log(pptxArtifact.pageCount, pdfArtifact.pageCount, printHtml.length);

// Or mount the accessible UI / register <pallattu-export>
export function mountExportPanel(hostEl: HTMLElement) {
  registerPallattuExportElement();
  return new PallattuExport(hostEl, {
    document: doc,
    defaultFormat: 'pptx',
  });
}
```

---

## 8. Zero-Dependency Node.js Server-Side PPTX & PDF Generation (`@pallattu/export`)

Run `@pallattu/export/pptx` and `@pallattu/export/pdf` directly inside Express, Fastify, Hono, or Node.js (>= 18) workers with zero third-party dependencies or external browser binaries:

```ts
import { createExportDocument, renderExportTemplate } from '@pallattu/export';
import { exportPdfAsync } from '@pallattu/export/pdf';
import { exportPptx, fillPptxTemplate } from '@pallattu/export/pptx';

const doc = createExportDocument({
  title: 'Board Metrics Pack',
  sections: [
    {
      title: 'Revenue Summary',
      blocks: [
        { type: 'kpiRow', items: [{ label: 'ARR', value: '$14.8M', delta: '+18%', tone: 'positive' }] },
        { type: 'text', variant: 'paragraph', text: 'Generated in-process with zero external dependencies.' },
      ],
    },
  ],
});

const pdfArtifact = await exportPdfAsync(doc, {
  // Optional: embed & subset a TrueType (.ttf) font for Cyrillic, Greek, or CJK text in direct PDFs
  // fonts: { regular: notoSansTtfBytes, bold: notoSansBoldBytes, subset: true },
});
const pptxArtifact = exportPptx(doc); // Native <c:chart> blocks emit editable charts + embedded .xlsx
console.log(pdfArtifact.pageCount, pptxArtifact.pageCount);
```

---

## 9. Reusable Templates, Existing `.pptx` Filling & Scheduled Host Workers

Pair `renderExportTemplate()` (for structured `.pptx` and `.pdf` brand templates) or `fillPptxTemplate()` (for existing corporate `.pptx` decks) with your backend's own cron/queue scheduler:

```ts
import { renderExportTemplate } from '@pallattu/export';
import { exportPdfAsync } from '@pallattu/export/pdf';
import { fillPptxTemplate } from '@pallattu/export/pptx';

// A. Fill an existing corporate .pptx template, repeat slide 2, and append a branded summary slide
export async function buildCustomerDeckFromTemplate(templateBytes: Uint8Array, customer: { name: string; regions: Array<{ name: string; owner: string }> }) {
  return fillPptxTemplate(templateBytes, {
    title: `${customer.name} Quarterly Deck`,
    values: { customer },
    repeatSlides: [
      {
        slide: 2,
        items: customer.regions.map((r) => ({ values: { region: r } })),
      },
    ],
    appendSlides: [
      {
        title: 'Action Plan',
        blocks: [{ type: 'text', variant: 'bullets', items: ['Review renewal milestones', 'Confirm Q1 rollout targets'] }],
      },
    ],
  });
}

// B. Invoked by your backend cron / BullMQ / EventBridge worker with fresh tenant data
export async function runScheduledReportJob(tenantId: string, recipientEmail: string) {
  const freshData = await loadAuthorizedMetrics(tenantId); // Host-owned database/auth query
  const doc = renderExportTemplate(WEEKLY_EXECUTIVE_TEMPLATE, freshData);
  const pdfArtifact = await exportPdfAsync(doc);
  await sendViaHostMailer({ to: recipientEmail, attachment: pdfArtifact.bytes, fileName: pdfArtifact.fileName });
}
```

For Spring Boot, Python, or Go backends running scheduled or batch exports (either in-process with `pallattu-export-java` or via a lightweight Node.js sidecar using `@pallattu/export/schema.json`), see [export-worker-guide.md](./export-worker-guide.md).

---

## 10. Filter Popovers, Header Menus & Rich Cell Editors with Value Parsers

Configure `@pallattu/table` with Set Filter popovers, per-column header menus, pointer drag column reordering, spreadsheet keyboard entry (`singleClickEdit`, `typeToEdit`, `enterNavigatesVertically`), and `autocomplete`/`multiselect`/`textarea` editors paired with `valueParser`/`valueSetter`:

```ts
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('filters-editors-grid')!, {
  rows,
  rowKey: 'id',
  columnFilters: true,
  filterPopovers: true,
  headerMenus: true,
  columnDragReorder: true,
  editable: true,
  singleClickEdit: true,
  typeToEdit: true,
  enterNavigatesVertically: true,
  columns: [
    { key: 'account', label: 'Account', width: 170, filterType: 'text', headerTooltip: 'Primary contracting entity' },
    { key: 'region', label: 'Region', width: 120, filterType: 'set', editor: 'autocomplete', editorOptions: ['North', 'South', 'East', 'West'] },
    { key: 'tags', label: 'Tags', width: 170, editor: 'multiselect', editorOptions: ['SaaS', 'Renewal', 'EMEA', 'VIP'] },
    {
      key: 'arr',
      label: 'ARR',
      width: 120,
      align: 'right',
      filterType: 'number',
      valueFormat: 'currency',
      valueParser: (rawValue) => Number(String(rawValue).replace(/[^0-9.-]/g, '')),
      valueSetter: (row, nextValue) => ({ ...row, arr: Number(nextValue) }),
    },
    { key: 'notes', label: 'Notes', width: 180, editor: 'textarea', wrapHeaderText: true },
  ],
});

// Download filtered rows as an OpenXML workbook with frozen header and auto-filter
table.downloadXlsx('accounts-filtered.xlsx', { scope: 'filtered', freezeHeader: true, autoFilter: true });
```

---

## 11. Full-Row Edit, Inline CRUD, Workspace Panels, Sparklines & Streaming

Combine full-row editing (`editMode: 'row'`), inline Add Row / Delete Selected actions, row drag reordering, the drag-to-group bar (`groupPanel`, `groupDisplayType`, `groupIncludeFooter`), dockable `sideBar`, `statusBar`, inline SVG `sparkline` columns, and coalesced streaming updates via `applyTransactionAsync`:

```ts
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('workspace-crud-grid')!, {
  rows,
  rowKey: 'id',
  selectable: true,
  editable: true,
  editMode: 'row',
  allowRowAdd: true,
  allowRowDelete: true,
  rowDragReorder: true,
  createEmptyRow: () => ({ id: `W-${Date.now()}`, account: 'New Account', region: 'North', mrr: 4500, trend: [40, 44, 48] }),
  groupPanel: true,
  groupDisplayType: 'singleColumn',
  groupIncludeFooter: true,
  groupDefaultExpanded: 1,
  sideBar: { panels: ['columns', 'filters', 'pivot'], defaultPanel: 'columns' },
  statusBar: true,
  enableCellChangeFlash: true,
  conditionalFormats: [
    { id: 'mrr-scale', kind: 'colorScale', columnKey: 'mrr', colors: ['#eff6ff', '#1d4ed8'] },
    { id: 'mrr-icons', kind: 'iconSet', columnKey: 'mrr', iconSet: 'arrows' },
  ],
  onRowEditCommit: async (rowKey, _changes, nextRow) => {
    await saveWorkspaceRow(rowKey, nextRow);
  },
  columns: [
    { key: 'id', label: 'ID', width: 84, editable: false, pinned: 'left' },
    { key: 'account', label: 'Account', width: 160 },
    { key: 'region', label: 'Region', width: 110 },
    { key: 'mrr', label: 'MRR', width: 110, align: 'right', valueFormat: 'currency', editor: 'number', aggFunc: 'sum' },
    { key: 'trend', label: 'Trend', width: 110, sparkline: { type: 'area' }, editable: false },
  ],
});

// Coalesce high-frequency streaming ticks and flash changed cells
void table.applyTransactionAsync({ update: [{ id: 'W-101', mrr: 15250 }] });
```

---

## 12. US States / ISO-2 Maps, Native Vector PDF/PPTX, Server Pivot Transport & Live Multi-View Sync

Combine built-in US state (`us-states`) and country (`world-countries`) maps with pan/zoom, native vector SVG rendering inside `.pdf`/`.pptx` reports, HTTP server-side pivot & aggregation adapters, and multi-view state synchronization across split tables and dashboards:

```ts
import { createChart, scatterChartRenderers } from '@pallattu/charts/scatter';
import { canvasPlotInterceptor } from '@pallattu/charts/canvas';
import { createGeoMapChart } from '@pallattu/charts/geo';
import { createTableStateSync, createMemoryTableSyncHub } from '@pallattu/table';
import { createDeckStateSync, createMemoryDeckSyncHub } from '@pallattu/deck';
import { createHttpRemotePivotSource, createHttpAggregationAdapter, createTransport } from '@pallattu/transport';
import { createExportDocument } from '@pallattu/export';
import { exportPdf } from '@pallattu/export/pdf';
import { exportPptx } from '@pallattu/export/pptx';

// Headless generation or 100K-point high-density canvas scatter plot
const scatter = createChart(
  document.getElementById('dense-scatter')!,
  {
    type: 'scatter',
    renderer: 'auto', // switches to HiDPI <canvas> above 5,000 points while keeping SVG axes & tooltips
    canvasThreshold: 5000,
    xField: 'x',
    series: [{ key: 'y', label: 'Observation', color: '#2563eb' }],
    data: points,
  },
  { renderers: scatterChartRenderers, interceptors: [canvasPlotInterceptor] }
);
console.log(scatter.getRenderMeta().renderer);

// 1. Standalone US States map with pan/zoom and click-to-zoom
const map = createGeoMapChart(document.getElementById('us-map')!, {
  valueFormat: 'currency',
  geoMap: {
    map: 'us-states', // or 'world-countries'
    regionField: 'state',
    valueField: 'revenue',
    interactiveZoom: true,
    zoomOnSelect: true,
  },
  data: [{ state: 'CA', revenue: 940000 }, { state: 'TX', revenue: 760000 }, { state: 'NY', revenue: 820000 }],
});

// 2. Native vector chart export inside PDF and PPTX (no raster fallback required)
const reportDoc = createExportDocument({
  title: 'Regional Flow & State Pack',
  sections: [
    {
      title: 'US Revenue Map',
      blocks: [{ type: 'svg', markup: map.exportSvg() ?? '', alt: 'US Revenue Choropleth' }],
    },
  ],
});
const pdfArtifact = exportPdf(reportDoc);   // native PDF vector paths + /ExtGState opacity
const pptxArtifact = exportPptx(reportDoc); // native DrawingML <p:grpSp> + <a:custGeom>

// 3. Server-side pivot & aggregation HTTP adapters
const apiFetch = createTransport({ cache: { ttlMs: 30_000 }, dedupe: true });
const remotePivot = createHttpRemotePivotSource({
  url: '/api/table/pivot',
  fetch: apiFetch,
  defaultMeasures: [{ field: 'revenue', aggFunc: 'sum' }],
});
const aggAdapter = createHttpAggregationAdapter({ url: '/api/deck/aggregate', fetch: apiFetch });

// 4. Synchronize two views of a Table or Studio Dashboard without echo loops
const tableHub = createMemoryTableSyncHub();
createTableStateSync(primaryTable, { transport: tableHub, scopes: ['sorts', 'filters', 'search'] });
createTableStateSync(detailTable, { transport: tableHub, scopes: ['sorts', 'filters', 'search'] });

const deckHub = createMemoryDeckSyncHub();
createDeckStateSync(leftDeck, { transport: deckHub, scopes: ['filters', 'parameters', 'activePage'] });
createDeckStateSync(rightDeck, { transport: deckHub, scopes: ['filters', 'parameters', 'activePage'] });
```

---

## 13. Svelte 5 Actions with Table, Charts, Ingest, Export, and Studio (`@pallattu/svelte`)

Embed standalone products or the full Studio inside Svelte 4 or Svelte 5 apps with zero third-party adapter dependencies:

```svelte
<script lang="ts">
  import { createExportDocument, downloadPdf, downloadPptx } from '@pallattu/export';
  import { pallattuChart } from '@pallattu/svelte/charts';
  import { pallattuIngest } from '@pallattu/svelte/ingest';
  import { pallattuTable } from '@pallattu/svelte/table';
  import type { PallattuTable } from '@pallattu/table';

  let rows = $state([
    { id: 'ORD-101', region: 'North', revenue: 42000, orders: 120 },
    { id: 'ORD-102', region: 'South', revenue: 28500, orders: 85 },
  ]);
  let tableInstance = $state<PallattuTable | null>(null);
</script>

<div
  use:pallattuIngest={{
    schema: {
      fields: [
        { key: 'id', type: 'string', required: true },
        { key: 'region', type: 'string', required: true },
        { key: 'revenue', type: 'number', required: true },
        { key: 'orders', type: 'number', required: true },
      ],
    },
    onCommit: async ({ rows: batch }) => {
      rows = [...rows, ...(batch as typeof rows)];
      return { acceptedCount: batch.length };
    },
  }}
></div>

<div style="height: 260px" use:pallattuChart={{ type: 'bar', xField: 'region', yField: 'revenue', data: rows }}></div>

<div
  style="height: 260px"
  use:pallattuTable={{
    rows,
    rowKey: 'id',
    searchable: true,
    onInstance: (inst) => {
      tableInstance = inst;
    },
  }}
></div>

<button type="button" onclick={() => tableInstance?.downloadXlsx('orders.xlsx')}>XLSX</button>
<button
  type="button"
  onclick={() =>
    downloadPdf(
      createExportDocument({
        title: 'Orders Report',
        sections: [
          {
            title: 'Summary',
            blocks: [{ type: 'table', columns: [{ key: 'id', label: 'ID' }, { key: 'revenue', label: 'Revenue' }], rows }],
          },
        ],
      })
    )
  }
>
  PDF
</button>
```

---

## 14. Interactive Gantt & Resource Timeline (`@pallattu/schedule`)

Mount an interactive timeline with dependency cascading, critical-path highlighting, working-hours shading, and `<pallattu-schedule>` Web Component persistence:

```ts
import {
  PallattuSchedule,
  computeCriticalPath,
  registerPallattuScheduleElement,
  serializeScheduleConfig,
} from '@pallattu/schedule';

const resources = [
  { id: 'eng-1', label: 'Platform Team', group: 'Engineering' },
  { id: 'qa-1', label: 'QA Team', group: 'Quality' },
];
const tasks = [
  { id: 't1', resourceId: 'eng-1', title: 'API Schema', start: '2026-03-02T00:00:00Z', end: '2026-03-05T00:00:00Z', progress: 60 },
  { id: 't2', resourceId: 'qa-1', title: 'Integration Suite', start: '2026-03-05T00:00:00Z', end: '2026-03-07T00:00:00Z' },
];
const dependencies = [{ id: 'd1', fromTaskId: 't1', toTaskId: 't2', type: 'FS' as const }];

const schedule = new PallattuSchedule('#schedule-host', {
  resources,
  tasks,
  dependencies,
  zoom: 'day',
  showCriticalPath: true,
  workingHours: { workDays: [1, 2, 3, 4, 5], holidays: ['2026-03-09'] },
  onTaskChange: (ev) => {
    const json = serializeScheduleConfig({ schemaVersion: 1, resources, tasks: ev.tasks, dependencies });
    localStorage.setItem('ops-schedule', json);
  },
});

const cpm = computeCriticalPath(tasks, dependencies);
console.log('Critical path:', cpm.criticalTaskIds);

// Or use <pallattu-schedule> declaratively:
registerPallattuScheduleElement();
```

---

## 15. Visual Pipeline & Node Flow Canvas (`@pallattu/flow`)

Build interactive workflow editors with typed port validation, hierarchical auto-layout, alignment guides, undo/redo, standalone SVG export, and `<pallattu-flow>` state persistence across DOM moves:

```ts
import {
  FLOW_SCHEMA_VERSION,
  PallattuFlow,
  autoLayoutFlowGraph,
  registerPallattuFlowElement,
  serializeFlowConfig,
} from '@pallattu/flow';

const nodes = [
  { id: 'ingest', label: 'CSV Stream', type: 'source', x: 0, y: 0, ports: [{ id: 'out', direction: 'out' as const, dataType: 'table' }] },
  { id: 'agg', label: 'Aggregate', type: 'transform', x: 0, y: 0, ports: [{ id: 'in', direction: 'in' as const, dataType: 'table' }, { id: 'out', direction: 'out' as const, dataType: 'table' }] },
  { id: 'export', label: 'Dashboard Sink', type: 'destination', x: 0, y: 0, ports: [{ id: 'in', direction: 'in' as const, dataType: 'table' }] },
];
const edges = [
  { id: 'e1', sourceNodeId: 'ingest', sourcePortId: 'out', targetNodeId: 'agg', targetPortId: 'in' },
];

const laidOut = autoLayoutFlowGraph(nodes, edges, { direction: 'LR' });

const flow = new PallattuFlow('#flow-host', {
  direction: 'LR',
  snapToGrid: true,
  showMinimap: true,
  nodes: laidOut.nodes,
  edges,
  onChange: (ev) => {
    const json = serializeFlowConfig({
      schemaVersion: FLOW_SCHEMA_VERSION,
      direction: 'LR',
      nodes: ev.nodes,
      edges: ev.edges,
      groups: ev.groups,
    });
    localStorage.setItem('pipeline-flow', json);
  },
});

const svgMarkup = flow.exportSvg();

// Or use <pallattu-flow> declaratively:
registerPallattuFlowElement();
```

---

## 16. Visual Query Builder, Parameterized SQL & Table Sync (`@pallattu/query`)

Build nested filter trees, compile allowlisted parameterized SQL (`$1`/`?`), or sync rules directly to `@pallattu/table` and `@pallattu/data` with zero cross-package dependencies:

```ts
import {
  PallattuQuery,
  compileToSql,
  createRowFilterPredicate,
  registerPallattuQueryElement,
  toTableColumnFilters,
  type QueryFieldSchema,
} from '@pallattu/query';

const schema: QueryFieldSchema[] = [
  { name: 'status', label: 'Status', type: 'enum', column: 'orders.status', options: [{ value: 'open', label: 'Open' }] },
  { name: 'amount', label: 'Amount', type: 'number', column: 'orders.amount' },
];

const query = new PallattuQuery('#query-host', {
  schema,
  onChange: (ev) => {
    const { sql, params } = compileToSql(ev.ast, schema, { dialect: 'postgres' });
    const tableFilters = toTableColumnFilters(ev.ast, schema);
    if (!tableFilters.lossy) {
      // Pass tableFilters.columnFilters directly to PallattuTable.setColumnFilters(...)
      console.log('SQL:', sql, params, tableFilters.columnFilters);
    } else {
      const predicate = createRowFilterPredicate(ev.ast, schema);
      console.log('Fallback row predicate:', predicate);
    }
  },
});

registerPallattuQueryElement();
```

---

## 17. Import Change Review & Structured Approval Diffs (`@pallattu/diff`)

Compare incoming import rows or config revisions against existing records, review changes side by side, and selectively merge approved updates:

```ts
import {
  PallattuDiff,
  applyTableDiffDecisions,
  diffTable,
  registerPallattuDiffElement,
} from '@pallattu/diff';

const existingRows = [
  { id: 'SKU-101', name: 'Cloud Starter', price: 49 },
  { id: 'SKU-102', name: 'Legacy Add-on', price: 29 },
];
const importedRows = [
  { id: 'SKU-101', name: 'Cloud Starter', price: 59 },
  { id: 'SKU-103', name: 'Enterprise SLA', price: 499 },
];

const diff = diffTable(existingRows, importedRows, { keyField: 'id' });

const viewer = new PallattuDiff('#diff-host', {
  diff,
  layout: 'side-by-side',
  showApprovals: true,
  onDecisionChange: (ev) => {
    const mergedRows = applyTableDiffDecisions(existingRows, diff, ev.decisions);
    console.log('Merged rows after approvals:', mergedRows);
  },
});

registerPallattuDiffElement();
```

---

## 18. Multi-Step Onboarding Wizard & Draft Persistence (`@pallattu/forms`)

Render a multi-step enterprise onboarding wizard with conditional fields, repeatable member rows, localized currency formatting, async username checks, and local draft autosave:

```ts
import {
  FORMS_SCHEMA_VERSION,
  PallattuForm,
  parseFormDraft,
  registerPallattuFormElement,
  serializeFormDraft,
  type FormSchema,
} from '@pallattu/forms';

const schema: FormSchema = {
  schemaVersion: FORMS_SCHEMA_VERSION,
  title: 'Workspace Onboarding',
  steps: [
    {
      id: 'account',
      title: 'Account Details',
      fields: [
        {
          name: 'accountType',
          label: 'Account Type',
          type: 'select',
          required: true,
          defaultValue: 'personal',
          options: [
            { value: 'personal', label: 'Personal' },
            { value: 'business', label: 'Business' },
          ],
        },
        {
          name: 'companyName',
          label: 'Company Name',
          type: 'text',
          required: true,
          visibleWhen: { field: 'accountType', op: 'eq', value: 'business' },
        },
      ],
    },
    {
      id: 'team',
      title: 'Team & Budget',
      fields: [
        { name: 'budget', label: 'Monthly Budget', type: 'currency', currency: 'USD', min: 100 },
        {
          name: 'members',
          label: 'Team Members',
          type: 'array',
          minItems: 1,
          items: [{ name: 'email', label: 'Member Email', type: 'email', required: true }],
        },
      ],
    },
  ],
};

const savedJson = localStorage.getItem('onboarding-draft');
const restoredDraft = savedJson ? parseFormDraft(savedJson) : null;

const form = new PallattuForm(document.getElementById('form-host')!, {
  schema,
  initialValues: restoredDraft?.values,
  stepIndex: restoredDraft?.stepIndex ?? 0,
  onDraftSave: (draft) => localStorage.setItem('onboarding-draft', serializeFormDraft(draft)),
  onSubmit: ({ values }) => {
    localStorage.removeItem('onboarding-draft');
    console.log('Submitted onboarding:', values);
  },
});

registerPallattuFormElement();
```

---

## 19. Enterprise Grid Ergonomics, Collapsible Header Groups & Async Remote Set Filters (`@pallattu/table`)

Compose proportional `flex` columns, column locks (`lockPosition`, `lockPinned`, `lockVisible`), multi-tier collapsible header bands (`columnGroups`, `columnGroupShow`), conditional/cascading row selection (`isRowSelectable`, `groupSelectsChildren`), pointer drag cell ranges with smart series fill, imperative scroll/group controls, and async `remoteRowSource.getDistinctValues` Set Filter loading:

```ts
import { PallattuTable } from '@pallattu/table';

const localGrid = new PallattuTable(document.getElementById('ergonomics-grid')!, {
  rows: [
    { id: 'A-1', region: 'North', status: 'Active', q1: 100, q2: 120, h1Total: 220, notes: 'Renewal Q2' },
    { id: 'A-2', region: 'North', status: 'Locked', q1: 80, q2: 90, h1Total: 170, notes: 'Frozen contract' },
    { id: 'A-3', region: 'South', status: 'Active', q1: 140, q2: 160, h1Total: 300, notes: 'Expansion target' },
  ],
  rowKey: 'id',
  selectable: true,
  groupBy: 'region',
  groupSelectsChildren: true,
  isRowSelectable: (row) => row.status !== 'Locked',
  editable: true,
  columnGroups: [
    { id: 'Revenue/H1', label: 'H1 Breakdown', collapsible: true, defaultCollapsed: false },
  ],
  columns: [
    { key: 'id', label: 'ID', width: 90, lockPosition: 'left', lockPinned: true, lockVisible: true },
    { key: 'q1', label: 'Q1', group: ['Revenue', 'H1'], width: 100, columnGroupShow: 'open' },
    { key: 'q2', label: 'Q2', group: ['Revenue', 'H1'], width: 100, columnGroupShow: 'open' },
    { key: 'h1Total', label: 'H1 Total', group: ['Revenue', 'H1'], width: 110, columnGroupShow: 'closed' },
    { key: 'notes', label: 'Notes', flex: 1, minWidth: 140 },
  ],
});

// Imperative navigation and group controls
localGrid.collapseAllGroups();
localGrid.setGroupExpanded('North', true);
localGrid.toggleColumnGroup('Revenue/H1');
localGrid.scrollToRow('A-3', 'center');

// Remote Set Filter distinct value loading with AbortSignal
const remoteGrid = new PallattuTable(document.getElementById('remote-set-grid')!, {
  rows: [],
  rowKey: 'id',
  columnFilters: true,
  filterPopovers: true,
  columns: [
    { key: 'id', label: 'ID', width: 100 },
    { key: 'region', label: 'Region', width: 140, filterType: 'set' },
  ],
  remoteRowSource: {
    blockSize: 100,
    getRows: async ({ startRow, endRow, columnFilters, signal }) => {
      const res = await fetch('/api/orders/query', {
        method: 'POST',
        body: JSON.stringify({ startRow, endRow, columnFilters }),
        signal,
      });
      return res.json();
    },
    getDistinctValues: async ({ columnKey, searchQuery, columnFilters, filterSearch, signal }) => {
      const res = await fetch('/api/orders/distinct', {
        method: 'POST',
        body: JSON.stringify({ columnKey, searchQuery, columnFilters, filterSearch }),
        signal,
      });
      return res.json(); // e.g. [{ value: 'North', count: 420 }, { value: 'South', count: 310 }]
    },
  },
});
```

---

## 20. Single-Chart Subpath Bundle (`@pallattu/charts/pie` + `PallattuChartCore`)

Import only the chart family you need instead of pulling all 33 renderers into your app bundle (`@pallattu/charts/pie` measures `24.09 kB` ESM gzipped with shared core chunks vs `140.44 kB` ESM gzipped for the full root bundle):

```ts
import { createDonutChart } from '@pallattu/charts/pie';
import { PallattuChartCore } from '@pallattu/charts/core';
import { gaugeChartRenderers } from '@pallattu/charts/gauge';

// Option A: One-line family helper (bundles only core + pie/donut)
const donut = createDonutChart(document.getElementById('donut')!, {
  xField: 'segment',
  yField: 'revenue',
  valueFormat: 'currency',
  showLegend: true,
  data: [
    { segment: 'Enterprise', revenue: 420000 },
    { segment: 'Mid-Market', revenue: 260000 },
    { segment: 'Self-Serve', revenue: 145000 },
  ],
});

// Option B: Compose two specific families with PallattuChartCore
const gauge = new PallattuChartCore(
  document.getElementById('gauge')!,
  {
    type: 'gauge',
    gauge: { value: 84, max: 100, target: 80 },
    data: [],
  },
  { renderers: gaugeChartRenderers }
);
```

---

## 21. Declarative Flow DSL, Diagram Shapes & Class/ER Schemas (`@pallattu/flow/dsl`)

Parse declarative text diagrams (flowcharts, state machines, ER schemas, UML class diagrams, architectures, and mindmaps) into a validated, group-laid-out `FlowGraphConfig` and round-trip visual edits back into DSL text or JSON (`@pallattu/flow/dsl` is an optional subpath excluded from the root `@pallattu/flow` bundle):

```ts
import { PallattuFlow } from '@pallattu/flow';
import { parseFlowDsl, serializeFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(`
  flow LR
  group intake "Intake Layer" {
    start([Receive Order])::trigger
    db[(Orders DB)]::storage
  }
  gate{Amount > $1,000?}
  done((Fulfill))

  start --> db -->|validated| gate
  gate -.->|review| done
`);

const flow = new PallattuFlow(document.getElementById('flow-dsl')!, {
  nodes: parsed.config.nodes,
  edges: parsed.config.edges,
  groups: parsed.config.groups,
  direction: parsed.config.direction,
  showMinimap: true,
});

// Round-trip canvas edits back into Flow DSL text
const updatedDsl = serializeFlowDsl({
  schemaVersion: 1,
  direction: parsed.config.direction,
  ...flow.getState(),
});
```

---

## 22. Sequence Diagrams, Swimlanes, Org Charts & Fullscreen Mode (`@pallattu/flow`)

Render sequence interaction diagrams (`sequenceDiagram` / `FlowSequenceDiagram`), swimlane process bands (`layoutMode: 'swimlane'`), and top-to-bottom org charts (`orgchart`) with a WCAG-accessible fullscreen toolbar toggle:

```ts
import { PallattuFlow, buildSequenceSvgMarkup } from '@pallattu/flow';
import { parseFlowDsl } from '@pallattu/flow/dsl';

const seq = parseFlowDsl(`
  sequenceDiagram
  actor user as "Browser User"
  service gateway "API Gateway"
  database db as "Orders DB"
  user ->>+ gateway: POST /checkout
  gateway ->>+ db: Insert order
  db -->>- gateway: orderId
  gateway -->>- user: 201 Created
`);

const flow = new PallattuFlow(document.getElementById('flow-seq')!, {
  nodes: [],
  edges: [],
  sequence: seq.config.sequence,
  showFullscreen: true,
  onFullscreenChange: (active) => console.log('Fullscreen active:', active),
});

// Standalone sequence SVG export
const svg = buildSequenceSvgMarkup(seq.config.sequence!, { theme: 'light' });
```

---

## 23. Git Branch & Release Commit Graphs (`@pallattu/flow`)

Render branch tracks, release tags, merges, cherry-picks, and highlighted/reverted commits from `gitgraph` DSL or JSON:

```ts
import { PallattuFlow, buildGitGraphSvgMarkup } from '@pallattu/flow';
import { parseFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(`
  gitgraph LR
  commit id: "c1" msg: "Init" tag: "v0.1"
  branch develop order: 1
  commit id: "c2" msg: "API core" type: HIGHLIGHT
  checkout main
  merge develop id: "c3" tag: "v1.0"
`);

const flow = new PallattuFlow(document.getElementById('flow-git')!, {
  nodes: [],
  edges: [],
  gitGraph: parsed.config.gitGraph,
});

const svg = buildGitGraphSvgMarkup(parsed.config.gitGraph!, { theme: 'light' });
```

---

## 24. Timeline & Milestone Roadmaps (`@pallattu/flow`)

Render chronological phase sections, period milestone pills, and stacked deliverable cards from `timeline` DSL or JSON:

```ts
import { PallattuFlow, buildTimelineSvgMarkup } from '@pallattu/flow';
import { parseFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(`
  timeline
  title Engineering Release Roadmap
  section Foundations
    Q1 : Schema Engine : Async Query
    Q2 : PDF/PPTX Export
  section Visual Studio
    Q3 : Sequence & Swimlane
    Q4 : Git & Timeline DSL
`);

const flow = new PallattuFlow(document.getElementById('flow-timeline')!, {
  nodes: [],
  edges: [],
  timeline: parsed.config.timeline,
});

const svg = buildTimelineSvgMarkup(parsed.config.timeline!, { theme: 'light' });
```

---

## 25. User Journey Maps (`@pallattu/flow`)

Render stage headers, task cards with `1-5` satisfaction ratings, actor badges, and sentiment curves from `journey` DSL or JSON:

```ts
import { PallattuFlow, buildJourneySvgMarkup } from '@pallattu/flow';
import { parseFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(`
  journey
  title Customer Onboarding Journey
  section Discovery
    Find API Docs: 5: Developer
    Compare Pricing: 3: Developer, Buyer
  section Activation
    Configure SAML: 2: Admin
    Deploy First Chart: 5: Developer, Admin
`);

const flow = new PallattuFlow(document.getElementById('flow-journey')!, {
  nodes: [],
  edges: [],
  journey: parsed.config.journey,
});

const svg = buildJourneySvgMarkup(parsed.config.journey!, { theme: 'light' });
```

---

## 26. C4 Context, Container & Component Architecture Diagrams (`@pallattu/flow`)

Compile `c4` / `c4context` / `c4container` / `c4component` DSL scripts with boundaries, actors, containers, databases, queues, and sync/async relationships into interactive `PallattuFlow` nodes and groups:

```ts
import { PallattuFlow } from '@pallattu/flow';
import { parseFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(`
  c4 TB
  title Online Ordering Architecture
  person(customer, "Customer", "Places orders")
  system_boundary(orders, "Ordering Platform") {
    container(web, "Web App", "TypeScript UI", "Catalog & cart")
    container(api, "Order API", "Node.js HTTPS", "Checkout logic")
    container_db(db, "Orders DB", "PostgreSQL", "Order ledger")
    container_queue(events, "Event Bus", "Async Queue", "Fulfillment stream")
  }
  system_ext(payment, "Payment Gateway", "HTTPS API", "Card settlement")
  rel(customer, web, "Browses", "HTTPS")
  rel(web, api, "Places order", "JSON")
  rel(api, db, "Persists", "SQL/TLS")
  rel_async(api, events, "OrderPlaced", "Async")
  rel(api, payment, "Charges card", "REST")
`);

const flow = new PallattuFlow(document.getElementById('flow-c4')!, {
  nodes: parsed.config.nodes,
  edges: parsed.config.edges,
  groups: parsed.config.groups,
  direction: parsed.config.direction,
});
```

---

## 27. Cloud & Kubernetes Deployment Topologies (`@pallattu/flow`)

Model VPCs, subnets, Kubernetes clusters, pods, firewalls, gateways, databases, caches, and object stores with built-in SVG icons via `deploy` DSL or JSON:

```ts
import { PallattuFlow } from '@pallattu/flow';
import { parseFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(`
  deploy LR
  title Cloud & Kubernetes Production Topology
  user(users, "End Users", "HTTPS")
  cdn(edge, "Edge CDN", "Global Anycast")
  vpc(prod_vpc, "Production VPC", "10.0.0.0/16") {
    cluster(k8s, "K8s Compute Cluster") {
      pod(api_pod, "API Pods x6", "2 vCPU / 4 GB")
    }
    db(pg, "Primary RDS", "Multi-AZ Postgres")
  }
  link(users, edge, "HTTPS")
  link(edge, api_pod, "Route", "gRPC")
  api_pod --> pg : SQL/TLS
`);

const flow = new PallattuFlow(document.getElementById('flow-deploy')!, {
  nodes: parsed.config.nodes,
  edges: parsed.config.edges,
  groups: parsed.config.groups,
  direction: parsed.config.direction,
});
```

---

## 28. Byte, Network Packet & Protocol Bit-Field Diagrams (`@pallattu/flow`)

Render RFC-style bit rulers, row byte/bit offsets, and word-wrapped header fields from `packet` DSL or JSON:

```ts
import { PallattuFlow, buildPacketSvgMarkup } from '@pallattu/flow';
import { parseFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(`
  packet
  title TCP Segment Header (RFC 9293)
  bits 32
  0-15: "Source Port"
  +16: "Destination Port"
  32-63: "Sequence Number"
  64-95: "Acknowledgment Number"
`);

const flow = new PallattuFlow(document.getElementById('flow-packet')!, {
  nodes: [],
  edges: [],
  packet: parsed.config.packet,
});

const svg = buildPacketSvgMarkup(parsed.config.packet!, { theme: 'light' });
```

---

## 29. BPMN 2.0 Process Diagrams (`@pallattu/flow`)

Model pools, swimlanes, start/intermediate/end event rings, XOR/AND/OR gateways, tasks, and dashed message flows from `bpmn` DSL or JSON:

```ts
import { PallattuFlow } from '@pallattu/flow';
import { parseFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(`
  bpmn LR
  title Order Fulfillment Process (BPMN 2.0)
  lane(intake, "Order Intake") {
    start_event(start, "Order Placed")
    user_task(review, "Review Credit", "Manual queue")
    xor_gateway(gw1, "Approved?")
  }
  lane(fulfill, "Warehouse") {
    service_task(reserve, "Reserve Stock", "Inventory API")
    end_event(shipped, "Order Shipped")
  }
  flow(start, review)
  flow(review, gw1)
  flow(gw1, reserve, "Yes")
  message_flow(reserve, shipped, "Dispatch")
`);

const flow = new PallattuFlow(document.getElementById('flow-bpmn')!, {
  nodes: parsed.config.nodes,
  edges: parsed.config.edges,
  groups: parsed.config.groups,
  layoutMode: parsed.config.layoutMode,
  direction: parsed.config.direction,
});
```

---

## 30. Block & Requirement Traceability Diagrams (`@pallattu/flow`)

Model system/security requirements, hardware design blocks, verification test cases, and `satisfies`/`verifies`/`derives`/`contains` traceability links from `req` DSL or JSON:

```ts
import { PallattuFlow } from '@pallattu/flow';
import { parseFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(`
  req TB
  package(sys_pkg, "ECU Safety System") {
    functional_req r_heartbeat "Telemetry Heartbeat" {
      id: REQ-101
      risk: High
      verifymethod: Test
    }
    block ecu_fw "Telemetry MCU" {
      target: Cortex-M4
    }
    test_case tc_hil "HIL Timing Suite" {
      runner: Bench Rig
    }
  }
  ecu_fw - satisfies -> r_heartbeat
  tc_hil - verifies -> r_heartbeat
`);

const flow = new PallattuFlow(document.getElementById('flow-req')!, {
  nodes: parsed.config.nodes,
  edges: parsed.config.edges,
  groups: parsed.config.groups,
  direction: parsed.config.direction,
});
```

---

## 31. Quadrant Priority Matrices (`@pallattu/flow`)

Plot 2x2 strategic prioritization items with labeled quadrant regions and axis endpoints from `quadrant` DSL or JSON:

```ts
import { PallattuFlow, buildQuadrantSvgMarkup } from '@pallattu/flow';
import { parseFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(`
  quadrant
  title Engineering Roadmap Prioritization
  x-axis Low Effort --> High Effort
  y-axis Low Impact --> High Impact
  quadrant-1 Strategic Bets
  quadrant-2 Quick Wins
  quadrant-3 Fill-Ins
  quadrant-4 Re-evaluate
  CSV Export Fix: [0.22, 0.86]
  SSO OIDC Support: [0.76, 0.84]
`);

const flow = new PallattuFlow(document.getElementById('flow-quadrant')!, {
  nodes: [],
  edges: [],
  quadrant: parsed.config.quadrant,
});

const svg = buildQuadrantSvgMarkup(parsed.config.quadrant!, { theme: 'light' });
```

---

## 32. UML Use-Case Diagrams (`@pallattu/flow`)

Model actors, system boundary frames, oval use-case nodes, and `uses`/`include`/`extend`/`generalizes` relationships from `usecase` DSL or JSON:

```ts
import { PallattuFlow } from '@pallattu/flow';
import { parseFlowDsl } from '@pallattu/flow/dsl';

const parsed = parseFlowDsl(`
  usecase LR
  actor(shopper, "Shopper", "Web browser")
  system(storefront, "Ordering Platform") {
    usecase(uc_checkout, "Checkout Cart")
    usecase(uc_auth, "Sign In (OAuth2)")
    usecase(uc_promo, "Apply Coupon")
  }
  uses(shopper, uc_checkout)
  include(uc_checkout, uc_auth)
  extend(uc_promo, uc_checkout)
`);

const flow = new PallattuFlow(document.getElementById('flow-usecase')!, {
  nodes: parsed.config.nodes,
  edges: parsed.config.edges,
  groups: parsed.config.groups,
  direction: parsed.config.direction,
});
```

---

## 33. Embedding Diagrams in Markdown (`@pallattu/flow/markdown`)

Render fenced `pallattu-flow`, `pflow`, or `pallattu-flow-json` code blocks directly into standalone SVG markup, `<pallattu-flow>` elements, or interactive `PallattuFlow` canvases with zero runtime dependencies:

```ts
import {
  markdownItPallattuFlow,
  remarkPallattuFlow,
  renderFlowBlockToHtml,
  renderFlowBlockToSvg,
  renderFlowBlocks,
} from '@pallattu/flow/markdown';

// Headless SVG rendering in Node or Edge runtimes (supports all 19 DSL types and JSON)
const svg = renderFlowBlockToSvg(
  `sequence
actor shopper "Shopper"
service api "Order API"
shopper ->> api: Submit Order`,
  { theme: 'light' }
);

// HTML wrapper (static <figure> SVG or <pallattu-flow> Web Component)
const wcHtml = renderFlowBlockToHtml('flow LR\na([Start]) --> b[Finish]', {
  mode: 'web-component',
  theme: 'dark',
  height: 360,
});

// Client-side DOM hydration of rendered Markdown HTML
const hydrated = renderFlowBlocks(document.querySelector('#docs-body'), {
  mode: 'interactive',
  theme: 'auto',
  height: 360,
});

// Unified / remark and markdown-it adapters (no external package imports required)
const remarkTransform = remarkPallattuFlow({ theme: 'light' });
void [svg, wcHtml, hydrated, remarkTransform, markdownItPallattuFlow];
```






