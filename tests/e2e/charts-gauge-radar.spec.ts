import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts CH2: Gauge & Radar Chart Families', () => {
  test('renders gauge and radar charts with keyboard selection, legend toggling, and SVG/PNG exports in packed consumer', async ({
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

      // 1. Gauge with bands, target marker, needle, keyboard selection, and SVG/PNG exports
      const gHost = document.createElement('div');
      gHost.style.cssText = 'width:460px;height:280px;font-family:system-ui;';
      document.body.appendChild(gHost);

      const gaugeSelections: unknown[] = [];
      const gChart = new PallattuChart(gHost, {
        type: 'gauge',
        xField: 'metric',
        yField: 'value',
        gauge: {
          min: 0,
          max: 100,
          target: 80,
          subtext: 'Target 80',
          bands: [
            { label: 'Risk', max: 50, color: '#ef4444' },
            { label: 'Warn', max: 75, color: '#f59e0b' },
            { label: 'Good', max: 100, color: '#10b981' },
          ],
        },
        data: [{ metric: 'SLA', value: 86 }],
        onSelect: (ev) => gaugeSelections.push(ev.value),
      });

      const gaugeValueText = gHost.querySelector('[data-pc-gauge-value="true"]')?.textContent;
      const gaugeBandCount = gHost.querySelectorAll('[data-pc-gauge-band]').length;
      const hasGaugeTarget = gHost.querySelector('[data-pc-gauge-target="true"]') !== null;
      const hasGaugeNeedle = gHost.querySelector('[data-pc-gauge-needle="true"]') !== null;
      const gaugeFocusEl = gHost.querySelector('[tabindex="0"]') as SVGElement | null;
      gaugeFocusEl?.focus();
      gaugeFocusEl?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const gaugeSvg = gChart.exportSvg();
      const gaugePng = await gChart.exportPngDataUrl(2);

      // 2. Radar with polygon + circle grid, legend toggling, keyboard select, and exports
      const rHost = document.createElement('div');
      rHost.style.cssText = 'width:520px;height:300px;font-family:system-ui;';
      document.body.appendChild(rHost);

      const radarSelections: Array<{ value: unknown; seriesKey?: string }> = [];
      const rChart = new PallattuChart(rHost, {
        type: 'radar',
        xField: 'dim',
        showLegend: true,
        radar: { gridShape: 'polygon', levels: 4, min: 0, max: 100 },
        series: [
          { key: 'platform', label: 'Platform' },
          { key: 'benchmark', label: 'Benchmark' },
        ],
        data: [
          { dim: 'Speed', platform: 90, benchmark: 70 },
          { dim: 'Quality', platform: 85, benchmark: 80 },
          { dim: 'Cost', platform: 75, benchmark: 65 },
          { dim: 'Scale', platform: 92, benchmark: 76 },
          { dim: 'UX', platform: 88, benchmark: 72 },
        ],
        onSelect: (ev) => radarSelections.push({ value: ev.value, seriesKey: ev.seriesKey }),
      });

      const initialPolyCount = rHost.querySelectorAll('[data-pc-radar-series]').length;
      const gridShape = rHost.querySelector('svg')?.getAttribute('data-pc-radar-shape');
      const firstVertex = rHost.querySelector('[data-pc-radar-point="platform:0"]') as SVGElement | null;
      firstVertex?.focus();
      firstVertex?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      // Toggle second series off via legend item click
      const benchmarkLegendBtn = rHost.querySelector(
        'button[aria-label="Hide Benchmark series"]'
      ) as HTMLButtonElement | null;
      benchmarkLegendBtn?.click();
      const afterTogglePolyCount = rHost.querySelectorAll('[data-pc-radar-series]').length;

      rChart.update({
        type: 'radar',
        xField: 'dim',
        showLegend: true,
        radar: { gridShape: 'circle', levels: 4, min: 0, max: 100 },
        series: [
          { key: 'platform', label: 'Platform' },
          { key: 'benchmark', label: 'Benchmark' },
        ],
        data: [
          { dim: 'Speed', platform: 90, benchmark: 70 },
          { dim: 'Quality', platform: 85, benchmark: 80 },
          { dim: 'Cost', platform: 75, benchmark: 65 },
          { dim: 'Scale', platform: 92, benchmark: 76 },
          { dim: 'UX', platform: 88, benchmark: 72 },
        ],
      });
      const circleRings = rHost.querySelectorAll('circle[data-pc-radar-grid-ring]').length;
      const radarSvg = rChart.exportSvg();
      const radarPng = await rChart.exportPngDataUrl(2);

      return {
        gaugeValueText,
        gaugeBandCount,
        hasGaugeTarget,
        hasGaugeNeedle,
        gaugeSelections,
        hasGaugeSvg: Boolean(gaugeSvg && gaugeSvg.includes('86')),
        hasGaugePng: Boolean(gaugePng && gaugePng.startsWith('data:image/png;base64,')),
        initialPolyCount,
        gridShape,
        radarSelections,
        afterTogglePolyCount,
        circleRings,
        hasRadarSvg: Boolean(radarSvg && radarSvg.includes('Speed')),
        hasRadarPng: Boolean(radarPng && radarPng.startsWith('data:image/png;base64,')),
      };
    });

    expect(result).toEqual({
      gaugeValueText: '86',
      gaugeBandCount: 3,
      hasGaugeTarget: true,
      hasGaugeNeedle: true,
      gaugeSelections: ['SLA'],
      hasGaugeSvg: true,
      hasGaugePng: true,
      initialPolyCount: 2,
      gridShape: 'polygon',
      radarSelections: [{ value: 'Speed', seriesKey: 'platform' }],
      afterTogglePolyCount: 1,
      circleRings: 4,
      hasRadarSvg: true,
      hasRadarPng: true,
    });
    expect(errors).toEqual([]);
  });

  test('playground showcases, dark theme, code drawers, and Studio Inspector support gauge and radar with JSON reopen', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}#example/standalone-gauge`);
    await page.waitForSelector('#standalone-gauge svg');
    await expect(page.locator('#standalone-gauge [data-pc-gauge-value="true"]')).toHaveText('86');
    await page.locator('#gauge-sweep-mode').selectOption('wide');
    await page.locator('#gauge-scenario-val').selectOption('38');
    await expect(page.locator('#standalone-gauge [data-pc-gauge-value="true"]')).toHaveText('38');
    await page.locator('[data-code-toggle="standalone-gauge"]').click();
    await expect(page.locator('#standalone-gauge').locator('..').locator('.card-code-panel pre')).toContainText(
      "createGaugeChart"
    );

    await page.goto(`${DEV_BASE}#example/standalone-radar`);
    await page.waitForSelector('#standalone-radar svg');
    await expect(page.locator('#standalone-radar svg')).toHaveAttribute('data-pc-radar-shape', 'polygon');
    await page.locator('#radar-grid-shape').selectOption('circle');
    await expect(page.locator('#standalone-radar svg')).toHaveAttribute('data-pc-radar-shape', 'circle');

    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(page.locator('#standalone-radar svg')).toBeVisible();

    // Studio Inspector + JSON save/reopen in packed Studio consumer
    await page.goto(`${PACKED_BASE}/studio.html`);
    await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig } = await import('@pallattu/deck');
      const host = document.createElement('div');
      host.id = 'studio-ch2-host';
      host.style.cssText = 'width:1100px;height:680px;';
      document.body.appendChild(host);

      const deck = new PallattuDeck({
        mode: 'edit',
        datasets: [
          {
            id: 'metrics',
            name: 'Metrics',
            schema: [
              { name: 'dim', type: 'string', label: 'Dimension', role: 'dimension' },
              { name: 'actual', type: 'number', label: 'Actual', role: 'measure' },
              { name: 'target', type: 'number', label: 'Target', role: 'measure' },
            ],
            rows: [
              { dim: 'Speed', actual: 88, target: 80 },
              { dim: 'Quality', actual: 92, target: 85 },
              { dim: 'Cost', actual: 74, target: 70 },
            ],
          },
        ],
        config: createDefaultConfig({
          id: 'ch2-studio-demo',
          title: 'CH2 Studio Parity',
          widgets: [
            {
              id: 'w-gauge',
              type: 'chart',
              title: 'SLA Gauge',
              position: { x: 0, y: 0, w: 6, h: 4 },
              query: { datasetId: 'metrics' },
              options: {
                chartType: 'gauge',
                xField: 'dim',
                yField: 'actual',
                gauge: { min: 0, max: 100, target: 80, showNeedle: true },
              },
            },
            {
              id: 'w-radar',
              type: 'chart',
              title: 'Radar',
              position: { x: 6, y: 0, w: 6, h: 4 },
              query: { datasetId: 'metrics' },
              options: {
                chartType: 'radar',
                xField: 'dim',
                series: [{ key: 'actual', label: 'Actual' }, { key: 'target', label: 'Target' }],
                radar: { gridShape: 'polygon', showMarkers: true },
              },
            },
          ],
        }),
      });
      deck.mount(host);
      (window as unknown as Record<string, unknown>).__ch2Deck = deck;
    });

    const studioHost = page.locator('#studio-ch2-host');
    await studioHost.scrollIntoViewIfNeeded();
    await studioHost.locator('.pd-widget[data-widget-id="w-gauge"] .pd-widget-header').click();
    await expect(studioHost.locator('[data-pd-gauge-target="true"]')).toHaveValue('80');
    await studioHost.locator('[data-pd-gauge-needle="true"]').uncheck();

    await studioHost.locator('.pd-widget[data-widget-id="w-radar"] .pd-widget-header').click();
    await studioHost.locator('[data-pd-radar-grid-shape="true"]').selectOption('circle');
    await expect(studioHost.locator('[data-widget-id="w-radar"] svg')).toHaveAttribute(
      'data-pc-radar-shape',
      'circle'
    );

    const roundTrip = await page.evaluate(async () => {
      const { PallattuDeck, serializeDeckConfig } = await import('@pallattu/deck');
      const deck = (window as unknown as {
        __ch2Deck: { exportConfig: () => unknown; destroy: () => void };
      }).__ch2Deck;
      const jsonStr = serializeDeckConfig(deck.exportConfig() as never);
      deck.destroy();

      const host = document.getElementById('studio-ch2-host')!;
      host.innerHTML = '';
      const reopened = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'metrics',
            name: 'Metrics',
            schema: [
              { name: 'dim', type: 'string', label: 'Dimension', role: 'dimension' },
              { name: 'actual', type: 'number', label: 'Actual', role: 'measure' },
              { name: 'target', type: 'number', label: 'Target', role: 'measure' },
            ],
            rows: [
              { dim: 'Speed', actual: 88, target: 80 },
              { dim: 'Quality', actual: 92, target: 85 },
              { dim: 'Cost', actual: 74, target: 70 },
            ],
          },
        ],
        config: jsonStr,
      });
      reopened.mount(host);
      const gaugeNeedle = (reopened.exportConfig().widgets[0]?.options?.gauge as { showNeedle?: boolean })
        ?.showNeedle;
      const radarShape = host
        .querySelector('[data-widget-id="w-radar"] svg')
        ?.getAttribute('data-pc-radar-shape');
      reopened.destroy();
      host.remove();
      return { gaugeNeedle, radarShape };
    });

    expect(roundTrip).toEqual({
      gaugeNeedle: false,
      radarShape: 'circle',
    });
    expect(errors).toEqual([]);
  });

  test('omits missing radar measurements without rendering fake zero markers or tooltips', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(DEV_BASE);
    const radarInfo = await page.evaluate(async () => {
      const { PallattuChart } = await import('/packages/charts/src/index.ts');
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;top:0;left:0;width:420px;height:280px;background:#fff;z-index:10000;';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const chart = new PallattuChart(host, {
        type: 'radar',
        xField: 'dim',
        series: [{ key: 'score', label: 'Score' }],
        data: [
          { dim: 'Speed', score: 80 },
          { dim: 'Quality', score: null },
          { dim: 'Cost', score: 70 },
          { dim: 'Scale', score: 90 },
        ],
      });

      const missingMarker = host.querySelector('[data-pc-radar-point="score:1"]');
      const presentMarkers = host.querySelectorAll('[data-pc-radar-point]').length;
      const ariaLabels = Array.from(host.querySelectorAll('[data-pc-radar-point]')).map((el) =>
        el.getAttribute('aria-label')
      );
      chart.destroy();
      host.remove();
      return {
        hasMissingMarker: Boolean(missingMarker),
        presentMarkers,
        ariaLabels,
      };
    });

    expect(radarInfo.hasMissingMarker).toBe(false);
    expect(radarInfo.presentMarkers).toBe(3);
    expect(radarInfo.ariaLabels.some((lbl) => lbl?.includes('Quality'))).toBe(false);
    expect(errors).toEqual([]);
  });
});
