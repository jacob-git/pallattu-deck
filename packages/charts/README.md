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

Render `RevenueChart` in your app using the recommended per-family import (`@pallattu/react/charts/<family>`). Use `PallattuChartCoreView` from `@pallattu/react/charts/core` to compose custom renderers, or `PallattuChartView` from `@pallattu/react/charts` when rendering arbitrary chart families dynamically. The chart gets its data and options from props and exposes export methods through its ref.

```tsx
import { useRef, useState } from 'react';
import { BarChartView } from '@pallattu/react/charts/cartesian';
import type { PallattuChartCore } from '@pallattu/charts/core';

const data = [
  { quarter: 'Q1', revenue: 42000 },
  { quarter: 'Q2', revenue: 51000 },
];

export function RevenueChart() {
  const chartRef = useRef<PallattuChartCore | null>(null);
  const [selectedQuarter, setSelectedQuarter] = useState('');

  return (
    <section>
      <BarChartView
        ref={chartRef}
        style={{ height: 320 }}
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

`bar`, `stackedBar`, `normalizedStackedBar`, `horizontalBar`, `horizontalStackedBar`, `horizontalNormalizedStackedBar`, `divergingBar`, `line`, `area`, `stackedArea`, `normalizedStackedArea`, `combo`, `pie`, `donut`, `scatter`, `histogram`, `bubble`, `heatmap`, `waterfall`, `boxPlot`, `funnel`, `treemap`, `bullet`, `gantt`, `sankey`, `geoMap`, `gauge`, `radar`, `dumbbell`, `calendarHeatmap`, `candlestick`, `sunburst`, and `kpi`.

## Quick Start

Importing from the specific `@pallattu/charts/<family>` subpath is the recommended path for standalone charts so your app only bundles the chart family it uses. Use `PallattuChart` from `@pallattu/charts` only when an application renders arbitrary chart types dynamically.

Give the chart a container with a height.

```html
<div id="chart" style="height: 320px"></div>
```

```ts
import { createBarChart, type ChartOptions } from '@pallattu/charts/cartesian';
import { CHART_PALETTES } from '@pallattu/charts/core';

