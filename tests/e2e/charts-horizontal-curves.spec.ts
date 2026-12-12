import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts CH1: Horizontal Stacked, Diverging Bars & Line/Area Curves', () => {
  test('renders horizontalStackedBar, horizontalNormalizedStackedBar, divergingBar, and curves across SVG, stacked area, facets, and canvas in packed consumer', async ({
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

      // 1. Horizontal stacked & 100% normalized with zero-total safety + keyboard select + legend toggle
      const hHost = document.createElement('div');
      hHost.style.cssText = 'width:640px;height:300px;font-family:system-ui;';
      document.body.appendChild(hHost);

      const hSelected: unknown[] = [];
      const hChart = new PallattuChart(hHost, {
        type: 'horizontalStackedBar',
        xField: 'region',
        showLegend: true,
        series: [
          { key: 'platform', label: 'Platform' },
          { key: 'analytics', label: 'Analytics' },
        ],
        data: [
          { region: 'North', platform: 60, analytics: 40 },
          { region: 'South', platform: 0, analytics: 0 },
          { region: 'East', platform: 80, analytics: 20 },
        ],
        onSelect: (ev) => hSelected.push(ev.value),
      });

      const stackedMode = hHost.querySelector('svg')?.getAttribute('data-pc-horizontal-mode');
      const stackedRects = hHost.querySelectorAll('rect[data-pc-horizontal-mode="stacked"]').length;

      // Keyboard select first bar
      const firstRect = hHost.querySelector('rect[data-series-key="platform"]') as SVGRectElement | null;
      firstRect?.focus();
      firstRect?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      hChart.update({
        type: 'horizontalNormalizedStackedBar',
        xField: 'region',
        showLegend: true,
        series: [
          { key: 'platform', label: 'Platform' },
          { key: 'analytics', label: 'Analytics' },
        ],
        data: [
          { region: 'North', platform: 60, analytics: 40 },
          { region: 'South', platform: 0, analytics: 0 },
          { region: 'East', platform: 80, analytics: 20 },
        ],
      });
      const normMode = hHost.querySelector('svg')?.getAttribute('data-pc-horizontal-mode');
      const normRects = hHost.querySelectorAll('rect[data-pc-horizontal-mode="normalized"]').length;
      const normSvg = hChart.exportSvg();

      // 2. Diverging bar with leftSeries/rightSeries, center zero axis, and value labels
      const dHost = document.createElement('div');
      dHost.style.cssText = 'width:640px;height:280px;font-family:system-ui;';
      document.body.appendChild(dHost);
      const dChart = new PallattuChart(dHost, {
        type: 'divergingBar',
        xField: 'feature',
        showLegend: true,
        divergingBar: {
          leftSeries: ['detractors'],
          rightSeries: ['promoters'],
          symmetricAxis: true,
          showValueLabels: true,
        },
        series: [
          { key: 'detractors', label: 'Detractors', color: '#ef4444' },
          { key: 'promoters', label: 'Promoters', color: '#10b981' },
        ],
        data: [
          { feature: 'Speed', detractors: 12, promoters: 74 },
          { feature: 'Export', detractors: 8, promoters: 82 },
        ],
      });
      const divMode = dHost.querySelector('svg')?.getAttribute('data-pc-horizontal-mode');
      const hasZeroAxis = dHost.querySelector('[data-pc-zero-axis="true"]') !== null;
      const divSvg = dChart.exportSvg();
      const divPng = await dChart.exportPngDataUrl(2);

      // 3. Curves across line (linear keeps polyline, smooth/step use path), stackedArea, facets, and canvas
      const cHost = document.createElement('div');
      cHost.style.cssText = 'width:640px;height:280px;font-family:system-ui;';
      document.body.appendChild(cHost);
      const lineData = [
        { month: 'Jan', a: 20, b: 10 },
        { month: 'Feb', a: 55, b: 25 },
        { month: 'Mar', a: 40, b: 30 },
        { month: 'Apr', a: 80, b: 45 },
      ];
      const cChart = new PallattuChart(cHost, {
        type: 'line',
        xField: 'month',
        series: [{ key: 'a' }, { key: 'b' }],
        data: lineData,
      });
      const linearPolylineCount = cHost.querySelectorAll('svg polyline[data-series-key]').length;

      cChart.update({
        type: 'line',
        xField: 'month',
        curve: 'smooth',
        series: [{ key: 'a' }, { key: 'b', curve: 'stepAfter' }],
        data: lineData,
      });
      const smoothPathD = cHost.querySelector('svg path[data-curve="smooth"][data-series-key="a"]')?.getAttribute('d') ?? '';
      const stepPathD = cHost.querySelector('svg path[data-curve="stepAfter"][data-series-key="b"]')?.getAttribute('d') ?? '';

      cChart.update({
        type: 'stackedArea',
        xField: 'month',
        curve: 'stepBefore',
        series: [{ key: 'a' }, { key: 'b' }],
        data: lineData,
      });
      const stackedBandCurve = cHost.querySelector('[data-pc-stacked-area-series="a"]')?.getAttribute('data-curve');
      const stackedLineCurve = cHost.querySelector('svg path[data-curve="stepBefore"][data-series-key="b"]')?.getAttribute('d') ?? '';

      cChart.update({
        type: 'line',
        xField: 'month',
        curve: 'step',
        facet: { field: 'region', columns: 2 },
        series: [{ key: 'a' }],
        data: [
          { region: 'NA', month: 'Jan', a: 10 },
          { region: 'NA', month: 'Feb', a: 30 },
          { region: 'EMEA', month: 'Jan', a: 15 },
          { region: 'EMEA', month: 'Feb', a: 25 },
        ],
      });
      const facetStepCount = cHost.querySelectorAll('svg path[data-curve="step"]').length;

      cChart.update({
        type: 'line',
        xField: 'month',
        curve: 'smooth',
        renderer: 'canvas',
        series: [{ key: 'a' }],
        data: lineData,
      });
      const hasCanvas = cHost.querySelector('canvas') !== null;
      const canvasPng = await cChart.exportPngDataUrl(2);

      return {
        stackedMode,
        stackedRects,
        hSelected,
        normMode,
        normRects,
        hasNormSvg: Boolean(normSvg && normSvg.includes('100%')),
        divMode,
        hasZeroAxis,
        hasDivSvg: Boolean(divSvg && divSvg.includes('Speed')),
        hasDivPng: Boolean(divPng && divPng.startsWith('data:image/png;base64,')),
        linearPolylineCount,
        smoothHasCubic: smoothPathD.includes(' C '),
        stepHasLine: stepPathD.includes(' L '),
        stackedBandCurve,
        stackedLineHasMove: stackedLineCurve.startsWith('M '),
        facetStepCount,
        hasCanvas,
        hasCanvasPng: Boolean(canvasPng && canvasPng.startsWith('data:image/png;base64,')),
      };
    });

    expect(result).toEqual({
      stackedMode: 'stacked',
      stackedRects: 6,
      hSelected: ['North'],
      normMode: 'normalized',
      normRects: 4, // South (0, 0) safely emits 0 non-zero-width bars without NaN
      hasNormSvg: true,
      divMode: 'diverging',
      hasZeroAxis: true,
      hasDivSvg: true,
      hasDivPng: true,
      linearPolylineCount: 2,
      smoothHasCubic: true,
      stepHasLine: true,
      stackedBandCurve: 'stepBefore',
      stackedLineHasMove: true,
      facetStepCount: 2,
      hasCanvas: true,
      hasCanvasPng: true,
    });
    expect(errors).toEqual([]);
  });

  test('playground showcases and Studio Inspector support horizontal stacked, diverging bar, and curves with JSON reopen', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    // 1. Playground #standalone-horizontal-stacked, #standalone-diverging-bar, and #standalone-series-styling
    await page.goto(`${DEV_BASE}#example/standalone-horizontal-stacked`);
    await page.waitForSelector('#standalone-horizontal-stacked svg');
    await expect(page.locator('#standalone-horizontal-stacked svg')).toHaveAttribute(
      'data-pc-horizontal-mode',
      'stacked'
    );
    await page.locator('#horizontal-stacked-mode').selectOption('horizontalNormalizedStackedBar');
    await expect(page.locator('#standalone-horizontal-stacked svg')).toHaveAttribute(
      'data-pc-horizontal-mode',
      'normalized'
    );

    await page.goto(`${DEV_BASE}#example/standalone-diverging-bar`);
    await page.waitForSelector('#standalone-diverging-bar svg');
    await expect(page.locator('#standalone-diverging-bar [data-pc-zero-axis="true"]')).toHaveCount(1);
    await page.locator('#diverging-symmetric').uncheck();
    await expect(page.locator('#standalone-diverging-bar svg')).toBeVisible();

    await page.goto(`${DEV_BASE}#example/standalone-series-styling`);
    await page.waitForSelector('#standalone-series-styling svg polyline');
    await page.locator('#series-styling-curve').selectOption('smooth');
    await expect(page.locator('#standalone-series-styling svg path[data-curve="smooth"]')).toHaveCount(3);
    await page.locator('#series-styling-curve').selectOption('stepAfter');
    await expect(page.locator('#standalone-series-styling svg path[data-curve="stepAfter"]')).toHaveCount(3);

    // 2. Studio Inspector & JSON save/reopen in isolated packed Studio consumer
    await page.goto(`${PACKED_BASE}/studio.html`);
    await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig } = await import('@pallattu/deck');
      const host = document.createElement('div');
      host.id = 'studio-ch1-host';
      host.style.cssText = 'width:1100px;height:680px;';
      document.body.appendChild(host);

      const deck = new PallattuDeck({
        mode: 'edit',
        datasets: [
          {
            id: 'survey',
            name: 'Survey Sentiment',
            schema: [
              { name: 'feature', type: 'string', label: 'Feature', role: 'dimension' },
              { name: 'detractors', type: 'number', label: 'Detractors', role: 'measure' },
              { name: 'promoters', type: 'number', label: 'Promoters', role: 'measure' },
            ],
            rows: [
              { feature: 'Search', detractors: 10, promoters: 75 },
              { feature: 'Export', detractors: 6, promoters: 84 },
            ],
          },
        ],
        config: createDefaultConfig({
          id: 'ch1-studio-demo',
          title: 'CH1 Studio Parity',
          widgets: [
            {
              id: 'w-div',
              type: 'chart',
              title: 'Sentiment',
              position: { x: 0, y: 0, w: 6, h: 4 },
              query: { datasetId: 'survey' },
              options: {
                chartType: 'divergingBar',
                xField: 'feature',
                series: [
                  { key: 'detractors', label: 'Detractors' },
                  { key: 'promoters', label: 'Promoters' },
                ],
                divergingBar: {
                  leftSeries: ['detractors'],
                  rightSeries: ['promoters'],
                  symmetricAxis: true,
                },
              },
            },
            {
              id: 'w-line',
              type: 'chart',
              title: 'Trend',
              position: { x: 6, y: 0, w: 6, h: 4 },
              query: { datasetId: 'survey' },
              options: {
                chartType: 'line',
                xField: 'feature',
                curve: 'linear',
                series: [{ key: 'promoters', label: 'Promoters' }],
              },
            },
          ],
        }),
      });
      deck.mount(host);
      (window as unknown as Record<string, unknown>).__ch1Deck = deck;
    });

    const studioHost = page.locator('#studio-ch1-host');
    await studioHost.scrollIntoViewIfNeeded();
    await studioHost.locator('.pd-widget[data-widget-id="w-div"] .pd-widget-header').click();
    await expect(studioHost.locator('[data-pd-diverging-left-series="true"]')).toHaveValue('detractors');
    await studioHost.locator('[data-pd-diverging-value-labels="true"]').check();

    await studioHost.locator('.pd-widget[data-widget-id="w-line"] .pd-widget-header').click();
    await studioHost.locator('[data-pd-chart-curve="true"]').selectOption('smooth');
    await expect(studioHost.locator('[data-widget-id="w-line"] svg path[data-curve="smooth"]')).toHaveCount(1);

    const roundTrip = await page.evaluate(async () => {
      const { PallattuDeck, serializeDeckConfig } = await import('@pallattu/deck');
      const deck = (window as unknown as {
        __ch1Deck: { exportConfig: () => unknown; destroy: () => void };
      }).__ch1Deck;
      const jsonStr = serializeDeckConfig(deck.exportConfig() as never);
      deck.destroy();

      const host = document.getElementById('studio-ch1-host')!;
      host.innerHTML = '';
      const reopened = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'survey',
            name: 'Survey Sentiment',
            schema: [
              { name: 'feature', type: 'string', label: 'Feature', role: 'dimension' },
              { name: 'detractors', type: 'number', label: 'Detractors', role: 'measure' },
              { name: 'promoters', type: 'number', label: 'Promoters', role: 'measure' },
            ],
            rows: [
              { feature: 'Search', detractors: 10, promoters: 75 },
              { feature: 'Export', detractors: 6, promoters: 84 },
            ],
          },
        ],
        config: jsonStr,
      });
      reopened.mount(host);
      const divOpts = reopened.exportConfig().widgets[0]?.options?.divergingBar as {
        showValueLabels?: boolean;
      };
      const lineCurve = reopened.exportConfig().widgets[1]?.options?.curve;
      const smoothCount = host.querySelectorAll('[data-widget-id="w-line"] svg path[data-curve="smooth"]').length;
      reopened.destroy();
      host.remove();
      return {
        showValueLabels: divOpts?.showValueLabels,
        lineCurve,
        smoothCount,
      };
    });

    expect(roundTrip).toEqual({
      showValueLabels: true,
      lineCurve: 'smooth',
      smoothCount: 1,
    });
    expect(errors).toEqual([]);
  });
});
