import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts CH5: Modular Per-Chart Subpaths', () => {
  test('renders standalone donut, gauge core, and unregistered fallback without loading root index.es.js', async ({
    page,
  }) => {
    const errors: string[] = [];
    const requestedUrls: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    page.on('request', (req) => {
      requestedUrls.push(req.url());
    });

    await page.goto(`${PACKED_BASE}/charts-modular.html`);

    const donutPaths = page.locator('#mount-donut svg[role="img"] path');
    await expect(donutPaths).toHaveCount(3);

    // Keyboard select first donut slice
    const firstSlice = donutPaths.first();
    await firstSlice.focus();
    await firstSlice.press('Enter');

    const metricsText = await page.locator('#metrics').textContent();
    const metrics = JSON.parse(metricsText || '{}') as {
      product: string;
      selectedSlice: string | null;
      hasDonutSvgExport: boolean;
    };
    expect(metrics.product).toBe('charts-modular');
    expect(metrics.selectedSlice).toBe('Enterprise');
    expect(metrics.hasDonutSvgExport).toBe(true);

    // Gauge rendered through PallattuChartCore + gaugeChartRenderers
    await expect(page.locator('#mount-gauge [data-pc-gauge-value="true"]')).toHaveText('84');

    // Unregistered chart type shows accessible fallback without throwing
    const fallback = page.locator('#mount-unregistered [data-pc-unregistered-type="sankey"]');
    await expect(fallback).toHaveAttribute('role', 'status');
    await expect(fallback).toContainText('@pallattu/charts/sankey');

    // Root bundle was never fetched by browser ES module loader
    expect(requestedUrls.some((url) => url.endsWith('/index.es.js'))).toBe(false);
    expect(requestedUrls.some((url) => url.endsWith('/pie.es.js'))).toBe(true);
    expect(errors).toEqual([]);
  });
});
