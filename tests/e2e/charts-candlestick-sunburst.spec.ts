import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts CH4: Candlestick / OHLC & Sunburst Families', () => {
  test('renders candlestick, ohlc, and sunburst with keyboard selection, records payload, and SVG/PNG exports in packed consumer', async ({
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

      // 1. Candlestick & OHLC
      const cHost = document.createElement('div');
      cHost.style.cssText = 'width:560px;height:280px;font-family:system-ui;';
      document.body.appendChild(cHost);

      const cSelections: unknown[] = [];
      const cChart = new PallattuChart(cHost, {
        type: 'candlestick',
        xField: 'day',
        candlestick: { variant: 'candlestick', hollowUp: true },
        data: [
          { day: 'Mon', open: 100, high: 112, low: 98, close: 110 },
          { day: 'Tue', open: 110, high: 114, low: 101, close: 103 },
        ],
        onSelect: (ev) => cSelections.push(ev.value),
      });

      const candleCount = cHost.querySelectorAll('[data-pc-candle-body]').length;
      const firstCandle = cHost.querySelector('[data-pc-candle-item="Mon"]') as SVGGElement | null;
      firstCandle?.focus();
      firstCandle?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      cChart.update({
        type: 'candlestick',
        xField: 'day',
        candlestick: { variant: 'ohlc' },
        data: [
          { day: 'Mon', open: 100, high: 112, low: 98, close: 110 },
          { day: 'Tue', open: 110, high: 114, low: 101, close: 103 },
        ],
      });
      const ohlcCount = cHost.querySelectorAll('[data-pc-ohlc-bar]').length;
      const cSvg = cChart.exportSvg();
      const cPng = await cChart.exportPngDataUrl(2);

      // 2. Sunburst hierarchy
      const sHost = document.createElement('div');
      sHost.style.cssText = 'width:480px;height:300px;font-family:system-ui;';
      document.body.appendChild(sHost);

      const sSelections: Array<{ value: unknown; recordCount: number }> = [];
      const sChart = new PallattuChart(sHost, {
        type: 'sunburst',
        sunburst: {
          hierarchyFields: ['division', 'product'],
          sizeField: 'revenue',
          showLabels: true,
          showCenterTotal: true,
        },
        data: [
          { division: 'Cloud', product: 'Compute', revenue: 400 },
          { division: 'Cloud', product: 'Storage', revenue: 200 },
          { division: 'Services', product: 'Advisory', revenue: 400 },
        ],
        onSelect: (ev) => sSelections.push({ value: ev.value, recordCount: ev.records?.length ?? 0 }),
      });

      const arcCount = sHost.querySelectorAll('[data-pc-sunburst-arc]').length;
      const centerTotal = sHost.querySelector('[data-pc-sunburst-total="true"]')?.textContent;
      const cloudArc = sHost.querySelector('[data-pc-sunburst-arc][data-depth="1"]') as SVGPathElement | null;
      cloudArc?.focus();
      cloudArc?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const sSvg = sChart.exportSvg();
      const sPng = await sChart.exportPngDataUrl(2);

      return {
        candleCount,
        cSelections,
        ohlcCount,
        hasCSvg: Boolean(cSvg && cSvg.includes('Mon')),
        hasCPng: Boolean(cPng && cPng.startsWith('data:image/png;base64,')),
        arcCount,
        centerTotal,
        sSelections,
        hasSSvg: Boolean(sSvg && sSvg.includes('Cloud')),
        hasSPng: Boolean(sPng && sPng.startsWith('data:image/png;base64,')),
      };
    });

    expect(result).toEqual({
      candleCount: 2,
      cSelections: ['Mon'],
      ohlcCount: 2,
      hasCSvg: true,
      hasCPng: true,
      arcCount: 5,
      centerTotal: '1K',
      sSelections: [{ value: 'Cloud', recordCount: 2 }],
      hasSSvg: true,
      hasSPng: true,
    });
    expect(errors).toEqual([]);
  });

  test('playground showcases, dark theme, code drawers, and Studio Inspector support candlestick and sunburst with JSON reopen', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}#example/standalone-candlestick`);
    await page.waitForSelector('#standalone-candlestick svg[role="img"]');
    await expect(page.locator('#standalone-candlestick svg[role="img"]')).toHaveAttribute(
      'data-pc-candlestick-variant',
      'candlestick'
    );
    await page.locator('#candlestick-variant').selectOption('ohlc');
    await expect(page.locator('#standalone-candlestick svg[role="img"]')).toHaveAttribute(
      'data-pc-candlestick-variant',
      'ohlc'
    );
    await page.locator('[data-code-toggle="standalone-candlestick"]').click();
    await expect(page.locator('#standalone-candlestick').locator('..').locator('.card-code-panel pre')).toContainText(
      "createCandlestickChart"
    );

    await page.goto(`${DEV_BASE}#example/standalone-sunburst`);
    await page.waitForSelector('#standalone-sunburst svg[role="img"]');
    await expect(page.locator('#standalone-sunburst [data-pc-sunburst-total="true"]')).toBeVisible();
    await page.locator('#sunburst-show-labels').uncheck();
    await expect(page.locator('#standalone-sunburst [data-pc-sunburst-label]')).toHaveCount(0);

    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(page.locator('#standalone-sunburst svg[role="img"]')).toBeVisible();

    // Studio Inspector + JSON save/reopen in packed Studio consumer
    await page.goto(`${PACKED_BASE}/studio.html`);
    await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig } = await import('@pallattu/deck');
      const host = document.createElement('div');
      host.id = 'studio-ch4-host';
      host.style.cssText = 'width:1100px;height:680px;';
      document.body.appendChild(host);

      const deck = new PallattuDeck({
        mode: 'edit',
        datasets: [
          {
            id: 'stocks',
            name: 'Market OHLC',
            schema: [
              { name: 'day', type: 'string', label: 'Day', role: 'dimension' },
              { name: 'open', type: 'number', label: 'Open', role: 'measure' },
              { name: 'high', type: 'number', label: 'High', role: 'measure' },
              { name: 'low', type: 'number', label: 'Low', role: 'measure' },
              { name: 'close', type: 'number', label: 'Close', role: 'measure' },
            ],
            rows: [
              { day: 'Mon', open: 100, high: 112, low: 98, close: 110 },
              { day: 'Tue', open: 110, high: 114, low: 101, close: 103 },
            ],
          },
          {
            id: 'portfolio',
            name: 'Portfolio',
            schema: [
              { name: 'division', type: 'string', label: 'Division', role: 'dimension' },
              { name: 'product', type: 'string', label: 'Product', role: 'dimension' },
              { name: 'revenue', type: 'number', label: 'Revenue', role: 'measure' },
            ],
            rows: [
              { division: 'Cloud', product: 'Compute', revenue: 400 },
              { division: 'Cloud', product: 'Storage', revenue: 200 },
              { division: 'Services', product: 'Advisory', revenue: 400 },
            ],
          },
        ],
        config: createDefaultConfig({
          id: 'ch4-studio-demo',
          title: 'CH4 Studio Parity',
          widgets: [
            {
              id: 'w-candle',
              type: 'chart',
              title: 'OHLC Price',
              position: { x: 0, y: 0, w: 6, h: 4 },
              query: { datasetId: 'stocks' },
              options: {
                chartType: 'candlestick',
                xField: 'day',
                candlestick: { variant: 'candlestick', hollowUp: true },
              },
            },
            {
              id: 'w-sunburst',
              type: 'chart',
              title: 'Portfolio Sunburst',
              position: { x: 6, y: 0, w: 6, h: 4 },
              query: { datasetId: 'portfolio' },
              options: {
                chartType: 'sunburst',
                sunburst: { hierarchyFields: ['division', 'product'], sizeField: 'revenue', showLabels: true },
              },
            },
          ],
        }),
      });
      deck.mount(host);
      (window as unknown as Record<string, unknown>).__ch4Deck = deck;
    });

    const studioHost = page.locator('#studio-ch4-host');
    await studioHost.scrollIntoViewIfNeeded();
    await studioHost.locator('.pd-widget[data-widget-id="w-candle"] .pd-widget-header').click();
    await studioHost.locator('[data-pd-candlestick-variant="true"]').selectOption('ohlc');
    await expect(studioHost.locator('[data-widget-id="w-candle"] svg[role="img"]')).toHaveAttribute(
      'data-pc-candlestick-variant',
      'ohlc'
    );

    await studioHost.locator('.pd-widget[data-widget-id="w-sunburst"] .pd-widget-header').click();
    await expect(studioHost.locator('[data-pd-sunburst-hierarchy="true"]')).toHaveValue('division, product');
    await studioHost.locator('[data-pd-sunburst-labels="true"]').uncheck();

    const roundTrip = await page.evaluate(async () => {
      const { PallattuDeck, serializeDeckConfig } = await import('@pallattu/deck');
      const deck = (window as unknown as {
        __ch4Deck: { exportConfig: () => unknown; destroy: () => void };
      }).__ch4Deck;
      const jsonStr = serializeDeckConfig(deck.exportConfig() as never);
      deck.destroy();

      const host = document.getElementById('studio-ch4-host')!;
      host.innerHTML = '';
      const reopened = new PallattuDeck({
        mode: 'view',
        datasets: [
          {
            id: 'stocks',
            name: 'Market OHLC',
            schema: [
              { name: 'day', type: 'string', label: 'Day', role: 'dimension' },
              { name: 'open', type: 'number', label: 'Open', role: 'measure' },
              { name: 'high', type: 'number', label: 'High', role: 'measure' },
              { name: 'low', type: 'number', label: 'Low', role: 'measure' },
              { name: 'close', type: 'number', label: 'Close', role: 'measure' },
            ],
            rows: [
              { day: 'Mon', open: 100, high: 112, low: 98, close: 110 },
              { day: 'Tue', open: 110, high: 114, low: 101, close: 103 },
            ],
          },
          {
            id: 'portfolio',
            name: 'Portfolio',
            schema: [
              { name: 'division', type: 'string', label: 'Division', role: 'dimension' },
              { name: 'product', type: 'string', label: 'Product', role: 'dimension' },
              { name: 'revenue', type: 'number', label: 'Revenue', role: 'measure' },
            ],
            rows: [
              { division: 'Cloud', product: 'Compute', revenue: 400 },
              { division: 'Cloud', product: 'Storage', revenue: 200 },
              { division: 'Services', product: 'Advisory', revenue: 400 },
            ],
          },
        ],
        config: jsonStr,
      });
      reopened.mount(host);
      const candleVariant = (
        reopened.exportConfig().widgets[0]?.options?.candlestick as { variant?: string }
      )?.variant;
      const showLabels = (
        reopened.exportConfig().widgets[1]?.options?.sunburst as { showLabels?: boolean }
      )?.showLabels;
      reopened.destroy();
      host.remove();
      return { candleVariant, showLabels };
    });

    expect(roundTrip).toEqual({
      candleVariant: 'ohlc',
      showLabels: false,
    });
    expect(errors).toEqual([]);
  });

  test('keeps a five-level sunburst with large ringPadding within SVG plot bounds', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(DEV_BASE);
    const bounds = await page.evaluate(async () => {
      const { PallattuChart } = await import('/packages/charts/src/index.ts');
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;top:0;left:0;width:280px;height:240px;background:#fff;z-index:10000;';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const chart = new PallattuChart(host, {
        type: 'sunburst',
        showLegend: false,
        sunburst: {
          hierarchyFields: ['l1', 'l2', 'l3', 'l4', 'l5'],
          sizeField: 'val',
          ringPadding: 20,
        },
        data: [
          { l1: 'A', l2: 'B', l3: 'C', l4: 'D', l5: 'E', val: 80 },
          { l1: 'A', l2: 'B', l3: 'C', l4: 'D', l5: 'F', val: 40 },
        ],
      });

      const svgRect = host.querySelector('svg')!.getBoundingClientRect();
      const arcs = Array.from(host.querySelectorAll('[data-pc-sunburst-arc]'));
      const overflow = arcs.some((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.left < svgRect.left - 0.5 ||
          r.right > svgRect.right + 0.5 ||
          r.top < svgRect.top - 0.5 ||
          r.bottom > svgRect.bottom + 0.5
        );
      });
      chart.destroy();
      host.remove();
      return { arcCount: arcs.length, overflow };
    });

    expect(bounds.arcCount).toBe(6);
    expect(bounds.overflow).toBe(false);
    expect(errors).toEqual([]);
  });
});
