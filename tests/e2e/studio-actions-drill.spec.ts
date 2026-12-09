import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Studio: Configurable dashboard actions and drill paths', () => {
  test('drills from quarterly chart into order-detail page with mapped filter & origin context, supports back/reset modes, and round-trips JSON in packed consumer', async ({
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
      host.id = 'studio-actions-host';
      host.style.cssText = 'width:1080px;height:720px;';
      document.body.appendChild(host);

      const rows = [
        { orderId: 'ORD-101', quarter: 'Q1', region: 'North America', customer: 'Northstar', revenue: 42000 },
        { orderId: 'ORD-102', quarter: 'Q3', region: 'North America', customer: 'Redwood', revenue: 64000 },
        { orderId: 'ORD-103', quarter: 'Q3', region: 'EMEA', customer: 'Vitesse', revenue: 46000 },
        { orderId: 'ORD-104', quarter: 'Q3', region: 'EMEA', customer: 'Helios', revenue: 31000 },
        { orderId: 'ORD-105', quarter: 'Q4', region: 'EMEA', customer: 'NordicCloud', revenue: 49000 },
      ];

      const deck = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'orders_ds',
            name: 'Quarterly Orders',
            schema: [
              { name: 'orderId', type: 'string', label: 'Order ID' },
              { name: 'quarter', type: 'string', label: 'Quarter' },
              { name: 'region', type: 'string', label: 'Region' },
              { name: 'customer', type: 'string', label: 'Customer' },
              { name: 'revenue', type: 'number', label: 'Revenue' },
            ],
            rows,
          },
        ],
        config: createDefaultConfig({
          id: 'actions-drill-packed',
          title: 'Quarterly Sales Drill',
          pages: [
            { id: 'overview', title: 'Quarterly Overview' },
            { id: 'order-detail', title: 'Order Detail' },
          ],
          activePageId: 'overview',
          filterControls: [
            { id: 'fc-region', datasetId: 'orders_ds', field: 'region', label: 'Region', kind: 'select' },
          ],
          actions: [
            {
              id: 'drill-quarter',
              label: 'Open Order Detail',
              sourceWidgetId: 'q-chart',
              trigger: 'select',
              kind: 'navigatePage',
              targetPageId: 'order-detail',
              parameterMappings: [{ sourceField: 'quarter', targetField: 'quarter', operator: 'eq' }],
              filterScope: 'dataset',
              targetDatasetId: 'orders_ds',
              resetBehavior: 'restoreOrigin',
            },
          ],
          widgets: [
            {
              id: 'q-chart',
              type: 'chart',
              title: 'Revenue by Quarter',
              pageId: 'overview',
              position: { x: 0, y: 0, w: 12, h: 4 },
              query: {
                datasetId: 'orders_ds',
                groupBy: ['quarter'],
                aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
                sort: [{ field: 'quarter', direction: 'asc' }],
              },
              options: {
                chartType: 'bar',
                xField: 'quarter',
                yField: 'revenue',
                valueFormat: 'currency',
              },
            },
            {
              id: 'q-detail-table',
              type: 'table',
              title: 'Order Detail',
              pageId: 'order-detail',
              position: { x: 0, y: 0, w: 12, h: 5 },
              query: { datasetId: 'orders_ds' },
              options: { searchable: true },
            },
          ],
        }),
      });
      deck.mount(host);
      (window as unknown as Record<string, unknown>).__actionsDeck = deck;
    });

    const host = page.locator('#studio-actions-host');
    await host.scrollIntoViewIfNeeded();

    // Set an origin filter Region = EMEA before drilling into Q3
    await host.locator('.pd-filter-bar select').selectOption('EMEA');
    await expect(host.locator('.pd-toolbar')).toContainText('region: EMEA');

    // Select Q3 bar via keyboard Enter to navigate to Order Detail
    const q3Bar = host.locator('[data-widget-id="q-chart"] rect[role="button"][aria-label*="Q3"]').first();
    await q3Bar.focus();
    await page.keyboard.press('Enter');

    await expect(host.locator('[data-pd-page-id="order-detail"]')).toHaveAttribute('aria-selected', 'true');
    await expect(host.locator('[data-pd-drill-bar="true"]')).toBeVisible();
    await expect(host.locator('[data-pd-drill-back="true"]')).toContainText('Back to Quarterly Overview');
    await expect(host.locator('[data-pd-drill-context="true"]')).toContainText('quarter = Q3');

    const tableWidget = host.locator('[data-widget-id="q-detail-table"]');
    await expect(tableWidget).toContainText('ORD-103');
    await expect(tableWidget).toContainText('ORD-104');
    await expect(tableWidget).not.toContainText('ORD-102'); // Q3 North America excluded by origin filter
    await expect(tableWidget).not.toContainText('ORD-105'); // Q4 EMEA excluded by mapped drill filter

    // Navigate back and confirm origin page + Region = EMEA preserved while quarter = Q3 is restored away
    await host.locator('[data-pd-drill-back="true"]').click();
    await expect(host.locator('[data-pd-page-id="overview"]')).toHaveAttribute('aria-selected', 'true');
    await expect(host.locator('[data-pd-drill-bar="true"]')).toBeHidden();
    await expect(host.locator('.pd-toolbar')).toContainText('region: EMEA');
    await expect(host.locator('.pd-toolbar')).not.toContainText('quarter: Q3');

    // Verify keepFilters reset behavior & JSON serialize/reopen preservation
    const resetAndReopen = await page.evaluate(async () => {
      const { PallattuDeck, serializeDeckConfig } = await import('@pallattu/deck');
      const deck = (window as unknown as {
        __actionsDeck: {
          triggerAction: (id: string, p: unknown) => boolean;
          navigateBack: (mode?: string) => unknown;
          exportConfig: () => { filters: unknown[]; actions?: unknown[] };
          destroy: () => void;
        };
      }).__actionsDeck;

      deck.triggerAction('drill-quarter', { field: 'quarter', value: 'Q3' });
      deck.navigateBack('keepFilters');
      const keptFilters = deck.exportConfig().filters.length;

      const jsonStr = serializeDeckConfig(deck.exportConfig() as never);
      deck.destroy();

      const hostEl = document.getElementById('studio-actions-host')!;
      hostEl.innerHTML = '';
      const reopened = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'orders_ds',
            name: 'Quarterly Orders',
            rows: [
              { orderId: 'ORD-103', quarter: 'Q3', region: 'EMEA', customer: 'Vitesse', revenue: 46000 },
            ],
          },
        ],
        config: jsonStr,
      });
      reopened.mount(hostEl);
      const actionsCount = reopened.getActions().length;
      reopened.destroy();
      hostEl.remove();
      return { keptFilters, actionsCount };
    });

    expect(resetAndReopen).toEqual({ keptFilters: 2, actionsCount: 1 });
    expect(errors).toEqual([]);
  });

  test('authors a drill path action in Studio Inspector, persists JSON, and executes in View mode in packed consumer', async ({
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
      host.id = 'studio-inspector-action-host';
      host.style.cssText = 'width:1080px;height:720px;';
      document.body.appendChild(host);

      const rows = [
        { orderId: 'ORD-201', quarter: 'Q1', revenue: 25000 },
        { orderId: 'ORD-202', quarter: 'Q2', revenue: 55000 },
      ];
      const deck = new PallattuDeck({
        mode: 'edit',
        datasets: [
          {
            id: 'orders_ds',
            name: 'Orders',
            schema: [
              { name: 'orderId', type: 'string', label: 'Order ID' },
              { name: 'quarter', type: 'string', label: 'Quarter' },
              { name: 'revenue', type: 'number', label: 'Revenue' },
            ],
            rows,
          },
        ],
        config: createDefaultConfig({
          id: 'inspector-action-demo',
          title: 'Author Action',
          pages: [
            { id: 'overview', title: 'Overview' },
            { id: 'details', title: 'Order Detail' },
          ],
          activePageId: 'overview',
          widgets: [
            {
              id: 'w-rev',
              type: 'chart',
              title: 'Quarterly Sales',
              pageId: 'overview',
              position: { x: 0, y: 0, w: 12, h: 4 },
              query: {
                datasetId: 'orders_ds',
                groupBy: ['quarter'],
                aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
              },
              options: { chartType: 'bar', xField: 'quarter', yField: 'revenue' },
            },
            {
              id: 'w-tbl',
              type: 'table',
              title: 'Orders Table',
              pageId: 'details',
              position: { x: 0, y: 0, w: 12, h: 5 },
              query: { datasetId: 'orders_ds' },
            },
          ],
        }),
      });
      deck.mount(host);
      (window as unknown as Record<string, unknown>).__authorDeck = deck;
    });

    const host = page.locator('#studio-inspector-action-host');
    await host.scrollIntoViewIfNeeded();
    await host.locator('.pd-widget[data-widget-id="w-rev"] .pd-widget-header').click();

    await expect(page.locator('[data-pd-actions-section="true"]')).toBeVisible();
    await page.locator('[data-pd-action-label="true"]').fill('Inspect Orders');
    await page.locator('[data-pd-action-trigger="true"]').selectOption('select');
    await page.locator('[data-pd-action-kind="true"]').selectOption('navigatePage');
    await page.locator('[data-pd-action-target-page="true"]').selectOption('details');
    await page.locator('[data-pd-action-source-field="true"]').fill('quarter');
    await page.locator('[data-pd-action-target-field="true"]').fill('quarter');
    await page.locator('[data-pd-action-reset="true"]').selectOption('clearActionFilters');
    await page.locator('[data-pd-add-action="true"]').click();

    await expect(page.locator('.pd-action-item')).toContainText('Inspect Orders');

    // Switch back to View mode and verify clicking Q2 executes the authored action
    await host.getByRole('button', { name: 'Done Editing' }).click();
    await host.locator('[data-widget-id="w-rev"] rect[role="button"][aria-label*="Q2"]').first().click();

    await expect(host.locator('[data-pd-page-id="details"]')).toHaveAttribute('aria-selected', 'true');
    await expect(host.locator('[data-widget-id="w-tbl"]')).toContainText('ORD-202');
    await expect(host.locator('[data-widget-id="w-tbl"]')).not.toContainText('ORD-201');
    await expect(host.locator('[data-pd-drill-bar="true"]')).toContainText('Clears drill filter on back');

    await host.evaluate(() => {
      (window as unknown as { __authorDeck?: { destroy: () => void } }).__authorDeck?.destroy();
    });
    expect(errors).toEqual([]);
  });

  test('playground #studio/quarterly-drill navigates from quarterly chart to order detail and back with origin filters preserved', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.locator('[data-template-jump="quarterly-drill"]').click();
    await expect(page.locator('#deck-mount [data-pd-page-id="quarterly-overview"]')).toHaveAttribute(
      'aria-selected',
      'true'
    );

    // Filter origin overview to EMEA before selecting Q3
    await page.locator('#deck-mount .pd-filter-bar select').selectOption('EMEA');
    await page.locator('#deck-mount [data-widget-id="q-revenue-chart"] rect[role="button"][aria-label*="Q3"]').first().click();

    await expect(page.locator('#deck-mount [data-pd-page-id="order-detail"]')).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(page.locator('#deck-mount [data-pd-drill-context="true"]')).toContainText('quarter = Q3');
    await expect(page.locator('#deck-mount [data-widget-id="q-order-table"]')).toContainText('ORD-308');
    await expect(page.locator('#deck-mount [data-widget-id="q-order-table"]')).not.toContainText('ORD-307');

    // Navigate back and verify original context + dark mode contrast
    await page.locator('#deck-mount [data-pd-drill-back="true"]').click();
    await expect(page.locator('#deck-mount [data-pd-page-id="quarterly-overview"]')).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(page.locator('#deck-mount .pd-toolbar')).toContainText('region: EMEA');

    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);

    expect(errors).toEqual([]);
  });
});
