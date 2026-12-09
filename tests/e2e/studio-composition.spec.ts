import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Studio: Page composition, narrow layouts, and paginated output', () => {
  test('renders collapsible sections, custom narrow order without mutating desktop coordinates, paginated print preview, and persists across JSON reload in packed consumer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/studio.html`);

    await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig } = await import('@pallattu/deck');
      const host = document.createElement('div');
      host.id = 'studio-composition-host';
      host.style.cssText = 'width:1120px;height:900px;';
      document.body.appendChild(host);

      const rows = [
        { quarter: '2026-Q1', region: 'North America', revenue: 110000 },
        { quarter: '2026-Q1', region: 'EMEA', revenue: 85000 },
        { quarter: '2026-Q2', region: 'North America', revenue: 125000 },
        { quarter: '2026-Q2', region: 'EMEA', revenue: 95000 },
      ];

      const deck = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'comp_sales',
            name: 'Sales',
            schema: [
              { name: 'quarter', type: 'string', label: 'Quarter' },
              { name: 'region', type: 'string', label: 'Region' },
              { name: 'revenue', type: 'number', label: 'Revenue' },
            ],
            rows,
          },
        ],
        config: createDefaultConfig({
          id: 'composition-packed-demo',
          title: 'Board Packet',
          sections: [
            { id: 'sec-summary', title: 'Executive Summary', order: 0, collapsible: true },
            { id: 'sec-perf', title: 'Regional Performance', order: 1, collapsible: true },
            {
              id: 'sec-appendix',
              title: 'Audit Appendix',
              order: 2,
              collapsible: true,
              pageBreakBefore: true,
            },
          ],
          narrowLayout: [
            { widgetId: 'comp-kpi', order: 0 },
            { widgetId: 'comp-chart', order: 1 },
            { widgetId: 'comp-table', order: 2 },
            { widgetId: 'comp-note', order: 3, hidden: true },
          ],
          pagination: {
            pageSize: 'letter',
            orientation: 'portrait',
            repeatHeader: '{{title}} | Page {{page}} of {{pageCount}}',
            repeatFooter: 'Pallattu Packet | Page {{page}} of {{pageCount}}',
            maxRowsPerPage: 8,
            showPageNumbers: true,
          },
          widgets: [
            {
              id: 'comp-kpi',
              type: 'kpi',
              title: 'Total Revenue',
              sectionId: 'sec-summary',
              position: { x: 0, y: 0, w: 4, h: 2 },
              query: {
                datasetId: 'comp_sales',
                aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
              },
              options: { yField: 'revenue', valueFormat: 'currency' },
            },
            {
              id: 'comp-note',
              type: 'text',
              title: 'Executive Note',
              sectionId: 'sec-summary',
              position: { x: 4, y: 0, w: 8, h: 2 },
              options: { content: 'Hidden on narrow viewports.' },
            },
            {
              id: 'comp-chart',
              type: 'chart',
              title: 'Quarterly Revenue',
              sectionId: 'sec-perf',
              position: { x: 0, y: 2, w: 12, h: 4 },
              query: {
                datasetId: 'comp_sales',
                groupBy: ['quarter'],
                aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
                sort: [{ field: 'quarter', direction: 'asc' }],
              },
              options: { chartType: 'bar', xField: 'quarter', yField: 'revenue', valueFormat: 'currency' },
            },
            {
              id: 'comp-table',
              type: 'table',
              title: 'Order Audit',
              sectionId: 'sec-appendix',
              position: { x: 0, y: 6, w: 12, h: 4 },
              query: { datasetId: 'comp_sales' },
              options: { searchable: true },
            },
          ],
        }),
      }).mount(host);

      (window as unknown as { __COMP_DECK__: unknown; __COMP_ROWS__: unknown }).__COMP_DECK__ =
        deck;
      (window as unknown as { __COMP_ROWS__: unknown }).__COMP_ROWS__ = rows;
    });

    const host = page.locator('#studio-composition-host');

    // 1. Sections render with headers and collapse/expand cleanly
    await expect(host.locator('[data-pd-section-id="sec-summary"]')).toBeVisible();
    await expect(host.locator('[data-pd-section-id="sec-perf"]')).toBeVisible();
    await expect(host.locator('[data-pd-section-id="sec-appendix"]')).toBeVisible();
    await expect(host.locator('[data-widget-id="comp-note"]')).toBeVisible();

    const summaryToggle = host.locator('[data-pd-section-toggle="sec-summary"]');
    await expect(summaryToggle).toHaveAttribute('aria-expanded', 'true');
    await summaryToggle.click();
    await expect(summaryToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(host.locator('[data-widget-id="comp-kpi"]')).toHaveCount(0);
    await summaryToggle.click();
    await expect(host.locator('[data-widget-id="comp-kpi"]')).toBeVisible();

    // 2. Switch to Narrow viewport: applies custom narrowLayout order and hides comp-note
    await host.locator('[data-pd-viewport-btn="narrow"]').click();
    await expect(host.locator('.pd-root')).toHaveAttribute('data-pd-viewport', 'narrow');
    await expect(host.locator('[data-widget-id="comp-note"]')).toHaveCount(0);
    const narrowIdsView = await host
      .locator('.pd-grid > .pd-widget')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-widget-id')));
    expect(narrowIdsView).toEqual(['comp-kpi', 'comp-chart', 'comp-table']);

    // 3. Reorder in edit mode on Narrow without mutating desktop widget.position
    await host.getByRole('button', { name: 'Edit Dashboard' }).click();
    await expect(host.locator('[data-widget-id="comp-note"]')).toBeVisible();
    await expect(
      host.locator('[data-widget-id="comp-note"] [data-pd-conditional-hidden="true"]')
    ).toContainText('Hidden on narrow screens');
    await host.locator('[data-pd-narrow-up="comp-chart"]').click();
    const narrowIdsEdit = await host
      .locator('.pd-grid > .pd-widget')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-widget-id')));
    expect(narrowIdsEdit).toEqual(['comp-chart', 'comp-kpi', 'comp-table', 'comp-note']);

    // Verify desktop widget positions were NOT mutated
    const desktopPositions = await page.evaluate(() => {
      const d = (
        window as unknown as {
          __COMP_DECK__: { exportConfig: () => { widgets: Array<{ id: string; position: unknown }> } };
        }
      ).__COMP_DECK__;
      return d.exportConfig().widgets.map((w) => ({ id: w.id, position: w.position }));
    });
    expect(desktopPositions).toEqual([
      { id: 'comp-kpi', position: { x: 0, y: 0, w: 4, h: 2 } },
      { id: 'comp-note', position: { x: 4, y: 0, w: 8, h: 2 } },
      { id: 'comp-chart', position: { x: 0, y: 2, w: 12, h: 4 } },
      { id: 'comp-table', position: { x: 0, y: 6, w: 12, h: 4 } },
    ]);

    // Check Inspector Section & Pagination block
    await host.locator('[data-widget-id="comp-kpi"]').click();
    await expect(host.locator('[data-pd-composition-section="true"]')).toBeVisible();
    await expect(host.locator('[data-pd-widget-section="true"]')).toHaveValue('sec-summary');
    await host.getByRole('button', { name: 'Done Editing' }).click();

    // Switch back to Auto/Desktop and toggle Page Break Preview
    await host.locator('[data-pd-viewport-btn="desktop"]').click();
    await host.locator('[data-pd-print-preview-toggle="true"]').click();
    await expect(host.locator('.pd-print-preview[data-pd-print-preview="true"]')).toBeVisible();
    await expect(host.locator('.pd-print-sheet')).toHaveCount(2);
    await expect(host.locator('[data-pd-print-page="1"] [data-pd-print-header="true"]')).toContainText(
      'Board Packet | Page 1 of 2'
    );
    await expect(host.locator('[data-pd-print-page="2"] [data-pd-print-header="true"]')).toContainText(
      'Board Packet | Page 2 of 2'
    );
    await expect(host.locator('[data-pd-print-page="2"] [data-pd-print-footer="true"]')).toContainText(
      'Pallattu Packet | Page 2 of 2'
    );
    await expect(host.locator('[data-pd-page-break="true"]')).toContainText('Page Break');
    await expect(
      host.locator('[data-pd-print-page="1"] [data-widget-id="comp-chart"]')
    ).toBeVisible();
    await expect(
      host.locator('[data-pd-print-page="2"] [data-widget-id="comp-table"]')
    ).toBeVisible();

    // 4. Export JSON and reload in a fresh PallattuDeck, preserving sections + narrow reorder
    await page.evaluate(async () => {
      const { PallattuDeck } = await import('@pallattu/deck');
      const w = window as unknown as {
        __COMP_DECK__: { exportConfigJSON: () => string; destroy: () => void };
        __COMP_ROWS__: unknown[];
      };
      const json = w.__COMP_DECK__.exportConfigJSON();
      w.__COMP_DECK__.destroy();
      document.getElementById('studio-composition-host')?.remove();

      const fresh = document.createElement('div');
      fresh.id = 'studio-composition-host';
      fresh.style.cssText = 'width:1120px;height:900px;';
      document.body.appendChild(fresh);

      w.__COMP_DECK__ = new PallattuDeck({
        config: json,
        mode: 'view',
        datasets: [
          {
            id: 'comp_sales',
            name: 'Sales',
            rows: w.__COMP_ROWS__ as Record<string, unknown>[],
          },
        ],
      }).mount(fresh);
    });

    await host.locator('[data-pd-viewport-btn="narrow"]').click();
    const reloadedNarrowIds = await host
      .locator('.pd-grid > .pd-widget')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-widget-id')));
    expect(reloadedNarrowIds).toEqual(['comp-chart', 'comp-kpi', 'comp-table']);

    expect(errors).toEqual([]);
  });

  test('renders live #studio/page-composition playground demo cleanly in light and dark themes', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}/#studio/page-composition`);
    const stage = page.locator('#deck-mount');

    await expect(stage.locator('[data-pd-composition-bar="true"]')).toBeVisible();
    await expect(stage.locator('[data-pd-section-id="sec-summary"]')).toBeVisible();
    await expect(stage.locator('[data-pd-section-id="sec-appendix"]')).toBeVisible();

    await stage.locator('[data-pd-viewport-btn="narrow"]').click();
    await expect(stage.locator('[data-widget-id="comp-note"]')).toHaveCount(0);

    await stage.locator('[data-pd-viewport-btn="desktop"]').click();
    await stage.locator('[data-pd-print-preview-toggle="true"]').click();
    await expect(stage.locator('.pd-print-sheet')).toHaveCount(2);

    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(stage.locator('.pd-print-sheet')).toHaveCount(2);

    expect(errors).toEqual([]);
  });
});
