# @pallattu/charts

Zero-dependency interactive native SVG charting library. Works standalone with no studio CSS or globals required.

## Install

```bash
npm install @pallattu/charts
```

## React Quick Start

In an existing React app, install both packages.

```bash
npm install @pallattu/charts @pallattu/react
```

Render `RevenueChart` in your app. The chart gets its data and options from props and exposes export methods through its ref.

```tsx
import { useRef, useState } from 'react';
import { PallattuChartView } from '@pallattu/react/charts';
import type { PallattuChart } from '@pallattu/charts';

const data = [
  { quarter: 'Q1', revenue: 42000 },
  { quarter: 'Q2', revenue: 51000 },
];

export function RevenueChart() {
  const chartRef = useRef<PallattuChart | null>(null);
  const [selectedQuarter, setSelectedQuarter] = useState('');

  return (
    <section>
      <PallattuChartView
        ref={chartRef}
        style={{ height: 320 }}
        type="bar"
        xField="quarter"
        yField="revenue"
        valueFormat="currency"
        data={data}
        onSelect={({ value }) => setSelectedQuarter(String(value))}
      />
      <button type="button" onClick={() => chartRef.current?.downloadSvg('revenue.svg')}>
        Download SVG
      </button>
      <p role="status">{selectedQuarter ? `Selected quarter ${selectedQuarter}` : ''}</p>
    </section>
  );
}
```

