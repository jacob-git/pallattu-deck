import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test('Studio built-in chart widgets match standalone bubble, heatmap, histogram, zoom, brush, and sharedTooltip options and survive save/reopen', async ({
  page,
}) => {
  await page.goto(DEV_BASE);
  await page.waitForSelector('.pd-root');

  const result = await page.evaluate(async () => {
    const { PallattuChart } = await import('/packages/charts/src/index.ts');
    const { PallattuDeck, createDefaultConfig, serializeDeckConfig } = await import(
      '/packages/deck/src/index.ts'
    );

    const host = document.createElement('div');
    host.id = 'parity-test-host';
    host.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:10000;overflow:auto;padding:12px;';
    document.body.appendChild(host);

    const bubbleData = [
      { segment: 'North', deals: 18, revenue: 310000, teamSize: 12 },
      { segment: 'South', deals: 11, revenue: 165000, teamSize: 6 },
      { segment: 'East', deals: 26, revenue: 485000, teamSize: 20 },
    ];
    const heatmapData = [
      { day: 'Mon', slot: 'AM', sessions: 120 },
      { day: 'Mon', slot: 'PM', sessions: 260 },
      { day: 'Tue', slot: 'AM', sessions: 180 },
      { day: 'Tue', slot: 'PM', sessions: 310 },
    ];
    const histData = [12, 18, 22, 24, 31, 45, 52, 60, 74, 88].map((ms, i) => ({ id: i, ms }));

    // 1. Standalone Bubble, Heatmap, and Histogram baselines
    const standaloneWrap = document.createElement('div');
    standaloneWrap.style.cssText = 'display:grid;grid-template-columns:repeat(3,320px);gap:12px;';
    const sbEl = document.createElement('div');
    sbEl.style.height = '220px';
    const shEl = document.createElement('div');
    shEl.style.height = '220px';
    const shiEl = document.createElement('div');
    shiEl.style.height = '220px';
    standaloneWrap.append(sbEl, shEl, shiEl);
    host.appendChild(standaloneWrap);

    const standaloneBubble = new PallattuChart(sbEl, {
      type: 'bubble',
      xField: 'deals',
      yField: 'revenue',
      sizeField: 'teamSize',
      data: bubbleData,
    });
    const standaloneHeatmap = new PallattuChart(shEl, {
      type: 'heatmap',
      xField: 'day',
      yField: 'slot',
      valueField: 'sessions',
      data: heatmapData,
    });
    const standaloneHistogram = new PallattuChart(shiEl, {
      type: 'histogram',
      yField: 'ms',
      bins: 5,
      data: histData,
    });

    const standaloneBubbleCount = sbEl.querySelectorAll('svg circle').length;
    const standaloneHeatmapCount = shEl.querySelectorAll('svg rect').length;
    const standaloneHistogramCount = shiEl.querySelectorAll('svg rect').length;

    // 2. Equivalent Studio widgets with zoom, brushing, and sharedTooltip
    const studioEl = document.createElement('div');
    host.appendChild(studioEl);

    const config = createDefaultConfig({
      id: 'parity-report',
      title: 'Standalone Option Parity',
      widgets: [
        {
          id: 'w-bubble',
          type: 'chart',
          title: 'Bubble Widget',
          position: { x: 0, y: 0, w: 4, h: 4 },
          query: { datasetId: 'bubbles' },
          options: {
            chartType: 'bubble',
            xField: 'deals',
            yField: 'revenue',
            sizeField: 'teamSize',
          },
        },
        {
          id: 'w-heatmap',
          type: 'chart',
          title: 'Heatmap Widget',
          position: { x: 4, y: 0, w: 4, h: 4 },
          query: { datasetId: 'heat' },
          options: {
            chartType: 'heatmap',
            xField: 'day',
            yField: 'slot',
            valueField: 'sessions',
          },
        },
        {
          id: 'w-hist',
          type: 'chart',
          title: 'Histogram Widget',
          position: { x: 8, y: 0, w: 4, h: 4 },
          query: { datasetId: 'hist' },
          options: {
            chartType: 'histogram',
            yField: 'ms',
            bins: 5,
            interactiveZoom: true,
            brushSelection: true,
            sharedTooltip: true,
          },
        },
      ],
    });

    const datasets = [
      { id: 'bubbles', rows: bubbleData },
      { id: 'heat', rows: heatmapData },
      { id: 'hist', rows: histData },
    ];

    const deck = new PallattuDeck({ config, datasets, mode: 'view' }).mount(studioEl);
    const savedJson = serializeDeckConfig(deck.exportConfig());
    deck.destroy();

    // 3. Reopen purely from saved JSON + host datasets
    studioEl.innerHTML = '';
    const reopened = new PallattuDeck({ config: savedJson, datasets, mode: 'view' }).mount(studioEl);
    const reopenedWidgets = reopened.exportConfig().widgets;

    const studioBubbleCount = studioEl.querySelectorAll('[data-widget-id="w-bubble"] svg circle').length;
    const studioHeatmapCount = studioEl.querySelectorAll('[data-widget-id="w-heatmap"] svg rect').length;
    const studioHistogramCount = studioEl.querySelectorAll('[data-widget-id="w-hist"] svg rect').length;

    const histOpts = reopenedWidgets.find((w) => w.id === 'w-hist')?.options;
    const bubbleOpts = reopenedWidgets.find((w) => w.id === 'w-bubble')?.options;
    const heatOpts = reopenedWidgets.find((w) => w.id === 'w-heatmap')?.options;

    standaloneBubble.destroy();
    standaloneHeatmap.destroy();
    standaloneHistogram.destroy();
    reopened.destroy();
    host.remove();

    return {
      standaloneBubbleCount,
      studioBubbleCount,
      standaloneHeatmapCount,
      studioHeatmapCount,
      standaloneHistogramCount,
      studioHistogramCount,
      bubbleSizeField: bubbleOpts?.sizeField,
      heatValueField: heatOpts?.valueField,
      histBins: histOpts?.bins,
      histZoom: histOpts?.interactiveZoom,
      histBrush: histOpts?.brushSelection,
      histSharedTooltip: histOpts?.sharedTooltip,
    };
  });

  expect(result.studioBubbleCount).toBe(result.standaloneBubbleCount);
  expect(result.studioBubbleCount).toBeGreaterThanOrEqual(3);
  expect(result.studioHeatmapCount).toBe(result.standaloneHeatmapCount);
  expect(result.studioHeatmapCount).toBeGreaterThanOrEqual(4);
  expect(result.studioHistogramCount).toBe(result.standaloneHistogramCount);
  expect(result.bubbleSizeField).toBe('teamSize');
  expect(result.heatValueField).toBe('sessions');
  expect(result.histBins).toBe(5);
  expect(result.histZoom).toBe(true);
  expect(result.histBrush).toBe(true);
  expect(result.histSharedTooltip).toBe(true);
});

