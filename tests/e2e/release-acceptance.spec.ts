import { DatabaseSync } from 'node:sqlite';
import { expect, test } from '@playwright/test';
import {
  QUERY_SCHEMA_VERSION,
  compileToSql,
  evaluateQueryAst,
  type QueryAst,
  type QueryFieldSchema,
} from '../../packages/query/src/index.js';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Release Acceptance Workflow (Ingest -> Query -> Table/Charts -> Studio Save/Reopen -> Export)', () => {
  test('maintains end-to-end consistency across CSV ingest, SQLite/local query parity, Studio save/reopen, and PDF/PPTX export', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    const csvText = [
      'id,region,code,timestamp,amount',
      'R1,North,A_1,2026-03-10T09:00:00Z,120',
      'R2,north,A_2,2026-03-10T15:30:00Z,80',
      'R3,North,A93,2026-03-11T10:00:00Z,250',
      'R4,South,B_1,2026-03-11T14:00:00Z,400',
    ].join('\n');

    // 1. Ingest CSV in browser and verify local vs SQLite query parity
    const querySchema: QueryFieldSchema[] = [
      { name: 'region', label: 'Region', type: 'string' },
      { name: 'code', label: 'Code', type: 'string' },
      { name: 'amount', label: 'Amount', type: 'number' },
      { name: 'timestamp', label: 'Timestamp', type: 'date' },
    ];
    const queryAst: QueryAst = {
      schemaVersion: QUERY_SCHEMA_VERSION,
      root: {
        id: 'root',
        kind: 'group',
        combinator: 'and',
        children: [
          { id: 'r1', kind: 'rule', field: 'region', operator: 'eq', value: 'north' },
          { id: 'r2', kind: 'rule', field: 'code', operator: 'contains', value: 'A_' },
        ],
      },
    };

    const ingested = await page.evaluate(
      async ({ csv, ast, schema }) => {
        const { parseDelimitedText } = await import('/packages/ingest/src/index.ts');
        const { evaluateQueryAst: evalLocal } = await import('/packages/query/src/index.ts');
        const parsed = parseDelimitedText(csv);
        const rows = parsed.rows.map((r) => ({
          id: String(r.record.id),
          region: String(r.record.region),
          code: String(r.record.code),
          timestamp: String(r.record.timestamp),
          amount: Number(r.record.amount),
        }));
        const matched = evalLocal(ast, rows, schema);
        return { rows, matchedIds: matched.map((r) => r.id) };
      },
      { csv: csvText, ast: queryAst, schema: querySchema }
    );

    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE orders (id TEXT, region TEXT, code TEXT, timestamp TEXT, amount REAL)');
    const ins = db.prepare('INSERT INTO orders VALUES (?, ?, ?, ?, ?)');
    for (const r of ingested.rows) {
      ins.run(r.id, r.region, r.code, r.timestamp, r.amount);
    }
    const compiled = compileToSql(queryAst, querySchema, { dialect: 'sqlite' });
    const sqlRows = db
      .prepare(`SELECT id FROM orders WHERE ${compiled.sql} ORDER BY id ASC`)
      .all(...(compiled.params as Array<string | number | null>)) as Array<{ id: string }>;
    db.close();

    const localIds = evaluateQueryAst(queryAst, ingested.rows, querySchema).map((r) => r.id);
    expect(ingested.matchedIds).toEqual(['R1', 'R2']);
    expect(localIds).toEqual(ingested.matchedIds);
    expect(sqlRows.map((r) => r.id)).toEqual(ingested.matchedIds);

    // 2. Render Studio dashboard, verify Table + Charts agree, Save & Reopen, verify interactions, and Export PDF + PPTX
    const workflowResult = await page.evaluate(async (rows) => {
      const { PallattuDeck, createDefaultConfig, serializeDeckConfig } = await import(
        '/packages/deck/src/index.ts'
      );
      const { buildExportDocumentFromDeckSnapshot } = await import('/packages/export/src/index.ts');
      const { exportPdfAsync } = await import('/packages/export/src/pdf.ts');
      const { exportPptx } = await import('/packages/export/src/pptx.ts');

      const config = createDefaultConfig({
        id: 'release-acceptance',
        title: 'Release Acceptance',
        widgets: [
          {
            id: 'w-bar',
            type: 'chart',
            title: 'Total by Day',
            position: { x: 0, y: 0, w: 6, h: 4 },
            query: {
              datasetId: 'orders',
              groupBy: ['region'],
              aggregations: [{ field: 'amount', op: 'sum', as: 'totalAmount' }],
            },
            options: {
              chartType: 'bar',
              xField: 'region',
              yField: 'totalAmount',
            },
          },
          {
            id: 'w-cal',
            type: 'chart',
            title: 'Activity Calendar',
            position: { x: 6, y: 0, w: 6, h: 4 },
            datasetId: 'orders',
            options: {
              chartType: 'calendarHeatmap',
              calendarHeatmap: { dateField: 'timestamp', valueField: 'amount' },
            },
          },
          {
            id: 'w-tbl',
            type: 'table',
            title: 'Orders',
            position: { x: 0, y: 4, w: 12, h: 4 },
            datasetId: 'orders',
            options: {
              selectable: 'single',
              rowSelectionMode: 'single',
              groupSelectsChildren: true,
              searchable: false,
              exportable: false,
              columnGroups: [{ id: 'grp-key', label: 'Identity', collapsible: true }],
              columns: [
                { key: 'id', label: 'ID', width: 80, group: 'grp-key', columnGroupShow: 'always' },
                { key: 'region', label: 'Region', width: 100, group: 'grp-key', columnGroupShow: 'open' },
                { key: 'timestamp', label: 'Timestamp', width: 180 },
                { key: 'amount', label: 'Amount', width: 90 },
              ],
            },
          },
        ],
      });

      const host = document.createElement('div');
      host.id = 'release-accept-host';
      host.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:10000;overflow:auto;padding:12px;';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const deck1 = new PallattuDeck({
        config,
        datasets: [{ id: 'orders', rows }],
        mode: 'view',
      }).mount(host);

      const savedJson = serializeDeckConfig(deck1.exportConfig());
      deck1.destroy();
      host.innerHTML = '';

      const deck2 = new PallattuDeck({
        config: savedJson,
        datasets: [{ id: 'orders', rows }],
        mode: 'view',
      }).mount(host);
      (window as unknown as Record<string, unknown>).__acceptDeck = deck2;

      // Export reopened dashboard snapshot to PDF and PPTX
      const totalAmt = rows.reduce((sum, r) => sum + Number(r.amount), 0);
      const exportDoc = buildExportDocumentFromDeckSnapshot({
        title: deck2.exportConfig().title,
        pages: [{ id: 'p1', title: 'Acceptance Summary' }],
        widgets: [
          {
            id: 'w-tbl',
            title: 'Orders',
            type: 'table',
            pageId: 'p1',
            position: { x: 0, y: 0, w: 12, h: 4 },
            table: {
              columns: [
                { key: 'id', label: 'ID' },
                { key: 'region', label: 'Region' },
                { key: 'amount', label: 'Amount', align: 'right', format: 'currency' },
              ],
              rows,
              totalsRow: { id: 'Total', region: '', amount: totalAmt },
            },
          },
        ],
      });
      const pdf = await exportPdfAsync(exportDoc);
      const pptx = exportPptx(exportDoc);

      const barRectCount = host.querySelectorAll('[data-widget-id="w-bar"] svg rect').length;
      const tableRowCount = host.querySelectorAll('[data-widget-id="w-tbl"] [data-pt-row-key]').length;
      const pdfHeader = String.fromCharCode(...pdf.bytes.slice(0, 5));
      const pptxHeader = String.fromCharCode(...pptx.bytes.slice(0, 2));

      return {
        barRectCount,
        tableRowCount,
        pdfBytes: pdf.bytes.byteLength,
        pptxBytes: pptx.bytes.byteLength,
        pdfHeader,
        pptxHeader,
      };
    }, ingested.rows);

    expect(workflowResult.tableRowCount).toBe(4);
    expect(workflowResult.barRectCount).toBeGreaterThanOrEqual(2);
    expect(workflowResult.pdfHeader).toBe('%PDF-');
    expect(workflowResult.pptxHeader).toBe('PK');
    expect(workflowResult.pdfBytes).toBeGreaterThan(500);
    expect(workflowResult.pptxBytes).toBeGreaterThan(1000);

    // Verify reopened Table single-select + columnGroups + Calendar cross-filter
    const host = page.locator('#release-accept-host');
    const tbl = host.locator('[data-widget-id="w-tbl"]');
    await expect(tbl.locator('[role="grid"]')).toHaveAttribute('aria-multiselectable', 'false');
    await expect(tbl.locator('[data-pt-col-group-toggle="grp-key"]')).toBeVisible();

    await host.locator('[data-widget-id="w-cal"] [data-pc-calendar-day="2026-03-10"]').click();
    await expect(tbl.locator('[data-pt-row-key]')).toHaveCount(2);
    await expect(tbl).toContainText('R1');
    await expect(tbl).toContainText('R2');
    await expect(tbl).not.toContainText('R4');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
