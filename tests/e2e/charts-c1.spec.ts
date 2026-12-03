import { expect, test } from '@playwright/test';

test.describe('C1 Charts axis, series, and data semantics acceptance', () => {
  test('renders irregular time intervals with null gaps, dual-axis combo, mixed-sign normalized stacks, log scale, and persistent series colors in charts-only consumer', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4179/charts-only.html');

    const result = await page.evaluate(async () => {
      const { PallattuChart } = await import('@pallattu/charts');

      const host = document.createElement('div');
      host.style.width = '560px';
      host.style.height = '280px';
      document.body.appendChild(host);

      // 1. Irregular time intervals + null gap splitting into 2 polylines + log Y axis
      const timeChart = new PallattuChart(host, {
        type: 'line',
        caption: 'Latency Over Time',
        xField: 'ts',
        xAxis: { type: 'time', title: 'Date (UTC)', timeZone: 'UTC' },
        yAxis: { type: 'log', title: 'Latency (ms)' },
        series: [{ key: 'p95', label: 'P95' }],
        data: [
          { ts: '2026-01-01T00:00:00Z', p95: 10 },
          { ts: '2026-01-02T00:00:00Z', p95: 40 },
          { ts: '2026-01-05T00:00:00Z', p95: null },
          { ts: '2026-01-09T00:00:00Z', p95: 120 },
          { ts: '2026-01-11T00:00:00Z', p95: 900 },
        ],
      });
      const timePolylines = host.querySelectorAll('svg polyline').length;
      const timeTitle = host.querySelector('svg title')?.textContent ?? '';
      timeChart.destroy();

      // 2. Dual-axis combo chart (currency bars on left, percent line on right) + persistent color across update
      const comboChart = new PallattuChart(host, {
        type: 'combo',
        xField: 'month',
        yAxis: { title: 'Revenue', valueFormat: 'currency' },
        y2Axis: { title: 'Margin', valueFormat: 'percent', min: 0, max: 1 },
        series: [
          { key: 'revenue', label: 'Revenue', type: 'bar', yAxis: 'left' },
          { key: 'margin', label: 'Margin', type: 'line', yAxis: 'right' },
        ],
        data: [
          { month: 'January Long Label', revenue: 42000, margin: 0.24 },
          { month: 'February Long Label', revenue: 51000, margin: 0.31 },
          { month: 'March Long Label', revenue: 58900, margin: 0.36 },
        ],
      });
      const y2Ticks = host.querySelectorAll('svg text[data-axis="y2"]').length;
      const initialMarginStroke =
        host.querySelector('svg polyline')?.getAttribute('stroke') ?? '';

      // Remove first series in update(); Margin should preserve its original assigned color!
      comboChart.update({
        type: 'line',
        xField: 'month',
        series: [{ key: 'margin', label: 'Margin', type: 'line' }],
        data: [
          { month: 'Jan', margin: 0.24 },
          { month: 'Feb', margin: 0.31 },
          { month: 'Mar', margin: 0.36 },
        ],
      });
      const updatedMarginStroke =
        host.querySelector('svg polyline')?.getAttribute('stroke') ?? '';
      comboChart.destroy();

      // 3. Mixed-sign normalized stacked bar
      const normChart = new PallattuChart(host, {
        type: 'normalizedStackedBar',
        xField: 'q',
        series: [
          { key: 'gain', label: 'Gain' },
          { key: 'loss', label: 'Loss' },
        ],
        data: [
          { q: 'Q1', gain: 60, loss: -40 },
          { q: 'Q2', gain: 80, loss: -20 },
        ],
      });
      const normRects = host.querySelectorAll('svg rect').length;
      const normLabels = [...host.querySelectorAll('svg text')].map((el) => el.textContent);
      normChart.destroy();
      host.remove();

      return {
        timePolylines,
        timeTitle,
        y2Ticks,
        initialMarginStroke,
        updatedMarginStroke,
        normRects,
        hasPercentTick: normLabels.some((t) => t?.includes('%')),
      };
    });

    expect(result.timePolylines).toBe(2);
    expect(result.timeTitle).toBe('Latency Over Time');
    expect(result.y2Ticks).toBeGreaterThanOrEqual(2);
    expect(result.initialMarginStroke).not.toBe('');
    expect(result.updatedMarginStroke).toBe(result.initialMarginStroke);
    expect(result.normRects).toBe(4);
    expect(result.hasPercentTick).toBe(true);
  });
});
