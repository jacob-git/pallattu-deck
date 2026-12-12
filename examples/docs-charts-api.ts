import type { DocPage } from './docs-types.js';

export const CHARTS_API_PAGES: DocPage[] = [
  {
    id: 'charts-api',
    title: 'Charts API (@pallattu/charts)',
    category: 'API Reference',
    summary:
      '33 native SVG chart families with interactive zoom/pan, range navigator, brush selection, downsampling, annotations, and self-contained SVG/PNG export.',
    keywords: [
      'charts',
      'svg',
      'PallattuChart',
      'PallattuChartCore',
      'createDonutChart',
      'registerChartRenderers',
      'subpath',
      'tree-shaking',
      'ChartOptions',
      'ChartType',
      'web component',
      'pallattu-chart',
      'bar',
      'stackedBar',
      'normalizedStackedBar',
      'horizontalBar',
      'horizontalStackedBar',
      'horizontalNormalizedStackedBar',
      'divergingBar',
      'line',
      'curve',
      'smooth',
      'step',
      'area',
      'stackedArea',
      'normalizedStackedArea',
      'combo',
      'pie',
      'donut',
      'scatter',
      'histogram',
      'bubble',
      'heatmap',
      'waterfall',
      'boxPlot',
      'funnel',
      'treemap',
      'bullet',
      'gantt',
      'gauge',
      'radar',
      'dumbbell',
      'calendarHeatmap',
      'candlestick',
      'sunburst',
      'kpi',
    ],
    sections: [
      {
        id: 'charts-quickstart',
        heading: 'Mounting a Chart (TypeScript & React)',
        paragraphs: [
          'Install @pallattu/charts standalone with zero runtime dependencies, or use @pallattu/react/charts to mount charts in React without installing Table or Studio. Importing the specific @pallattu/charts/<family> subpath (such as @pallattu/charts/cartesian or @pallattu/charts/pie) is the recommended default so apps only bundle the chart family they use. Reserve PallattuChart from @pallattu/charts for dynamic multi-chart builders that need all 33 chart families.',
        ],
        codeTabs: [
          {
            label: 'TypeScript (Recommended: Single Chart)',
            language: 'ts',
            content: `// Imports only the cartesian family instead of all 33 chart renderers.
import { createBarChart } from '@pallattu/charts/cartesian';

const chart = createBarChart(document.getElementById('chart')!, {
  xField: 'quarter',
  yField: 'revenue',
  valueFormat: 'currency',
  interactiveZoom: true,
  data: [
    { quarter: 'Q1', revenue: 310000 },
    { quarter: 'Q2', revenue: 407000 },
    { quarter: 'Q3', revenue: 474000 },
    { quarter: 'Q4', revenue: 571000 },
  ],
});`,
          },
          {
            label: 'TypeScript (All 33 Charts)',
            language: 'ts',
            content: `import { PallattuChart } from '@pallattu/charts';

const chart = new PallattuChart(document.getElementById('chart')!, {
  type: 'bar',
  xField: 'quarter',
  yField: 'revenue',
  valueFormat: 'currency',
  interactiveZoom: true,
  data: [
    { quarter: 'Q1', revenue: 310000 },
    { quarter: 'Q2', revenue: 407000 },
    { quarter: 'Q3', revenue: 474000 },
    { quarter: 'Q4', revenue: 571000 },
  ],
});`,
          },
          {
            label: 'React',
            language: 'tsx',
            content: `import { useRef } from 'react';
import { BarChartView } from '@pallattu/react/charts/cartesian';
import type { PallattuChartCore } from '@pallattu/charts/core';

export function RevenueChart({ data }: { data: Record<string, unknown>[] }) {
  const chartRef = useRef<PallattuChartCore | null>(null);

  return (
    <BarChartView
      ref={chartRef}
      xField="quarter"
      yField="revenue"
      valueFormat="currency"
      interactiveZoom
      data={data}
      style={{ height: 320 }}
    />
  );
}`,
          },
          {
            label: 'Web Component',
            language: 'html',
            content: `<pallattu-chart type="bar" x-field="quarter" y-field="revenue" value-format="currency" style="height: 320px">
  <script type="application/json">
    {
      "data": [
        { "quarter": "Q1", "revenue": 310000 },
        { "quarter": "Q2", "revenue": 407000 }
      ]
    }
  </script>
</pallattu-chart>
<script type="module">
  import { registerPallattuChartElement } from '@pallattu/charts';
  registerPallattuChartElement();
</script>`,
          },
        ],
      },
      {
        id: 'chart-types',
        heading: 'Supported Chart Types (33 Families)',
        table: {
          headers: ['ChartType', 'Direct Import', 'Required Fields', 'Where Demonstrated'],
          rows: [
            ['bar', 'createBarChart (@pallattu/charts/cartesian)', 'xField, yField', '[Bar Chart](#example/standalone-bar) & Studio'],
            ['stackedBar', "createBarChart (@pallattu/charts/cartesian, type: 'stackedBar')", 'xField, series[]', '[Stacked Bar](#example/standalone-stacked)'],
            ['normalizedStackedBar', "createBarChart (@pallattu/charts/cartesian, type: 'normalizedStackedBar')", 'xField, series[] (supports +/-)', '[Normalized Stack (+/-)](#example/standalone-normalized)'],
            ['horizontalBar', 'createHorizontalBarChart (@pallattu/charts/horizontal-bar)', 'xField, yField', '[Horizontal Bar](#example/standalone-horizontal)'],
            ['horizontalStackedBar', "createHorizontalBarChart (@pallattu/charts/horizontal-bar, type: 'horizontalStackedBar')", 'xField, series[]', '[Horizontal Stacked](#example/standalone-horizontal-stacked) & Studio'],
            ['horizontalNormalizedStackedBar', "createHorizontalBarChart (@pallattu/charts/horizontal-bar, type: 'horizontalNormalizedStackedBar')", 'xField, series[] (100% normalized)', '[Horizontal Stacked](#example/standalone-horizontal-stacked) & Studio'],
            ['divergingBar', 'createDivergingBarChart (@pallattu/charts/horizontal-bar)', 'xField, series[], optional divergingBar', '[Diverging Bar](#example/standalone-diverging-bar) & Studio'],
            ['line', 'createLineChart (@pallattu/charts/cartesian)', 'xField, yField or series[]', '[Line 10K Downsampling](#example/standalone-dense)'],
            ['area', 'createAreaChart (@pallattu/charts/cartesian)', 'xField, yField or series[]', '[Area Chart](#example/standalone-area)'],
            ['stackedArea', "createAreaChart (@pallattu/charts/cartesian, type: 'stackedArea')", 'xField, series[]', '[Stacked Area](#example/standalone-stacked-area) & Studio'],
            ['normalizedStackedArea', "createAreaChart (@pallattu/charts/cartesian, type: 'normalizedStackedArea')", 'xField, series[] (0% safe when month total is 0)', '[100% Stacked Area](#example/standalone-stacked-area) & Studio'],
            ['combo', 'createComboChart (@pallattu/charts/cartesian)', 'xField, series[] (bar/line/area + yAxis)', '[Combo & Linked Sync](#example/standalone-explorer)'],
            ['pie', 'createPieChart (@pallattu/charts/pie)', 'xField, yField', '[Pie Chart](#example/standalone-pie)'],
            ['donut', 'createDonutChart (@pallattu/charts/pie)', 'xField, yField', '[Donut Chart](#example/standalone-donut)'],
            ['scatter', 'createScatterChart (@pallattu/charts/scatter)', 'xField (numeric), yField', '[Scatter + Trendline](#example/standalone-scatter)'],
            ['histogram', 'createHistogramChart (@pallattu/charts/analytical)', 'yField (or xField), optional bins', '[Histogram](#example/standalone-histogram)'],
            ['bubble', 'createBubbleChart (@pallattu/charts/analytical)', 'xField, yField, sizeField', '[Bubble Chart](#example/standalone-bubble)'],
            ['heatmap', 'createHeatmapChart (@pallattu/charts/analytical)', 'xField, yField, valueField', '[Heatmap](#example/standalone-heatmap)'],
            ['waterfall', 'createWaterfallChart (@pallattu/charts/analytical)', 'xField, yField, optional totalField', '[Waterfall](#example/standalone-waterfall)'],
            ['boxPlot', 'createBoxPlotChart (@pallattu/charts/analytical)', 'xField (group), yField (numeric)', '[Box Plot](#example/standalone-boxplot)'],
            ['funnel', 'createFunnelChart (@pallattu/charts/funnel)', 'xField (stage), optional yField, funnel', '[Conversion Funnel](#example/standalone-funnel) & Studio'],
            ['treemap', 'createTreemapChart (@pallattu/charts/treemap)', 'treemap.hierarchyFields, sizeField, optional colorField', '[Product Treemap](#example/standalone-treemap) & Studio'],
            ['bullet', 'createBulletChart (@pallattu/charts/bullet)', 'xField, yField, bullet.targetField, bullet.bands', '[Regional Bullet](#example/standalone-bullet) & Studio'],
            ['gantt', 'createGanttChart (@pallattu/charts/gantt)', 'xField, gantt.startField, gantt.endField, optional progressField/groupField/milestoneField', '[Gantt Timeline](#example/standalone-gantt) & Studio'],
            ['sankey', 'createSankeyChart (@pallattu/charts/sankey)', 'sankey.sourceField, sankey.targetField, sankey.valueField', '[Sankey Flow](#example/standalone-sankey) & Studio'],
            ['geoMap', 'createGeoMapChart (@pallattu/charts/geo)', 'geoMap (choropleth regionField/valueField or points latField/lonField)', '[Geographic Map](#example/standalone-geo-map) & Studio'],
            ['gauge', 'createGaugeChart (@pallattu/charts/gauge)', 'yField or gauge.value, optional target, min/max, startAngle/endAngle, bands', '[Gauge Chart](#example/standalone-gauge) & Studio'],
            ['radar', 'createRadarChart (@pallattu/charts/radar)', 'xField (spoke axis), series[]', '[Radar Chart](#example/standalone-radar) & Studio'],
            ['dumbbell', 'createDumbbellChart (@pallattu/charts/dumbbell)', 'xField, dumbbell.startField/endField (or 2 series)', '[Dumbbell & Range Bar](#example/standalone-dumbbell) & Studio'],
            ['calendarHeatmap', 'createCalendarHeatmapChart (@pallattu/charts/calendar)', 'calendarHeatmap.dateField/valueField (or xField, yField)', '[Calendar Heatmap](#example/standalone-calendar-heatmap) & Studio'],
            ['candlestick', 'createCandlestickChart (@pallattu/charts/candlestick)', 'xField, candlestick (openField, highField, lowField, closeField)', '[Candlestick & OHLC](#example/standalone-candlestick) & Studio'],
            ['sunburst', 'createSunburstChart (@pallattu/charts/sunburst)', 'sunburst.hierarchyFields, sizeField', '[Sunburst Hierarchy](#example/standalone-sunburst) & Studio'],
            ['kpi', 'createKpiCard (@pallattu/charts/kpi)', 'yField, kpiLabel, kpiSubtext', '[KPI Card](#example/standalone-kpi) & Studio'],
          ],
        },
      },
      {
        id: 'chart-core-options',
        heading: 'Core ChartOptions & Lifecycle Methods',
        apiRows: [
          { name: 'type', type: 'ChartType', description: 'One of the 33 built-in native SVG chart families.' },
          { name: 'data', type: 'ChartDatum[]', description: 'Array of record objects to plot.' },
          { name: 'caption', type: 'string', description: 'Accessible SVG title/description text alternative for screen readers.' },
          { name: 'showLegend / showGrid / showTrendline', type: 'boolean', description: 'Toggles interactive series legend, background gridlines, and linear regression trendline.' },
          { name: 'animate', type: 'boolean', description: 'Enables subtle transitions (automatically disabled when prefers-reduced-motion is active).' },
          { name: 'kpiLabel / kpiSubtext', type: 'string', description: 'Headline label and supporting delta/subtext when type is kpi.' },
          { name: 'update(nextOptions)', type: 'void', description: 'Re-renders the chart in place with new data, chart type, axes, or theme.' },
          { name: 'resize() / destroy()', type: 'void', description: 'Forces layout reflow or disconnects ResizeObserver and removes SVG listeners.' },
        ],
      },
      {
        id: 'charts-modular-subpaths',
        heading: 'Modular Per-Chart Imports (Tree-Shaking)',
        paragraphs: [
          'Import only the chart family you need from @pallattu/charts/<family> instead of bundling all 33 renderers. Importing @pallattu/charts/pie bundles 84.12 kB raw / 24.09 kB gzip ESM across shared core chunks vs 442.56 kB raw / 140.44 kB gzip for the full @pallattu/charts bundle (~83% smaller), with zero bytes from unrelated renderers or geographic presets.',
          'See [Modular Imports & Subpaths](#docs/charts-modular-api) for the complete 23-entry-point reference table (root plus 22 subpaths) and PallattuChartCore registry API.',
        ],
        code: {
          label: 'Single Chart (@pallattu/charts/pie)',
          language: 'ts',
          content: `import { createDonutChart } from '@pallattu/charts/pie';

const donut = createDonutChart(document.getElementById('donut')!, {
  xField: 'segment',
  yField: 'revenue',
  valueFormat: 'currency',
  data: [
    { segment: 'Enterprise', revenue: 420000 },
    { segment: 'Mid-Market', revenue: 260000 },
  ],
});`,
        },
      },
    ],
  },
  {
    id: 'charts-modular-api',
    title: 'Modular Imports & Subpaths',
    parentTitle: 'Charts API',
    category: 'API Reference',
    summary:
      'Import individual chart families from @pallattu/charts/<family> (~24.1 kB gzip for donut/pie) or compose selected families with PallattuChartCore and registerChartRenderers without bundling unused renderers.',
    keywords: [
      'modular',
      'subpath',
      'tree-shaking',
      'bundle size',
      'PallattuChartCore',
      'createChart',
      'createDonutChart',
      'createPieChart',
      'createGaugeChart',
      'registerChartRenderers',
      'registerChartInterceptor',
      'isChartTypeRegistered',
      'getRegisteredChartTypes',
      '@pallattu/charts/core',
      '@pallattu/charts/pie',
      '@pallattu/charts/cartesian',
      '@pallattu/charts/gauge',
    ],
    sections: [
      {
        id: 'modular-subpath-quickstart',
        heading: 'Single-Family Factories & Core Composition',
        paragraphs: [
          'Every chart family exposes a tree-shakeable subpath entry point containing its typed helper (such as createDonutChart or createGaugeChart) and its ChartRendererEntry array. Rollup extracts shared core modules automatically so importing two subpaths does not duplicate core code.',
          'Root @pallattu/charts (PallattuChart) continues to preload all 33 families, <canvas> mode, and facets with full backwards compatibility.',
        ],
        codeTabs: [
          {
            label: 'Single Chart (@pallattu/charts/pie)',
            language: 'ts',
            content: `// 84.12 kB raw / 24.09 kB gzip ESM closure (vs 140.44 kB gzip full bundle)
import { createDonutChart } from '@pallattu/charts/pie';

const donut = createDonutChart(document.getElementById('donut')!, {
  xField: 'segment',
  yField: 'revenue',
  valueFormat: 'currency',
  showLegend: true,
  data: [
    { segment: 'Enterprise', revenue: 420000 },
    { segment: 'Mid-Market', revenue: 260000 },
    { segment: 'Self-Serve', revenue: 145000 },
  ],
});`,
          },
          {
            label: 'React (Single Chart)',
            language: 'tsx',
            content: `import { DonutChartView } from '@pallattu/react/charts/pie';

export function SegmentShare({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <DonutChartView
        xField="segment"
        yField="revenue"
        valueFormat="currency"
        showLegend
        data={data}
      />
    </div>
  );
}`,
          },
          {
            label: 'React (Core + Renderers)',
            language: 'tsx',
            content: `import { PallattuChartCoreView } from '@pallattu/react/charts/core';
import { pieChartRenderers } from '@pallattu/charts/pie';
import { gaugeChartRenderers } from '@pallattu/charts/gauge';

const sharedRenderers = [...pieChartRenderers, ...gaugeChartRenderers];

export function MetricGauge({ value }: { value: number }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartCoreView
        type="gauge"
        renderers={sharedRenderers}
        gauge={{ value, max: 100, target: 80 }}
        data={[]}
      />
    </div>
  );
}`,
          },
          {
            label: 'Core + Selected Renderers',
            language: 'ts',
            content: `import { PallattuChartCore } from '@pallattu/charts/core';
import { pieChartRenderers } from '@pallattu/charts/pie';
import { gaugeChartRenderers } from '@pallattu/charts/gauge';

// Pass only the renderers needed by this chart instance
const chart = new PallattuChartCore(
  document.getElementById('gauge')!,
  { type: 'gauge', gauge: { value: 84, max: 100, target: 80 }, data: [] },
  { renderers: [...pieChartRenderers, ...gaugeChartRenderers] }
);`,
          },
          {
            label: 'Global Registry',
            language: 'ts',
            content: `import { PallattuChartCore, registerChartRenderers, registerChartInterceptor } from '@pallattu/charts/core';
import { cartesianChartRenderers } from '@pallattu/charts/cartesian';
import { facetsChartInterceptor } from '@pallattu/charts/facets';

// Register shared families and interceptors once at app startup
registerChartRenderers(cartesianChartRenderers);
registerChartInterceptor(facetsChartInterceptor);

const chart = new PallattuChartCore(document.getElementById('bar')!, {
  type: 'bar',
  xField: 'quarter',
  yField: 'revenue',
  data: [{ quarter: 'Q1', revenue: 310000 }, { quarter: 'Q2', revenue: 407000 }],
});`,
          },
        ],
      },
      {
        id: 'modular-subpath-catalog',
        heading: 'Subpath Entry Points (23 Exports)',
        table: {
          headers: ['Subpath', 'Chart Types / Capabilities', 'Main Exports'],
          rows: [
            ['@pallattu/charts', 'All 33 chart families + facets + canvas + <pallattu-chart>', 'PallattuChart, PallattuChartCore, createChart, PallattuChartElement, registerPallattuChartElement'],
            ['@pallattu/charts/core', 'Registry-based core controller, scales, sync, state, export', 'PallattuChartCore, createChart, registerChartRenderers, registerChartInterceptor, isChartTypeRegistered, getRegisteredChartTypes, CHART_PALETTES'],
            ['@pallattu/charts/pie', 'pie, donut', 'createPieChart, createDonutChart, pieChartRenderers'],
            ['@pallattu/charts/kpi', 'kpi', 'createKpiCard, kpiChartRenderers'],
            ['@pallattu/charts/cartesian', 'bar, stackedBar, normalizedStackedBar, line, area, stackedArea, normalizedStackedArea, combo', 'createBarChart, createLineChart, createAreaChart, createComboChart, cartesianChartRenderers, curve & downsample helpers'],
            ['@pallattu/charts/horizontal-bar', 'horizontalBar, horizontalStackedBar, horizontalNormalizedStackedBar, divergingBar', 'createHorizontalBarChart, createDivergingBarChart, horizontalBarChartRenderers, computeHorizontalBarLayout'],
            ['@pallattu/charts/scatter', 'scatter', 'createScatterChart, scatterChartRenderers, computeLinearRegression'],
            ['@pallattu/charts/analytical', 'histogram, bubble, heatmap, waterfall, boxPlot', 'createHistogramChart, createBubbleChart, createHeatmapChart, createWaterfallChart, createBoxPlotChart, analyticalChartRenderers'],
            ['@pallattu/charts/funnel', 'funnel', 'createFunnelChart, funnelChartRenderers, computeFunnelStages'],
            ['@pallattu/charts/treemap', 'treemap', 'createTreemapChart, treemapChartRenderers, computeTreemapLayout'],
            ['@pallattu/charts/bullet', 'bullet', 'createBulletChart, bulletChartRenderers, computeBulletLayout'],
            ['@pallattu/charts/gantt', 'gantt', 'createGanttChart, ganttChartRenderers, computeGanttLayout'],
            ['@pallattu/charts/sankey', 'sankey', 'createSankeyChart, sankeyChartRenderers, computeSankeyLayout'],
            ['@pallattu/charts/geo', 'geoMap (with zoom/pan)', 'createGeoMapChart, geoChartRenderers, computeGeoMapLayout, geo zoom helpers'],
            ['@pallattu/charts/gauge', 'gauge', 'createGaugeChart, gaugeChartRenderers, computeGaugeLayout'],
            ['@pallattu/charts/radar', 'radar', 'createRadarChart, radarChartRenderers, computeRadarLayout'],
            ['@pallattu/charts/dumbbell', 'dumbbell', 'createDumbbellChart, dumbbellChartRenderers, computeDumbbellLayout'],
            ['@pallattu/charts/calendar', 'calendarHeatmap', 'createCalendarHeatmapChart, calendarChartRenderers, computeCalendarHeatmapLayout'],
            ['@pallattu/charts/candlestick', 'candlestick', 'createCandlestickChart, candlestickChartRenderers, computeCandlestickLayout'],
            ['@pallattu/charts/sunburst', 'sunburst', 'createSunburstChart, sunburstChartRenderers, computeSunburstLayout'],
            ['@pallattu/charts/facets', 'Small-multiples facet interceptor + grid math', 'facetsChartInterceptor, computeFacetGridLayout, partitionFacetPanels'],
            ['@pallattu/charts/canvas', 'Opt-in <canvas> interceptor + spatial index', 'canvasPlotInterceptor, shouldUseCanvasRenderer, buildSpatialIndex, selectCanvasPointsInLasso'],
            ['@pallattu/charts/geo-presets', 'Standalone US States & ISO-2/ISO-3 world polygons', 'BUILTIN_US_STATES, BUILTIN_WORLD_COUNTRIES, BUILTIN_US_REGIONS, BUILTIN_WORLD_REGIONS'],
          ],
        },
      },
      {
        id: 'modular-registry-api',
        heading: 'Core Registry & Interceptor API',
        apiRows: [
          { name: 'PallattuChartCore / createChart', type: '@pallattu/charts/core', description: 'Modular chart controller accepting config?: { renderers, interceptors }. Renders an accessible status fallback (data-pc-unregistered-type) when an unregistered ChartType is requested.' },
          { name: 'registerChartRenderers(entries)', type: '@pallattu/charts/core', description: 'Registers ChartRendererEntry objects globally for shared PallattuChartCore instances.' },
          { name: 'registerChartInterceptor(interceptor)', type: '@pallattu/charts/core', description: 'Registers priority-ordered render interceptors such as facetsChartInterceptor or canvasPlotInterceptor.' },
          { name: 'isChartTypeRegistered / getRegisteredChartTypes', type: '@pallattu/charts/core', description: 'Inspects which ChartType renderers are currently registered in the global registry.' },
        ],
      },
      {
        id: 'modular-react-subpaths',
        heading: 'Modular React Chart Subpaths (@pallattu/react/charts/*)',
        paragraphs: [
          'In React, import per-family components from @pallattu/react/charts/<family> (such as BarChartView from @pallattu/react/charts/cartesian or DonutChartView from @pallattu/react/charts/pie), or use PallattuChartCoreView from @pallattu/react/charts/core to compose selected renderer arrays without bundling all 33 chart families.',
        ],
      },
    ],
  },
  {
    id: 'charts-series-api',
    title: 'Data & Series API',
    parentTitle: 'Charts API',
    category: 'API Reference',
    summary:
      'Map fields for single-series, multi-series, dual-axis combo, bubble, heatmap, waterfall, histogram, and box-plot charts.',
    keywords: [
      'ChartSeries',
      'xField',
      'yField',
      'series',
      'lineStyle',
      'strokeDasharray',
      'marker',
      'dataLabels',
      'facet',
      'small multiples',
      'interval',
      'errorBar',
      'confidence band',
      'sizeField',
      'valueField',
      'totalField',
      'bins',
      'yAxis',
      'connectNulls',
      'stats',
    ],
    sections: [
      {
        id: 'combo-series-example',
        heading: 'Multi-Series & Dual-Axis Combo Example',
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { createComboChart } from '@pallattu/charts/cartesian';

const chart = createComboChart(container, {
  xField: 'month',
  data: monthlyMetrics,
  series: [
    { key: 'revenue', label: 'Revenue', type: 'bar', yAxis: 'left', color: '#2563eb' },
    { key: 'marginPct', label: 'Gross Margin', type: 'line', yAxis: 'right', color: '#0ea5e9', connectNulls: true },
  ],
  yAxis: { title: 'Revenue', valueFormat: 'currency' },
  y2Axis: { title: 'Margin %', valueFormat: 'percent', min: 0, max: 1 },
});`,
        },
      },
      {
        id: 'per-series-styling-labels',
        heading: 'Per-Series Styling & Selective Data Labels',
        paragraphs: [
          'Style individual series with solid, dashed, or dotted strokes, distinct marker shapes (including hollow markers or none), and selective data labels that highlight endpoints, min/max, or selected points while avoiding label collisions. Live demo: [Series Styling & Labels](#example/standalone-series-styling).',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { createLineChart } from '@pallattu/charts/cartesian';

const chart = createLineChart(container, {
  xField: 'month',
  valueFormat: 'currency',
  data: actualsVsForecast,
  dataLabels: { show: 'last', position: 'right', showSeriesName: true },
  series: [
    { key: 'actual', label: 'Actuals', lineStyle: 'solid', marker: { shape: 'circle', size: 4 } },
    { key: 'forecast', label: 'Forecast', lineStyle: 'dashed', marker: { shape: 'diamond', hollow: true } },
    { key: 'target', label: 'Target Plan', lineStyle: 'dotted', marker: { shape: 'triangle' } },
  ],
});`,
        },
      },
      {
        id: 'small-multiples-facets',
        heading: 'Small Multiples (Faceted Layout)',
        paragraphs: [
          'Split line, area, bar, stackedBar, normalizedStackedBar, combo, or scatter charts into a grid of comparable panels using facet. By default, yScale and xScale are shared so every panel uses the same magnitude and aligned X domain, with one shared legend, synchronized hover crosshairs, zoom, selection highlighting, and a single unified SVG/PNG export.',
          'Switch yScale or xScale to independent when panels span very different magnitudes or distinct categories. Provide facet.values to lock panel order and preserve empty panels with a custom emptyMessage when a facet bucket has no matching rows yet. Live demo: [Small Multiples](#example/standalone-small-multiples).',
        ],
        code: {
            label: 'TypeScript',
            language: 'ts',
            content: `import { createChart, cartesianChartRenderers } from '@pallattu/charts/cartesian';
import { facetsChartInterceptor } from '@pallattu/charts/facets';

const chart = createChart(
  container,
  {
    type: 'line',
    xField: 'month',
    valueFormat: 'currency',
    showLegend: true,
    crosshair: true,
    sharedTooltip: true,
    interactiveZoom: true,
    facet: {
      field: 'region',
      values: ['North America', 'EMEA', 'APAC', 'LATAM'],
      columns: 2,
      yScale: 'shared',
      xScale: 'shared',
      emptyMessage: 'No regional bookings yet',
    },
    series: [
      { key: 'revenue', label: 'Actual Revenue', lineStyle: 'solid', marker: 'circle' },
      { key: 'target', label: 'Target Plan', lineStyle: 'dashed', marker: { shape: 'diamond', hollow: true } },
    ],
    data: regionalMonthlyRows,
  },
  { renderers: cartesianChartRenderers, interceptors: [facetsChartInterceptor] }
);`,
          },
        },
        {
          id: 'interval-series-error-bars',
          heading: 'Interval Series & Error Bars',
          paragraphs: [
            'Attach series.interval with lowerField and upperField to plot time-varying confidence bands (style: "band"), uncertainty whiskers (style: "errorBar"), or "both". Line and area series default to "band", while bar and scatter series default to "errorBar". All valid bounds expand the Y/Y2 domain automatically so shaded intervals and whisker caps are never clipped.',
            'Missing bounds are treated honestly: if either lowerField or upperField is null/missing on a row, that row renders no error bar and breaks shaded bands unless connectNulls: true is set, without fabricating zeros. If a row provides lower > upper, the values normalize automatically. Unlike fixed annotations ({ type: "band", from, to }) that draw a static plot-wide reference zone, interval series vary per row, toggle with their series in the legend, and appear in tooltips and ARIA mark labels. Live demo: [Intervals & Error Bars](#example/standalone-intervals).',
          ],
          code: {
            label: 'TypeScript',
            language: 'ts',
            content: `import { createComboChart } from '@pallattu/charts/cartesian';

const chart = createComboChart(container, {
  xField: 'month',
  valueFormat: 'currency',
  series: [
    {
      key: 'measured',
      label: 'Measured (+/- 1 SD)',
      type: 'bar',
      interval: { lowerField: 'measuredLow', upperField: 'measuredHigh', style: 'errorBar', label: '+/- 1 SD' },
    },
    {
      key: 'forecast',
      label: 'Forecast (90% CI)',
      type: 'line',
      lineStyle: 'dashed',
      interval: { lowerField: 'forecastLow', upperField: 'forecastHigh', style: 'band', opacity: 0.2, label: '90% CI' },
    },
  ],
  data: monthlyUncertaintyRows,
});`,
          },
        },
      {
        id: 'series-mapping-options',
        heading: 'Field Mapping & ChartSeries Properties',
        apiRows: [
          { name: 'xField / yField', type: 'string', description: 'Primary category/X-axis field and numeric Y-axis field.' },
          { name: 'series', type: 'ChartSeries[]', description: 'Explicit multi-series definitions ({ key, label?, color?, type?, yAxis?, connectNulls?, lineStyle?, marker?, dataLabels? }).' },
          { name: 'series[].type', type: "'bar' | 'line' | 'area'", description: 'Per-series geometry override for combo charts.' },
          { name: 'series[].yAxis', type: "'left' | 'right'", description: 'Binds a series to the primary yAxis or secondary y2Axis.' },
          { name: 'series[].connectNulls', type: 'boolean', description: 'Connects line/area segments across null or missing points instead of breaking the path.' },
          { name: 'series[].lineStyle / strokeDasharray', type: "'solid' | 'dashed' | 'dotted' / string", description: 'Preset stroke style or custom SVG stroke-dasharray reflected in both plot lines and legends.' },
          { name: 'curve / series[].curve', type: "'linear' | 'smooth' | 'stepBefore' | 'stepAfter' | 'step'", description: 'Line and area interpolation mode (monotone cubic smooth or step variants across SVG, stacked area, facets, incremental, and canvas renderers).' },
          { name: 'divergingBar', type: 'ChartDivergingBarOptions', description: 'Left/right series splits (leftSeries, rightSeries), symmetricAxis, showCenterAxis, showValueLabels, and formatLeftAbsolute for diverging/tornado bars.' },
          { name: 'series[].strokeWidth / opacity / areaOpacity', type: 'number', description: 'Per-series line stroke width, mark opacity, and area fill opacity (0 to 1).' },
          { name: 'series[].marker', type: "SeriesMarkerShape | SeriesMarkerConfig", description: 'Marker shape (circle, square, diamond, triangle, cross, none), size, visibility, and hollow fill.' },
          { name: 'series[].interval', type: 'SeriesIntervalConfig', description: 'Per-row uncertainty bounds ({ lowerField, upperField, style?: "band" | "errorBar" | "both", color?, opacity?, strokeWidth?, capWidth?, connectNulls?, label? }).' },
          { name: 'dataLabels / series[].dataLabels', type: 'DataLabelMode | DataLabelConfig', description: 'Selective data labels (none, all, last, first, firstAndLast, minMax, selected, or index/category array) with placement and collision avoidance.' },
          { name: 'facet', type: 'ChartFacetConfig', description: 'Splits cartesian/scatter charts into small multiples ({ field, values?, columns?, yScale?, xScale?, gap?, formatTitle?, emptyMessage? }) with shared legend, synchronized exploration, and one export.' },
          { name: 'sizeField', type: 'string', description: 'Numeric field mapped to bubble radius when type is bubble.' },
          { name: 'valueField', type: 'string', description: 'Numeric intensity field mapped to cell color when type is heatmap.' },
          { name: 'totalField', type: 'string', description: 'Optional boolean field marking subtotal/total bars in waterfall charts.' },
          { name: 'bins', type: 'number', description: 'Optional bin count override for histogram charts.' },
          { name: 'funnel', type: 'ChartFunnelOptions', description: 'Ordered stageOrder, recordsField, showConnectors, showConversion, and showOverallConversion for funnel charts.' },
          { name: 'treemap', type: 'ChartTreemapOptions', description: 'Hierarchy levels (hierarchyFields), tile sizeField, optional colorField + colorFormat + colorScale, group headers, and gradient legend.' },
          { name: 'bullet', type: 'ChartBulletOptions', description: 'Target field (targetField), subtitleField, shared or per-row labeled performance bands, shared scale bounds, and variance labels for bullet charts.' },
          { name: 'gantt', type: 'ChartGanttOptions', description: 'Read-only Gantt timeline options (startField, endField, progressField, groupField, milestoneField, todayLine, showProgress, showDurationLabels). For interactive drag/resize scheduling, use @pallattu/schedule.' },
          { name: 'sankey', type: 'ChartSankeyOptions', description: 'Source, target, and flow weight fields (sourceField, targetField, valueField), nodeWidth, nodePadding, linkOpacity, showValues, and cycle-breaking Sankey layout.' },
          { name: 'geoMap', type: 'ChartGeoMapOptions', description: 'Choropleth region polygons (world, world-countries, us-regions, us-states, custom) or coordinate point markers (latField, lonField, projection, colorScale, interactiveZoom, zoomOnSelect, zoomToRegion, showDiagnostics).' },
          { name: 'gauge', type: 'ChartGaugeOptions', description: 'Radial arc/semi-circle gauge value, target marker, min/max bounds, startAngle/endAngle sweep, threshold bands, needle toggle, and band legend.' },
          { name: 'radar', type: 'ChartRadarOptions', description: 'Multi-axis radar/spider gridShape (polygon or circle), concentric levels, min/max bounds, fillOpacity, showMarkers, and showLevelLabels.' },
          { name: 'dumbbell', type: 'ChartDumbbellOptions', description: 'Paired dumbbell or rangeBar comparison (startField, endField, startLabel, endLabel, colorByDirection, showDeltaLabels, sortBy).' },
          { name: 'calendarHeatmap', type: 'ChartCalendarHeatmapOptions', description: 'UTC calendar grid heatmap (dateField, valueField, weekStart 0|1, colorScale, colorDomain, weekday/month labels, and legend).' },
          { name: 'candlestick', type: 'ChartCandlestickOptions', description: 'Financial/range OHLC candlestick or bar chart (openField, highField, lowField, closeField, variant, upColor, downColor, hollowUp).' },
          { name: 'sunburst', type: 'ChartSunburstOptions', description: 'Radial hierarchy partition rings (hierarchyFields, sizeField, innerRadiusRatio, padAngle, ringPadding, showLabels, showCenterTotal).' },
        ],
      },
      {
        id: 'analytical-helpers',
        heading: 'Exported Statistical Helpers',
        apiRows: [
          { name: 'computeHistogramBins(values, bins?)', type: 'HistogramBin[]', description: 'Bins numeric values into frequency buckets.' },
          { name: 'computeBoxPlotStats(data, xField, yField)', type: 'BoxPlotGroupStats[]', description: 'Computes min, Q1, median, Q3, max, and outliers per category.' },
          { name: 'computeWaterfallSteps(data, xField, yField, totalField?)', type: 'WaterfallStep[]', description: 'Computes cumulative running totals and start/end offsets for bridge charts.' },
          { name: 'computeFunnelStages(data, xField, yField?, options?)', type: 'FunnelStage[]', description: 'Computes ordered funnel stage counts, conversion rates, drop-off, zero-stage N/A safety, and contributing records.' },
          { name: 'buildTreemapHierarchy / computeTreemapLayout', type: 'TreemapHierarchySummary / TreemapLayoutResult', description: 'Reconciles hierarchical parent totals against inputs and computes proportional squarified tile rectangles and colors.' },
          { name: 'computeStackedAreaSeries(data, series, normalized)', type: 'StackedAreaResult', description: 'Stacks series bands against monthly totals or normalizes nonzero months to 100% while keeping zero-total months at baseline 0% without division by zero.' },
          { name: 'computeBulletLayout(data, xField, yField, options?, xAxis?)', type: 'BulletScaleSummary', description: 'Computes a comparable shared linear scale, contiguous labeled performance bands, above/below target status, and variance metrics across bullet chart rows.' },
          { name: 'computeGanttLayout(data, xField, options, palette)', type: 'GanttLayoutSummary', description: 'Computes normalized Gantt bar timestamps, durations, clamped progress values, milestone counts, group legend items, UTC ticks, and optional todayLine coordinates.' },
          { name: 'computeSankeyLayout(data, options, width, height)', type: 'SankeyLayoutResult', description: 'Aggregates weighted flows, breaks cycles safely, assigns topological stages, minimizes crossings, and computes proportional Bezier ribbon paths.' },
          { name: 'computeGeoMapLayout(data, options, width, height) / projectGeoCoord / BUILTIN_US_STATES / BUILTIN_WORLD_COUNTRIES', type: 'GeoMapLayoutResult / [number, number] / GeoMapRegionFeature[]', description: 'Projects world/world-countries/us-regions/us-states/custom polygons and lat/lon points with equirectangular or mercator projection, pan/zoom helpers (computeGeoZoomForRegion, zoomGeoAroundPoint, panGeoZoomState), and unmatched-key / missing-coordinate counts. Presets are also available independently via @pallattu/charts/geo-presets.' },
          { name: 'computeHorizontalBarLayout(data, series, xField, mode, divergingOpts?)', type: 'HorizontalBarLayoutResult', description: 'Computes grouped, stacked, 100% normalized, and diverging horizontal bar segments and axis bounds.' },
          { name: 'buildCurveLinePath / buildCurveAreaPath / buildCurveBandPath', type: 'string', description: 'Generates linear, Fritsch-Carlson monotone cubic smooth, and step SVG path strings for line, area, and stacked area charts.' },
          { name: 'computeGaugeLayout(data, options, palette)', type: 'GaugeLayoutSummary', description: 'Resolves gauge value, target, normalized percentage, arc angles, threshold bands, and active band color.' },
          { name: 'computeRadarLayout(data, series, xField, width, height, options, colorMap, palette)', type: 'RadarLayoutResult', description: 'Computes radial spoke geometry, concentric grid rings, and series polygon vertices for radar charts.' },
          { name: 'computeDumbbellLayout(data, options, series, palette)', type: 'DumbbellLayoutResult', description: 'Computes paired start/end comparison rows, deltas, direction tags, sorting, and shared axis bounds.' },
          { name: 'computeCalendarHeatmapLayout(data, options) / parseCalendarDateKey', type: 'CalendarHeatmapLayoutResult', description: 'Buckets UTC dates, aligns Sunday/Monday week columns, generates month headers, and interpolates cell colors.' },
          { name: 'computeCandlestickLayout(data, options)', type: 'CandlestickLayoutResult', description: 'Normalizes OHLC ranges, computes body/wick bounds, signed changes, and rising/falling counts.' },
          { name: 'computeSunburstLayout(data, options, width, height, palette)', type: 'SunburstLayoutResult', description: 'Reconciles multi-level hierarchy totals and computes concentric annular arc paths, shares, and label positions.' },
        ],
      },
    ],
  },
  {
    id: 'charts-axes-api',
    title: 'Axes, Scales & Formatting API',
    parentTitle: 'Charts API',
    category: 'API Reference',
    summary:
      'Configure category, linear, log, and time axes, dynamic margin sizing, locale-aware value formatting, and exported scale math utilities.',
    keywords: [
      'AxisConfig',
      'AxisScaleType',
      'xAxis',
      'yAxis',
      'y2Axis',
      'ValueFormatSpec',
      'formatValue',
      'formatChartValue',
      'computeLinearScale',
      'computeLogScale',
      'computeTimeScale',
    ],
    sections: [
      {
        id: 'axes-formatting-example',
        heading: 'Time Axis, Dual Y-Axis & Custom Formatting',
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { createLineChart } from '@pallattu/charts/cartesian';

const chart = createLineChart(container, {
  xField: 'timestamp',
  yField: 'latencyMs',
  data: telemetryPoints,
  xAxis: { type: 'time', title: 'Time (UTC)', timeZone: 'UTC', ticks: 6 },
  yAxis: {
    type: 'log',
    title: 'p99 Latency (ms)',
    min: 1,
    valueFormat: { type: 'number', decimals: 0 },
  },
  locale: 'en-US',
});`,
        },
      },
      {
        id: 'axis-config-properties',
        heading: 'AxisConfig & Value Formatting Options',
        apiRows: [
          { name: 'xAxis / yAxis / y2Axis', type: 'AxisConfig', description: 'Per-axis scale, title, domain bounds, tick count, and formatter configuration.' },
          { name: 'axis.type', type: "'category' | 'linear' | 'time' | 'log'", description: 'Selects scale type for cartesian axes.' },
          { name: 'axis.title / axis.ticks', type: 'string / number', description: 'Axis label title and target tick count. Cartesian charts auto-size margin.left from formatted ticks.' },
          { name: 'axis.min / axis.max', type: 'number', description: 'Explicit numeric domain bounds overriding auto-computed nice bounds.' },
          { name: 'axis.timeZone', type: 'string', description: 'IANA time zone (for example UTC or America/New_York) when axis.type is time.' },
          { name: 'valueFormat / axis.valueFormat', type: "'compact' | 'number' | 'currency' | 'percent' | ValueFormatObject", description: 'Built-in locale-aware formatting with optional currency, decimals, and locale.' },
          { name: 'formatValue / axis.format', type: 'functions', description: 'Custom value or tick label formatting callbacks.' },
        ],
      },
      {
        id: 'scale-utilities',
        heading: 'Exported Scale & Formatting Utilities',
        apiRows: [
          { name: 'formatChartValue(value, spec?, locale?)', type: 'string', description: 'Formats numbers using Pallattu ValueFormatSpec rules.' },
          { name: 'computeLinearScale / computeLogScale / computeTimeScale', type: 'scale helpers', description: 'Pure math helpers for computing nice ticks and domain bounds.' },
          { name: 'computeLinearRegression(points)', type: 'LinearRegressionResult', description: 'Computes slope, intercept, and R-squared for trendlines.' },
        ],
      },
    ],
  },
  {
    id: 'charts-interactivity-api',
    title: 'Zoom, Brush, Downsampling & Sync API',
    parentTitle: 'Charts API',
    category: 'API Reference',
    summary:
      'Interactive wheel/keyboard zoom, pan, range navigator, drag-to-brush selection, shared tooltips, dense-data downsampling, and chart-to-table filter sync.',
    keywords: [
      'interactiveZoom',
      'showNavigator',
      'brushSelection',
      'pointSelection',
      'lasso',
      'onPointSelectionChange',
      'streaming',
      'appendPoints',
      'patchLatestPoint',
      'viewportPolicy',
      'crosshair',
      'sharedTooltip',
      'downsample',
      'minmax',
      'lttb',
      'ChartState',
      'ChartViewport',
      'createChartSync',
      'createChartTableSyncAdapter',
      'interactiveAnnotations',
      'onHover',
      'onAnnotationsChange',
    ],
    sections: [
      {
        id: 'interactivity-sync-example',
        heading: 'Interactive Exploration & Chart-Table Sync',
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { createChartTableSyncAdapter, type PallattuChartCore } from '@pallattu/charts/core';
import { createLineChart } from '@pallattu/charts/cartesian';

let chart!: PallattuChartCore;
const sync = createChartTableSyncAdapter({
  applyTableFilter(field, value) {
    table.setColumnFilter(field, value == null ? null : { type: 'set', values: [String(value)] });
  },
  applyTableRange(field, values) {
    table.setColumnFilter(field, values.length ? { type: 'set', values: values.map(String) } : null);
  },
  applyChartSelection(category) {
    chart.setSelectedCategory(category);
  },
});

chart = createLineChart(container, {
  xField: 'date',
  yField: 'orders',
  data: denseSeries,
  interactiveZoom: true,
  showNavigator: true,
  brushSelection: true,
  crosshair: true,
  sharedTooltip: true,
  downsample: { enabled: true, maxPoints: 500, strategy: 'minmax' },
  onSelect: (ev) => sync.handleChartSelect(ev),
  onRangeSelect: (range) => sync.handleChartRangeSelect('date', range),
});`,
        },
      },
      {
        id: 'noncontiguous-point-selection',
        heading: 'Noncontiguous Point Selection & Scatter Lasso',
        paragraphs: [
          'Enable pointSelection on scatter, bubble, or cartesian charts to lasso a cluster of points, Shift+Lasso to add another cluster, or Ctrl/Cmd/Shift+Click separate marks to inspect their underlying records. onPointSelectionChange receives { keys, indices, data, count, source } where source is "click", "lasso", "keyboard", "api", or "clear". Live demo: [Point Selection & Lasso](#example/standalone-point-selection).',
          'Keyboard alternative: Tab to any point mark, move between marks with Arrow keys (or Home/End), and press Space (or Ctrl/Cmd+Enter) to toggle individual points in or out of the noncontiguous selection while preserving focus. Clear selection anytime by clicking empty plot space, clicking the Clear selection button, pressing Escape (once any open tooltip is dismissed), or calling chart.clearSelection().',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { createScatterChart } from '@pallattu/charts/scatter';

const scatter = createScatterChart(container, {
  xField: 'cycleDays',
  yField: 'dealValue',
  valueFormat: 'currency',
  pointSelection: { enabled: true, mode: 'both', keyField: 'id' },
  data: dealRecords,
  onPointSelectionChange: (selection) => {
    inspectRecords(selection.data);
  },
});`,
        },
      },
      {
        id: 'incremental-series-updates',
        heading: 'Incremental Series Updates & Bounded Streaming',
        paragraphs: [
          'Use appendPoints(points, { maxPoints, viewportPolicy }) and patchLatestPoint(patch, { matchX }) on time-series or linear line and area charts to update SVG geometry and X ticks in place without rebuilding the SVG tree. Live demo: [Incremental Series Updates](#example/standalone-incremental).',
          'Zoomed viewport behavior: when viewportPolicy is "follow" (default) and the viewport is pinned to the live tail (end >= 0.9999), the zoomed window advances with incoming points; if the user zoomed into earlier history, it shifts left by evictedCount so they stay on the same records until they age out. Set viewportPolicy: "freeze" to hold the visible historical window even when zoomed near the right edge.',
          'Selection, fallback, and benchmark: selectedCategory, selectedRange, and selectedPointKeys survive sliding evictions when matching keys (via streaming.keyField or pointSelection.keyField) stay in the buffer and drop cleanly when evicted. When a new sample pushes outside the rendered Y domain or interactive per-point marks change count, appendPoints and patchLatestPoint automatically fall back to a full re-render (reported via result.mode === "full"). On the named bounded-telemetry-300x120 workload (300-point 2-series line chart, 120 appends + 120 patches in headless Chromium), incremental updates finished in 46.4 ms vs 100.7 ms for full update() calls (2.17x speedup) with identical polyline coordinates.',
        ],
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { createLineChart } from '@pallattu/charts/cartesian';

const telemetry = createLineChart(container, {
  xField: 'ts',
  xAxis: { type: 'time' },
  yAxis: { min: 0, max: 120 },
  interactiveZoom: true,
  streaming: { maxPoints: 300, viewportPolicy: 'follow', keyField: 'id' },
  series: [
    { key: 'latencyMs', label: 'Median', marker: 'none' },
    { key: 'p95Ms', label: 'P95', marker: 'none' },
  ],
  data: initialSamples,
});

const appendResult = telemetry.appendPoints({ id: 't-301', ts, latencyMs: 52, p95Ms: 84 });
const patchResult = telemetry.patchLatestPoint({ latencyMs: 59 }, { matchX: ts });`,
        },
      },
      {
        id: 'interactivity-options',
        heading: 'Exploration, Tooltip, State & Downsampling Options',
        apiRows: [
          { name: 'interactiveZoom / showNavigator', type: 'boolean', description: 'Enables wheel/keyboard zoom, pan, reset button, and overview range navigator strip.' },
          { name: 'brushSelection', type: 'boolean', description: 'Enables drag-to-brush range selection on cartesian plots and fires onRangeSelect.' },
          { name: 'pointSelection', type: 'boolean | { enabled?, mode?: "click" | "lasso" | "both", keyField? }', description: 'Enables noncontiguous multi-point click/keyboard selection and freehand lasso polygon selection.' },
          { name: 'streaming', type: '{ maxPoints?: number, viewportPolicy?: "follow" | "freeze", keyField?: string }', description: 'Configures bounded sliding-window retention, zoomed viewport policy during appends, and stable selection keys.' },
          { name: 'crosshair / sharedTooltip / formatTooltip', type: 'boolean / callback', description: 'Vertical hover crosshair, multi-series tooltip, and custom tooltip text formatter.' },
          { name: 'interactiveAnnotations', type: 'boolean | ChartInteractiveAnnotationsOptions', description: 'Allows clicking (or Alt+clicking when onSelect is set) to place persistent chart annotations and removing them by click or keyboard.' },
          { name: 'downsample', type: 'boolean | { enabled?, maxPoints?, strategy?: "minmax" | "lttb" }', description: 'Extrema-preserving minmax or LTTB data reduction (auto-enabled above 2,000 points in SVG mode).' },
          { name: 'renderer / canvasThreshold', type: "'svg' | 'canvas' | 'auto' / number", description: 'Optional HiDPI <canvas> plot layer for dense scatter, line, area, and heatmap workloads (auto threshold defaults to 5000 points) supporting wheel/keyboard (+/-/0) zoom, drag pan, Shift+drag brush zoom, freehand lasso pointSelection (selectCanvasPointsInLasso), SVG axes, legends, tooltips, and composite exports.' },
          { name: 'state / initialState / selectedCategory', type: 'Partial<ChartState> / unknown', description: 'Controlled or initial viewport, selected category/range/points, and hidden series list.' },
          { name: 'onSelect / onDrillThrough / onHover / onAnnotationsChange / onViewportChange / onRangeSelect / onPointSelectionChange / onStateChange', type: 'callbacks', description: 'Event hooks for clicks, drill-through, synchronized hover events, annotation edits, zoom/pan viewports, brush ranges, and multi-point selection.' },
        ],
      },
      {
        id: 'interactivity-methods',
        heading: 'Viewport, Selection, State & Sync Methods',
        apiRows: [
          { name: 'getState() / setState(next)', type: 'ChartState / void', description: 'Reads or restores normalized viewport, selection, and hidden series.' },
          { name: 'setViewport(vp) / zoomIn(factor?, anchor?) / zoomOut(factor?, anchor?) / pan(delta) / resetZoom()', type: 'void', description: 'Programmatic viewport zoom and pan controls.' },
          { name: 'getGeoZoomState() / zoomToGeoRegion(key) / resetGeoZoom()', type: 'GeoMapZoomState / boolean / void', description: 'Inspects or updates geographic map pan/zoom transforms, or frames a state, country, or region by id/name/alias.' },
          { name: 'setSelectedCategory(value) / clearSelection()', type: 'void', description: 'Highlights a category or clears active point/range selection.' },
          { name: 'getSelectedPoints() / setSelectedPointKeys(keys) / toggleSelectedPoint(keyOrIndex)', type: 'ChartPointSelectionEvent / void', description: 'Reads or programmatically updates noncontiguous selected points.' },
          { name: 'getData() / appendPoints(points, opts?) / patchLatestPoint(patch, opts?)', type: 'ChartDatum[] / ChartIncrementalUpdateResult', description: 'Appends samples to a bounded series or patches the latest point in place without full chart teardown when geometry and scales stay within current bounds.' },
          { name: 'getRenderMeta()', type: 'ChartRenderMeta', description: 'Returns originalCount, renderedCount, downsampled flag, strategy, and active renderer ("svg" | "canvas").' },
          { name: 'createChartSync(options?)', type: 'ChartSyncController', description: 'Synchronizes hover crosshairs, zoom/pan viewports, and optional brush ranges across sibling SVG and canvas charts.' },
          { name: 'createChartTableSyncAdapter(target)', type: 'ChartTableSyncAdapter', description: 'Bridges standalone chart clicks and brush ranges directly to @pallattu/table filters without cross-package imports.' },
          { name: 'buildChartOptionsFromTableRange(rangeData, chartType, overrides?) / createRangeChartAdapter(opts)', type: 'ChartOptions / RangeChartAdapter', description: 'Creates a chart from @pallattu/table getSelectedRangeData() in snapshot (frozen copy) or linked (updates on grid edit/filter) mode using structural typing with zero cross-package imports.' },
        ],
      },
    ],
  },
  {
    id: 'charts-annotations-export-api',
    title: 'Annotations, Theming & Export API',
    parentTitle: 'Charts API',
    category: 'API Reference',
    summary:
      'Add reference lines, shaded bands, and point callouts, customize brand palettes and RTL/i18n labels, and export self-contained SVG or PNG images.',
    keywords: [
      'annotations',
      'ChartAnnotation',
      'referenceLine',
      'theme',
      'colors',
      'CHART_PALETTES',
      'exportSvg',
      'downloadSvg',
      'exportPngDataUrl',
      'downloadPng',
    ],
    sections: [
      {
        id: 'annotations-export-example',
        heading: 'Annotations & Self-Contained SVG/PNG Export',
        code: {
          label: 'TypeScript',
          language: 'ts',
          content: `import { createLineChart } from '@pallattu/charts/cartesian';

const chart = createLineChart(container, {
  xField: 'month',
  yField: 'returnRate',
  data: monthlyReturns,
  annotations: [
    { type: 'line', axis: 'y', value: 0.25, label: 'Target Ceiling', color: '#dc2626' },
    { type: 'band', axis: 'y', from: 0, to: 0.15, label: 'Healthy Band', color: '#16a34a', opacity: 0.12 },
    { type: 'point', value: '2026-03', yValue: 0.75, label: 'March spike', color: '#ea580c' },
  ],
  theme: { accent: '#0f766e', colors: ['#0f766e', '#0284c7', '#d97706'] },
});

// Download resolved SVG or 2x retina PNG
chart.downloadSvg('returns-report.svg', { includeLegend: true });
await chart.downloadPng('returns-report.png', 2, { includeLegend: true, background: '#ffffff' });`,
        },
      },
      {
        id: 'annotations-theme-options',
        heading: 'Annotation, Theme & Localization Options',
        apiRows: [
          { name: 'annotations', type: 'ChartAnnotation[]', description: 'Array of reference lines (type: "line"), shaded bands (type: "band"), and point callouts (type: "point").' },
          { name: 'referenceLine', type: '{ value: number; label?: string; color?: string }', description: 'Shorthand for a single horizontal reference line.' },
          { name: 'theme / colors', type: 'ChartThemeOverrides / string[]', description: 'Per-chart --pd-* CSS token overrides and custom series color palette (inherits --pd-chart-1..8 by default).' },
          { name: 'CHART_PALETTES / DEFAULT_CHART_PALETTE', type: 'exported constants', description: 'Built-in accessible color palettes ready to pass to colors or theme.colors.' },
          { name: 'dir / locale / messages', type: "'ltr' | 'rtl' / string / ChartMessages", description: 'RTL chart direction, locale formatting default, and noData / resetZoom label overrides.' },
        ],
      },
      {
        id: 'chart-export-methods',
        heading: 'SVG & PNG Export Methods',
        apiRows: [
          { name: 'exportSvg(options?)', type: 'string | null', description: 'Serializes a standalone SVG string with resolved CSS custom properties, fonts, legend, and annotations.' },
          { name: 'downloadSvg(filename?, options?)', type: 'boolean', description: 'Triggers a browser download of the self-contained SVG file.' },
          { name: 'exportPngDataUrl(scale?, options?)', type: 'Promise<string | null>', description: 'Rasterizes the standalone SVG to a PNG data URL (default scale 2 for retina displays).' },
          { name: 'downloadPng(filename?, scale?, options?)', type: 'Promise<boolean>', description: 'Rasterizes and downloads a PNG image with optional custom background and legend.' },
        ],
      },
    ],
  },
];
