import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Studio: Named views and bookmarks', () => {
  test('saves and switches between National Overview and Regional Exceptions preserving page, filters, and component states across JSON reload in packed consumer', async ({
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
      host.id = 'studio-bookmarks-host';
      host.style.cssText = 'width:1080px;height:740px;';
      document.body.appendChild(host);

      const rows = [
        { orderId: 'ORD-1', region: 'North America', status: 'On Time', platform: 60000, analytics: 20000, revenue: 80000 },
        { orderId: 'ORD-2', region: 'EMEA', status: 'Delayed', platform: 42000, analytics: 18000, revenue: 60000 },
        { orderId: 'ORD-3', region: 'EMEA', status: 'Delayed', platform: 35000, analytics: 15000, revenue: 50000 },
        { orderId: 'ORD-4', region: 'EMEA', status: 'On Time', platform: 28000, analytics: 12000, revenue: 40000 },
        { orderId: 'ORD-5', region: 'APAC', status: 'Delayed', platform: 22000, analytics: 9000, revenue: 31000 },
      ];

      const deck = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'orders_ds',
            name: 'Orders',
            schema: [
              { name: 'orderId', type: 'string', label: 'Order ID' },
              { name: 'region', type: 'string', label: 'Region' },
              { name: 'status', type: 'string', label: 'Status' },
              { name: 'platform', type: 'number', label: 'Platform' },
              { name: 'analytics', type: 'number', label: 'Analytics' },
              { name: 'revenue', type: 'number', label: 'Revenue' },
            ],
            rows,
          },
        ],
        config: createDefaultConfig({
          id: 'bookmarks-packed-demo',
          title: 'Operations Bookmarks',
          pages: [
            { id: 'national', title: 'National Overview' },
            { id: 'exceptions', title: 'Regional Exceptions' },
          ],
          activePageId: 'national',
          activeBookmarkId: 'bm-national',
          filterControls: [
            { id: 'fc-reg', datasetId: 'orders_ds', field: 'region', label: 'Region', kind: 'select' },
          ],
          bookmarks: [
            {
              id: 'bm-national',
              name: 'National Overview',
              activePageId: 'national',
              filters: [],
              widgetStates: {},
            },
            {
              id: 'bm-exceptions',
              name: 'Regional Exceptions',
              activePageId: 'exceptions',
              filters: [
                {
                  id: 'fc-reg',
                  datasetId: 'orders_ds',
                  field: 'region',
                  operator: 'eq',
                  value: 'EMEA',
                  scope: 'dataset',
                  targetDatasetId: 'orders_ds',
                },
              ],
              widgetStates: {
                'w-ex-table': {
                  searchQuery: 'Delayed',
                  sorts: [{ key: 'revenue', direction: 'asc' }],
                },
                'w-ex-chart': {
                  hiddenSeries: ['analytics'],
                },
              },
            },
          ],
          widgets: [
            {
              id: 'w-nat-kpi',
              type: 'kpi',
              title: 'National Revenue',
              pageId: 'national',
              position: { x: 0, y: 0, w: 4, h: 2 },
              query: {
                datasetId: 'orders_ds',
                aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
              },
              options: { yField: 'revenue', valueFormat: 'currency' },
            },
            {
              id: 'w-ex-chart',
              type: 'chart',
              title: 'Exceptions Mix',
              pageId: 'exceptions',
              position: { x: 0, y: 0, w: 6, h: 4 },
              query: {
                datasetId: 'orders_ds',
                groupBy: ['status'],
                aggregations: [
                  { field: 'platform', op: 'sum', as: 'platform' },
                  { field: 'analytics', op: 'sum', as: 'analytics' },
                ],
              },
              options: {
                chartType: 'bar',
                xField: 'status',
                series: [
                  { key: 'platform', label: 'Platform' },
                  { key: 'analytics', label: 'Analytics' },
                ],
              },
            },
            {
              id: 'w-ex-table',
              type: 'table',
              title: 'Exceptions Orders',
              pageId: 'exceptions',
              position: { x: 6, y: 0, w: 6, h: 4 },
              query: { datasetId: 'orders_ds' },
              options: { searchable: true },
            },
          ],
        }),
      });
      deck.mount(host);
      (window as unknown as Record<string, unknown>).__bmDeck = deck;
      (window as unknown as Record<string, unknown>).__bmRows = rows;
    });

    const host = page.locator('#studio-bookmarks-host');
    await host.scrollIntoViewIfNeeded();
    await expect(host.locator('[data-pd-bookmark-id="bm-national"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(host.locator('[data-widget-id="w-nat-kpi"]')).toContainText('$261,000');

    // Switch to Regional Exceptions bookmark -> verifies page, EMEA filter, table search/sort, and chart hiddenSeries
    await host.locator('[data-pd-bookmark-id="bm-exceptions"]').click();
    await expect(host.locator('[data-pd-page-id="exceptions"]')).toHaveAttribute('aria-selected', 'true');
    await expect(host.locator('.pd-toolbar')).toContainText('region: EMEA');

    const exTable = host.locator('[data-widget-id="w-ex-table"]');
    await expect(exTable).toContainText('ORD-2');
    await expect(exTable).toContainText('ORD-3');
    await expect(exTable).not.toContainText('ORD-4'); // On Time excluded by table searchQuery 'Delayed'
    await expect(exTable).not.toContainText('ORD-5'); // APAC excluded by EMEA filter
    await expect(
      host.locator('[data-widget-id="w-ex-chart"] button[aria-label="Show Analytics series"]')
    ).toHaveAttribute('aria-pressed', 'false');

    // Switch back to National Overview -> verifies overview page + cleared filters restored
    await host.locator('[data-pd-bookmark-id="bm-national"]').click();
    await expect(host.locator('[data-pd-page-id="national"]')).toHaveAttribute('aria-selected', 'true');
    await expect(host.locator('[data-widget-id="w-nat-kpi"]')).toContainText('$261,000');
    await expect(host.locator('.pd-toolbar')).not.toContainText('region: EMEA');

    // Switch back to Regional Exceptions, save a modified bookmark, serialize JSON, reload into a fresh deck
    await host.locator('[data-pd-bookmark-id="bm-exceptions"]').click();
    const reloadCheck = await page.evaluate(async () => {
      const { PallattuDeck, serializeDeckConfig } = await import('@pallattu/deck');
      const deck = (window as unknown as {
        __bmDeck: {
          setFilters: (f: unknown[]) => void;
          saveBookmark: (input: { name: string }) => { id: string; name: string };
          exportConfig: () => unknown;
          destroy: () => void;
        };
      }).__bmDeck;
      const rows = (window as unknown as { __bmRows: Record<string, unknown>[] }).__bmRows;

      deck.setFilters([
        {
          id: 'fc-reg',
          datasetId: 'orders_ds',
          field: 'region',
          operator: 'eq',
          value: 'APAC',
          scope: 'dataset',
          targetDatasetId: 'orders_ds',
        },
      ]);
      const saved = deck.saveBookmark({ name: 'APAC Exceptions' });
      const json = serializeDeckConfig(deck.exportConfig() as never);
      deck.destroy();

      const hostEl = document.getElementById('studio-bookmarks-host')!;
      hostEl.innerHTML = '';

      const reloaded = new PallattuDeck({
        mode: 'view',
        datasets: [{ id: 'orders_ds', name: 'Orders', rows }],
        config: json,
      });
      reloaded.mount(hostEl);

      const activeId = reloaded.getActiveBookmarkId();
      const pageId = reloaded.getActivePageId();
      const filters = reloaded.exportConfig().filters;
      const tableText = hostEl.querySelector('[data-widget-id="w-ex-table"]')?.textContent ?? '';
      const hiddenBtnPressed = hostEl
        .querySelector('[data-widget-id="w-ex-chart"] button[aria-label="Show Analytics series"]')
        ?.getAttribute('aria-pressed');
      reloaded.destroy();
      hostEl.remove();
      return {
        savedId: saved.id,
        activeId,
        pageId,
        filterVal: filters[0]?.value,
        hasOrd5: tableText.includes('ORD-5'),
        hasOrd2: tableText.includes('ORD-2'),
        hiddenBtnPressed,
      };
    });

    expect(reloadCheck).toEqual({
      savedId: reloadCheck.activeId,
      activeId: reloadCheck.savedId,
      pageId: 'exceptions',
      filterVal: 'APAC',
      hasOrd5: true,
      hasOrd2: false,
      hiddenBtnPressed: 'false',
    });
    expect(errors).toEqual([]);
  });

  test('playground #studio/named-views switches bookmarks, saves a custom view via Views bar, round-trips JSON, and supports dark theme', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.locator('[data-template-jump="named-views"]').click();
    await expect(page.locator('#deck-mount [data-pd-bookmark-id="bm-national"]')).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(page.locator('#deck-mount [data-pd-page-id="national-overview"]')).toHaveAttribute(
      'aria-selected',
      'true'
    );

    // Click Regional Exceptions bookmark -> verifies page, EMEA filter, and Delayed table search restored
    await page.locator('#deck-mount [data-pd-bookmark-id="bm-regional-exceptions"]').click();
    await expect(page.locator('#deck-mount [data-pd-page-id="regional-exceptions"]')).toHaveAttribute(
      'aria-selected',
      'true'
    );
    await expect(page.locator('#deck-mount .pd-toolbar')).toContainText('region: EMEA');

    const exTable = page.locator('#deck-mount [data-widget-id="nv-exceptions-table"]');
    await expect(exTable).toContainText('ORD-403');
    await expect(exTable).toContainText('ORD-404');
    await expect(exTable).not.toContainText('ORD-405');

    // Save a new bookmark from the UI Views bar
    await page.locator('#deck-mount [data-pd-bookmark-save-toggle="true"]').click();
    await page.locator('#deck-mount [data-pd-bookmark-name-input="true"]').fill('EMEA Delayed Snapshot');
    await page.locator('#deck-mount [data-pd-bookmark-save-confirm="true"]').click();
    await expect(page.locator('#deck-mount [data-pd-bookmark-bar="true"]')).toContainText(
      'EMEA Delayed Snapshot'
    );

    // Switch back to National Overview, toggle dark theme, and reopen JSON cleanly
    await page.locator('#deck-mount [data-pd-bookmark-id="bm-national"]').click();
    await expect(page.locator('#deck-mount [data-pd-page-id="national-overview"]')).toHaveAttribute(
      'aria-selected',
      'true'
    );

    await page.locator('#btn-json-modal').click();
    await expect(page.locator('#json-textarea')).toHaveValue(/EMEA Delayed Snapshot/);
    await page.locator('#btn-json-apply').click();

    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(page.locator('#deck-mount [data-pd-bookmark-bar="true"]')).toContainText(
      'EMEA Delayed Snapshot'
    );

    expect(errors).toEqual([]);
  });
});
