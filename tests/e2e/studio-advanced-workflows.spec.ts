import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Studio Geo/Sankey cross-filters, Formula Bar UX & Multi-View State Sync', () => {
  test('cross-filters sibling widgets from GeoMap (US states) and Sankey nodes in packed Studio consumer', async ({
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
      host.id = 'studio-geo-sankey-xfilter';
      host.style.cssText = 'width:1120px;height:760px;';
      document.body.appendChild(host);

      const flowRows = [
        { state: 'CA', channel: 'Organic', tier: 'Enterprise', revenue: 420000 },
        { state: 'CA', channel: 'Paid', tier: 'Pro', revenue: 210000 },
        { state: 'TX', channel: 'Organic', tier: 'Pro', revenue: 310000 },
        { state: 'NY', channel: 'Partner', tier: 'Enterprise', revenue: 390000 },
      ];

      const deck = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'rev_flow',
            name: 'Revenue Flow',
            schema: [
              { name: 'state', type: 'string' },
              { name: 'channel', type: 'string' },
              { name: 'tier', type: 'string' },
              { name: 'revenue', type: 'number' },
            ],
            rows: flowRows,
          },
        ],
        config: createDefaultConfig({
          id: 'geo-sankey-xfilter',
          title: 'Geo & Flow Cross-Filter',
          widgets: [
            {
              id: 'w-states-map',
              type: 'chart',
              title: 'US State Map',
              position: { x: 0, y: 0, w: 6, h: 4 },
              query: {
                datasetId: 'rev_flow',
                groupBy: ['state'],
                aggregations: [{ field: 'revenue', op: 'sum', as: 'revenue' }],
              },
              options: {
                chartType: 'geoMap',
                geoMap: { map: 'us-states', regionField: 'state', valueField: 'revenue', interactiveZoom: true },
              },
            },
            {
              id: 'w-sankey-flow',
              type: 'chart',
              title: 'Channel Flow',
              position: { x: 6, y: 0, w: 6, h: 4 },
              query: { datasetId: 'rev_flow' },
              options: {
                chartType: 'sankey',
                sankey: { sourceField: 'channel', targetField: 'tier', valueField: 'revenue' },
              },
            },
            {
              id: 'w-detail-tbl',
              type: 'table',
              title: 'Filtered Deals',
              position: { x: 0, y: 4, w: 12, h: 4 },
              query: { datasetId: 'rev_flow' },
              options: { statusBar: true },
            },
          ],
        }),
      });
      deck.mount(host);
    });

    const host = page.locator('#studio-geo-sankey-xfilter');
    const tbl = host.locator('[data-widget-id="w-detail-tbl"]');
    await expect(tbl).toContainText('Rows: 4');

    // Click CA region on GeoMap -> filters table to 2 CA rows
    const caBtn = host.locator('[data-widget-id="w-states-map"] [data-pc-geo-region="CA"]');
    await expect(caBtn).toBeVisible();
    await caBtn.click();
    await expect(host.locator('.pd-filter-pill')).toContainText('state: CA');
    await expect(tbl).toContainText('Rows: 2');

    // Click CA again -> clears GeoMap filter
    await caBtn.click();
    await expect(tbl).toContainText('Rows: 4');

    // Click sink node "Enterprise" on Sankey -> filters table by tier = Enterprise (2 rows)
    const entBtn = host.locator('[data-widget-id="w-sankey-flow"] [data-pc-sankey-node="Enterprise"]');
    await entBtn.click();
    await expect(host.locator('.pd-filter-pill')).toContainText('tier: Enterprise');
    await expect(tbl).toContainText('Rows: 2');

    // Clear via toolbar button
    await host.getByRole('button', { name: 'Clear Filters' }).click();
    await expect(tbl).toContainText('Rows: 4');
    expect(errors).toEqual([]);
  });

  test('authors live formula columns and fields via the Studio Formula Bar with validation and undo', async ({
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
      host.id = 'studio-formula-bar-host';
      host.style.cssText = 'width:1120px;height:760px;';
      document.body.appendChild(host);

      const deck = new PallattuDeck({
        mode: 'edit',
        datasets: [
          {
            id: 'pnl',
            name: 'P&L',
            schema: [
              { name: 'account', type: 'string' },
              { name: 'revenue', type: 'number' },
              { name: 'cost', type: 'number' },
            ],
            rows: [
              { account: 'Northwind', revenue: 1000, cost: 350 },
              { account: 'Redwood', revenue: 800, cost: 200 },
            ],
          },
        ],
        config: createDefaultConfig({
          id: 'formula-bar-demo',
          title: 'Formula Bar Authoring',
          widgets: [
            {
              id: 'w-pnl-table',
              type: 'table',
              title: 'Account P&L',
              position: { x: 0, y: 0, w: 12, h: 5 },
              query: { datasetId: 'pnl' },
            },
          ],
        }),
      });
      deck.mount(host);
      deck.selectWidget('w-pnl-table');
    });

    const host = page.locator('#studio-formula-bar-host');
    const bar = host.locator('[data-pd-formula-bar="true"]');
    await expect(bar).toBeVisible();

    // Unknown field shows validation error and disables Apply
    await bar.locator('[data-pd-formula-name="true"]').fill('profit');
    await bar.locator('[data-pd-formula-input="true"]').fill('revenue - nope');
    await expect(bar.locator('[data-pd-formula-status="true"]')).toContainText('Unknown field(s): nope');
    await expect(bar.locator('[data-pd-formula-apply="true"]')).toBeDisabled();

    // Valid formula shows sample preview and applies cleanly to Table
    await bar.locator('[data-pd-formula-input="true"]').fill('round(revenue - cost, 0)');
    await expect(bar.locator('[data-pd-formula-status="true"]')).toContainText('Preview: 650');
    await bar.locator('[data-pd-formula-apply="true"]').click();

    await expect(bar.locator('[data-pd-formula-chip="profit"]')).toBeVisible();
    await expect(host.locator('[data-widget-id="w-pnl-table"]')).toContainText('650');

    // Remove via chip -> then Undo restores profit chip & value
    await bar.locator('[data-pd-formula-remove="profit"]').click();
    await expect(bar.locator('[data-pd-formula-chip="profit"]')).toHaveCount(0);
    await host.getByRole('button', { name: 'Undo' }).click();
    await expect(bar.locator('[data-pd-formula-chip="profit"]')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('syncs two Table instances and two Studio decks live via multi-view sync hubs, plus transport pivot demo', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // 1. Packed multi-view Deck + Table sync check
    await page.goto(`${PACKED_BASE}/studio.html`);

    const syncResults = await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig, createDeckStateSync, createMemoryDeckSyncHub } = await import('@pallattu/deck');
      const { PallattuTable, createTableStateSync, createMemoryTableSyncHub } = await import('@pallattu/table');

      const tHostA = document.createElement('div');
      const tHostB = document.createElement('div');
      document.body.append(tHostA, tHostB);
      const tRows = [
        { id: '1', account: 'Alpha', revenue: 100 },
        { id: '2', account: 'Beta', revenue: 500 },
      ];
      const tableA = new PallattuTable(tHostA, { rows: tRows, rowKey: 'id', searchable: true });
      const tableB = new PallattuTable(tHostB, { rows: tRows, rowKey: 'id', searchable: true });
      const tHub = createMemoryTableSyncHub();
      const tSyncA = createTableStateSync(tableA, { transport: tHub, scopes: ['sorts', 'search'] });
      const tSyncB = createTableStateSync(tableB, { transport: tHub, scopes: ['sorts', 'search'] });
      tableA.setState({ searchQuery: 'Beta' });
      const syncedSearch = tableB.getState().searchQuery;
      tSyncA.destroy();
      tSyncB.destroy();

      const dHostA = document.createElement('div');
      const dHostB = document.createElement('div');
      dHostA.style.cssText = 'width:800px;height:400px;';
      dHostB.style.cssText = 'width:800px;height:400px;';
      document.body.append(dHostA, dHostB);
      const makeCfg = () =>
        createDefaultConfig({
          id: 'sync-deck',
          title: 'Sync Deck',
          pages: [
            { id: 'p1', title: 'Page 1' },
            { id: 'p2', title: 'Page 2' },
          ],
          activePageId: 'p1',
        });
      const deckA = new PallattuDeck({ config: makeCfg() }).mount(dHostA);
      const deckB = new PallattuDeck({ config: makeCfg() }).mount(dHostB);
      const dHub = createMemoryDeckSyncHub();
      const dSyncA = createDeckStateSync(deckA, { transport: dHub });
      const dSyncB = createDeckStateSync(deckB, { transport: dHub });
      deckA.setActivePage('p2');
      deckA.setFilters([{ id: 'r-filter', field: 'region', operator: 'eq', value: 'EMEA' }]);
      const syncedPage = deckB.getActivePageId();
      const syncedFilters = deckB.exportConfig().filters.length;
      dSyncA.destroy();
      dSyncB.destroy();

      return { syncedSearch, syncedPage, syncedFilters };
    });

    expect(syncResults.syncedSearch.toLowerCase()).toBe('beta');
    expect(syncResults.syncedPage).toBe('p2');
    expect(syncResults.syncedFilters).toBe(1);

    // 2. Playground Transport server pivot & aggregation simulator
    await page.goto(`${DEV_BASE}#example/standalone-transport-dedupe`);
    await page.locator('#btn-transport-pivot').click();
    await expect(page.locator('#transport-dedupe-summary')).toContainText('Server pivot (1 group)');

    expect(errors).toEqual([]);
  });
});
