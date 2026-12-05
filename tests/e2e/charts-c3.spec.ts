import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test('C3: 10K-point min-max downsampling disclosure, self-contained SVG/PNG export fidelity, and reduced-motion animations', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${PACKED_BASE}/charts-only.html`);

  const result = await page.evaluate(async () => {
    const { PallattuChart } = await import('@pallattu/charts');
    const host = document.createElement('div');
    host.style.width = '640px';
    host.style.height = '320px';
    document.body.appendChild(host);

    const dense = Array.from({ length: 10000 }, (_, i) => ({
      x: i,
      signal: Math.sin(i / 80) * 100,
    }));
    dense[4321]!.signal = 5000;

    const t0 = performance.now();
    const chart = new PallattuChart(host, {
      type: 'line',
      data: dense,
      xField: 'x',
      xAxis: { type: 'linear' },
      series: [{ key: 'signal', label: 'Signal', color: '#0ea5e9' }],
      showLegend: true,
      animate: true,
      theme: {
        background: '#0f172a',
        text: '#f8fafc',
        textMuted: '#94a3b8',
        border: '#334155',
      },
      annotations: [{ id: 'limit', type: 'line', axis: 'y', value: 1000, label: 'Limit' }],
    });
    const renderMs = Math.round(performance.now() - t0);

    const meta = chart.getRenderMeta();
    const badgeText =
      (host.querySelector('[data-pc-downsample-badge="true"]') as HTMLElement | null)?.textContent ??
      '';
    const svgNodeCount = host.querySelectorAll('svg *').length;
    const animatedUnderReducedMotion =
      (host.querySelector('.pc-chart-root') as HTMLElement | null)?.dataset.pcAnimated;

    const svgExport = chart.exportSvg();
    const pngDataUrl = await chart.exportPngDataUrl(2);

    chart.destroy();
    host.remove();

    return {
      renderMs,
      meta,
      badgeText,
      svgNodeCount,
      animatedUnderReducedMotion,
      hasUnresolvedCssVar: svgExport ? svgExport.includes('var(--pd-') : true,
      hasDarkBg: svgExport ? svgExport.includes('fill="#0f172a"') : false,
      hasEmbeddedLegend: svgExport ? svgExport.includes('data-pc-export-legend="true"') : false,
      hasAnnotation: svgExport ? svgExport.includes('data-pc-annotation="limit"') : false,
      isPngDataUrl: Boolean(pngDataUrl && pngDataUrl.startsWith('data:image/png;base64,')),
      pngLength: pngDataUrl?.length ?? 0,
    };
  });

  console.log('C3_DENSE_BENCHMARK', JSON.stringify({ render10kMs: result.renderMs, svgNodes: result.svgNodeCount, renderedPoints: result.meta.renderedCount }));

  expect(result.meta.downsampled).toBe(true);
  expect(result.meta.originalCount).toBe(10000);
  expect(result.meta.renderedCount).toBeLessThanOrEqual(500);
  expect(result.badgeText).toContain('Downsampled:');
  expect(result.svgNodeCount).toBeLessThan(150);
  expect(result.animatedUnderReducedMotion).toBe('false');
  expect(result.hasUnresolvedCssVar).toBe(false);
  expect(result.hasDarkBg).toBe(true);
  expect(result.hasEmbeddedLegend).toBe(true);
  expect(result.hasAnnotation).toBe(true);
  expect(result.isPngDataUrl).toBe(true);
  expect(result.pngLength).toBeGreaterThan(1000);
  expect(errors).toEqual([]);
});

test('narrow chart exports keep long legend labels and all swatches inside the image', async ({ page }) => {
  await page.goto(`${PACKED_BASE}/charts-only.html`);
  const results = await page.evaluate(async () => {
    const { PallattuChart } = await import('@pallattu/charts');
    const host = document.createElement('div');
    host.style.cssText = 'width:320px;height:320px;font-family:system-ui';
    document.body.append(host);
    const options = {
      type: 'bar',
      data: [{ month: 'Jan', enterprise: 2650000, services: 830000, refunds: 20000 }],
      xField: 'month',
      valueFormat: 'currency',
      showLegend: true,
      series: [
        { key: 'enterprise', label: 'Enterprise subscription revenue', color: '#2563eb' },
        { key: 'services', label: 'Implementation services revenue', color: '#d97706' },
        { key: 'refunds', label: 'SubscriptionRefundsAndImplementationFeeAdjustmentsAcrossRegions', color: '#0d9488' },
      ],
    } as const;
    const chart = new PallattuChart(host, { ...options, data: [...options.data], series: [...options.series] });
    const result = [];
    for (const background of ['#ffffff', '#0f172a']) {
      const markup = chart.exportSvg({ background })!;
      const svg = new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement;
      const image = document.importNode(svg, true) as unknown as SVGSVGElement;
      const width = Number(image.getAttribute('width'));
      const height = Number(image.getAttribute('height'));
      image.style.width = `${width}px`;
      image.style.height = `${height}px`;
      host.append(image);
      const bounds = image.getBoundingClientRect();
      const legend = image.querySelector('[data-pc-export-legend]')!;
      const contained = [...legend.querySelectorAll('text, rect')].every(element => {
        const entry = element.getBoundingClientRect();
        return entry.left >= bounds.left && entry.right <= bounds.right
          && entry.top >= bounds.top && entry.bottom <= bounds.bottom;
      });
      const png = new Image();
      png.src = (await chart.exportPngDataUrl(1, { background }))!;
      await png.decode();
      result.push({
        contained,
        size: [width, height],
        pngSize: [png.naturalWidth, png.naturalHeight],
        colors: Array.from(legend.querySelectorAll('rect'), element => element.getAttribute('fill')),
        labels: legend.textContent?.replace(/\s/g, ''),
        background: image.querySelector('[data-pc-export-bg]')?.getAttribute('fill'),
      });
      image.remove();
    }
    chart.destroy();
    host.remove();
    return result;
  });
  expect(results.map(result => result.background)).toEqual(['#ffffff', '#0f172a']);
  for (const result of results) {
    expect(result.contained).toBe(true);
    expect(result.size[0]).toBe(320);
    expect(result.pngSize).toEqual(result.size);
    expect(result.colors).toEqual(['#2563eb', '#d97706', '#0d9488']);
    expect(result.labels).toBe(
      'EnterprisesubscriptionrevenueImplementationservicesrevenueSubscriptionRefundsAndImplementationFeeAdjustmentsAcrossRegions'
    );
  }
});

test('a keyboard user can read chart values and export the chart without using the pointer', async ({ page }) => {
  await page.goto(`${PACKED_BASE}/charts-only.html`);
  await page.evaluate(async () => {
    const { PallattuChart } = await import('@pallattu/charts');
    const host = document.createElement('div');
    host.id = 'keyboard-export-chart';
    host.style.cssText = 'width:320px;height:260px';
    const status = document.createElement('output');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Download sales chart';
    document.body.append(host, button, status);

    const chart = new PallattuChart(host, {
      type: 'bar',
      xField: 'month',
      series: [{ key: 'sales', label: 'Platform revenue' }],
      valueFormat: 'currency',
      data: [{ month: 'January', sales: 42000 }, { month: 'February', sales: 50000 }],
      interactiveZoom: true,
      initialState: { viewport: { start: 0, end: 0.5 } },
      onSelect: event => { status.textContent = String(event.value); },
    });
    button.addEventListener('click', () => chart.downloadSvg('sales.svg'));
  });
  const chart = page.locator('#keyboard-export-chart');
  const mark = chart.getByRole('button', { name: 'January, Platform revenue: $42,000' });
  const tooltip = chart.locator('.pc-chart-tooltip');
  await expect(mark).toHaveAttribute('aria-label', /January, Platform revenue: \$42,000/);
  await mark.focus();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toHaveText('January, Platform revenue: $42,000');
  await page.keyboard.press('Escape');
  await expect(tooltip).toBeHidden();
  await expect(mark).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('January');

  const downloadReady = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download sales chart' }).press('Enter');
  expect((await downloadReady).suggestedFilename()).toBe('sales.svg');
});
