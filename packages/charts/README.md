# @pallattu/charts

Zero-dependency interactive native SVG charting library. Works standalone with no studio CSS or globals required.

## Install

```bash
npm install @pallattu/charts
```

## Supported Chart Types

`bar`, `stackedBar`, `normalizedStackedBar`, `horizontalBar`, `line`, `area`, `combo`, `pie`, `donut`, `scatter`, `histogram`, `bubble`, `heatmap`, `waterfall`, `boxPlot`, and `kpi`.

## Quick Start

Give the chart a container with a height.

```html
<div id="chart" style="height: 320px"></div>
```

```ts
import { PallattuChart, CHART_PALETTES, type ChartOptions } from '@pallattu/charts';

const options: ChartOptions = {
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
};

const chart = new PallattuChart(document.querySelector('#chart')!, options);
```

Call `update()` to replace the chart options. Export the current chart as SVG or PNG and call `destroy()` when the host removes it.

```ts
chart.update({ ...options, type: 'horizontalBar' });
const svgMarkup = chart.exportSvg();
chart.downloadSvg('sales.svg');
await chart.downloadPng('sales.png');
chart.destroy();
```

## Exploration, State & Coordination

- **Axes & Series**: `category`, `linear`, `time`, and `log` axes (`xAxis`, `yAxis`, `y2Axis`), dual-axis `combo` charts, null-gap segmentation (`connectNulls`), and persistent series color identity across `update()` calls.
- **Zoom, Pan & Navigator**: Enable `interactiveZoom`, `showNavigator`, and `brushSelection` for wheel/drag/touch/keyboard (`+`, `-`, `ArrowLeft`, `ArrowRight`, `0`/`Escape`) zoom and pan with a built-in `Reset zoom` control.
- **Crosshairs, Tooltips, Annotations & Drill-Through**: Enable `crosshair`, `sharedTooltip`, `annotations` (`line`, `band`, `point`), and `onDrillThrough` (double-click or `Shift+Enter`).
- **State & Adapters**: Use `getState()`, `setState()`, `initialState`, `state`, and `onStateChange` to save/restore viewport, selection, and hidden series. Use `createChartTableSyncAdapter()` to coordinate standalone charts and tables without cross-package runtime imports.
- **Scale, Exports & Reduced Motion**: Dense line/area datasets (>2,000 points or via `downsample: { maxPoints, strategy: 'minmax' | 'lttb' }`) use extrema-preserving reduction with visible disclosure (`getRenderMeta()` + badge). SVG and PNG exports resolve theme tokens and embed the background, font family, annotations, and legend. The legend wraps within the export width and adds height as needed. Optional `animate: true` transitions automatically disable under `prefers-reduced-motion: reduce`.

## Theming & Keyboard Support

Charts inherit `--pd-surface`, `--pd-border`, `--pd-text`, and `--pd-text-muted` CSS custom properties when defined on an ancestor, and fall back to light-theme defaults standalone. Enable `onSelect` or `onDrillThrough` to make supported marks focusable. Use Tab to reach a mark and Enter or Space to activate it. The mark's accessible name also appears in a tooltip on focus. Escape dismisses the tooltip and keeps focus on the mark. Navigator handles and interactive legend toggles also support keyboard focus.