const baseOptions: Omit<ChartOptions, 'type'> = {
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

// Direct subpath import bundles only the cartesian chart family (use PallattuChart from '@pallattu/charts' for all 33 families).
const chart = createBarChart(document.querySelector('#chart')!, {
  ...baseOptions,
  type: 'stackedBar',
});
```

Call `update()` to replace the chart options. Export the current chart as SVG or PNG and call `destroy()` when the host removes it.

```ts
chart.update({ ...baseOptions, type: 'line' });
const svgMarkup = chart.exportSvg();
chart.downloadSvg('sales.svg');
await chart.downloadPng('sales.png');
chart.destroy();
```

## Modular Per-Chart Imports (Tree-Shaking)

Consumers who only need one chart family (such as a donut chart or KPI card) do not need to bundle all 33 renderers. Import from the chart family's subpath (`@pallattu/charts/pie`, `@pallattu/charts/gauge`, `@pallattu/charts/cartesian`, and so on) or compose selected families with `PallattuChartCore` from `@pallattu/charts/core`:

```ts
// 1. Single-chart subpath factory (~24.09 kB gzip vs ~140.44 kB gzip for the full 33-chart ESM bundle with shared chunks)
import { createDonutChart } from '@pallattu/charts/pie';

const donut = createDonutChart(document.querySelector('#donut')!, {
  xField: 'segment',
  yField: 'revenue',
  valueFormat: 'currency',
  data: [
    { segment: 'Enterprise', revenue: 420000 },
    { segment: 'Mid-Market', revenue: 260000 },
    { segment: 'Self-Serve', revenue: 145000 },
  ],
});
```

To share one `PallattuChartCore` runtime across multiple selected families (without duplicating shared chunks or pulling in unused renderers like geo presets or Sankey):

```ts
import { PallattuChartCore } from '@pallattu/charts/core';
import { pieChartRenderers } from '@pallattu/charts/pie';
import { gaugeChartRenderers } from '@pallattu/charts/gauge';

const chart = new PallattuChartCore(
  document.querySelector('#kpi-gauge')!,
  { type: 'gauge', gauge: { value: 84, max: 100, target: 80 }, data: [] },
  { renderers: [...pieChartRenderers, ...gaugeChartRenderers] }
);
```

If `PallattuChartCore` is asked to render an unregistered chart `type`, it displays an inline accessible status message pointing to the matching `@pallattu/charts/<family>` subpath rather than failing silently. Root `import { PallattuChart } from '@pallattu/charts'` continues to preload all 33 chart families, `<canvas>` mode, and facets for full compatibility.

| Subpath | Included `ChartType` values / capabilities | Main exports |
| --- | --- | --- |
| `@pallattu/charts` | All 33 chart families + facets + canvas + `<pallattu-chart>` | `PallattuChart`, `PallattuChartCore`, `createChart`, `PallattuChartElement`, `registerPallattuChartElement` |
| `@pallattu/charts/core` | Registry-based core controller, scales, sync, state, export | `PallattuChartCore`, `createChart`, `registerChartRenderers`, `registerChartInterceptor`, `isChartTypeRegistered`, `getRegisteredChartTypes`, `CHART_PALETTES` |
| `@pallattu/charts/pie` | `pie`, `donut` | `createPieChart`, `createDonutChart`, `pieChartRenderers` |
| `@pallattu/charts/kpi` | `kpi` | `createKpiCard`, `kpiChartRenderers` |
| `@pallattu/charts/cartesian` | `bar`, `stackedBar`, `normalizedStackedBar`, `line`, `area`, `stackedArea`, `normalizedStackedArea`, `combo` | `createBarChart`, `createLineChart`, `createAreaChart`, `createComboChart`, `cartesianChartRenderers`, curve & downsample helpers |
| `@pallattu/charts/horizontal-bar` | `horizontalBar`, `horizontalStackedBar`, `horizontalNormalizedStackedBar`, `divergingBar` | `createHorizontalBarChart`, `createDivergingBarChart`, `horizontalBarChartRenderers`, `computeHorizontalBarLayout` |
| `@pallattu/charts/scatter` | `scatter` | `createScatterChart`, `scatterChartRenderers`, `computeLinearRegression` |
| `@pallattu/charts/analytical` | `histogram`, `bubble`, `heatmap`, `waterfall`, `boxPlot` | `createHistogramChart`, `createBubbleChart`, `createHeatmapChart`, `createWaterfallChart`, `createBoxPlotChart`, `analyticalChartRenderers` |
| `@pallattu/charts/funnel` | `funnel` | `createFunnelChart`, `funnelChartRenderers`, `computeFunnelStages` |
| `@pallattu/charts/treemap` | `treemap` | `createTreemapChart`, `treemapChartRenderers`, `computeTreemapLayout` |
| `@pallattu/charts/bullet` | `bullet` | `createBulletChart`, `bulletChartRenderers`, `computeBulletLayout` |
| `@pallattu/charts/gantt` | `gantt` | `createGanttChart`, `ganttChartRenderers`, `computeGanttLayout` |
| `@pallattu/charts/sankey` | `sankey` | `createSankeyChart`, `sankeyChartRenderers`, `computeSankeyLayout` |
| `@pallattu/charts/geo` | `geoMap` (with zoom/pan) | `createGeoMapChart`, `geoChartRenderers`, `computeGeoMapLayout`, geo zoom helpers |
| `@pallattu/charts/gauge` | `gauge` | `createGaugeChart`, `gaugeChartRenderers`, `computeGaugeLayout` |
| `@pallattu/charts/radar` | `radar` | `createRadarChart`, `radarChartRenderers`, `computeRadarLayout` |
| `@pallattu/charts/dumbbell` | `dumbbell` | `createDumbbellChart`, `dumbbellChartRenderers`, `computeDumbbellLayout` |
| `@pallattu/charts/calendar` | `calendarHeatmap` | `createCalendarHeatmapChart`, `calendarChartRenderers`, `computeCalendarHeatmapLayout` |
| `@pallattu/charts/candlestick` | `candlestick` | `createCandlestickChart`, `candlestickChartRenderers`, `computeCandlestickLayout` |
| `@pallattu/charts/sunburst` | `sunburst` | `createSunburstChart`, `sunburstChartRenderers`, `computeSunburstLayout` |
| `@pallattu/charts/facets` | Small-multiples `facet` interceptor + grid math | `facetsChartInterceptor`, `computeFacetGridLayout`, `partitionFacetPanels` |
| `@pallattu/charts/canvas` | Opt-in `<canvas>` interceptor + spatial index | `canvasPlotInterceptor`, `shouldUseCanvasRenderer`, `buildSpatialIndex`, `selectCanvasPointsInLasso` |
| `@pallattu/charts/geo-presets` | Standalone US States & ISO-2/ISO-3 world polygons | `BUILTIN_US_STATES`, `BUILTIN_WORLD_COUNTRIES`, `BUILTIN_US_REGIONS`, `BUILTIN_WORLD_REGIONS` |

## Exploration, State & Coordination

- **Axes & Series**: `category`, `linear`, `time`, and `log` axes (`xAxis`, `yAxis`, `y2Axis`), dual-axis `combo` charts, null-gap segmentation (`connectNulls`), per-series `curve` interpolation (`linear`, `smooth`, `stepBefore`, `stepAfter`, `step`), per-series `lineStyle` (`solid`, `dashed`, `dotted`, or `strokeDasharray`), `marker` shapes (`circle`, `square`, `diamond`, `triangle`, `cross`, `none`, plus `hollow`), selective `dataLabels` (`last`, `first`, `firstAndLast`, `minMax`, `selected`, `all`, or explicit indices) with collision avoidance, per-series `interval` confidence bands and `errorBar` whiskers (`lowerField`, `upperField`), `divergingBar` left/right tornado layouts, small-multiples `facet` grids with shared or independent scales, and persistent series color identity across `update()` calls.
- **Zoom, Pan & Navigator**: Enable `interactiveZoom`, `showNavigator`, `brushSelection`, and `pointSelection` (freehand scatter/bubble lasso, `Ctrl/Cmd+Click` multi-point toggle, and `Arrow` + `Space` keyboard selection) for exploration with built-in `Reset zoom` and `Clear selection` controls. Geographic maps (`type: 'geoMap'`) support `us-states` (50 states + DC), `world-countries` (ISO-2 / ISO-3), `world`, `us-regions`, and `custom` polygons (also importable directly via `@pallattu/charts/geo-presets`) alongside `interactiveZoom`, `zoomOnSelect`, `zoomToRegion`, wheel/drag/keyboard pan & zoom, and `getGeoZoomState()` / `zoomToGeoRegion()` / `resetGeoZoom()`.
- **Bounded Streaming & Incremental Updates**: Configure `streaming: { maxPoints, viewportPolicy: 'follow' | 'freeze', keyField }` and call `appendPoints()` or `patchLatestPoint()` to update line/area telemetry buffers in place without rebuilding the SVG tree when domains stay within current bounds (46.4 ms vs 100.7 ms full `update()`, 2.17x speedup across 240 ops on `bounded-telemetry-300x120`, automatically falling back to full render on Y-scale expansion).
- **Crosshairs, Tooltips, Annotations & Drill-Through**: Enable `crosshair`, `sharedTooltip`, `annotations` (`line`, `band`, `point`), `interactiveAnnotations` (click/Alt+click to place and click/keyboard to remove annotations, persisted via `onAnnotationsChange`), `onHover`, and `onDrillThrough` (double-click or `Shift+Enter`).
- **State & Adapters**: Use `getState()`, `setState()`, `subscribeHover()`, `subscribeViewport()`, `subscribeRange()`, `setExternalCrosshair()`, `initialState`, `state`, and `onStateChange` to save/restore state or link multiple charts with `createChartSync()`. Use `createChartTableSyncAdapter()` to coordinate standalone charts and tables without cross-package runtime imports.
- **High-Density `<canvas>` Plot Layer & Scale**: For 100K+ point `scatter`, `line`, `area`, and `heatmap` workloads, set `renderer: 'canvas'` or `renderer: 'auto'` (with `canvasThreshold`, default `5000`) to render marks onto a HiDPI `<canvas>` layer while keeping SVG/DOM axes, legends, tooltips, spatial hover hit-testing, wheel/keyboard (`+`/`-`/`0`) zoom, drag pan, `Shift+drag` brush-to-zoom, freehand lasso (`pointSelection`) with `selectCanvasPointsInLasso`, keyboard exploration, and composite SVG/PNG exports intact. When using SVG mode (`renderer: 'svg'`), dense line/area datasets (>2,000 points or via `downsample: { maxPoints, strategy: 'minmax' | 'lttb' }`) use extrema-preserving reduction with visible disclosure (`getRenderMeta()` + badge). SVG and PNG exports resolve theme tokens and embed the background, font family, annotations, and legend. Optional `animate: true` transitions automatically disable under `prefers-reduced-motion: reduce`.
- **Subpath Entry Points**: Import only the chart families you need from the 22 modular subpaths above (plus the root `@pallattu/charts` entry point): `@pallattu/charts/core`, per-family subpaths such as `@pallattu/charts/pie`, `@pallattu/charts/facets`, `@pallattu/charts/canvas`, and `@pallattu/charts/geo-presets`.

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
