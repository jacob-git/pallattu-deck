# @pallattu/charts

Zero-dependency interactive native SVG charting library. Works standalone with no studio CSS or globals required.

## Install

```bash
npm install @pallattu/charts
```

## Supported Chart Types

`bar`, `stackedBar`, `horizontalBar`, `line`, `area`, `pie`, `donut`, `scatter`, and `kpi`.

## Quick Start

```ts
import { PallattuChart, CHART_PALETTES } from '@pallattu/charts';

const chart = new PallattuChart(document.querySelector('#chart')!, {
  type: 'stackedBar',
  xField: 'month',
  series: [
    { key: 'platform', label: 'Platform' },
    { key: 'analytics', label: 'Analytics' },
  ],
  colors: CHART_PALETTES.ocean,
  valueFormat: 'currency',
  showLegend: true,
  referenceLine: { value: 120000, label: 'Target' },
  data: [
    { month: 'Jan', platform: 42000, analytics: 28500 },
    { month: 'Feb', platform: 51000, analytics: 36400 },
  ],
  onSelect: (event) => {
    console.log(event.field, event.value, event.seriesKey);
  },
});

// Update data/options, export, and clean up
chart.update({ ...options, type: 'horizontalBar' });
const svgMarkup = chart.exportSvg();
chart.downloadSvg('sales.svg');
await chart.downloadPng('sales.png');
chart.destroy();
```

## Theming & Keyboard Support

Charts inherit `--pd-surface`, `--pd-border`, `--pd-text`, and `--pd-text-muted` CSS custom properties when defined on an ancestor, and fall back to clean light-theme defaults standalone. Interactive bars, slices, points, and legend toggles support keyboard focus and `Enter` / `Space` activation.
