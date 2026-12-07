import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts: Small multiples with shared scales', () => {
  test('renders shared vs independent scales, empty panel, shared legend, synchronized crosshair/zoom, keyboard selection, and unified SVG/PNG export in packed consumer', async ({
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
      host.id = 'packed-facet-host';
      host.style.cssText = 'width:760px;height:460px;font-family:system-ui;';
      document.body.appendChild(host);

      const data = [
        { region: 'North America', month: 'Jan', revenue: 340000, target: 320000 },
        { region: 'North America', month: 'Feb', revenue: 390000, target: 350000 },
        { region: 'North America', month: 'Mar', revenue: 430000, target: 390000 },
        { region: 'North America', month: 'Apr', revenue: 470000, target: 420000 },
        { region: 'North America', month: 'May', revenue: 510000, target: 460000 },
        { region: 'EMEA', month: 'Jan', revenue: 180000, target: 190000 },
        { region: 'EMEA', month: 'Feb', revenue: 210000, target: 205000 },
        { region: 'EMEA', month: 'Mar', revenue: 240000, target: 225000 },
        { region: 'EMEA', month: 'Apr', revenue: 265000, target: 245000 },
        { region: 'EMEA', month: 'May', revenue: 290000, target: 270000 },
        { region: 'APAC', month: 'Jan', revenue: 70000, target: 80000 },
        { region: 'APAC', month: 'Feb', revenue: 85000, target: 90000 },
        { region: 'APAC', month: 'Mar', revenue: 105000, target: 100000 },
        { region: 'APAC', month: 'Apr', revenue: 120000, target: 112000 },
        { region: 'APAC', month: 'May', revenue: 140000, target: 130000 },
      ];

      const events: Array<{ value: unknown; facetField?: string; facetValue?: string }> = [];
      (window as unknown as Record<string, unknown>).__facetEvents = events;

      const chart = new PallattuChart(host, {
        type: 'line',
        xField: 'month',
        valueFormat: 'currency',
        yAxis: { valueFormat: 'compact' },
        showLegend: true,
        crosshair: true,
        sharedTooltip: true,
        interactiveZoom: true,
        facet: {
          field: 'region',
          values: ['North America', 'EMEA', 'APAC', 'LATAM'],
          columns: 2,
          yScale: 'shared',
          xScale: 'shared',
          emptyMessage: 'No regional bookings yet',
        },
        series: [
          { key: 'revenue', label: 'Actual Revenue', color: '#2563eb', lineStyle: 'solid', marker: 'circle' },
          { key: 'target', label: 'Target Plan', color: '#0ea5e9', lineStyle: 'dashed', marker: { shape: 'diamond', hollow: true } },
        ],
        data,
        onSelect: (ev) => {
          events.push({ value: ev.value, facetField: ev.facetField, facetValue: ev.facetValue });
        },
      });
      (window as unknown as Record<string, unknown>).__facetChart = chart;
      (window as unknown as Record<string, unknown>).__facetData = data;
    });

    const host = page.locator('#packed-facet-host');
    const svg = host.locator('svg[data-pc-faceted="true"]');
    await expect(svg).toBeVisible();
    await expect(svg.locator('[data-pc-facet-panel]')).toHaveCount(4);
    await expect(svg.locator('[data-pc-facet-panel="LATAM"]')).toHaveAttribute('data-pc-facet-empty', 'true');
    await expect(svg.locator('[data-pc-facet-panel="LATAM"] [data-pc-facet-empty-label="true"]')).toHaveText(
      'No regional bookings yet'
    );

    // Shared Y scale: only column 0 panels (North America & APAC) render Y tick labels
    const sharedYTicksByPanel = await svg.evaluate((el) =>
      Array.from(el.querySelectorAll('[data-pc-facet-panel]')).map((g) => ({
        panel: g.getAttribute('data-pc-facet-panel'),
        yTicks: Array.from(g.querySelectorAll('[data-pc-facet-ytick="true"]')).map((t) => t.textContent),
        xTicks: Array.from(g.querySelectorAll('text'))
          .filter((t) => !t.hasAttribute('data-pc-facet-title') && !t.hasAttribute('data-pc-facet-ytick') && !t.hasAttribute('data-pc-facet-empty-label'))
          .map((t) => t.textContent),
      }))
    );
    expect(sharedYTicksByPanel[0]!.yTicks.length).toBeGreaterThan(0);
    expect(sharedYTicksByPanel[1]!.yTicks.length).toBe(0);
    expect(sharedYTicksByPanel[2]!.yTicks.length).toBeGreaterThan(0);
    expect(sharedYTicksByPanel[3]!.yTicks.length).toBe(0);
    // Shared X scale: only bottom row panels (APAC) show X ticks (LATAM is empty)
    expect(sharedYTicksByPanel[0]!.xTicks.length).toBe(0);
    expect(sharedYTicksByPanel[2]!.xTicks.length).toBeGreaterThan(0);

    // One shared legend: toggling Target Plan hides target polylines in all 3 populated panels
    await expect(svg.locator('polyline[data-series-key="target"]')).toHaveCount(3);
    await host.getByRole('button', { name: 'Hide Target Plan series' }).click();
    await expect(svg.locator('polyline[data-series-key="target"]')).toHaveCount(0);
    await host.getByRole('button', { name: 'Show Target Plan series' }).click();
    await expect(svg.locator('polyline[data-series-key="target"]')).toHaveCount(3);

    // Synchronized hover crosshair & comparison tooltip across panels
    const firstPanelBox = await svg.locator('[data-pc-facet-panel="North America"]').boundingBox();
    expect(firstPanelBox).not.toBeNull();
    await page.mouse.move(
      firstPanelBox!.x + firstPanelBox!.width * 0.55,
      firstPanelBox!.y + firstPanelBox!.height * 0.55
    );
    const visibleCrosshairs = await svg.evaluate((el) =>
      Array.from(el.querySelectorAll('[data-pc-facet-crosshair="true"]')).filter(
        (line) => (line as SVGLineElement).style.display !== 'none'
      ).length
    );
    expect(visibleCrosshairs).toBe(3);
    await expect(host.locator('.pc-chart-tooltip')).toBeVisible();
    await expect(host.locator('.pc-chart-tooltip')).toContainText('EMEA');
    await expect(host.locator('.pc-chart-tooltip')).toContainText('APAC');

    // Keyboard selection on a mark in EMEA emits facetField + facetValue and highlights across panels
    const emeaFirstMark = svg
      .locator('[data-pc-facet-panel="EMEA"] [role="button"][data-series-key="revenue"]')
      .first();
    await emeaFirstMark.focus();
    await expect(host.locator('.pc-chart-tooltip')).toBeVisible();
    await page.keyboard.press('Enter');

    const selectedEvents = await page.evaluate(
      () => (window as unknown as { __facetEvents: Array<{ value: unknown; facetField?: string; facetValue?: string }> }).__facetEvents
    );
    expect(selectedEvents).toHaveLength(1);
    expect(selectedEvents[0]).toEqual({
      value: 'Jan',
      facetField: 'region',
      facetValue: 'EMEA',
    });

    // Synchronized zoom & Reset zoom button
    await page.evaluate(() => {
      const c = (window as unknown as { __facetChart: { zoomIn: () => void } }).__facetChart;
      c.zoomIn();
    });
    await expect(host.locator('[data-pc-reset-zoom="true"]')).toBeVisible();
    await host.locator('[data-pc-reset-zoom="true"]').click();
    await expect(host.locator('[data-pc-reset-zoom="true"]')).toBeHidden();

    // Independent Y scale gives APAC a smaller max tick than North America
    await page.evaluate(() => {
      const c = (window as unknown as { __facetChart: { update: (o: unknown) => void } }).__facetChart;
      const data = (window as unknown as { __facetData: unknown[] }).__facetData;
      c.update({
        type: 'line',
        xField: 'month',
        valueFormat: 'currency',
        yAxis: { valueFormat: 'compact' },
        showLegend: true,
        facet: {
          field: 'region',
          values: ['North America', 'EMEA', 'APAC', 'LATAM'],
          columns: 2,
          yScale: 'independent',
          xScale: 'independent',
          emptyMessage: 'No regional bookings yet',
        },
        series: [
          { key: 'revenue', label: 'Actual Revenue', color: '#2563eb', lineStyle: 'solid', marker: 'circle' },
          { key: 'target', label: 'Target Plan', color: '#0ea5e9', lineStyle: 'dashed', marker: { shape: 'diamond', hollow: true } },
        ],
        data,
      });
    });

    const indepYTicks = await svg.evaluate((el) =>
      Array.from(el.querySelectorAll('[data-pc-facet-panel]')).map((g) => ({
        panel: g.getAttribute('data-pc-facet-panel'),
        yTicks: Array.from(g.querySelectorAll('[data-pc-facet-ytick="true"]')).map((t) => t.textContent),
      }))
    );
    expect(indepYTicks[1]!.yTicks.length).toBeGreaterThan(0); // EMEA now shows its own Y ticks
    expect(indepYTicks[0]!.yTicks.at(-1)).not.toBe(indepYTicks[2]!.yTicks.at(-1));

    // One unified SVG & PNG export across light and dark backgrounds
    const exportsInfo = await page.evaluate(async () => {
      const c = (window as unknown as {
        __facetChart: {
          exportSvg: (opts?: { background?: string }) => string | null;
          exportPngDataUrl: (scale?: number, opts?: { background?: string }) => Promise<string | null>;
        };
      }).__facetChart;
      const results = [];
      for (const background of ['#ffffff', '#0f172a']) {
        const markup = c.exportSvg({ background })!;
        const doc = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
        const pngUrl = (await c.exportPngDataUrl(1, { background }))!;
        results.push({
          hasCssVar: markup.includes('var(--pd-'),
          panelCount: doc.querySelectorAll('[data-pc-facet-panel]').length,
          hasLegend: Boolean(doc.querySelector('[data-pc-export-legend="true"]')),
          hasEmptyText: markup.includes('No regional bookings yet'),
          isPng: pngUrl.startsWith('data:image/png;base64,'),
        });
      }
      return results;
    });

    for (const exp of exportsInfo) {
      expect(exp.hasCssVar).toBe(false);
      expect(exp.panelCount).toBe(4);
      expect(exp.hasLegend).toBe(true);
      expect(exp.hasEmptyText).toBe(true);
      expect(exp.isPng).toBe(true);
    }

    expect(errors).toEqual([]);
  });

  test('playground #standalone-small-multiples updates across controls, themes, and code drawer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}#example/standalone-small-multiples`);
    await page.waitForSelector('#standalone-small-multiples svg');

    const chartBox = page.locator('#standalone-small-multiples');
    await expect(chartBox.locator('[data-pc-facet-panel]')).toHaveCount(4);
    await expect(chartBox.locator('[data-pc-facet-panel="LATAM"]')).toHaveAttribute('data-pc-facet-empty', 'true');

    // Switch Y scale to independent and uncheck empty panel
    await page.locator('#small-multiples-yscale').selectOption('independent');
    await expect(chartBox.locator('[data-pc-facet-panel="EMEA"] [data-pc-facet-ytick="true"]')).not.toHaveCount(0);

    await page.locator('#small-multiples-empty-panel').uncheck();
    await expect(chartBox.locator('[data-pc-facet-panel]')).toHaveCount(3);

    // Switch chart type to bar
    await page.locator('#small-multiples-type').selectOption('bar');
    await expect(chartBox.locator('[data-pc-facet-panel="North America"] rect[rx="2"]').first()).toBeVisible();

    // Toggle dark theme
    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(chartBox.locator('[data-pc-facet-panel]')).toHaveCount(3);

    // Check </> Code drawer TypeScript and React tabs
    await page.locator('[data-code-toggle="standalone-small-multiples"]').click();
    const card = chartBox.locator('..');
    await expect(card.locator('.card-code-panel pre')).toContainText("field: 'region'");
    await card.locator('.card-code-tab', { hasText: 'React' }).click();
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/react/charts');

    expect(errors).toEqual([]);
  });
});
