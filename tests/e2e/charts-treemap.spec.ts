import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts: Treemap chart across standalone, Studio, and playground', () => {
  test('renders category-product hierarchy with reconciled parent totals, margin color gradient, keyboard selection, and SVG/PNG exports in packed consumer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/charts-only.html`);

    const setupResult = await page.evaluate(async () => {
      const { PallattuChart } = await import('@pallattu/charts');
      const host = document.createElement('div');
      host.id = 'packed-treemap-host';
      host.style.cssText = 'width:680px;height:360px;font-family:system-ui;';
      document.body.appendChild(host);

      const events: Array<{ field: string; value: unknown; revenue: unknown; margin: unknown }> = [];
      (window as unknown as Record<string, unknown>).__tmEvents = events;

      const chart = new PallattuChart(host, {
        type: 'treemap',
        valueFormat: 'currency',
        caption: 'Product Portfolio Treemap',
        treemap: {
          hierarchyFields: ['category', 'product'],
          sizeField: 'revenue',
          colorField: 'margin',
          colorFormat: 'percent',
          colorScale: 'diverging',
          showGroupHeaders: true,
          showColorLegend: true,
        },
        data: [
          { category: 'Cloud', product: 'Compute', revenue: 400000, margin: 0.65 },
          { category: 'Cloud', product: 'Storage', revenue: 200000, margin: 0.5 },
          { category: 'Hardware', product: 'Gateway', revenue: 150000, margin: 0.15 },
          { category: 'Services', product: 'Advisory', revenue: 250000, margin: 0.35 },
        ],
        onSelect: (ev) => {
          events.push({
            field: ev.field,
            value: ev.value,
            revenue: ev.datum.revenue,
            margin: ev.datum.margin,
          });
        },
      });

      const svgMarkup = chart.exportSvg();
      const pngUrl = await chart.exportPngDataUrl(2);
      const groupTotals = Array.from(host.querySelectorAll('[data-pc-treemap-group]')).map((el) => ({
        name: el.getAttribute('data-pc-treemap-group'),
        total: Number(el.getAttribute('data-pc-group-total')),
        headerText: el.querySelector('text')?.textContent ?? '',
      }));
      const computeFill = host
        .querySelector('[data-pc-treemap-label="Compute"]')
        ?.getAttribute('fill');
      const gatewayFill = host
        .querySelector('[data-pc-treemap-label="Gateway"]')
        ?.getAttribute('fill');

      return {
        hasSvg: Boolean(svgMarkup && svgMarkup.includes('linearGradient') && svgMarkup.includes('Compute')),
        hasPng: Boolean(pngUrl && pngUrl.startsWith('data:image/png;base64,')),
        groupTotals,
        computeFill,
        gatewayFill,
      };
    });

    expect(setupResult.hasSvg).toBe(true);
    expect(setupResult.hasPng).toBe(true);
    expect(setupResult.computeFill).not.toBe(setupResult.gatewayFill);
    expect(setupResult.groupTotals).toEqual([
      { name: 'Cloud', total: 600000, headerText: 'Cloud ($600,000)' },
      { name: 'Services', total: 250000, headerText: 'Services ($250,000)' },
      { name: 'Hardware', total: 150000, headerText: 'Hardware ($150,000)' },
    ]);

    const host = page.locator('#packed-treemap-host');
    await host.scrollIntoViewIfNeeded();
    await expect(host.locator('[data-pc-treemap-tile]')).toHaveCount(4);
    await expect(host.locator('[data-pc-treemap-color-legend="margin"]')).toBeVisible();

    await host.locator('[data-pc-treemap-label="Compute"]').focus();
    await page.keyboard.press('Enter');

    const emitted = await page.evaluate(
      () =>
        (window as unknown as {
          __tmEvents: Array<{ field: string; value: unknown; revenue: unknown; margin: unknown }>;
        }).__tmEvents
    );
    expect(emitted).toEqual([{ field: 'product', value: 'Compute', revenue: 400000, margin: 0.65 }]);

    expect(errors).toEqual([]);
  });

  test('supports Studio treemap hierarchy, size, and color mappings, inspector editing, and JSON save/reopen in packed consumer', async ({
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
      host.id = 'studio-treemap-host';
      host.style.cssText = 'width:1100px;height:680px;margin-top:20px;';
      document.body.appendChild(host);

      const rows = [
        { category: 'Cloud', product: 'Compute', revenue: 400000, margin: 0.65 },
        { category: 'Cloud', product: 'Storage', revenue: 200000, margin: 0.5 },
        { category: 'Hardware', product: 'Gateway', revenue: 150000, margin: 0.15 },
      ];

      const deck = new PallattuDeck({
        mode: 'edit',
        datasets: [
          {
            id: 'portfolio_ds',
            name: 'Product Portfolio',
            schema: [
              { name: 'category', type: 'string', label: 'Category' },
              { name: 'product', type: 'string', label: 'Product' },
              { name: 'revenue', type: 'number', label: 'Revenue' },
              { name: 'margin', type: 'number', label: 'Margin' },
            ],
            rows,
          },
        ],
        config: createDefaultConfig({
          id: 'treemap-studio-test',
          title: 'Portfolio Treemap Studio',
          widgets: [
            {
              id: 'w-treemap',
              type: 'chart',
              title: 'Revenue & Margin Treemap',
              position: { x: 0, y: 0, w: 12, h: 4 },
              query: { datasetId: 'portfolio_ds' },
              options: {
                chartType: 'treemap',
                valueFormat: 'currency',
                treemap: {
                  hierarchyFields: ['category', 'product'],
                  sizeField: 'revenue',
                  colorField: 'margin',
                  colorFormat: 'percent',
                  colorScale: 'diverging',
                },
              },
            },
          ],
        }),
      });
      deck.mount(host);
      (window as unknown as Record<string, unknown>).__tmDeck = deck;
    });

    const host = page.locator('#studio-treemap-host');
    await host.scrollIntoViewIfNeeded();
    await expect(host.locator('[data-pc-treemap-group]')).toHaveCount(2);
    await expect(host.locator('[data-pc-treemap-tile]')).toHaveCount(3);

    // Open inspector via header click and verify hierarchy, size, and color controls
    await host.locator('.pd-widget[data-widget-id="w-treemap"] .pd-widget-header').click();
    await expect(page.locator('[data-pd-treemap-hierarchy="true"]')).toHaveValue('category, product');
    await expect(page.locator('[data-pd-treemap-size-field="true"]')).toHaveValue('revenue');
    await expect(page.locator('[data-pd-treemap-color-field="true"]')).toHaveValue('margin');
    await expect(page.locator('[data-pd-treemap-color-scale="true"]')).toHaveValue('diverging');

    // Change color scale in inspector, export JSON, and reopen cleanly
    await page.locator('[data-pd-treemap-color-scale="true"]').selectOption('sequential');

    const reopenedState = await page.evaluate(async () => {
      const { PallattuDeck, serializeDeckConfig } = await import('@pallattu/deck');
      const deck = (window as unknown as {
        __tmDeck: { exportConfig: () => unknown; destroy: () => void };
      }).__tmDeck;
      const jsonStr = serializeDeckConfig(deck.exportConfig() as never);
      deck.destroy();

      const hostEl = document.getElementById('studio-treemap-host')!;
      hostEl.innerHTML = '';

      const reopened = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'portfolio_ds',
            name: 'Product Portfolio',
            schema: [
              { name: 'category', type: 'string', label: 'Category' },
              { name: 'product', type: 'string', label: 'Product' },
              { name: 'revenue', type: 'number', label: 'Revenue' },
              { name: 'margin', type: 'number', label: 'Margin' },
            ],
            rows: [
              { category: 'Cloud', product: 'Compute', revenue: 400000, margin: 0.65 },
              { category: 'Cloud', product: 'Storage', revenue: 200000, margin: 0.5 },
              { category: 'Hardware', product: 'Gateway', revenue: 150000, margin: 0.15 },
            ],
          },
        ],
        config: jsonStr,
      });
      reopened.mount(hostEl);
      const groups = hostEl.querySelectorAll('[data-pc-treemap-group]').length;
      const tiles = hostEl.querySelectorAll('[data-pc-treemap-tile]').length;
      const persistedScale = (reopened.exportConfig().widgets[0]?.options?.treemap as { colorScale?: string })
        ?.colorScale;
      reopened.destroy();
      hostEl.remove();
      return { groups, tiles, persistedScale };
    });

    expect(reopenedState).toEqual({ groups: 2, tiles: 3, persistedScale: 'sequential' });
    expect(errors).toEqual([]);
  });

  test('playground #standalone-treemap inspects product tiles, toggles color scale, switches dark theme, and renders code drawer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}#example/standalone-treemap`);
    await page.waitForSelector('#standalone-treemap svg[role="img"]');

    const chartBox = page.locator('#standalone-treemap');
    const panel = page.locator('#treemap-inspector-panel');

    await expect(chartBox.locator('[data-pc-treemap-group]')).toHaveCount(3);
    await expect(chartBox.locator('[data-pc-treemap-tile]')).toHaveCount(7);

    // Click Compute Core tile and verify reconciled parent total
    await chartBox.locator('[data-pc-treemap-label="Compute Core"]').click();
    await expect(panel).toContainText('Cloud Platform > Compute Core');
    await expect(panel).toContainText('$850,000');
    await expect(panel).toContainText('62.0%');

    // Keyboard select Gateway Kit
    await chartBox.locator('[data-pc-treemap-label="Gateway Kit"]').focus();
    await page.keyboard.press('Enter');
    await expect(panel).toContainText('Hardware > Gateway Kit');

    // Switch color encoding
    await page.locator('#treemap-color-scale').selectOption('sequential');
    await expect(chartBox.locator('[data-pc-treemap-color-legend="margin"]')).toBeVisible();

    // Dark theme check
    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(chartBox.locator('svg[role="img"]')).toBeVisible();

    // </> Code drawer TypeScript + React tabs
    await page.locator('[data-code-toggle="standalone-treemap"]').click();
    const card = chartBox.locator('..');
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/charts/treemap');
    await expect(card.locator('.card-code-panel pre')).toContainText('createTreemapChart');
    await card.locator('.card-code-tab', { hasText: 'React' }).click();
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/react/charts');

    expect(errors).toEqual([]);
  });
});
