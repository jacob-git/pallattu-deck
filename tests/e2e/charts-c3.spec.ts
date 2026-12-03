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
