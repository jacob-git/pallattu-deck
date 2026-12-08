import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';
const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Charts: Incremental series updates and bounded streaming', () => {
  test('benchmarks bounded-telemetry-300x120 parity, Y-scale fallback, zoom follow/freeze, and selection reconciliation in packed consumer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/charts-only.html`);

    const summary = await page.evaluate(async () => {
      const { PallattuChart } = await import('@pallattu/charts');
      const baseTime = Date.UTC(2026, 11, 7, 10, 0, 0);
      const makeRow = (idx: number, spike?: number) => ({
        id: `pt-${idx}`,
        ts: new Date(baseTime + idx * 1000).toISOString(),
        median: spike ?? 40 + (idx % 17),
        p95: spike !== undefined ? spike + 10 : 70 + (idx % 19),
      });

      // 1. Named workload bounded-telemetry-300x120: 300 bounded pts, 120 appends + 120 patches
      const initial300 = Array.from({ length: 300 }, (_, i) => makeRow(i + 1));
      const hostFast = document.createElement('div');
      hostFast.style.cssText = 'width:680px;height:280px;';
      const hostFull = document.createElement('div');
      hostFull.style.cssText = 'width:680px;height:280px;';
      document.body.append(hostFast, hostFull);

      const commonOpts = {
        type: 'line' as const,
        xField: 'ts',
        xAxis: { type: 'time' as const, ticks: 5 },
        yAxis: { min: 0, max: 120 },
        streaming: { maxPoints: 300, viewportPolicy: 'follow' as const, keyField: 'id' },
        series: [
          { key: 'median', label: 'Median', marker: 'none' as const },
          { key: 'p95', label: 'P95', marker: 'none' as const },
        ],
      };

      const fastChart = new PallattuChart(hostFast, {
        ...commonOpts,
        data: initial300.slice(),
      });
      const fullChart = new PallattuChart(hostFull, {
        ...commonOpts,
        data: initial300.slice(),
      });

      let incrementalAppendCount = 0;
      let incrementalPatchCount = 0;
      const tFast0 = performance.now();
      for (let i = 0; i < 120; i++) {
        const sample = makeRow(300 + i + 1);
        const aRes = fastChart.appendPoints(sample);
        const pRes = fastChart.patchLatestPoint(
          { median: sample.median + 3, p95: sample.p95 + 5 },
          { matchX: sample.ts }
        );
        if (aRes.mode === 'incremental') incrementalAppendCount += 1;
        if (pRes.mode === 'incremental') incrementalPatchCount += 1;
      }
      const fastMs = performance.now() - tFast0;

      let refData = initial300.slice();
      const tFull0 = performance.now();
      for (let i = 0; i < 120; i++) {
        const sample = makeRow(300 + i + 1);
        refData = refData.slice(1).concat(sample);
        fullChart.update({ ...commonOpts, data: refData });
        refData = refData
          .slice(0, -1)
          .concat({ ...sample, median: sample.median + 3, p95: sample.p95 + 5 });
        fullChart.update({ ...commonOpts, data: refData });
      }
      const fullMs = performance.now() - tFull0;

      const fastPolylines = Array.from(hostFast.querySelectorAll('svg polyline')).map((p) =>
        p.getAttribute('points')
      );
      const fullPolylines = Array.from(hostFull.querySelectorAll('svg polyline')).map((p) =>
        p.getAttribute('points')
      );

      // Stale matchX guard check
      const stalePatch = fastChart.patchLatestPoint({ median: 999 }, { matchX: 'stale-ts' });

      fastChart.destroy();
      fullChart.destroy();
      hostFast.remove();
      hostFull.remove();

      // 2. Auto-scale Y fallback & zoom/selection reconciliation on smaller interactive chart
      const hostZoom = document.createElement('div');
      hostZoom.style.cssText = 'width:680px;height:280px;';
      document.body.appendChild(hostZoom);

      const smallData = Array.from({ length: 10 }, (_, i) => makeRow(i + 1));
      const selectionEvents: string[][] = [];
      const zoomChart = new PallattuChart(hostZoom, {
        type: 'line',
        xField: 'ts',
        xAxis: { type: 'time', ticks: 4 },
        interactiveZoom: true,
        pointSelection: { enabled: true, mode: 'click', keyField: 'id' },
        streaming: { maxPoints: 10, viewportPolicy: 'follow', keyField: 'id' },
        series: [{ key: 'median', label: 'Median', marker: 'none' }],
        data: smallData,
        onPointSelectionChange: (sel) => selectionEvents.push(sel.keys),
      });

      zoomChart.setViewport({ start: 0.6, end: 1 });
      zoomChart.setSelectedPointKeys(['pt-2', 'pt-9']);
      // Append 3 points under follow policy -> pt-2 evicts (ids become pt-4..pt-13), pt-9 remains
      const followAppend = zoomChart.appendPoints([makeRow(11), makeRow(12), makeRow(13)]);
      const vpAfterFollow = zoomChart.getState().viewport;
      const selAfterFollow = zoomChart.getSelectedPoints().keys;

      // Freeze policy holds visible historical window instead of tailing
      const freezeAppend = zoomChart.appendPoints(makeRow(14), { viewportPolicy: 'freeze' });
      const vpAfterFreeze = zoomChart.getState().viewport;

      // Reset zoom before tail spike so out-of-domain Y expansion triggers full render cleanly
      zoomChart.resetZoom();
      const spikeAppend = zoomChart.appendPoints(makeRow(15, 240));
      const spikeLabels = Array.from(hostZoom.querySelectorAll('svg text')).map((t) =>
        t.textContent?.trim()
      );

      zoomChart.destroy();
      hostZoom.remove();

      return {
        fastMs: Number(fastMs.toFixed(2)),
        fullMs: Number(fullMs.toFixed(2)),
        incrementalAppendCount,
        incrementalPatchCount,
        polylineParity: JSON.stringify(fastPolylines) === JSON.stringify(fullPolylines),
        polylineCount: fastPolylines.length,
        staleMode: stalePatch.mode,
        followAdjusted: followAppend.viewportAdjusted,
        vpAfterFollow,
        selAfterFollow,
        freezeAdjusted: freezeAppend.viewportAdjusted,
        vpAfterFreeze,
        spikeMode: spikeAppend.mode,
        spikeLabels,
        selectionEventsCount: selectionEvents.length,
      };
    });

    console.log('INCREMENTAL_BENCHMARK', JSON.stringify({
      workload: 'bounded-telemetry-300x120',
      fastMs: summary.fastMs,
      fullMs: summary.fullMs,
      speedup: Number((summary.fullMs / Math.max(0.1, summary.fastMs)).toFixed(2)),
      incrementalAppendCount: summary.incrementalAppendCount,
      incrementalPatchCount: summary.incrementalPatchCount,
    }));

    expect(summary.incrementalAppendCount).toBe(120);
    expect(summary.incrementalPatchCount).toBe(120);
    expect(summary.polylineCount).toBe(2);
    expect(summary.polylineParity).toBe(true);
    expect(summary.fastMs).toBeLessThan(summary.fullMs);
    expect(summary.staleMode).toBe('noop');

    expect(summary.vpAfterFollow.end).toBeCloseTo(1, 5);
    expect(summary.selAfterFollow).toEqual(['pt-9']);
    expect(summary.freezeAdjusted).toBe(true);
    expect(summary.vpAfterFreeze.end).toBeLessThan(1);
    expect(summary.spikeMode).toBe('full');
    expect(summary.spikeLabels).toContain('300');

    expect(errors).toEqual([]);
  });

  test('playground #standalone-incremental appends, patches latest, toggles zoom policy, benchmarks, switches dark theme, and renders code drawer', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${DEV_BASE}#example/standalone-incremental`);
    await page.waitForSelector('#standalone-incremental svg');

    const statusBadge = page.locator('#incremental-status');
    await expect(statusBadge).toContainText('150 pts | ready');

    // Append sample and verify incremental badge + SVG remains mounted
    await page.locator('#btn-inc-append').click();
    await expect(statusBadge).toContainText('150 pts | #151:');
    await expect(statusBadge).toContainText('(incremental)');

    // Correct latest point
    await page.locator('#btn-inc-patch').click();
    await expect(statusBadge).toContainText('corrected ->');
    await expect(statusBadge).toContainText('(incremental)');

    // Zoom tail + freeze policy test
    await page.locator('#btn-inc-zoom').click();
    await expect(statusBadge).toContainText('zoom 60-100%');
    await page.locator('#inc-viewport-policy').selectOption('freeze');
    await page.locator('#btn-inc-append').click();
    await expect(statusBadge).toContainText('zoom');
    await page.locator('#btn-inc-reset-zoom').click();

    // Run Benchmark 240 Ops
    await page.locator('#btn-inc-bench').click();
    const benchOutput = page.locator('#incremental-bench-output');
    await expect(benchOutput).toContainText('bounded-telemetry-300x120 (240 ops):');
    await expect(benchOutput).toContainText('240/240 fast-path');

    // Dark theme check
    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);
    await expect(page.locator('#standalone-incremental svg[role="img"]')).toBeVisible();

    // </> Code drawer TypeScript + React tabs
    await page.locator('[data-code-toggle="standalone-incremental"]').click();
    const card = page.locator('#standalone-incremental').locator('..');
    await expect(card.locator('.card-code-panel pre')).toContainText('appendPoints');
    await card.locator('.card-code-tab', { hasText: 'React' }).click();
    await expect(card.locator('.card-code-panel pre')).toContainText('@pallattu/react/charts');

    expect(errors).toEqual([]);
  });
});
