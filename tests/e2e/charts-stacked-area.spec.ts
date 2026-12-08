import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts: Stacked area and 100% stacked area', () => {
  test('reconciles monthly totals in stackedArea, normalizes nonzero months to 100%, handles zero-total months safely, and exports in packed consumer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/charts-only.html`);

    const absResult = await page.evaluate(async () => {
      const { PallattuChart } = await import('@pallattu/charts');
      const host = document.createElement('div');
      host.id = 'packed-stacked-area-host';
      host.style.cssText = 'width:680px;height:340px;font-family:system-ui;';
      document.body.appendChild(host);

      const selectedEvents: Array<{ value: unknown; seriesKey?: string }> = [];
      (window as unknown as Record<string, unknown>).__saSelected = selectedEvents;

      const data = [
        { month: 'Jan', platform: 100, analytics: 60, services: 40 },
        { month: 'Feb', platform: 150, analytics: 100, services: 50 },
        { month: 'Mar', platform: 0, analytics: 0, services: 0 },
        { month: 'Apr', platform: 200, analytics: 120, services: 80 },
      ];
      const series = [
        { key: 'platform', label: 'Platform' },
        { key: 'analytics', label: 'Analytics' },
        { key: 'services', label: 'Services' },
      ];

      const chart = new PallattuChart(host, {
        type: 'stackedArea',
        xField: 'month',
        series,
        showLegend: true,
        sharedTooltip: true,
        crosshair: true,
        data,
        onSelect: (ev) => selectedEvents.push({ value: ev.value, seriesKey: ev.seriesKey }),
      });
      (window as unknown as Record<string, unknown>).__saChart = chart;
      (window as unknown as Record<string, unknown>).__saOpts = {
        xField: 'month',
        series,
        showLegend: true,
        sharedTooltip: true,
        crosshair: true,
        data,
        onSelect: (ev: { value: unknown; seriesKey?: string }) =>
          selectedEvents.push({ value: ev.value, seriesKey: ev.seriesKey }),
      };

      const topY1 = [0, 1, 2, 3].map((idx) =>
        Number(host.querySelector(`[data-pc-stacked-point="services:${idx}"]`)?.getAttribute('data-pc-stack-y1'))
      );
      return {
        bandCount: host.querySelectorAll('[data-pc-stacked-area-series]').length,
        topY1,
      };
    });

    expect(absResult.bandCount).toBe(3);
    expect(absResult.topY1).toEqual([200, 300, 0, 400]);

    // Switch to 100% normalizedStackedArea and verify normalization + zero-total month
    const normResult = await page.evaluate(async () => {
      const chart = (window as unknown as {
        __saChart: {
          update: (opts: unknown) => void;
          exportSvg: () => string | null;
          exportPngDataUrl: (scale?: number) => Promise<string | null>;
        };
      }).__saChart;
      const baseOpts = (window as unknown as { __saOpts: Record<string, unknown> }).__saOpts;

      chart.update({
        ...baseOpts,
        type: 'normalizedStackedArea',
      });

      const host = document.getElementById('packed-stacked-area-host')!;
      const topY1 = [0, 1, 2, 3].map((idx) =>
        Number(host.querySelector(`[data-pc-stacked-point="services:${idx}"]`)?.getAttribute('data-pc-stack-y1'))
      );
      const zeroTotalAttr = host
        .querySelector('[data-pc-stacked-point="services:2"]')
        ?.getAttribute('data-pc-zero-total');
      const zeroGuide = host.querySelector('[data-pc-zero-total-month="Mar"]') !== null;
      const svgMarkup = chart.exportSvg();
      const pngUrl = await chart.exportPngDataUrl(2);
      const allText = Array.from(host.querySelectorAll('svg text'))
        .map((t) => t.textContent ?? '')
        .join(' ');

      return {
        topY1,
        zeroTotalAttr,
        zeroGuide,
        hasSvg: Boolean(svgMarkup && svgMarkup.includes('100%')),
        hasPng: Boolean(pngUrl && pngUrl.startsWith('data:image/png;base64,')),
        hasNaN: allText.includes('NaN') || allText.includes('Infinity'),
      };
    });

    expect(normResult.topY1).toEqual([1, 1, 0, 1]);
    expect(normResult.zeroTotalAttr).toBe('true');
    expect(normResult.zeroGuide).toBe(true);
    expect(normResult.hasSvg).toBe(true);
    expect(normResult.hasPng).toBe(true);
    expect(normResult.hasNaN).toBe(false);

    // Toggle legend off for Services -> remaining 2 series re-normalize nonzero months to 1
    const host = page.locator('#packed-stacked-area-host');
    await host.scrollIntoViewIfNeeded();
    await host.getByRole('button', { name: 'Hide Services series' }).click();
    await expect(host.locator('[data-pc-stacked-area-series]')).toHaveCount(2);
    const analyticsTopJan = Number(
      await host.locator('[data-pc-stacked-point="analytics:0"]').getAttribute('data-pc-stack-y1')
    );
    expect(analyticsTopJan).toBe(1);

    // Keyboard Tab + Enter selection on a stacked point
    await host.locator('[data-pc-stacked-point="analytics:3"]').focus();
    await page.keyboard.press('Enter');
    const selected = await page.evaluate(
      () =>
        (window as unknown as {
          __saSelected: Array<{ value: unknown; seriesKey?: string }>;
        }).__saSelected
    );
    expect(selected.at(-1)).toEqual({ value: 'Apr', seriesKey: 'analytics' });

    expect(errors).toEqual([]);
  });

  test('supports Studio stackedArea / normalizedStackedArea configuration, Inspector switching, and JSON save/reopen in packed consumer', async ({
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
      host.id = 'studio-stacked-area-host';
      host.style.cssText = 'width:1100px;height:680px;margin-top:20px;';
      document.body.appendChild(host);

      const rows = [
        { month: 'Jan', platform: 120, analytics: 80 },
        { month: 'Feb', platform: 0, analytics: 0 },
        { month: 'Mar', platform: 180, analytics: 120 },
      ];

      const deck = new PallattuDeck({
        mode: 'edit',
        datasets: [
          {
            id: 'monthly_rev',
            name: 'Monthly Product Revenue',
            schema: [
              { name: 'month', type: 'string', label: 'Month' },
              { name: 'platform', type: 'number', label: 'Platform' },
              { name: 'analytics', type: 'number', label: 'Analytics' },
            ],
            rows,
          },
        ],
        config: createDefaultConfig({
          id: 'stacked-area-studio',
          title: 'Revenue Mix Studio',
          widgets: [
            {
              id: 'w-stacked-area',
              type: 'chart',
              title: 'Monthly Product Revenue',
              position: { x: 0, y: 0, w: 12, h: 4 },
              query: { datasetId: 'monthly_rev' },
              options: {
                chartType: 'stackedArea',
                xField: 'month',
                series: [
                  { key: 'platform', label: 'Platform' },
                  { key: 'analytics', label: 'Analytics' },
                ],
              },
            },
          ],
        }),
      });
      deck.mount(host);
      (window as unknown as Record<string, unknown>).__saDeck = deck;
    });

    const host = page.locator('#studio-stacked-area-host');
    await host.scrollIntoViewIfNeeded();
    await expect(host.locator('[data-pc-stacked-area-series]')).toHaveCount(2);

    // Open Inspector and switch Chart Type from stackedArea -> normalizedStackedArea
    await host.locator('.pd-widget[data-widget-id="w-stacked-area"] .pd-widget-header').click();
    const chartTypeSelect = page
      .locator('.pd-inspector label', { hasText: 'Chart Type' })
      .locator('select');
    await expect(chartTypeSelect).toHaveValue('stackedArea');
    await chartTypeSelect.selectOption('normalizedStackedArea');

    const reopenedState = await page.evaluate(async () => {
      const { PallattuDeck, serializeDeckConfig } = await import('@pallattu/deck');
      const deck = (window as unknown as {
        __saDeck: { exportConfig: () => unknown; destroy: () => void };
      }).__saDeck;
      const jsonStr = serializeDeckConfig(deck.exportConfig() as never);
      deck.destroy();

      const hostEl = document.getElementById('studio-stacked-area-host')!;
      hostEl.innerHTML = '';

      const reopened = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'monthly_rev',
            name: 'Monthly Product Revenue',
            schema: [
              { name: 'month', type: 'string', label: 'Month' },
              { name: 'platform', type: 'number', label: 'Platform' },
              { name: 'analytics', type: 'number', label: 'Analytics' },
            ],
            rows: [
              { month: 'Jan', platform: 120, analytics: 80 },
              { month: 'Feb', platform: 0, analytics: 0 },
              { month: 'Mar', platform: 180, analytics: 120 },
            ],
          },
        ],
        config: jsonStr,
      });
      reopened.mount(hostEl);
      const chartType = reopened.exportConfig().widgets[0]?.options?.chartType;
      const bandCount = hostEl.querySelectorAll('[data-pc-stacked-area-series]').length;
      const has100 = Array.from(hostEl.querySelectorAll('svg text')).some(
        (t) => t.textContent?.trim() === '100%'
      );
      reopened.destroy();
      hostEl.remove();
      return { chartType, bandCount, has100 };
    });

    expect(reopenedState).toEqual({
      chartType: 'normalizedStackedArea',
      bandCount: 2,
      has100: true,
    });
    expect(errors).toEqual([]);
  });

  test('playground #standalone-stacked-area switches between absolute and 100% share, inspects zero-total month, toggles dark theme, and renders code drawer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}#example/standalone-stacked-area`);
    await page.waitForSelector('#standalone-stacked-area svg[role="img"]');

    const chartBox = page.locator('#standalone-stacked-area');
    const summaryPanel = page.locator('#stacked-area-summary');

    await expect(chartBox.locator('[data-pc-stacked-area-series]')).toHaveCount(3);
    await expect(chartBox.locator('[data-pc-zero-total-month="Apr"]')).toHaveCount(1);

    // Select zero-total month Apr by keyboard
    await chartBox.locator('[data-pc-stacked-point="services:3"]').focus();
    await page.keyboard.press('Enter');
    await expect(summaryPanel).toContainText('Apr: Month Total $0');
    await expect(summaryPanel).toContainText('Zero-total month handled cleanly');

    // Switch to Absolute Contributions ($) and select Mar
    await page.locator('#stacked-area-mode').selectOption('stackedArea');
    await expect(page.locator('#stacked-area-status')).toContainText('Absolute | 7 months');
    await chartBox.locator('[data-pc-stacked-point="services:2"]').click();
    await expect(summaryPanel).toContainText('Mar (absolute): Month Total $300,000');

    // Dark theme check
    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(chartBox.locator('svg[role="img"]')).toBeVisible();

    // </> Code drawer TypeScript + React tabs
    await page.locator('[data-code-toggle="standalone-stacked-area"]').click();
    const card = chartBox.locator('..');
    await expect(card.locator('.card-code-panel pre')).toContainText('normalizedStackedArea');
    await card.locator('.card-code-tab', { hasText: 'React' }).click();
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/react/charts');

    expect(errors).toEqual([]);
  });
});
