import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('High-density <canvas> plot layer (@pallattu/charts)', () => {
  test('renders 100,000 scatter/line points and 10,000 heatmap cells with accessible SVG axes, keyboard tooltip, and composited exports', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/charts-only.html`);

    const metrics = await page.evaluate(async () => {
      const { PallattuChart } = await import('@pallattu/charts');
      const host = document.createElement('div');
      host.style.cssText = 'width:640px;height:320px;';
      document.body.appendChild(host);

      // 1. 100,000-point scatter plot in explicit canvas mode
      const scatterRows = Array.from({ length: 100_000 }, (_, i) => ({
        x: (i % 1000) * 0.5,
        y: Math.sin(i * 0.01) * 50 + (i % 40),
      }));
      const tScatter0 = performance.now();
      const scatter = new PallattuChart(host, {
        type: 'scatter',
        renderer: 'canvas',
        xField: 'x',
        series: [{ key: 'y', label: 'Sensor', color: '#2563eb' }],
        data: scatterRows,
        showLegend: true,
      });
      const scatterMs = Math.round(performance.now() - tScatter0);
      const scatterMeta = scatter.getRenderMeta();
      const canvasEl = host.querySelector('canvas[data-pc-canvas-layer="true"]') as HTMLCanvasElement | null;
      const svgNodeCount = host.querySelectorAll('svg *').length;
      const svgRole = host.querySelector('svg[role="img"]')?.getAttribute('role') ?? '';
      const hasNonZeroPixels = (() => {
        const c2d = canvasEl?.getContext('2d');
        if (!canvasEl || !c2d) return false;
        const pixels = c2d.getImageData(0, 0, canvasEl.width, canvasEl.height).data;
        for (let i = 3; i < pixels.length; i += 16) {
          if (pixels[i]! > 0) return true;
        }
        return false;
      })();

      // Keyboard navigation over summary points
      const hitbox = host.querySelector('[data-pc-canvas-hitbox="true"]') as SVGElement | null;
      hitbox?.focus();
      hitbox?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const tooltipAfterKey = (host.querySelector('.pc-chart-tooltip') as HTMLElement | null)?.textContent ?? '';
      hitbox?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const tooltipDisplayAfterEsc = (host.querySelector('.pc-chart-tooltip') as HTMLElement | null)?.style.display ?? '';

      const exportedSvg = scatter.exportSvg();
      const exportedPng = await scatter.exportPngDataUrl(1);
      scatter.destroy();

      // 2. 100,000-point line plot via renderer: 'auto' threshold
      const tLine0 = performance.now();
      const lineChart = new PallattuChart(host, {
        type: 'line',
        renderer: 'auto',
        canvasThreshold: 5000,
        xField: 'x',
        series: [{ key: 'y', label: 'Wave', color: '#10b981' }],
        data: scatterRows,
      });
      const lineMs = Math.round(performance.now() - tLine0);
      const lineMeta = lineChart.getRenderMeta();
      lineChart.destroy();

      // 3. 100x100 heatmap in canvas mode
      const heatRows: Array<{ x: string; y: string; value: number }> = [];
      for (let xi = 0; xi < 100; xi++) {
        for (let yi = 0; yi < 100; yi++) {
          heatRows.push({ x: `X${xi}`, y: `Y${yi}`, value: xi + yi });
        }
      }
      const heatChart = new PallattuChart(host, {
        type: 'heatmap',
        renderer: 'canvas',
        xField: 'x',
        yField: 'y',
        valueField: 'value',
        data: heatRows,
      });
      const heatMeta = heatChart.getRenderMeta();
      heatChart.destroy();
      host.remove();

      return {
        scatterMs,
        scatterMeta,
        lineMs,
        lineMeta,
        heatMeta,
        svgNodeCount,
        svgRole,
        hasNonZeroPixels,
        tooltipAfterKey,
        tooltipDisplayAfterEsc,
        hasExportedCanvasImage: Boolean(exportedSvg && exportedSvg.includes('data-pc-export-canvas="true"')),
        hasPng: Boolean(exportedPng && exportedPng.startsWith('data:image/png;base64,')),
      };
    });

    console.log(
      'CANVAS_100K_BENCHMARK',
      JSON.stringify({
        scatter100kMs: metrics.scatterMs,
        line100kMs: metrics.lineMs,
        svgNodes: metrics.svgNodeCount,
        heatCells: metrics.heatMeta.renderedCount,
      })
    );

    expect(metrics.scatterMeta.renderer).toBe('canvas');
    expect(metrics.scatterMeta.originalCount).toBe(100_000);
    expect(metrics.scatterMeta.renderedCount).toBe(100_000);
    expect(metrics.scatterMs).toBeLessThan(1500);
    expect(metrics.svgNodeCount).toBeLessThan(120);
    expect(metrics.svgRole).toBe('img');
    expect(metrics.hasNonZeroPixels).toBe(true);
    expect(metrics.tooltipAfterKey.length).toBeGreaterThan(0);
    expect(metrics.tooltipDisplayAfterEsc).toBe('none');
    expect(metrics.hasExportedCanvasImage).toBe(true);
    expect(metrics.hasPng).toBe(true);

    expect(metrics.lineMeta.renderer).toBe('canvas');
    expect(metrics.lineMeta.renderedCount).toBe(100_000);
    expect(metrics.lineMs).toBeLessThan(1500);
    expect(metrics.heatMeta.renderer).toBe('canvas');
    expect(metrics.heatMeta.renderedCount).toBe(10_000);
    expect(errors).toEqual([]);
  });
});
