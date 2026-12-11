import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Synchronized Chart Crosshairs & Interactive Annotations', () => {
  test('syncs hover crosshairs across SVG and canvas charts and supports click/keyboard annotations', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/charts-only.html`);

    await page.evaluate(async () => {
      const { PallattuChart, createChartSync } = await import('@pallattu/charts');
      const wrap = document.createElement('div');
      wrap.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:16px;width:960px;';
      document.body.appendChild(wrap);

      const host1 = document.createElement('div');
      host1.id = 'sync-svg-host';
      host1.style.cssText = 'width:460px;height:260px;';
      const host2 = document.createElement('div');
      host2.id = 'sync-canvas-host';
      host2.style.cssText = 'width:460px;height:260px;';
      wrap.append(host1, host2);

      const rows = [
        { month: 'Jan', revenue: 42000, margin: 0.31 },
        { month: 'Feb', revenue: 51000, margin: 0.34 },
        { month: 'Mar', revenue: 48500, margin: 0.29 },
        { month: 'Apr', revenue: 62000, margin: 0.37 },
        { month: 'May', revenue: 59000, margin: 0.35 },
      ];

      (window as unknown as { __annUpdates: number }).__annUpdates = 0;

      const chart1 = new PallattuChart(host1, {
        type: 'line',
        xField: 'month',
        series: [{ key: 'revenue', label: 'Revenue' }],
        crosshair: true,
        interactiveAnnotations: true,
        data: rows,
        onAnnotationsChange: () => {
          (window as unknown as { __annUpdates: number }).__annUpdates += 1;
        },
      });

      const chart2 = new PallattuChart(host2, {
        type: 'line',
        renderer: 'canvas',
        xField: 'month',
        series: [{ key: 'margin', label: 'Margin' }],
        crosshair: true,
        data: rows,
      });

      const sync = createChartSync();
      sync.attach(chart1, 'svg-chart');
      sync.attach(chart2, 'canvas-chart');
    });

    const svg1 = page.locator('#sync-svg-host svg').first();
    const box = await svg1.boundingBox();
    expect(box).not.toBeNull();

    await page.mouse.move(box!.x + box!.width * 0.55, box!.y + box!.height * 0.5);
    await expect(page.locator('#sync-svg-host [data-pc-crosshair="true"]')).not.toHaveCSS('display', 'none');
    await expect(page.locator('#sync-canvas-host [data-pc-crosshair="true"]')).not.toHaveCSS('display', 'none');
    const syncedX1 = Number(
      await page.locator('#sync-canvas-host [data-pc-crosshair="true"]').getAttribute('x1')
    );
    expect(syncedX1).toBeGreaterThan(0);

    await page.mouse.move(box!.x - 20, box!.y - 20);
    await expect(page.locator('#sync-svg-host [data-pc-crosshair="true"]')).toHaveCSS('display', 'none');
    await expect(page.locator('#sync-canvas-host [data-pc-crosshair="true"]')).toHaveCSS('display', 'none');

    // Click to place annotation on SVG chart
    await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.45);
    await expect(page.locator('#sync-svg-host [data-pc-annotation]')).toHaveCount(1);
    const removeBtn = page.locator('#sync-svg-host [data-pc-annotation-remove]').first();
    await expect(removeBtn).toBeVisible();
    const annUpdates = await page.evaluate(
      () => (window as unknown as { __annUpdates: number }).__annUpdates
    );
    expect(annUpdates).toBe(1);

    // Keyboard removal via focus + Delete
    await removeBtn.focus();
    await page.keyboard.press('Delete');
    await expect(page.locator('#sync-svg-host [data-pc-annotation]')).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test('syncs crosshairs and persists interactive annotations with undo in Studio', async ({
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
      document.body.innerHTML = '';
      const host = document.createElement('div');
      host.id = 'studio-sync-host';
      host.style.cssText = 'width:1100px;height:680px;';
      document.body.appendChild(host);

      const base = createDefaultConfig();
      const rows = [
        { month: 'Jan', revenue: 42000, cost: 28000 },
        { month: 'Feb', revenue: 51000, cost: 31000 },
        { month: 'Mar', revenue: 47000, cost: 30000 },
        { month: 'Apr', revenue: 61000, cost: 34000 },
      ];

      base.datasets = [{ id: 'perf', name: 'Perf', rowCount: rows.length }];
      base.widgets = [
        {
          id: 'w-rev',
          type: 'chart',
          title: 'Revenue',
          position: { x: 0, y: 0, w: 6, h: 4 },
          query: { datasetId: 'perf' },
          options: {
            chartType: 'line',
            xField: 'month',
            yField: 'revenue',
            crosshair: true,
            syncGroup: 'kpi-pair',
            interactiveAnnotations: { enabled: true, requireModifier: false },
          },
        },
        {
          id: 'w-cost',
          type: 'chart',
          title: 'Cost',
          position: { x: 6, y: 0, w: 6, h: 4 },
          query: { datasetId: 'perf' },
          options: {
            chartType: 'line',
            xField: 'month',
            yField: 'cost',
            crosshair: true,
            syncGroup: 'kpi-pair',
          },
        },
      ];

      const deck = new PallattuDeck({
        config: base,
        mode: 'edit',
        datasets: [{ id: 'perf', name: 'Perf', rows }],
      });
      deck.mount(host);
      host.scrollIntoView({ block: 'start' });
      (window as unknown as { __deck: typeof deck }).__deck = deck;
    });

    const card1Svg = page.locator('[data-widget-id="w-rev"] svg[role="img"]').first();
    const card2Crosshair = page.locator('[data-widget-id="w-cost"] [data-pc-crosshair="true"]');
    await expect(card1Svg).toBeVisible();

    await card1Svg.hover({ position: { x: 240, y: 110 } });
    await expect(card2Crosshair).not.toHaveCSS('display', 'none');
    const widgetSyncedX1 = Number(await card2Crosshair.getAttribute('x1'));
    expect(widgetSyncedX1).toBeGreaterThan(0);

    await card1Svg.click({ position: { x: 240, y: 100 } });
    await expect(page.locator('[data-widget-id="w-rev"] [data-pc-annotation]')).toHaveCount(1);

    const savedCount = await page.evaluate(() => {
      const d = (window as unknown as { __deck: { exportConfig: () => { widgets: Array<{ options?: { annotations?: unknown[] } }> } } }).__deck;
      return d.exportConfig().widgets[0]?.options?.annotations?.length ?? 0;
    });
    expect(savedCount).toBe(1);

    await page.evaluate(() => {
      (window as unknown as { __deck: { undo: () => void } }).__deck.undo();
    });
    await expect(page.locator('[data-widget-id="w-rev"] [data-pc-annotation]')).toHaveCount(0);

    expect(errors).toEqual([]);
  });
});
