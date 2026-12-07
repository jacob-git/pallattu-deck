import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts: Per-series styling and selective labels', () => {
  test('renders solid/dashed/dotted lines, distinct marker shapes, collision-free selective labels, and faithful SVG/PNG exports in packed consumer', async ({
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
      const host = document.createElement('div');
      host.style.cssText = 'width:680px;height:320px;font-family:system-ui;';
      document.body.appendChild(host);

      const data = [
        { month: 'Jan', actual: 182000, forecast: null, target: 175000 },
        { month: 'Feb', actual: 198000, forecast: null, target: 188000 },
        { month: 'Mar', actual: 215000, forecast: null, target: 202000 },
        { month: 'Apr', actual: 229000, forecast: null, target: 218000 },
        { month: 'May', actual: 241000, forecast: null, target: 232000 },
        { month: 'Jun', actual: 258000, forecast: null, target: 248000 },
        { month: 'Jul', actual: 264000, forecast: null, target: 262000 },
        { month: 'Aug', actual: 278000, forecast: 278000, target: 274000 },
        { month: 'Sep', actual: null, forecast: 291000, target: 286000 },
        { month: 'Oct', actual: null, forecast: 304000, target: 298000 },
        { month: 'Nov', actual: null, forecast: 312000, target: 309000 },
        { month: 'Dec', actual: null, forecast: 325000, target: 322000 },
      ];

      const chart = new PallattuChart(host, {
        type: 'line',
        xField: 'month',
        valueFormat: 'currency',
        showLegend: true,
        dataLabels: { show: 'last', position: 'right', showSeriesName: true },
        series: [
          {
            key: 'actual',
            label: 'Actuals',
            color: '#2563eb',
            lineStyle: 'solid',
            marker: { shape: 'circle', size: 4 },
          },
          {
            key: 'forecast',
            label: 'Forecast',
            color: '#0ea5e9',
            lineStyle: 'dashed',
            marker: { shape: 'diamond', size: 4.5, hollow: true },
          },
          {
            key: 'target',
            label: 'Target Plan',
            color: '#f59e0b',
            lineStyle: 'dotted',
            marker: { shape: 'triangle', size: 3.5 },
          },
        ],
        data,
      });

      const svg = host.querySelector('svg[role="img"]')!;
      const svgRect = svg.getBoundingClientRect();
      const actualLine = svg.querySelector('polyline[data-series-key="actual"]');
      const forecastLine = svg.querySelector('polyline[data-series-key="forecast"]');
      const targetLine = svg.querySelector('polyline[data-series-key="target"]');

      const actualMarker = svg.querySelector('[data-series-key="actual"][data-pc-marker]');
      const forecastMarker = svg.querySelector('[data-series-key="forecast"][data-pc-marker]');
      const targetMarker = svg.querySelector('[data-series-key="target"][data-pc-marker]');

      const labels = Array.from(svg.querySelectorAll('[data-pc-data-label="true"]'));
      const labelTexts = labels.map((el) => el.textContent ?? '');
      const labelBoxes = labels.map((el) => el.getBoundingClientRect());

      let overlapCount = 0;
      let allInsideSvg = true;
      for (let i = 0; i < labelBoxes.length; i++) {
        const a = labelBoxes[i]!;
        if (
          a.left < svgRect.left - 1 ||
          a.right > svgRect.right + 1 ||
          a.top < svgRect.top - 1 ||
          a.bottom > svgRect.bottom + 1
        ) {
          allInsideSvg = false;
        }
        for (let j = i + 1; j < labelBoxes.length; j++) {
          const b = labelBoxes[j]!;
          const separated =
            a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
          if (!separated) overlapCount += 1;
        }
      }

      // Export fidelity check on light and dark backgrounds
      const exportResults = [];
      for (const background of ['#ffffff', '#0f172a']) {
        const markup = chart.exportSvg({ background })!;
        const parsed = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
        const expSvg = document.importNode(parsed, true) as unknown as SVGSVGElement;
        const w = Number(expSvg.getAttribute('width'));
        const h = Number(expSvg.getAttribute('height'));
        expSvg.style.width = `${w}px`;
        expSvg.style.height = `${h}px`;
        host.appendChild(expSvg);

        const expBounds = expSvg.getBoundingClientRect();
        const expLegend = expSvg.querySelector('[data-pc-export-legend="true"]')!;
        const legendContained = Array.from(expLegend.querySelectorAll('text, line, path, circle')).every(
          (el) => {
            const r = el.getBoundingClientRect();
            return (
              r.left >= expBounds.left - 1 &&
              r.right <= expBounds.right + 1 &&
              r.top >= expBounds.top - 1 &&
              r.bottom <= expBounds.bottom + 1
            );
          }
        );

        const pngUrl = (await chart.exportPngDataUrl(1, { background }))!;
        const img = new Image();
        img.src = pngUrl;
        await img.decode();

        exportResults.push({
          background,
          hasCssVar: markup.includes('var(--pd-'),
          hasDashedForecast: Boolean(
            expSvg.querySelector('polyline[data-series-key="forecast"][stroke-dasharray="7 4"]')
          ),
          exportLabelCount: expSvg.querySelectorAll('[data-pc-data-label="true"]').length,
          legendLines: expLegend.querySelectorAll('line').length,
          legendContained,
          size: [w, h],
          pngSize: [img.naturalWidth, img.naturalHeight],
        });
        expSvg.remove();
      }

      // Test additional marker shapes and 'none'
      chart.update({
        type: 'line',
        xField: 'month',
        data: data.slice(0, 4),
        series: [
          { key: 'actual', label: 'Square', marker: 'square' },
          { key: 'target', label: 'None', marker: 'none' },
        ],
      });
      const plotSvg = host.querySelector('svg[role="img"]')!;
      const squareMarkers = plotSvg.querySelectorAll('[data-pc-marker="square"]').length;
      const noneVisibleMarkers = plotSvg.querySelectorAll(
        '[data-series-key="target"][data-pc-marker]:not([data-pc-hit-target])'
      ).length;

      chart.update({
        type: 'line',
        xField: 'month',
        data: data.slice(0, 4),
        series: [{ key: 'actual', label: 'Cross', marker: 'cross' }],
      });
      const crossMarkers = host
        .querySelector('svg[role="img"]')!
        .querySelectorAll('[data-pc-marker="cross"]').length;

      // Test crowded 'all' labels in a narrow 320px container
      host.style.width = '320px';
      chart.update({
        type: 'line',
        xField: 'month',
        valueFormat: 'currency',
        dataLabels: { show: 'all', position: 'top', avoidOverlap: true },
        series: [
          { key: 'actual', label: 'Actuals', lineStyle: 'solid' },
          { key: 'target', label: 'Target', lineStyle: 'dotted' },
        ],
        data: data.slice(0, 8),
      });
      const narrowSvg = host.querySelector('svg[role="img"]')!;
      const narrowSvgRect = narrowSvg.getBoundingClientRect();
      const narrowBoxes = Array.from(narrowSvg.querySelectorAll('[data-pc-data-label="true"]')).map(
        (el) => el.getBoundingClientRect()
      );
      let narrowOverlaps = 0;
      let narrowAllInside = true;
      for (let i = 0; i < narrowBoxes.length; i++) {
        const a = narrowBoxes[i]!;
        if (
          a.left < narrowSvgRect.left - 1 ||
          a.right > narrowSvgRect.right + 1 ||
          a.top < narrowSvgRect.top - 1 ||
          a.bottom > narrowSvgRect.bottom + 1
        ) {
          narrowAllInside = false;
        }
        for (let j = i + 1; j < narrowBoxes.length; j++) {
          const b = narrowBoxes[j]!;
          const separated =
            a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom;
          if (!separated) narrowOverlaps += 1;
        }
      }

      chart.destroy();
      host.remove();

      return {
        actualDash: actualLine?.getAttribute('stroke-dasharray'),
        forecastDash: forecastLine?.getAttribute('stroke-dasharray'),
        targetDash: targetLine?.getAttribute('stroke-dasharray'),
        actualMarkerShape: actualMarker?.getAttribute('data-pc-marker'),
        forecastMarkerShape: forecastMarker?.getAttribute('data-pc-marker'),
        forecastMarkerStroke: forecastMarker?.getAttribute('stroke'),
        targetMarkerShape: targetMarker?.getAttribute('data-pc-marker'),
        labelTexts,
        overlapCount,
        allInsideSvg,
        exportResults,
        squareMarkers,
        noneVisibleMarkers,
        crossMarkers,
        narrowLabelCount: narrowBoxes.length,
        narrowOverlaps,
        narrowAllInside,
      };
    });

    expect(result.actualDash).toBeNull();
    expect(result.forecastDash).toBe('7 4');
    expect(result.targetDash).toBe('2 3.5');
    expect(result.actualMarkerShape).toBe('circle');
    expect(result.forecastMarkerShape).toBe('diamond');
    expect(result.forecastMarkerStroke).toBe('#0ea5e9');
    expect(result.targetMarkerShape).toBe('triangle');
    expect(result.labelTexts).toHaveLength(3);
    expect(result.labelTexts).toEqual(
      expect.arrayContaining(['Actuals: $278,000', 'Forecast: $325,000', 'Target Plan: $322,000'])
    );
    expect(result.overlapCount).toBe(0);
    expect(result.allInsideSvg).toBe(true);

    for (const exp of result.exportResults) {
      expect(exp.hasCssVar).toBe(false);
      expect(exp.hasDashedForecast).toBe(true);
      expect(exp.exportLabelCount).toBe(3);
      expect(exp.legendLines).toBe(3);
      expect(exp.legendContained).toBe(true);
      expect(exp.pngSize).toEqual(exp.size);
    }

    expect(result.squareMarkers).toBe(4);
    expect(result.noneVisibleMarkers).toBe(0);
    expect(result.crossMarkers).toBe(4);
    expect(result.narrowLabelCount).toBeGreaterThan(0);
    expect(result.narrowOverlaps).toBe(0);
    expect(result.narrowAllInside).toBe(true);
    expect(errors).toEqual([]);
  });

  test('playground #standalone-series-styling updates interactively across modes, markers, themes, and code drawer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}#example/standalone-series-styling`);
    await page.waitForSelector('#standalone-series-styling svg');

    const chartBox = page.locator('#standalone-series-styling');
    await expect(chartBox.locator('[data-pc-data-label="true"]')).toHaveCount(3);
    await expect(chartBox.locator('polyline[data-series-key="forecast"]')).toHaveAttribute(
      'stroke-dasharray',
      '7 4'
    );
    await expect(
      chartBox.locator('[data-series-key="forecast"][data-pc-marker="diamond"]').first()
    ).toBeVisible();

    // Switch label mode to firstAndLast (6 labels: 2 per series) and marker to triangle
    await page.locator('#series-styling-label-mode').selectOption('firstAndLast');
    await page.locator('#series-styling-marker').selectOption('triangle');
    await expect(chartBox.locator('[data-pc-data-label="true"]')).toHaveCount(6);
    await expect(
      chartBox.locator('[data-series-key="forecast"][data-pc-marker="triangle"]').first()
    ).toBeVisible();

    // Switch label mode to none
    await page.locator('#series-styling-label-mode').selectOption('none');
    await expect(chartBox.locator('[data-pc-data-label="true"]')).toHaveCount(0);

    // Restore last mode and check dark theme
    await page.locator('#series-styling-label-mode').selectOption('last');
    await expect(chartBox.locator('[data-pc-data-label="true"]')).toHaveCount(3);
    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(chartBox.locator('[data-pc-data-label="true"]')).toHaveCount(3);

    // Check </> Code drawer TypeScript and React tabs
    await page.locator('[data-code-toggle="standalone-series-styling"]').click();
    const card = chartBox.locator('..');
    await expect(card.locator('.card-code-panel pre')).toContainText("lineStyle: 'dashed'");
    await card.locator('.card-code-tab', { hasText: 'React' }).click();
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/react/charts');

    expect(errors).toEqual([]);
  });
});
