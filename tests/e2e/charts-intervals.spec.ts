import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts: Interval series and error bars', () => {
  test('renders bands and error bars with Y-domain expansion, missing-bound gaps, legend toggle, keyboard ARIA bounds, and SVG/PNG exports in packed consumer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/charts-only.html`);

    await page.evaluate(async () => {
      const { PallattuChart } = await import('@pallattu/charts');
      const host = document.createElement('div');
      host.id = 'packed-intervals-host';
      host.style.cssText = 'width:680px;height:340px;font-family:system-ui;';
      document.body.appendChild(host);

      const rows = [
        { month: 'Jan', measured: 150, measuredLow: 135, measuredHigh: 165, forecast: null, forecastLow: null, forecastHigh: null },
        { month: 'Feb', measured: 165, measuredLow: null, measuredHigh: 180, forecast: null, forecastLow: null, forecastHigh: null },
        { month: 'Mar', measured: 175, measuredLow: 160, measuredHigh: 190, forecast: 175, forecastLow: 162, forecastHigh: 188 },
        { month: 'Apr', measured: null, measuredLow: null, measuredHigh: null, forecast: 190, forecastLow: 170, forecastHigh: 210 },
        { month: 'May', measured: null, measuredLow: null, measuredHigh: null, forecast: 205, forecastLow: null, forecastHigh: null },
        { month: 'Jun', measured: null, measuredLow: null, measuredHigh: null, forecast: 220, forecastLow: 180, forecastHigh: 280 },
        { month: 'Jul', measured: null, measuredLow: null, measuredHigh: null, forecast: 235, forecastLow: 185, forecastHigh: 310 },
      ];

      const makeOpts = (connectNulls: boolean) => ({
        type: 'combo' as const,
        xField: 'month',
        showLegend: true,
        crosshair: true,
        sharedTooltip: true,
        series: [
          {
            key: 'measured',
            label: 'Measured',
            type: 'bar' as const,
            color: '#2563eb',
            interval: {
              lowerField: 'measuredLow',
              upperField: 'measuredHigh',
              style: 'errorBar' as const,
              label: '+/- 1 SD',
            },
          },
          {
            key: 'forecast',
            label: 'Forecast',
            type: 'line' as const,
            color: '#0ea5e9',
            lineStyle: 'dashed' as const,
            connectNulls,
            interval: {
              lowerField: 'forecastLow',
              upperField: 'forecastHigh',
              style: 'band' as const,
              connectNulls,
              label: '90% CI',
            },
          },
        ],
        data: rows,
        onSelect: () => {},
      });

      const chart = new PallattuChart(host, makeOpts(false));
      (window as unknown as Record<string, unknown>).__ivChart = chart;
      (window as unknown as Record<string, unknown>).__ivMakeOpts = makeOpts;
    });

    const host = page.locator('#packed-intervals-host');
    const svg = host.locator('svg[role="img"]');
    await expect(svg).toBeVisible();

    // Error bars skip Feb (missing measuredLow) -> 2 error bars for 3 measured bars
    await expect(svg.locator('[data-pc-error-bar="true"][data-series-key="measured"]')).toHaveCount(2);

    // Band splits into 2 separate <path> segments around May when connectNulls is false
    await expect(svg.locator('path[data-pc-interval-band="true"][data-series-key="forecast"]')).toHaveCount(2);

    // Y-axis top tick accommodates forecastHigh = 310 (> max point value 235)
    const maxTick = await svg.evaluate((el) => {
      const nums = Array.from(el.querySelectorAll('text'))
        .map((t) => Number(String(t.textContent ?? '').replace(/[^0-9.-]/g, '')))
        .filter((n) => Number.isFinite(n));
      return Math.max(...nums);
    });
    expect(maxTick).toBeGreaterThanOrEqual(310);

    // Legend toggle hides both series and its interval band/error bars together
    await host.getByRole('button', { name: 'Hide Forecast series' }).click();
    await expect(svg.locator('[data-pc-interval-band="true"]')).toHaveCount(0);
    await host.getByRole('button', { name: 'Show Forecast series' }).click();
    await expect(svg.locator('path[data-pc-interval-band="true"]')).toHaveCount(2);

    // Keyboard focus on Jan bar reveals tooltip with interval range and ARIA label includes bounds
    const janBar = svg.locator('[role="button"]').first();
    await expect(janBar).toHaveAttribute('aria-label', /\+\/- 1 SD: 135 to 165/);
    await janBar.focus();
    await expect(host.locator('.pc-chart-tooltip')).toContainText('135 to 165');

    // connectNulls: true merges the two forecast bands into 1 <path>
    await page.evaluate(() => {
      const c = (window as unknown as { __ivChart: { update: (o: unknown) => void } }).__ivChart;
      const mk = (window as unknown as { __ivMakeOpts: (cn: boolean) => unknown }).__ivMakeOpts;
      c.update(mk(true));
    });
    await expect(svg.locator('path[data-pc-interval-band="true"][data-series-key="forecast"]')).toHaveCount(1);

    // Light & dark export fidelity
    const exportInfo = await page.evaluate(async () => {
      const c = (window as unknown as {
        __ivChart: {
          exportSvg: (o?: { background?: string }) => string | null;
          exportPngDataUrl: (s?: number, o?: { background?: string }) => Promise<string | null>;
        };
      }).__ivChart;
      const results = [];
      for (const background of ['#ffffff', '#0f172a']) {
        const markup = c.exportSvg({ background })!;
        const doc = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
        const pngUrl = (await c.exportPngDataUrl(1, { background }))!;
        results.push({
          hasCssVar: markup.includes('var(--pd-'),
          bandCount: doc.querySelectorAll('[data-pc-interval-band="true"]').length,
          errorBarCount: doc.querySelectorAll('[data-pc-error-bar="true"]').length,
          isPng: pngUrl.startsWith('data:image/png;base64,'),
        });
      }
      return results;
    });

    for (const exp of exportInfo) {
      expect(exp.hasCssVar).toBe(false);
      expect(exp.bandCount).toBe(1);
      expect(exp.errorBarCount).toBe(2);
      expect(exp.isPng).toBe(true);
    }

    expect(errors).toEqual([]);
  });

  test('playground #standalone-intervals updates across style, missing bounds, fixed annotation band, themes, and code drawer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}#example/standalone-intervals`);
    await page.waitForSelector('#standalone-intervals svg');

    const chartBox = page.locator('#standalone-intervals');
    await expect(chartBox.locator('[data-pc-annotation="target-zone"]')).toBeVisible();
    await expect(chartBox.locator('[data-pc-error-bar="true"][data-series-key="measured"]')).toHaveCount(6);
    await expect(chartBox.locator('path[data-pc-interval-band="true"][data-series-key="forecast"]')).toHaveCount(2);

    // Switch forecast style to both (adds error bars to forecast too)
    await page.locator('#intervals-forecast-style').selectOption('both');
    await expect(chartBox.locator('[data-pc-error-bar="true"][data-series-key="forecast"]')).toHaveCount(5);

    // Include complete bounds (Apr and Oct restored)
    await page.locator('#intervals-missing-bounds').uncheck();
    await expect(chartBox.locator('[data-pc-error-bar="true"][data-series-key="measured"]')).toHaveCount(7);
    await expect(chartBox.locator('path[data-pc-interval-band="true"][data-series-key="forecast"]')).toHaveCount(1);

    // Toggle off fixed annotation band
    await page.locator('#intervals-fixed-annotation').uncheck();
    await expect(chartBox.locator('[data-pc-annotation="target-zone"]')).toHaveCount(0);

    // Toggle dark theme
    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(chartBox.locator('path[data-pc-interval-band="true"]')).toHaveCount(1);

    // Check </> Code drawer TypeScript and React tabs
    await page.locator('[data-code-toggle="standalone-intervals"]').click();
    const card = chartBox.locator('..');
    await expect(card.locator('.card-code-panel pre')).toContainText('lowerField');
    await card.locator('.card-code-tab', { hasText: 'React' }).click();
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/react/charts');

    expect(errors).toEqual([]);
  });
});