Pass new `data` when your React state changes. The wrapper updates and cleans up the chart. The `onSelect` prop also makes supported marks selectable by keyboard. Use a ref for actions such as `downloadSvg()` and `downloadPng()`. See the [React adapter guide](https://github.com/jacob-git/pallattu-deck/blob/main/packages/react/README.md#props-and-lifecycle).

## Supported Chart Types

`bar`, `stackedBar`, `normalizedStackedBar`, `horizontalBar`, `line`, `area`, `stackedArea`, `normalizedStackedArea`, `combo`, `pie`, `donut`, `scatter`, `histogram`, `bubble`, `heatmap`, `waterfall`, `boxPlot`, `funnel`, `treemap`, `bullet`, `sankey`, `geoMap`, and `kpi`.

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

- **Axes & Series**: `category`, `linear`, `time`, and `log` axes (`xAxis`, `yAxis`, `y2Axis`), dual-axis `combo` charts, null-gap segmentation (`connectNulls`), per-series `lineStyle` (`solid`, `dashed`, `dotted`, or `strokeDasharray`), `marker` shapes (`circle`, `square`, `diamond`, `triangle`, `cross`, `none`, plus `hollow`), selective `dataLabels` (`last`, `first`, `firstAndLast`, `minMax`, `selected`, `all`, or explicit indices) with collision avoidance, per-series `interval` confidence bands and `errorBar` whiskers (`lowerField`, `upperField`), small-multiples `facet` grids with shared or independent scales, and persistent series color identity across `update()` calls.
- **Zoom, Pan & Navigator**: Enable `interactiveZoom`, `showNavigator`, `brushSelection`, and `pointSelection` (freehand scatter/bubble lasso, `Ctrl/Cmd+Click` multi-point toggle, and `Arrow` + `Space` keyboard selection) for exploration with built-in `Reset zoom` and `Clear selection` controls. Geographic maps (`type: 'geoMap'`) support `us-states` (50 states + DC), `world-countries` (ISO-2 / ISO-3), `world`, `us-regions`, and `custom` polygons (also importable directly via `@pallattu/charts/geo-presets`) alongside `interactiveZoom`, `zoomOnSelect`, `zoomToRegion`, wheel/drag/keyboard pan & zoom, and `getGeoZoomState()` / `zoomToGeoRegion()` / `resetGeoZoom()`.
- **Bounded Streaming & Incremental Updates**: Configure `streaming: { maxPoints, viewportPolicy: 'follow' | 'freeze', keyField }` and call `appendPoints()` or `patchLatestPoint()` to update line/area telemetry buffers in place without rebuilding the SVG tree when domains stay within current bounds (46.4 ms vs 100.7 ms full `update()`, 2.17x speedup across 240 ops on `bounded-telemetry-300x120`, automatically falling back to full render on Y-scale expansion).
- **Crosshairs, Tooltips, Annotations & Drill-Through**: Enable `crosshair`, `sharedTooltip`, `annotations` (`line`, `band`, `point`), `interactiveAnnotations` (click/Alt+click to place and click/keyboard to remove annotations, persisted via `onAnnotationsChange`), `onHover`, and `onDrillThrough` (double-click or `Shift+Enter`).
- **State & Adapters**: Use `getState()`, `setState()`, `subscribeHover()`, `subscribeViewport()`, `subscribeRange()`, `setExternalCrosshair()`, `initialState`, `state`, and `onStateChange` to save/restore state or link multiple charts with `createChartSync()`. Use `createChartTableSyncAdapter()` to coordinate standalone charts and tables without cross-package runtime imports.
- **High-Density `<canvas>` Plot Layer & Scale**: For 100K+ point `scatter`, `line`, `area`, and `heatmap` workloads, set `renderer: 'canvas'` or `renderer: 'auto'` (with `canvasThreshold`, default `5000`) to render marks onto a HiDPI `<canvas>` layer while keeping SVG/DOM axes, legends, tooltips, spatial hover hit-testing, wheel/keyboard (`+`/`-`/`0`) zoom, drag pan, `Shift+drag` brush-to-zoom, freehand lasso (`pointSelection`) with `selectCanvasPointsInLasso`, keyboard exploration, and composite SVG/PNG exports intact. When using SVG mode (`renderer: 'svg'`), dense line/area datasets (>2,000 points or via `downsample: { maxPoints, strategy: 'minmax' | 'lttb' }`) use extrema-preserving reduction with visible disclosure (`getRenderMeta()` + badge). SVG and PNG exports resolve theme tokens and embed the background, font family, annotations, and legend. Optional `animate: true` transitions automatically disable under `prefers-reduced-motion: reduce`.
- **Subpath Entry Points**: Import standalone polygon presets from `@pallattu/charts/geo-presets` (`BUILTIN_WORLD_COUNTRIES`, `BUILTIN_US_STATES`, `BUILTIN_US_REGIONS`, `BUILTIN_WORLD_REGIONS`) and headless `<canvas>` spatial math / interaction helpers from `@pallattu/charts/canvas` (`shouldUseCanvasRenderer`, `buildSpatialIndex`, `findNearestPoint`, `selectCanvasPointsInLasso`, `attachCanvasPlotInteractions`).

## Theming & Keyboard Support

Charts inherit `--pd-surface`, `--pd-border`, `--pd-text`, and `--pd-text-muted` CSS custom properties when defined on an ancestor, and fall back to light-theme defaults standalone. Enable `onSelect` or `onDrillThrough` to make supported marks focusable. Use Tab to reach a mark and Enter or Space to activate it. The mark's accessible name also appears in a tooltip on focus. Escape dismisses the tooltip and keeps focus on the mark. Navigator handles and interactive legend toggles also support keyboard focus.

## Standalone Web Component (`<pallattu-chart>`)

Register the zero-dependency Custom Element for declarative HTML, server-rendered pages, or framework interoperability:

```html
<pallattu-chart type="bar" x-field="quarter" y-field="revenue" value-format="currency" theme="light" style="height: 300px">
  <script type="application/json">
    {
      "data": [
        { "quarter": "Q1", "revenue": 120000 },
        { "quarter": "Q2", "revenue": 165000 }
      ]
    }
  </script>
</pallattu-chart>
<script type="module">
  import { registerPallattuChartElement } from '@pallattu/charts';
  registerPallattuChartElement();
</script>
```

- **Attributes:** `type`, `x-field`, `y-field`, `size-field`, `value-field`, `value-format`, `theme`, `dir`, `show-legend`, `show-grid`, `interactive-zoom`, `show-navigator`, `crosshair`, `shared-tooltip`, `caption`, `kpi-label`, `kpi-subtext`, `options`
- **Properties:** `chart` (live `PallattuChart` instance), `data`, `type` / `chartType`, `options`, `state`
- **Events:** `pc-select`, `pc-drill-through`, `pc-state-change`, `pc-range-select`, `pc-point-selection-change`
- **Reconnect state preservation:** Detaching and reattaching `<pallattu-chart>` snapshots `chart.getState()` and restores `hiddenSeries`, `viewport`, `selectedCategory`, `selectedRange`, and `selectedPointKeys` on reconnect.
