import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test('S2: relationships, reusable measures, date grains, scoped filters with provenance/reset, drill-down, and async TTL cache refresh', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(`${PACKED_BASE}/studio.html`);

  const result = await page.evaluate(async () => {
    const { PallattuDeck, createDefaultConfig } = await import('@pallattu/deck');
    const host = document.createElement('div');
    host.style.width = '1100px';
    host.style.height = '720px';
    document.body.appendChild(host);

    let remoteCallCount = 0;
    const drillEvents: unknown[] = [];

    const deck = new PallattuDeck({
      mode: 'view',
      datasets: [
        {
          id: 'orders',
          name: 'Orders',
          rows: [
            { id: 1, date: '2026-01-10', regionId: 'R1', revenue: 100, cost: 40 },
            { id: 2, date: '2026-02-12', regionId: 'R1', revenue: 200, cost: 60 },
            { id: 3, date: '2026-04-18', regionId: 'R2', revenue: 300, cost: 90 },
          ],
        },
        {
          id: 'regions',
          name: 'Regions',
          rows: [
            { regionId: 'R1', regionName: 'North' },
            { regionId: 'R2', regionName: 'South' },
          ],
        },
      ],
      asyncSources: [
        {
          id: 'remoteMetrics',
          name: 'Remote Metrics',
          cacheTtlMs: 60000,
          query: async () => {
            remoteCallCount += 1;
            return {
              rows: [{ metric: 'Active Users', count: remoteCallCount * 100 }],
              totalRows: 1,
              schema: [
                { name: 'metric', type: 'string' },
                { name: 'count', type: 'number' },
              ],
            };
          },
        },
      ],
      relationships: [
        {
          id: 'orders-regions',
          fromDataset: 'orders',
          fromField: 'regionId',
          toDataset: 'regions',
          toField: 'regionId',
          cardinality: 'many-to-one',
        },
      ],
      measures: [{ id: 'totalProfit', label: 'Total Profit', field: 'profit', op: 'sum' }],
      onDrillThrough: (ev) => drillEvents.push(ev),
      config: createDefaultConfig({
        id: 's2-studio',
        widgets: [
          {
            id: 'w-chart',
            type: 'chart',
            title: 'Profit by Region',
            position: { x: 0, y: 0, w: 6, h: 4 },
            query: {
              datasetId: 'orders',
              joinRelationshipIds: ['orders-regions'],
              calculatedFields: [{ as: 'profit', expression: 'revenue - cost' }],
              dateGrains: { date: 'quarter' },
              groupBy: ['regionName'],
              aggregations: [{ field: 'profit', op: 'sum', measureId: 'totalProfit' }],
            },
            options: { chartType: 'bar', xField: 'regionName', yField: 'totalProfit' },
          },
          {
            id: 'w-table',
            type: 'table',
            title: 'Orders Table',
            position: { x: 6, y: 0, w: 6, h: 4 },
            query: {
              datasetId: 'orders',
              joinRelationshipIds: ['orders-regions'],
            },
          },
        ],
      }),
    });
    deck.mount(host);

    // 1. Verify joined + calculated + measure query produces exact totals
    const joinedQuery = deck.query(
      {
        datasetId: 'orders',
        joinRelationshipIds: ['orders-regions'],
        calculatedFields: [{ as: 'profit', expression: 'revenue - cost' }],
        groupBy: ['regionName'],
        aggregations: [{ field: 'profit', op: 'sum', measureId: 'totalProfit' }],
      },
      'w-chart'
    );

    // 2. Apply widget-scoped filter targeting ONLY w-table (w-chart must remain unfiltered!)
    deck.setFilters([
      {
        id: 'scoped-north',
        field: 'regionName',
        operator: 'eq',
        value: 'North',
        scope: 'widget',
        targetWidgetIds: ['w-table'],
        provenance: { source: 'api', label: 'Scoped' },
      },
    ]);
    const chartRowsWithScoped = deck.query(
      { datasetId: 'orders', joinRelationshipIds: ['orders-regions'] },
      'w-chart'
    ).rows.length;
    const tableRowsWithScoped = deck.query(
      { datasetId: 'orders', joinRelationshipIds: ['orders-regions'] },
      'w-table'
    ).rows.length;

    // 3. Trigger drillDown -> verify provenance chip + onDrillThrough callback
    deck.drillDown('w-chart', 'regionName', 'South');
    const provenanceText =
      host.querySelector('[data-pd-filter-provenance="true"]')?.textContent ?? '';

    // 4. Click "Clear all" provenance reset button -> clears all filters
    (host.querySelector('[data-pd-clear-filters="true"]') as HTMLButtonElement).click();
    const filtersAfterClear = deck.exportConfig().filters.length;

    // 5. Async TTL cache: two identical calls hit adapter once; refreshData() invalidates cache
    await deck.queryAsync({ datasetId: 'remoteMetrics' });
    await deck.queryAsync({ datasetId: 'remoteMetrics' });
    const callsWhileCached = remoteCallCount;
    deck.refreshData('remoteMetrics');
    await deck.queryAsync({ datasetId: 'remoteMetrics' });
    const callsAfterRefresh = remoteCallCount;

    deck.destroy();
    host.remove();

    return {
      joinedRows: joinedQuery.rows,
      chartRowsWithScoped,
      tableRowsWithScoped,
      provenanceText,
      drillCount: drillEvents.length,
      filtersAfterClear,
      callsWhileCached,
      callsAfterRefresh,
    };
  });

  expect(result.joinedRows).toEqual([
    { regionName: 'North', totalProfit: 200 },
    { regionName: 'South', totalProfit: 210 },
  ]);
  expect(result.chartRowsWithScoped).toBe(3);
  expect(result.tableRowsWithScoped).toBe(2);
  expect(result.provenanceText).toContain('Scoped [widget]: regionName = North');
  expect(result.provenanceText).toContain('Drill: Profit by Region: regionName = South');
  expect(result.drillCount).toBe(1);
  expect(result.filtersAfterClear).toBe(0);
  expect(result.callsWhileCached).toBe(1);
  expect(result.callsAfterRefresh).toBe(2);
  expect(errors).toEqual([]);
});
