import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts CH3: Dumbbell & Calendar Heatmap Families', () => {
  test('renders dumbbell, rangeBar, and calendarHeatmap with keyboard selection, records payload, and SVG/PNG exports in packed consumer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/charts-only.html`);

    const result = await page.evaluate(async () => {
      const { PallattuChart } = await import('@pallattu/charts');

      // 1. Dumbbell & rangeBar
      const dHost = document.createElement('div');
      dHost.style.cssText = 'width:560px;height:280px;font-family:system-ui;';
      document.body.appendChild(dHost);

      const dSelections: unknown[] = [];
      const dChart = new PallattuChart(dHost, {
        type: 'dumbbell',
        xField: 'region',
        dumbbell: {
          startField: 'q1',
          endField: 'q4',
          startLabel: 'Q1',
          endLabel: 'Q4',
          variant: 'dumbbell',
          showDeltaLabels: true,
        },
        data: [
          { region: 'North', q1: 45, q4: 75 },
          { region: 'South', q1: 60, q4: 50 },
        ],
        onSelect: (ev) => dSelections.push(ev.value),
      });

      const stemCount = dHost.querySelectorAll('[data-pc-dumbbell-stem]').length;
      const deltaText = dHost.querySelector('[data-pc-dumbbell-delta="North"]')?.textContent;
      const firstRow = dHost.querySelector('[data-pc-dumbbell-row="North"]') as SVGGElement | null;
      firstRow?.focus();
      firstRow?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      dChart.update({
        type: 'dumbbell',
        xField: 'region',
        dumbbell: { startField: 'q1', endField: 'q4', variant: 'rangeBar' },
        data: [
          { region: 'North', q1: 45, q4: 75 },
          { region: 'South', q1: 60, q4: 50 },
        ],
      });
      const rangeBarCount = dHost.querySelectorAll('[data-pc-dumbbell-range]').length;
      const dSvg = dChart.exportSvg();
      const dPng = await dChart.exportPngDataUrl(2);

      // 2. Calendar heatmap with duplicate-day aggregation & records payload
      const cHost = document.createElement('div');
      cHost.style.cssText = 'width:620px;height:260px;font-family:system-ui;';
      document.body.appendChild(cHost);

      const cSelections: Array<{ value: unknown; recordCount: number }> = [];
      const cChart = new PallattuChart(cHost, {
        type: 'calendarHeatmap',
        xField: 'date',
        valueField: 'count',
        calendarHeatmap: {
          dateField: 'date',
          valueField: 'count',
          weekStart: 1,
          colorScale: 'sequential',
        },
        data: [
          { date: '2026-01-05', count: 4 },
          { date: '2026-01-05', count: 3 },
          { date: '2026-02-09', count: 12 },
        ],
        onSelect: (ev) => cSelections.push({ value: ev.value, recordCount: ev.records?.length ?? 0 }),
      });

      const activeDays = cHost.querySelectorAll('[data-pc-calendar-active="true"]').length;
      const monthCount = cHost.querySelectorAll('[data-pc-calendar-month]').length;
      const hasLegend = cHost.querySelector('[data-pc-calendar-legend="true"]') !== null;
      const jan5 = cHost.querySelector('[data-pc-calendar-day="2026-01-05"]') as SVGRectElement | null;
      jan5?.focus();
      jan5?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const cSvg = cChart.exportSvg();
      const cPng = await cChart.exportPngDataUrl(2);

      return {
        stemCount,
        deltaText,
        dSelections,
        rangeBarCount,
        hasDSvg: Boolean(dSvg && dSvg.includes('North')),
        hasDPng: Boolean(dPng && dPng.startsWith('data:image/png;base64,')),
        activeDays,
        monthCount,
        hasLegend,
        cSelections,
        hasCSvg: Boolean(cSvg && cSvg.includes('Jan')),
        hasCPng: Boolean(cPng && cPng.startsWith('data:image/png;base64,')),
      };
    });

    expect(result).toEqual({
      stemCount: 2,
      deltaText: '+30',
      dSelections: ['North'],
      rangeBarCount: 2,
      hasDSvg: true,
      hasDPng: true,
      activeDays: 2,
      monthCount: 2,
      hasLegend: true,
      cSelections: [{ value: '2026-01-05', recordCount: 2 }],
      hasCSvg: true,
      hasCPng: true,
    });
    expect(errors).toEqual([]);
  });

  test('playground showcases, dark theme, code drawers, and Studio Inspector support dumbbell and calendarHeatmap with JSON reopen', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}#example/standalone-dumbbell`);
    await page.waitForSelector('#standalone-dumbbell svg[role="img"]');
    await expect(page.locator('#standalone-dumbbell svg[role="img"]')).toHaveAttribute(
      'data-pc-dumbbell-variant',
      'dumbbell'
    );
    await page.locator('#dumbbell-variant').selectOption('rangeBar');
    await expect(page.locator('#standalone-dumbbell svg[role="img"]')).toHaveAttribute(
      'data-pc-dumbbell-variant',
      'rangeBar'
    );
    await page.locator('[data-code-toggle="standalone-dumbbell"]').click();
    await expect(page.locator('#standalone-dumbbell').locator('..').locator('.card-code-panel pre')).toContainText(
      "createDumbbellChart"
    );

    await page.goto(`${DEV_BASE}#example/standalone-calendar-heatmap`);
    await page.waitForSelector('#standalone-calendar-heatmap svg');
    await page.locator('#calendar-week-start').selectOption('1');
    await page.locator('#calendar-color-scale').selectOption('diverging');
    await expect(page.locator('#standalone-calendar-heatmap svg')).toBeVisible();

    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(page.locator('#standalone-calendar-heatmap svg')).toBeVisible();

    // Studio Inspector + JSON save/reopen in packed Studio consumer
    await page.goto(`${PACKED_BASE}/studio.html`);
    await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig } = await import('@pallattu/deck');
      const host = document.createElement('div');
      host.id = 'studio-ch3-host';
      host.style.cssText = 'width:1100px;height:680px;';
      document.body.appendChild(host);

      const deck = new PallattuDeck({
        mode: 'edit',
        datasets: [
          {
            id: 'ops',
            name: 'Operations',
            schema: [
              { name: 'region', type: 'string', label: 'Region', role: 'dimension' },
              { name: 'q1', type: 'number', label: 'Q1', role: 'measure' },
              { name: 'q4', type: 'number', label: 'Q4', role: 'measure' },
            ],
            rows: [
              { region: 'North', q1: 40, q4: 80 },
              { region: 'South', q1: 55, q4: 70 },
            ],
          },
          {
            id: 'activity',
            name: 'Daily Activity',
            schema: [
              { name: 'date', type: 'string', label: 'Date', role: 'dimension' },
              { name: 'count', type: 'number', label: 'Count', role: 'measure' },
            ],
            rows: [
              { date: '2026-01-05', count: 4 },
              { date: '2026-01-12', count: 9 },
              { date: '2026-02-02', count: 14 },
            ],
          },
        ],
        config: createDefaultConfig({
          id: 'ch3-studio-demo',
          title: 'CH3 Studio Parity',
          widgets: [
            {
              id: 'w-dumbbell',
              type: 'chart',
              title: 'Adoption',
              position: { x: 0, y: 0, w: 6, h: 4 },
              query: { datasetId: 'ops' },
              options: {
                chartType: 'dumbbell',
                xField: 'region',
                dumbbell: { startField: 'q1', endField: 'q4', variant: 'dumbbell' },
              },
            },
            {
              id: 'w-calendar',
              type: 'chart',
              title: 'Activity',
              position: { x: 6, y: 0, w: 6, h: 4 },
              query: { datasetId: 'activity' },
              options: {
                chartType: 'calendarHeatmap',
                xField: 'date',
                valueField: 'count',
                calendarHeatmap: { dateField: 'date', valueField: 'count', weekStart: 0 },
              },
            },
          ],
        }),
      });
      deck.mount(host);
      (window as unknown as Record<string, unknown>).__ch3Deck = deck;
    });

    const studioHost = page.locator('#studio-ch3-host');
    await studioHost.scrollIntoViewIfNeeded();
    await studioHost.locator('.pd-widget[data-widget-id="w-dumbbell"] .pd-widget-header').click();
    await studioHost.locator('[data-pd-dumbbell-variant="true"]').selectOption('rangeBar');
    await expect(studioHost.locator('[data-widget-id="w-dumbbell"] svg[role="img"]')).toHaveAttribute(
      'data-pc-dumbbell-variant',
      'rangeBar'
    );

    await studioHost.locator('.pd-widget[data-widget-id="w-calendar"] .pd-widget-header').click();
    await studioHost.locator('[data-pd-calendar-week-start="true"]').selectOption('1');
    await studioHost.locator('[data-pd-calendar-color-scale="true"]').selectOption('diverging');

    const roundTrip = await page.evaluate(async () => {
      const { PallattuDeck, serializeDeckConfig } = await import('@pallattu/deck');
      const deck = (window as unknown as {
        __ch3Deck: { exportConfig: () => unknown; destroy: () => void };
      }).__ch3Deck;
      const jsonStr = serializeDeckConfig(deck.exportConfig() as never);
      deck.destroy();

      const host = document.getElementById('studio-ch3-host')!;
      host.innerHTML = '';
      const reopened = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'ops',
            name: 'Operations',
            schema: [
              { name: 'region', type: 'string', label: 'Region', role: 'dimension' },
              { name: 'q1', type: 'number', label: 'Q1', role: 'measure' },
              { name: 'q4', type: 'number', label: 'Q4', role: 'measure' },
            ],
            rows: [
              { region: 'North', q1: 40, q4: 80 },
              { region: 'South', q1: 55, q4: 70 },
            ],
          },
          {
            id: 'activity',
            name: 'Daily Activity',
            schema: [
              { name: 'date', type: 'string', label: 'Date', role: 'dimension' },
              { name: 'count', type: 'number', label: 'Count', role: 'measure' },
            ],
            rows: [
              { date: '2026-01-05', count: 4 },
              { date: '2026-01-12', count: 9 },
              { date: '2026-02-02', count: 14 },
            ],
          },
        ],
        config: jsonStr,
      });
      reopened.mount(host);
      const dbVariant = (reopened.exportConfig().widgets[0]?.options?.dumbbell as { variant?: string })
        ?.variant;
      const calOpts = reopened.exportConfig().widgets[1]?.options?.calendarHeatmap as {
        weekStart?: number;
        colorScale?: string;
      };
      reopened.destroy();
      host.remove();
      return {
        dbVariant,
        weekStart: calOpts?.weekStart,
        colorScale: calOpts?.colorScale,
      };
    });

    expect(roundTrip).toEqual({
      dbVariant: 'rangeBar',
      weekStart: 1,
      colorScale: 'diverging',
    });
    expect(errors).toEqual([]);
  });

  test('fits a year-long calendar heatmap inside 320px width and buckets timezone-offset strings identically to Date', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(DEV_BASE);
    const bounds = await page.evaluate(async () => {
      const { PallattuChart } = await import('/packages/charts/src/index.ts');
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;top:0;left:0;width:320px;height:190px;background:#fff;z-index:10000;';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const offsetStr = '2025-01-01T23:30:00-05:00';
      const data = [
        { date: offsetStr, value: 10 },
        { date: new Date(offsetStr), value: 15 },
        { date: '2025-12-31T12:00:00Z', value: 20 },
      ];
      const chart = new PallattuChart(host, {
        type: 'calendarHeatmap',
        xField: 'date',
        valueField: 'value',
        data,
      });

      const svg = host.querySelector('svg')!;
      const svgRect = svg.getBoundingClientRect();
      const lastDay = host.querySelector('[data-pc-calendar-day="2025-12-31"]')!;
      const lastRect = lastDay.getBoundingClientRect();
      const jan2Active = host
        .querySelector('[data-pc-calendar-day="2025-01-02"]')
        ?.getAttribute('data-pc-calendar-active');
      const jan1Active = host
        .querySelector('[data-pc-calendar-day="2025-01-01"]')
        ?.getAttribute('data-pc-calendar-active');
      chart.destroy();
      host.remove();
      return {
        svgRight: svgRect.right,
        lastRight: lastRect.right,
        jan2Active,
        jan1Active,
      };
    });

    expect(bounds.lastRight).toBeLessThanOrEqual(bounds.svgRight + 0.5);
    expect(bounds.jan2Active).toBe('true');
    expect(bounds.jan1Active).toBe('false');
    expect(errors).toEqual([]);
  });
});