test('Studio table widget supports Inspector toggles, filterPopovers, headerMenus, groupPanel, sideBar, statusBar, and sparklines across save/reopen', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => consoleErrors.push(err.message));

  await page.goto(DEV_BASE);
  await page.waitForSelector('.pd-root');

  await page.evaluate(async () => {
    const { PallattuDeck, createDefaultConfig } = await import('/packages/deck/src/index.ts');
    const host = document.createElement('div');
    host.id = 'table-parity-host';
    host.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:10000;overflow:auto;padding:12px;';
    document.body.appendChild(host);

    const rows = [
      { id: 'A-1', account: 'Northstar', region: 'North', mrr: 14500, trend: [90, 110, 145] },
      { id: 'A-2', account: 'Meridian', region: 'West', mrr: 9800, trend: [70, 82, 98] },
      { id: 'A-3', account: 'Harbor', region: 'East', mrr: 18200, trend: [150, 168, 182] },
    ];
    const config = createDefaultConfig({
      id: 'table-parity-report',
      title: 'Studio Table Parity',
      widgets: [
        {
          id: 'w-table',
          type: 'table',
          title: 'Workspace Table Widget',
          position: { x: 0, y: 0, w: 12, h: 6 },
          query: { datasetId: 'accounts' },
          options: {
            columnFilters: true,
            filterPopovers: true,
            headerMenus: true,
            editable: true,
            editMode: 'row',
            sideBar: { panels: ['columns', 'filters'], defaultPanel: 'columns' },
            columns: [
              { key: 'account', label: 'Account' },
              { key: 'region', label: 'Region', filterType: 'set' },
              { key: 'mrr', label: 'MRR', align: 'right', valueFormat: 'currency' },
              { key: 'trend', label: 'Trend', sparkline: { type: 'area' } },
            ],
          },
        },
      ],
    });

    const deck = new PallattuDeck({
      config,
      datasets: [{ id: 'accounts', rows }],
      mode: 'edit',
    }).mount(host);
    (window as unknown as Record<string, unknown>).__tableParityDeck = deck;
    (window as unknown as Record<string, unknown>).__tableParityDatasets = [{ id: 'accounts', rows }];
  });

  const widgetEl = page.locator('#table-parity-host [data-widget-id="w-table"]');
  await expect(widgetEl.locator('[data-pt-filter-popover-btn="region"]')).toBeVisible();
  await expect(widgetEl.locator('[data-pt-header-menu-btn]').first()).toBeVisible();
  await expect(widgetEl.locator('[data-pt-side-bar="true"]')).toBeVisible();
  await expect(widgetEl.locator('svg[role="img"]').first()).toBeVisible();

  // Open Inspector by clicking the widget header and toggle Drag-to-Group Bar and Bottom Status Bar
  await widgetEl.locator('.pd-widget-header').click();
  const inspector = page.locator('#table-parity-host .pd-inspector');
  await expect(inspector).toBeVisible();
  await inspector.getByLabel('Drag-to-Group Bar').check();
  await inspector.getByLabel('Bottom Status Bar').check();

  await expect(widgetEl.locator('[data-pt-group-panel="true"]')).toBeVisible();
  await expect(widgetEl.locator('[data-pt-status-bar="true"]')).toContainText('Rows: 3');

  // Save to JSON and reopen in view mode
  const reopenedSummary = await page.evaluate(async () => {
    const { PallattuDeck, serializeDeckConfig } = await import('/packages/deck/src/index.ts');
    const win = window as unknown as Record<string, unknown>;
    const deck = win.__tableParityDeck as { exportConfig: () => unknown; destroy: () => void };
    const datasets = win.__tableParityDatasets as Array<{ id: string; rows: Array<Record<string, unknown>> }>;
    const json = serializeDeckConfig(deck.exportConfig() as never);
    deck.destroy();

    const host = document.getElementById('table-parity-host')!;
    host.innerHTML = '';
    const reopened = new PallattuDeck({ config: json, datasets, mode: 'view' }).mount(host);
    const tblOpts = reopened.exportConfig().widgets[0]?.options;
    return {
      editMode: tblOpts?.editMode,
      groupPanel: tblOpts?.groupPanel,
      statusBar: tblOpts?.statusBar,
      filterPopovers: tblOpts?.filterPopovers,
      hasGroupDom: Boolean(host.querySelector('[data-pt-group-panel="true"]')),
      hasStatusDom: Boolean(host.querySelector('[data-pt-status-bar="true"]')),
      destroy: (() => {
        reopened.destroy();
        host.remove();
        return true;
      })(),
    };
  });

  expect(reopenedSummary.editMode).toBe('row');
  expect(reopenedSummary.groupPanel).toBe(true);
  expect(reopenedSummary.statusBar).toBe(true);
  expect(reopenedSummary.filterPopovers).toBe(true);
  expect(reopenedSummary.hasGroupDom).toBe(true);
  expect(reopenedSummary.hasStatusDom).toBe(true);
  expect(consoleErrors).toEqual([]);
});

