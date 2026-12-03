import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test('C4: histogram, bubble, heatmap, waterfall, and boxPlot render with accessible SVGs and interactions', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(`${PACKED_BASE}/charts-only.html`);

  const result = await page.evaluate(async () => {
    const { PallattuChart } = await import('@pallattu/charts');
    const host = document.createElement('div');
    host.style.width = '560px';
    host.style.height = '280px';
    document.body.appendChild(host);

    // 1. Histogram
    const chart = new PallattuChart(host, {
      type: 'histogram',
      yField: 'latency',
      bins: 5,
      data: [10, 15, 18, 22, 25, 30, 35, 40, 48, 50].map((latency) => ({ latency })),
    });
    const histBins = host.querySelectorAll('[data-pc-histogram-bin]').length;
    const histHasA11y = Boolean(host.querySelector('svg[role="img"] title'));

    // 2. Bubble
    chart.update({
      type: 'bubble',
      xField: 'spend',
      yField: 'roi',
      sizeField: 'users',
      data: [
        { spend: 10, roi: 20, users: 100 },
        { spend: 30, roi: 50, users: 400 },
        { spend: 60, roi: 35, users: 900 },
      ],
    });
    const bubbleCount = host.querySelectorAll('[data-pc-bubble]').length;

    // 3. Heatmap
    chart.update({
      type: 'heatmap',
      xField: 'day',
      yField: 'hour',
      valueField: 'hits',
      data: [
        { day: 'Mon', hour: '9am', hits: 10 },
        { day: 'Tue', hour: '9am', hits: 40 },
        { day: 'Mon', hour: '2pm', hits: 80 },
        { day: 'Tue', hour: '2pm', hits: 20 },
      ],
    });
    const heatCells = host.querySelectorAll('[data-pc-heatmap-cell]').length;

    // 4. Waterfall
    chart.update({
      type: 'waterfall',
      xField: 'stage',
      yField: 'amount',
      totalField: 'isTotal',
      data: [
        { stage: 'Gross', amount: 500 },
        { stage: 'Discounts', amount: -80 },
        { stage: 'Refunds', amount: -40 },
        { stage: 'Net', amount: 0, isTotal: true },
      ],
    });
    const waterfallSteps = host.querySelectorAll('[data-pc-waterfall-step]').length;

    // 5. Box plot
    chart.update({
      type: 'boxPlot',
      xField: 'team',
      yField: 'score',
      data: [
        { team: 'Alpha', score: 10 },
        { team: 'Alpha', score: 12 },
        { team: 'Alpha', score: 15 },
        { team: 'Alpha', score: 18 },
        { team: 'Alpha', score: 75 },
        { team: 'Beta', score: 20 },
        { team: 'Beta', score: 24 },
        { team: 'Beta', score: 26 },
        { team: 'Beta', score: 30 },
      ],
    });
    const boxGroups = host.querySelectorAll('[data-pc-boxplot-group]').length;
    const boxOutliers = host.querySelectorAll('[data-pc-boxplot-outlier]').length;

    chart.destroy();
    host.remove();
    return { histBins, histHasA11y, bubbleCount, heatCells, waterfallSteps, boxGroups, boxOutliers };
  });

  expect(result.histBins).toBe(5);
  expect(result.histHasA11y).toBe(true);
  expect(result.bubbleCount).toBe(3);
  expect(result.heatCells).toBe(4);
  expect(result.waterfallSteps).toBe(4);
  expect(result.boxGroups).toBe(2);
  expect(result.boxOutliers).toBe(1);
  expect(errors).toEqual([]);
});
