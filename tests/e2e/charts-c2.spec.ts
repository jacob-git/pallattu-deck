import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test('C2: zoom/pan, reset, navigator, crosshair, shared tooltip, annotations, drill-through, and state restore', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  await page.goto(`${PACKED_BASE}/charts-only.html`);

  const result = await page.evaluate(async () => {
    const mod = await import('@pallattu/charts');
    const host = document.createElement('div');
    host.style.width = '640px';
    host.style.height = '340px';
    document.body.appendChild(host);

    const data = Array.from({ length: 12 }, (_, i) => ({
      month: `M${i + 1}`,
      revenue: 100 + i * 25,
      profit: 30 + i * 10,
    }));

    const drillEvents: unknown[] = [];
    const rangeEvents: unknown[] = [];
    const stateSnapshots: unknown[] = [];
    const syncLog: string[] = [];

    const syncAdapter = mod.createChartTableSyncAdapter({
      applyTableFilter: (field: string, val: unknown) => syncLog.push(`${field}=${String(val)}`),
      applyChartSelection: () => {},
    });

    const chart = new mod.PallattuChart(host, {
      type: 'line',
      data,
      xField: 'month',
      series: [
        { key: 'revenue', label: 'Revenue' },
        { key: 'profit', label: 'Profit' },
      ],
      interactiveZoom: true,
      showNavigator: true,
      crosshair: true,
      sharedTooltip: true,
      annotations: [
        { id: 'target-band', type: 'band', axis: 'y', from: 150, to: 250, label: 'Target' },
        { id: 'launch-line', type: 'line', axis: 'x', value: 'M6', label: 'Launch' },
        { id: 'peak-point', type: 'point', value: 'M12', yValue: 375, label: 'Peak' },
      ],
      onSelect: (ev: any) => syncAdapter.handleChartSelect(ev),
      onDrillThrough: (ev: any) => drillEvents.push(ev),
      onRangeSelect: (sel: any) => rangeEvents.push(sel),
      onStateChange: (s: any) => stateSnapshots.push(s),
    });

    // 1. Verify annotations + navigator rendered
    const annotationCount = host.querySelectorAll('[data-pc-annotation]').length;
    const hasNavigator = Boolean(host.querySelector('[data-pc-navigator="true"]'));

    // 2. Hover plot to trigger crosshair + shared tooltip
    const svg = host.querySelector('svg')!;
    const svgRect = svg.getBoundingClientRect();
    svg.dispatchEvent(
      new PointerEvent('pointermove', {
        bubbles: true,
        clientX: svgRect.left + svgRect.width * 0.5,
        clientY: svgRect.top + svgRect.height * 0.5,
      })
    );
    const crosshairVisible =
      (host.querySelector('[data-pc-crosshair="true"]') as SVGElement | null)?.style.display !==
      'none';
    const tooltipText =
      (host.querySelector('.pc-chart-tooltip') as HTMLElement | null)?.textContent ?? '';

    // 3. Keyboard zoom in (+), pan (ArrowRight), and verify reset button appears
    const canvas = host.querySelector('.pc-chart-canvas') as HTMLElement;
    canvas.focus();
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const zoomedState = chart.getState();
    const resetBtnVisible =
      (host.querySelector('[data-pc-reset-zoom="true"]') as HTMLElement | null)?.style.display !==
      'none';

    // 4. Drill-through via Shift+Enter on a data point
    const firstDot = host.querySelector('circle[role="button"]') as SVGElement | null;
    firstDot?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true })
    );
    firstDot?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    // 5. Save JSON state and restore into a brand-new chart instance
    const savedJson = JSON.stringify(chart.getState());
    const host2 = document.createElement('div');
    host2.style.width = '640px';
    host2.style.height = '340px';
    document.body.appendChild(host2);
    const restored = new mod.PallattuChart(host2, {
      type: 'line',
      data,
      xField: 'month',
      series: [
        { key: 'revenue', label: 'Revenue' },
        { key: 'profit', label: 'Profit' },
      ],
      interactiveZoom: true,
      initialState: JSON.parse(savedJson),
    });
    const restoredState = restored.getState();

    // 6. Click Reset zoom button on original chart
    (host.querySelector('[data-pc-reset-zoom="true"]') as HTMLButtonElement).click();
    const afterResetViewport = chart.getState().viewport;

    chart.destroy();
    restored.destroy();
    host.remove();
    host2.remove();

    return {
      annotationCount,
      hasNavigator,
      crosshairVisible,
      tooltipText,
      zoomedViewport: zoomedState.viewport,
      resetBtnVisible,
      drillCount: drillEvents.length,
      syncLog,
      restoredViewport: restoredState.viewport,
      restoredSelected: restoredState.selectedCategory,
      afterResetViewport,
      stateChangeCount: stateSnapshots.length,
    };
  });

  expect(result.annotationCount).toBe(3);
  expect(result.hasNavigator).toBe(true);
  expect(result.crosshairVisible).toBe(true);
  expect(result.tooltipText).toContain('Revenue');
  expect(result.tooltipText).toContain('Profit');
  expect(result.zoomedViewport.end - result.zoomedViewport.start).toBeLessThan(0.95);
  expect(result.resetBtnVisible).toBe(true);
  expect(result.drillCount).toBe(1);
  expect(result.syncLog.length).toBe(1);
  expect(result.restoredViewport).toEqual(result.zoomedViewport);
  expect(result.restoredSelected).toBeDefined();
  expect(result.afterResetViewport).toEqual({ start: 0, end: 1 });
  expect(result.stateChangeCount).toBeGreaterThanOrEqual(3);
  expect(errors).toEqual([]);
});