test('Studio forwards table selection/group options and calendar timestamp cross-filters after save and reopen', async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });

  await page.goto(DEV_BASE);
  await page.waitForSelector('.pd-root');

  await page.evaluate(async () => {
    const { PallattuDeck, createDefaultConfig, serializeDeckConfig } = await import(
      '/packages/deck/src/index.ts'
    );

    const rows = [
      { id: 'E1', region: 'North', timestamp: '2026-03-10T09:15:00Z', amount: 120 },
      { id: 'E2', region: 'North', timestamp: '2026-03-10T16:40:00Z', amount: 80 },
      { id: 'E3', region: 'South', timestamp: '2026-03-11T11:00:00Z', amount: 300 },
    ];

    const config = createDefaultConfig({
      id: 'studio-save-reopen-checks',
      title: 'Studio Save Reopen Checks',
      widgets: [
        {
          id: 'w-cal',
          type: 'chart',
          title: 'Daily Activity',
          position: { x: 0, y: 0, w: 6, h: 4 },
          datasetId: 'events',
          options: {
            chartType: 'calendarHeatmap',
            calendarHeatmap: { dateField: 'timestamp', valueField: 'amount' },
          },
        },
        {
          id: 'w-tbl',
          type: 'table',
          title: 'Events Table',
          position: { x: 6, y: 0, w: 6, h: 4 },
          datasetId: 'events',
          options: {
            selectable: 'single',
            rowSelectionMode: 'single',
            groupSelectsChildren: true,
            searchable: false,
            exportable: false,
            columnGroups: [{ id: 'grp-meta', label: 'Meta', collapsible: true }],
            columns: [
              { key: 'id', label: 'ID', width: 80, group: 'grp-meta', columnGroupShow: 'always' },
              { key: 'region', label: 'Region', width: 100, group: 'grp-meta', columnGroupShow: 'open' },
              { key: 'timestamp', label: 'Timestamp', width: 180 },
              { key: 'amount', label: 'Amount', width: 90 },
            ],
          },
        },
      ],
    });

    const json = serializeDeckConfig(config);
    const host = document.createElement('div');
    host.id = 'studio-reopen-host';
    host.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:10000;overflow:auto;padding:12px;';
    document.body.appendChild(host);

    new PallattuDeck({
      config: json,
      datasets: [{ id: 'events', rows }],
      mode: 'view',
    }).mount(host);
  });

  const host = page.locator('#studio-reopen-host');
  const tbl = host.locator('[data-widget-id="w-tbl"]');
  const cal = host.locator('[data-widget-id="w-cal"]');

  // Reopened Table honors selectable: 'single' and collapsible columnGroups
  await expect(tbl.locator('[role="grid"]')).toHaveAttribute('aria-multiselectable', 'false');
  await expect(tbl.locator('[aria-label="Select all rows"]')).toHaveCount(0);
  await expect(tbl.locator('[data-pt-col-group-toggle="grp-meta"]')).toBeVisible();
  await expect(tbl.locator('[data-pt-sort-key="region"]')).toBeVisible();

  await tbl.locator('[data-pt-col-group-toggle="grp-meta"]').click();
  await expect(tbl.locator('[data-pt-sort-key="region"]')).toHaveCount(0);

  await tbl.locator('[aria-label="Select row E1"]').check();
  await tbl.locator('[aria-label="Select row E2"]').check();
  await expect(tbl.locator('[aria-label="Select row E1"]')).not.toBeChecked();
  await expect(tbl.locator('[aria-label="Select row E2"]')).toBeChecked();

  // Reopened Calendar Heatmap cross-filters sibling Table on ISO timestamp field
  await expect(tbl.locator('[data-pt-row-key]')).toHaveCount(3);
  await cal.locator('[data-pc-calendar-day="2026-03-10"]').click();
  await expect(tbl.locator('[data-pt-row-key]')).toHaveCount(2);
  await expect(tbl).toContainText('E1');
  await expect(tbl).toContainText('E2');
  await expect(tbl).not.toContainText('E3');

  // Second click clears cross-filter
  await cal.locator('[data-pc-calendar-day="2026-03-10"]').click();
  await expect(tbl.locator('[data-pt-row-key]')).toHaveCount(3);

  expect(consoleErrors).toEqual([]);
});
