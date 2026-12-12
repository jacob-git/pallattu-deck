export interface DemoCodeSnippet {
  ts: string;
  react?: string;
}

export const DEMO_CODE_SNIPPETS: Record<string, DemoCodeSnippet> = {
  'deck-mount': {
    ts: `import '@pallattu/deck/style.css';
import { PallattuDeck, createConfigFromTemplate } from '@pallattu/deck';

const config = createConfigFromTemplate('analytics-grid', {
  datasetId: 'sales',
  dimensionField: 'region',
  measureField: 'revenue',
});

const deck = new PallattuDeck({
  config,
  datasets: [{ id: 'sales', rows }],
  mode: 'view',
  theme: 'light',
  autosaveDelayMs: 800,
  onSave: (cfg, { revision }) => saveToBackend(cfg, revision),
}).mount('#deck-mount');`,
    react: `// npm install @pallattu/deck @pallattu/react react react-dom
import '@pallattu/deck/style.css';
import { PallattuDeckView } from '@pallattu/react/deck';
import { createConfigFromTemplate } from '@pallattu/deck';

const config = createConfigFromTemplate('analytics-grid', {
  datasetId: 'sales',
  dimensionField: 'region',
  measureField: 'revenue',
});

export function SalesStudio({ rows }: { rows: Record<string, unknown>[] }) {
  return (
    <PallattuDeckView
      config={config}
      datasets={[{ id: 'sales', rows }]}
      mode="view"
      theme="light"
      onChange={(next) => console.log('Updated:', next)}
    />
  );
}`,
  },
  'standalone-explorer': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createComboChart } from '@pallattu/charts/cartesian';

const chart = createComboChart(document.getElementById('standalone-explorer')!, {
  xField: 'month',
  series: [
    { key: 'revenue', label: 'Revenue', type: 'bar', yAxis: 'left' },
    { key: 'margin', label: 'Margin %', type: 'line', yAxis: 'right' },
  ],
  valueFormat: 'currency',
  y2Axis: { valueFormat: 'percent', title: 'Margin %' },
  interactiveZoom: true,
  showNavigator: true,
  crosshair: true,
  sharedTooltip: true,
  annotations: [
    { type: 'line', axis: 'y', value: 260000, label: 'Target' },
    { type: 'band', axis: 'x', from: 'Jul', to: 'Sep', label: 'Q3 Peak' },
  ],
  data,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function RevenueExplorer({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 360 }}>
      <PallattuChartView
        type="combo"
        xField="month"
        series={[
          { key: 'revenue', label: 'Revenue', type: 'bar', yAxis: 'left' },
          { key: 'margin', label: 'Margin %', type: 'line', yAxis: 'right' },
        ]}
        valueFormat="currency"
        interactiveZoom
        showNavigator
        crosshair
        sharedTooltip
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-dense': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createLineChart } from '@pallattu/charts/cartesian';

const chart = createLineChart(document.getElementById('standalone-dense')!, {
  xField: 'tick',
  yField: 'latency',
  downsample: { enabled: true, maxPoints: 500, strategy: 'minmax' },
  data: tenThousandPoints, // automatically preserves spikes & troughs
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function DenseTelemetry({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView
        type="line"
        xField="tick"
        yField="latency"
        downsample={{ enabled: true, maxPoints: 500, strategy: 'minmax' }}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-waterfall': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createWaterfallChart } from '@pallattu/charts/analytical';

createWaterfallChart(document.getElementById('standalone-waterfall')!, {
  xField: 'stage',
  yField: 'amount',
  totalField: 'isTotal',
  valueFormat: 'currency',
  data: [
    { stage: 'Gross ARR', amount: 820000 },
    { stage: 'Expansion', amount: 185000 },
    { stage: 'Discounts', amount: -92000 },
    { stage: 'Churn', amount: -64000 },
    { stage: 'Net ARR', amount: 0, isTotal: true },
  ],
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function ArrBridge({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView
        type="waterfall"
        xField="stage"
        yField="amount"
        totalField="isTotal"
        valueFormat="currency"
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-boxplot': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createBoxPlotChart } from '@pallattu/charts/analytical';

createBoxPlotChart(document.getElementById('standalone-boxplot')!, {
  xField: 'service',
  yField: 'ms',
  data: latencySamples, // computes min, Q1, median, Q3, max & outliers
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function ServiceLatencyBoxPlot({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView type="boxPlot" xField="service" yField="ms" data={data} />
    </div>
  );
}`,
  },
  'standalone-heatmap': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createHeatmapChart } from '@pallattu/charts/analytical';

createHeatmapChart(document.getElementById('standalone-heatmap')!, {
  xField: 'day',
  yField: 'slot',
  valueField: 'sessions',
  data: sessionMatrix,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function SessionHeatmap({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView
        type="heatmap"
        xField="day"
        yField="slot"
        valueField="sessions"
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-histogram': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createHistogramChart } from '@pallattu/charts/analytical';

createHistogramChart(document.getElementById('standalone-histogram')!, {
  yField: 'ms',
  bins: 8,
  data: responseTimes,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function LatencyHistogram({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView type="histogram" yField="ms" bins={8} data={data} />
    </div>
  );
}`,
  },
  'standalone-stacked': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createBarChart } from '@pallattu/charts/cartesian';

createBarChart(document.getElementById('standalone-stacked')!, {
  type: 'stackedBar',
  xField: 'quarter',
  series: [
    { key: 'Platform', label: 'Platform' },
    { key: 'Analytics', label: 'Analytics' },
    { key: 'Services', label: 'Services' },
  ],
  valueFormat: 'currency',
  data: quarterlyData,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function QuarterlyMix({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView
        type="stackedBar"
        xField="quarter"
        series={[
          { key: 'Platform', label: 'Platform' },
          { key: 'Analytics', label: 'Analytics' },
          { key: 'Services', label: 'Services' },
        ]}
        valueFormat="currency"
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-horizontal': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createHorizontalBarChart } from '@pallattu/charts/horizontal-bar';

createHorizontalBarChart(document.getElementById('standalone-horizontal')!, {
  xField: 'rep',
  yField: 'revenue',
  valueFormat: 'currency',
  data: repLeaderboard,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function RepLeaderboard({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView
        type="horizontalBar"
        xField="rep"
        yField="revenue"
        valueFormat="currency"
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-horizontal-stacked': {
    ts: `// Subpath import bundles only core + horizontal bar (~27 kB vs 140 kB gzip full bundle).
// Or use PallattuChart from '@pallattu/charts' for all 33 families.
import { createHorizontalBarChart } from '@pallattu/charts/horizontal-bar';

createHorizontalBarChart(document.getElementById('standalone-horizontal-stacked')!, {
  type: 'horizontalStackedBar', // or 'horizontalNormalizedStackedBar'
  xField: 'region',
  valueFormat: 'currency',
  showLegend: true,
  series: [
    { key: 'platform', label: 'Platform' },
    { key: 'analytics', label: 'Analytics' },
    { key: 'services', label: 'Services' },
  ],
  data: regionalRevenueRows,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function HorizontalStackedRevenue({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView
        type="horizontalStackedBar"
        xField="region"
        valueFormat="currency"
        showLegend
        series={[
          { key: 'platform', label: 'Platform' },
          { key: 'analytics', label: 'Analytics' },
          { key: 'services', label: 'Services' },
        ]}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-diverging-bar': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createDivergingBarChart } from '@pallattu/charts/horizontal-bar';

createDivergingBarChart(document.getElementById('standalone-diverging-bar')!, {
  xField: 'feature',
  showLegend: true,
  divergingBar: {
    leftSeries: ['detractors', 'neutralNegative'],
    rightSeries: ['promoters', 'strongPromoters'],
    symmetricAxis: true,
    showValueLabels: true,
  },
  series: [
    { key: 'detractors', label: 'Detractors', color: '#ef4444' },
    { key: 'neutralNegative', label: 'Mixed', color: '#f59e0b' },
    { key: 'promoters', label: 'Satisfied', color: '#38bdf8' },
    { key: 'strongPromoters', label: 'Advocates', color: '#10b981' },
  ],
  data: sentimentRows,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function SentimentTornado({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView
        type="divergingBar"
        xField="feature"
        showLegend
        divergingBar={{
          leftSeries: ['detractors', 'neutralNegative'],
          rightSeries: ['promoters', 'strongPromoters'],
          symmetricAxis: true,
          showValueLabels: true,
        }}
        series={[
          { key: 'detractors', label: 'Detractors', color: '#ef4444' },
          { key: 'neutralNegative', label: 'Mixed', color: '#f59e0b' },
          { key: 'promoters', label: 'Satisfied', color: '#38bdf8' },
          { key: 'strongPromoters', label: 'Advocates', color: '#10b981' },
        ]}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-scatter': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createScatterChart } from '@pallattu/charts/scatter';

createScatterChart(document.getElementById('standalone-scatter')!, {
  xField: 'units',
  yField: 'revenue',
  valueFormat: 'currency',
  showTrendline: true,
  data: salesRows,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function UnitsVsRevenue({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView
        type="scatter"
        xField="units"
        yField="revenue"
        valueFormat="currency"
        showTrendline
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-donut': {
    ts: `// Single-family subpath import (24.09 kB gzip vs 140.44 kB full bundle).
// Or import { PallattuChart } from '@pallattu/charts' for all 33 families.
import { createDonutChart } from '@pallattu/charts/pie';

createDonutChart(document.getElementById('standalone-donut')!, {
  xField: 'category',
  yField: 'revenue',
  valueFormat: 'currency',
  data: categoryTotals,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function CategoryShare({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView
        type="donut"
        xField="category"
        yField="revenue"
        valueFormat="currency"
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-bubble': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createBubbleChart } from '@pallattu/charts/analytical';

createBubbleChart(document.getElementById('standalone-bubble')!, {
  xField: 'deals',
  yField: 'revenue',
  sizeField: 'teamSize',
  xAxis: { title: 'Closed Deals', type: 'linear' },
  yAxis: { title: 'ARR', valueFormat: 'currency' },
  data: segmentMetrics,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function SegmentBubbles({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView
        type="bubble"
        xField="deals"
        yField="revenue"
        sizeField="teamSize"
        xAxis={{ title: 'Closed Deals', type: 'linear' }}
        yAxis={{ title: 'ARR', valueFormat: 'currency' }}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-normalized': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createBarChart } from '@pallattu/charts/cartesian';

createBarChart(document.getElementById('standalone-normalized')!, {
  type: 'normalizedStackedBar',
  xField: 'quarter',
  yAxis: { title: 'Share (%)', valueFormat: 'percent' },
  series: [
    { key: 'expansion', label: 'Expansion' },
    { key: 'newBiz', label: 'New Business' },
    { key: 'churn', label: 'Churn' },
    { key: 'discounts', label: 'Discounts' },
  ],
  data: quarterlyChanges,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function NormalizedMix({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView
        type="normalizedStackedBar"
        xField="quarter"
        yAxis={{ title: 'Share (%)', valueFormat: 'percent' }}
        series={[
          { key: 'expansion', label: 'Expansion' },
          { key: 'newBiz', label: 'New Business' },
          { key: 'churn', label: 'Churn' },
          { key: 'discounts', label: 'Discounts' },
        ]}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-bar': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createBarChart } from '@pallattu/charts/cartesian';

createBarChart(document.getElementById('standalone-bar')!, {
  xField: 'quarter',
  yField: 'revenue',
  valueFormat: 'currency',
  yAxis: { title: 'Revenue', valueFormat: 'currency' },
  data: quarterlyRevenue,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function QuarterlyBar({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView type="bar" xField="quarter" yField="revenue" valueFormat="currency" data={data} />
    </div>
  );
}`,
  },
  'standalone-series-styling': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createLineChart } from '@pallattu/charts/cartesian';

createLineChart(document.getElementById('standalone-series-styling')!, {
  xField: 'month',
  curve: 'smooth', // 'linear' | 'smooth' | 'stepAfter' | 'stepBefore' | 'step'
  valueFormat: 'currency',
  yAxis: { title: 'ARR ($)', valueFormat: 'compact' },
  showLegend: true,
  dataLabels: { show: 'last', position: 'right', showSeriesName: true },
  series: [
    { key: 'actual', label: 'Actuals', lineStyle: 'solid', marker: { shape: 'circle', size: 4 } },
    { key: 'forecast', label: 'Forecast', lineStyle: 'dashed', marker: { shape: 'diamond', size: 4.5, hollow: true } },
    { key: 'target', label: 'Target Plan', lineStyle: 'dotted', marker: { shape: 'triangle', size: 3.5 } },
  ],
  data: actualsVsForecastRows,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function ActualsVsForecast({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 280 }}>
      <PallattuChartView
        type="line"
        xField="month"
        valueFormat="currency"
        showLegend
        dataLabels={{ show: 'last', position: 'right', showSeriesName: true }}
        series={[
          { key: 'actual', label: 'Actuals', lineStyle: 'solid', marker: 'circle' },
          { key: 'forecast', label: 'Forecast', lineStyle: 'dashed', marker: { shape: 'diamond', hollow: true } },
          { key: 'target', label: 'Target Plan', lineStyle: 'dotted', marker: 'triangle' },
        ]}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-small-multiples': {
    ts: `// Compose only cartesian + facets interceptors; PallattuChart from '@pallattu/charts' also supported.
import { createChart, cartesianChartRenderers } from '@pallattu/charts/cartesian';
import { facetsChartInterceptor } from '@pallattu/charts/facets';

createChart(
  document.getElementById('standalone-small-multiples')!,
  {
    type: 'line',
    xField: 'month',
    valueFormat: 'currency',
    yAxis: { valueFormat: 'compact' },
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
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function RegionalSmallMultiples({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 440 }}>
      <PallattuChartView
        type="line"
        xField="month"
        valueFormat="currency"
        showLegend
        crosshair
        sharedTooltip
        interactiveZoom
        facet={{
          field: 'region',
          values: ['North America', 'EMEA', 'APAC', 'LATAM'],
          columns: 2,
          yScale: 'shared',
          xScale: 'shared',
          emptyMessage: 'No regional bookings yet',
        }}
        series={[
          { key: 'revenue', label: 'Actual Revenue', lineStyle: 'solid', marker: 'circle' },
          { key: 'target', label: 'Target Plan', lineStyle: 'dashed', marker: { shape: 'diamond', hollow: true } },
        ]}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-intervals': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createComboChart } from '@pallattu/charts/cartesian';

createComboChart(document.getElementById('standalone-intervals')!, {
  xField: 'month',
  valueFormat: 'currency',
  yAxis: { title: 'Revenue ($)', valueFormat: 'compact' },
  showLegend: true,
  crosshair: true,
  sharedTooltip: true,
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
  data: uncertaintyRows,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function ForecastUncertainty({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 340 }}>
      <PallattuChartView
        type="combo"
        xField="month"
        valueFormat="currency"
        showLegend
        crosshair
        sharedTooltip
        series={[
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
            interval: { lowerField: 'forecastLow', upperField: 'forecastHigh', style: 'band', label: '90% CI' },
          },
        ]}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-point-selection': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createScatterChart } from '@pallattu/charts/scatter';

const chart = createScatterChart(document.getElementById('standalone-point-selection')!, {
  xField: 'cycleDays',
  yField: 'dealValue',
  valueFormat: 'currency',
  pointSelection: { enabled: true, mode: 'both', keyField: 'id' },
  data: dealPoints,
  onPointSelectionChange: (selection) => {
    console.log(selection.keys, selection.data, selection.source);
  },
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function DealClusterExplorer({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 340 }}>
      <PallattuChartView
        type="scatter"
        xField="cycleDays"
        yField="dealValue"
        valueFormat="currency"
        pointSelection={{ enabled: true, mode: 'both', keyField: 'id' }}
        data={data}
        onPointSelectionChange={(selection) => console.log(selection.keys)}
      />
    </div>
  );
}`,
  },
  'standalone-incremental': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createLineChart } from '@pallattu/charts/cartesian';

const chart = createLineChart(document.getElementById('standalone-incremental')!, {
  xField: 'ts',
  xAxis: { type: 'time' },
  yAxis: { title: 'Latency (ms)', min: 0, max: 120 },
  interactiveZoom: true,
  sharedTooltip: true,
  crosshair: true,
  streaming: { maxPoints: 150, viewportPolicy: 'follow', keyField: 'id' },
  series: [
    { key: 'latencyMs', label: 'Median (ms)', marker: 'none' },
    { key: 'p95Ms', label: 'P95 (ms)', lineStyle: 'dashed', marker: 'none' },
  ],
  data: initialTelemetry,
});

chart.appendPoints({ id: 'tick-151', ts: nextIso, latencyMs: 51, p95Ms: 79 });
chart.patchLatestPoint({ latencyMs: 63, p95Ms: 92 }, { matchX: nextIso });`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { useRef } from 'react';
import { PallattuChartView } from '@pallattu/react/charts';
import type { PallattuChart } from '@pallattu/charts';

export function LiveTelemetry({ initialTelemetry }: { initialTelemetry: Record<string, unknown>[] }) {
  const chartRef = useRef<PallattuChart | null>(null);

  return (
    <div>
      <button onClick={() => chartRef.current?.appendPoints(nextSample())}>
        Append Sample
      </button>
      <div style={{ height: 300 }}>
        <PallattuChartView
          ref={chartRef}
          type="line"
          xField="ts"
          xAxis={{ type: 'time' }}
          yAxis={{ title: 'Latency (ms)', min: 0, max: 120 }}
          interactiveZoom
          streaming={{ maxPoints: 150, viewportPolicy: 'follow', keyField: 'id' }}
          series={[
            { key: 'latencyMs', label: 'Median (ms)', marker: 'none' },
            { key: 'p95Ms', label: 'P95 (ms)', lineStyle: 'dashed', marker: 'none' },
          ]}
          data={initialTelemetry}
        />
      </div>
    </div>
  );
}`,
  },
  'standalone-funnel': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createFunnelChart } from '@pallattu/charts/funnel';

createFunnelChart(document.getElementById('standalone-funnel')!, {
  xField: 'stage',
  yField: 'users',
  funnel: {
    stageOrder: ['Signup', 'Verified', 'Trial', 'Checkout', 'Payment'],
    recordsField: 'accounts',
    showConnectors: true,
    showConversion: true,
  },
  data: funnelStages,
  onSelect: (ev) => {
    console.log(ev.value, ev.records);
  },
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function ConversionFunnel({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 320 }}>
      <PallattuChartView
        type="funnel"
        xField="stage"
        yField="users"
        funnel={{
          stageOrder: ['Signup', 'Verified', 'Trial', 'Checkout', 'Payment'],
          recordsField: 'accounts',
          showConnectors: true,
          showConversion: true,
        }}
        data={data}
        onSelect={(ev) => console.log(ev.value, ev.records)}
      />
    </div>
  );
}`,
  },
  'standalone-treemap': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createTreemapChart } from '@pallattu/charts/treemap';

createTreemapChart(document.getElementById('standalone-treemap')!, {
  valueFormat: 'currency',
  treemap: {
    hierarchyFields: ['category', 'product'],
    sizeField: 'revenue',
    colorField: 'margin',
    colorFormat: 'percent',
    colorScale: 'diverging',
    showGroupHeaders: true,
  },
  data: productPortfolio,
  onSelect: (ev) => console.log(ev.value, ev.datum),
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function ProductPortfolioTreemap({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 350 }}>
      <PallattuChartView
        type="treemap"
        valueFormat="currency"
        treemap={{
          hierarchyFields: ['category', 'product'],
          sizeField: 'revenue',
          colorField: 'margin',
          colorFormat: 'percent',
          colorScale: 'diverging',
          showGroupHeaders: true,
        }}
        data={data}
        onSelect={(ev) => console.log(ev.value, ev.datum)}
      />
    </div>
  );
}`,
  },
  'standalone-stacked-area': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createAreaChart } from '@pallattu/charts/cartesian';

createAreaChart(document.getElementById('standalone-stacked-area')!, {
  type: 'normalizedStackedArea', // or 'stackedArea' for absolute revenue
  xField: 'month',
  valueFormat: 'currency',
  yAxis: { title: 'Revenue Share (%)' },
  showLegend: true,
  sharedTooltip: true,
  crosshair: true,
  series: [
    { key: 'platform', label: 'Platform' },
    { key: 'analytics', label: 'Analytics' },
    { key: 'services', label: 'Services' },
  ],
  data: monthlyProductRevenue,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function ProductRevenueShare({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 320 }}>
      <PallattuChartView
        type="normalizedStackedArea"
        xField="month"
        valueFormat="currency"
        showLegend
        sharedTooltip
        crosshair
        series={[
          { key: 'platform', label: 'Platform' },
          { key: 'analytics', label: 'Analytics' },
          { key: 'services', label: 'Services' },
        ]}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-bullet': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createBulletChart } from '@pallattu/charts/bullet';

createBulletChart(document.getElementById('standalone-bullet')!, {
  xField: 'region',
  yField: 'actual',
  valueFormat: 'currency',
  xAxis: { title: 'Quarterly Revenue (USD)' },
  bullet: {
    targetField: 'target',
    subtitleField: 'subtitle',
    bands: [
      { label: 'Below Plan', max: 600000 },
      { label: 'On Track', max: 950000 },
      { label: 'Strong', max: 1200000 },
    ],
    min: 0,
    max: 1200000,
    showBandLegend: true,
    showValueLabels: true,
  },
  data: [
    { region: 'North America', subtitle: 'Enterprise + Core', actual: 1080000, target: 1000000 },
    { region: 'EMEA', subtitle: 'DACH & Benelux', actual: 740000, target: 900000 },
    { region: 'APAC', subtitle: 'ANZ & Singapore', actual: 940000, target: 850000 },
  ],
  onSelect: (ev) => console.log(ev.value, ev.datum),
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function RegionalBulletChart({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 310 }}>
      <PallattuChartView
        type="bullet"
        xField="region"
        yField="actual"
        valueFormat="currency"
        bullet={{
          targetField: 'target',
          subtitleField: 'subtitle',
          bands: [
            { label: 'Below Plan', max: 600000 },
            { label: 'On Track', max: 950000 },
            { label: 'Strong', max: 1200000 },
          ],
          min: 0,
          max: 1200000,
          showBandLegend: true,
        }}
        data={data}
        onSelect={(ev) => console.log(ev.value, ev.datum)}
      />
    </div>
  );
}`,
  },
  'standalone-gantt': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createGanttChart } from '@pallattu/charts/gantt';

createGanttChart(document.getElementById('standalone-gantt')!, {
  xField: 'task',
  gantt: {
    startField: 'start',
    endField: 'end',
    groupField: 'phase',
    progressField: 'progress',
    milestoneField: 'milestone',
    todayLine: '2026-03-11T00:00:00Z',
  },
  data: [
    { task: 'Architecture Spec', phase: 'Design', start: '2026-03-01T00:00:00Z', end: '2026-03-05T00:00:00Z', progress: 100 },
    { task: 'API Contracts', phase: 'Engineering', start: '2026-03-04T00:00:00Z', end: '2026-03-10T00:00:00Z', progress: 80 },
    { task: 'Release Gate', phase: 'Release', start: '2026-03-18T00:00:00Z', end: '2026-03-18T00:00:00Z', milestone: true },
  ],
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function DeliveryGanttChart({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 290 }}>
      <PallattuChartView
        type="gantt"
        xField="task"
        gantt={{ startField: 'start', endField: 'end', groupField: 'phase', progressField: 'progress', milestoneField: 'milestone' }}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-gauge': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createGaugeChart } from '@pallattu/charts/gauge';

createGaugeChart(document.getElementById('standalone-gauge')!, {
  xField: 'metric',
  yField: 'value',
  gauge: {
    min: 0,
    max: 100,
    target: 80,
    startAngle: -180,
    endAngle: 0,
    subtext: 'Target 80% SLA',
    bands: [
      { label: 'At Risk', max: 50, color: '#ef4444' },
      { label: 'Warning', max: 75, color: '#f59e0b' },
      { label: 'Healthy', max: 100, color: '#10b981' },
    ],
  },
  data: [{ metric: 'SLA Attainment', value: 86 }],
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function SlaGauge({ value }: { value: number }) {
  return (
    <div style={{ height: 270 }}>
      <PallattuChartView
        type="gauge"
        xField="metric"
        yField="value"
        gauge={{
          min: 0,
          max: 100,
          target: 80,
          bands: [
            { label: 'At Risk', max: 50, color: '#ef4444' },
            { label: 'Warning', max: 75, color: '#f59e0b' },
            { label: 'Healthy', max: 100, color: '#10b981' },
          ],
        }}
        data={[{ metric: 'SLA Attainment', value }]}
      />
    </div>
  );
}`,
  },
  'standalone-radar': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createRadarChart } from '@pallattu/charts/radar';

createRadarChart(document.getElementById('standalone-radar')!, {
  xField: 'dimension',
  showLegend: true,
  radar: { gridShape: 'polygon', levels: 4, min: 0, max: 100 },
  series: [
    { key: 'platform', label: 'Platform' },
    { key: 'benchmark', label: 'Benchmark' },
  ],
  data: [
    { dimension: 'Speed', platform: 92, benchmark: 76 },
    { dimension: 'Reliability', platform: 88, benchmark: 82 },
    { dimension: 'Usability', platform: 85, benchmark: 74 },
    { dimension: 'Security', platform: 95, benchmark: 84 },
    { dimension: 'Scalability', platform: 90, benchmark: 78 },
  ],
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function CapabilityRadar({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 270 }}>
      <PallattuChartView
        type="radar"
        xField="dimension"
        showLegend
        radar={{ gridShape: 'polygon', levels: 4, min: 0, max: 100 }}
        series={[
          { key: 'platform', label: 'Platform' },
          { key: 'benchmark', label: 'Benchmark' },
        ]}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-dumbbell': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createDumbbellChart } from '@pallattu/charts/dumbbell';

createDumbbellChart(document.getElementById('standalone-dumbbell')!, {
  xField: 'region',
  valueFormat: 'percent',
  dumbbell: {
    startField: 'q1',
    endField: 'q4',
    startLabel: 'Q1 Adoption',
    endLabel: 'Q4 Adoption',
    colorByDirection: true,
    showDeltaLabels: true,
  },
  data: [
    { region: 'North America', q1: 0.48, q4: 0.79 },
    { region: 'EMEA', q1: 0.42, q4: 0.68 },
    { region: 'APAC', q1: 0.55, q4: 0.72 },
    { region: 'LATAM', q1: 0.51, q4: 0.44 },
  ],
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function AdoptionDumbbell({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 270 }}>
      <PallattuChartView
        type="dumbbell"
        xField="region"
        valueFormat="percent"
        dumbbell={{ startField: 'q1', endField: 'q4', startLabel: 'Q1', endLabel: 'Q4', colorByDirection: true }}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-calendar-heatmap': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createCalendarHeatmapChart } from '@pallattu/charts/calendar';

createCalendarHeatmapChart(document.getElementById('standalone-calendar-heatmap')!, {
  xField: 'date',
  valueField: 'deploys',
  calendarHeatmap: {
    dateField: 'date',
    valueField: 'deploys',
    weekStart: 0,
    colorScale: 'sequential',
  },
  data: dailyActivityRows,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function DailyActivityCalendar({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 270 }}>
      <PallattuChartView
        type="calendarHeatmap"
        xField="date"
        valueField="deploys"
        calendarHeatmap={{ dateField: 'date', valueField: 'deploys', weekStart: 0, colorScale: 'sequential' }}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-candlestick': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createCandlestickChart } from '@pallattu/charts/candlestick';

createCandlestickChart(document.getElementById('standalone-candlestick')!, {
  xField: 'day',
  valueFormat: 'currency',
  candlestick: {
    openField: 'open',
    highField: 'high',
    lowField: 'low',
    closeField: 'close',
    variant: 'candlestick',
    hollowUp: true,
  },
  data: ohlcRows,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function PriceCandlestick({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 270 }}>
      <PallattuChartView
        type="candlestick"
        xField="day"
        valueFormat="currency"
        candlestick={{ openField: 'open', highField: 'high', lowField: 'low', closeField: 'close', hollowUp: true }}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-sunburst': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createSunburstChart } from '@pallattu/charts/sunburst';

createSunburstChart(document.getElementById('standalone-sunburst')!, {
  valueFormat: 'currency',
  sunburst: {
    hierarchyFields: ['division', 'product'],
    sizeField: 'revenue',
    showLabels: true,
    showCenterTotal: true,
  },
  data: portfolioRows,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function RevenueSunburst({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 270 }}>
      <PallattuChartView
        type="sunburst"
        valueFormat="currency"
        sunburst={{ hierarchyFields: ['division', 'product'], sizeField: 'revenue', showLabels: true }}
        data={data}
      />
    </div>
  );
}`,
  },
  'standalone-sankey': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createSankeyChart } from '@pallattu/charts/sankey';

createSankeyChart(document.getElementById('standalone-sankey')!, {
  valueFormat: 'compact',
  sankey: {
    sourceField: 'source',
    targetField: 'target',
    valueField: 'value',
    showValues: true,
    linkOpacity: 0.44,
  },
  data: [
    { source: 'Organic', target: 'Enterprise', value: 420 },
    { source: 'Organic', target: 'Pro', value: 640 },
    { source: 'Paid', target: 'Pro', value: 390 },
    { source: 'Enterprise', target: 'Renewed', value: 390 },
    { source: 'Pro', target: 'Renewed', value: 860 },
    { source: 'Pro', target: 'Churned', value: 170 },
  ],
  onSelect: (ev) => console.log(ev.value, ev.seriesKey, ev.records),
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function ConversionSankeyChart({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 320 }}>
      <PallattuChartView
        type="sankey"
        valueFormat="compact"
        sankey={{ sourceField: 'source', targetField: 'target', valueField: 'value', showValues: true }}
        data={data}
        onSelect={(ev) => console.log(ev.value, ev.seriesKey, ev.records)}
      />
    </div>
  );
}`,
  },
  'standalone-geo-map': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createGeoMapChart } from '@pallattu/charts/geo';

createGeoMapChart(document.getElementById('standalone-geo-map')!, {
  valueFormat: 'currency',
  geoMap: {
    mode: 'choropleth',
    map: 'us-states', // or 'world', 'world-countries', 'us-regions', 'custom'
    projection: 'equirectangular',
    regionField: 'region',
    valueField: 'revenue',
    colorScale: 'sequential',
    interactiveZoom: true,
    zoomOnSelect: true,
    showLegend: true,
    showDiagnostics: true,
  },
  data: [
    { region: 'CA', revenue: 940000 },
    { region: 'TX', revenue: 760000 },
    { region: 'NY', revenue: 820000 },
  ],
  onSelect: (ev) => console.log(ev.value, ev.records),
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function RegionalRevenueMap({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 320 }}>
      <PallattuChartView
        type="geoMap"
        valueFormat="currency"
        geoMap={{ mode: 'choropleth', map: 'world', regionField: 'region', valueField: 'revenue', showDiagnostics: true }}
        data={data}
        onSelect={(ev) => console.log(ev.value, ev.records)}
      />
    </div>
  );
}`,
  },
  'standalone-area': {
    ts: `// Tree-shakeable subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createAreaChart } from '@pallattu/charts/cartesian';

createAreaChart(document.getElementById('standalone-area')!, {
  xField: 'month',
  yField: 'activeUsers',
  valueFormat: 'compact',
  crosshair: true,
  data: monthlyActiveUsers,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function ActiveUsersArea({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView type="area" xField="month" yField="activeUsers" valueFormat="compact" crosshair data={data} />
    </div>
  );
}`,
  },
  'standalone-pie': {
    ts: `// Single-family subpath import (24.09 kB gzip vs 140.44 kB full bundle).
// Or import { PallattuChart } from '@pallattu/charts' for all 33 families.
import { createPieChart } from '@pallattu/charts/pie';

createPieChart(document.getElementById('standalone-pie')!, {
  xField: 'channel',
  yField: 'revenue',
  valueFormat: 'currency',
  data: channelRevenue,
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function ChannelPie({ data }: { data: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 260 }}>
      <PallattuChartView type="pie" xField="channel" yField="revenue" valueFormat="currency" data={data} />
    </div>
  );
}`,
  },
  'standalone-kpi': {
    ts: `// Single-family subpath import; PallattuChart from '@pallattu/charts' also supported.
import { createKpiCard } from '@pallattu/charts/kpi';

createKpiCard(document.getElementById('standalone-kpi')!, {
  yField: 'arr',
  valueFormat: 'currency',
  kpiLabel: 'Annual Recurring Revenue',
  kpiSubtext: '+24.8% YoY across 4 regions',
  data: [{ arr: 2480000 }],
});`,
    react: `// npm install @pallattu/charts @pallattu/react react react-dom
import { PallattuChartView } from '@pallattu/react/charts';

export function ArrKpi({ arr }: { arr: number }) {
  return (
    <div style={{ height: 220 }}>
      <PallattuChartView
        type="kpi"
        yField="arr"
        valueFormat="currency"
        kpiLabel="Annual Recurring Revenue"
        kpiSubtext="+24.8% YoY across 4 regions"
        data={[{ arr }]}
      />
    </div>
  );
}`,
  },
  'standalone-table': {
    ts: `import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('standalone-table')!, {
  rows: fiftyThousandRows,
  rowKey: 'id',
  searchable: true,
  columnFilters: true,
  selectable: true,
  editable: true,
  pinnedTotals: true,
  columns: [
    { key: 'id', label: 'Order ID', width: 110, pinned: 'left', editable: false },
    { key: 'region', label: 'Region', width: 110, editor: 'select', editorOptions: ['North', 'South', 'East', 'West'] },
    { key: 'revenue', label: 'Revenue', width: 130, pinned: 'right', valueFormat: 'currency', dataBar: true, aggFunc: 'sum' },
  ],
});`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { PallattuTableView } from '@pallattu/react/table';

export function OrdersGrid({ rows }: { rows: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 480 }}>
      <PallattuTableView
        rows={rows}
        rowKey="id"
        searchable
        columnFilters
        selectable
        editable
        pinnedTotals
        columns={[
          { key: 'id', label: 'Order ID', width: 110, pinned: 'left', editable: false },
          { key: 'region', label: 'Region', width: 110, editor: 'select', editorOptions: ['North', 'South', 'East', 'West'] },
          { key: 'revenue', label: 'Revenue', width: 130, pinned: 'right', valueFormat: 'currency', dataBar: true, aggFunc: 'sum' },
        ]}
      />
    </div>
  );
}`,
  },
  'standalone-tree-table': {
    ts: `import { PallattuTable } from '@pallattu/table';

new PallattuTable(document.getElementById('standalone-tree-table')!, {
  rows: orgRows,
  rowKey: 'id',
  treeData: { idField: 'id', parentField: 'parentId' },
  pinnedTotals: true,
  detailRenderer: (row) => {
    const el = document.createElement('div');
    el.textContent = \`Lead: \${row.lead} · Budget: $\${Number(row.budget).toLocaleString()}\`;
    return el;
  },
});`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { PallattuTableView } from '@pallattu/react/table';

export function OrgTreeTable({ rows }: { rows: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 320 }}>
      <PallattuTableView
        rows={rows}
        rowKey="id"
        treeData={{ idField: 'id', parentField: 'parentId' }}
        pinnedTotals
      />
    </div>
  );
}`,
  },
  'standalone-wide-table': {
    ts: `import { PallattuTable } from '@pallattu/table';

new PallattuTable(document.getElementById('standalone-wide-table')!, {
  rows: wideRows,
  columns: oneHundredTwentyColumns, // virtualizes horizontal columns automatically
  virtualizeColumns: true,
  columnOverscan: 3,
});`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { PallattuTableView } from '@pallattu/react/table';

export function WideMetricsTable({ rows, columns }: { rows: Record<string, unknown>[]; columns: any[] }) {
  return (
    <div style={{ height: 300 }}>
      <PallattuTableView rows={rows} columns={columns} virtualizeColumns columnOverscan={3} />
    </div>
  );
}`,
  },
  'standalone-grouped-table': {
    ts: `import { PallattuTable } from '@pallattu/table';

new PallattuTable(document.getElementById('standalone-grouped-table')!, {
  rows: salesRows,
  groupBy: ['region', 'category'],
  pinnedTotals: true,
  columns: [
    { key: 'region', label: 'Region', width: 110 },
    { key: 'category', label: 'Category', width: 120 },
    { key: 'revenue', label: 'Revenue', width: 120, align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
    { key: 'margin', label: 'Avg Margin', width: 110, align: 'right', valueFormat: 'percent', aggFunc: 'avg' },
  ],
});`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { PallattuTableView } from '@pallattu/react/table';

export function GroupedRevenueTable({ rows }: { rows: Record<string, unknown>[] }) {
  return (
    <div style={{ height: 320 }}>
      <PallattuTableView
        rows={rows}
        groupBy={['region', 'category']}
        pinnedTotals
        columns={[
          { key: 'region', label: 'Region', width: 110 },
          { key: 'category', label: 'Category', width: 120 },
          { key: 'revenue', label: 'Revenue', width: 120, align: 'right', valueFormat: 'currency', aggFunc: 'sum' },
          { key: 'margin', label: 'Avg Margin', width: 110, align: 'right', valueFormat: 'percent', aggFunc: 'avg' },
        ]}
      />
    </div>
  );
}`,
  },
  'standalone-stream-table': {
    ts: `import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('standalone-stream-table')!, {
  rows: initialQuotes,
  rowKey: 'symbol',
  density: 'comfortable',
});

// Push incremental updates without rebuilding the grid
setInterval(() => {
  table.applyTransaction({
    update: [{ symbol: 'PLTU', price: nextPrice(), change: nextDelta(), volume: nextVol() }],
  });
}, 300);`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { useEffect, useRef } from 'react';
import { PallattuTableView } from '@pallattu/react/table';
import type { PallattuTable } from '@pallattu/table';

export function LiveTickerGrid({ rows }: { rows: Record<string, unknown>[] }) {
  const ref = useRef<PallattuTable | null>(null);
  useEffect(() => {
    const id = setInterval(() => {
      ref.current?.applyTransaction({ update: [{ symbol: 'PLTU', price: +(142 + Math.random() * 5).toFixed(2) }] });
    }, 300);
    return () => clearInterval(id);
  }, []);
  return <div style={{ height: 300 }}><PallattuTableView ref={ref} rows={rows} rowKey="symbol" density="compact" /></div>;
}`,
  },
  'standalone-remote-table': {
    ts: `import { PallattuTable } from '@pallattu/table';

new PallattuTable(document.getElementById('standalone-remote-table')!, {
  rows: [],
  rowKey: 'id',
  remoteRowSource: {
    blockSize: 100,
    maxCachedBlocks: 10,
    getRows: async ({ startRow, endRow, sorts, searchQuery, signal }) => {
      const res = await fetch(\`/api/orders?start=\${startRow}&end=\${endRow}&q=\${searchQuery}\`, { signal });
      return res.json(); // { rows, totalRows: 100000 }
    },
  },
});`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { PallattuTableView } from '@pallattu/react/table';

export function RemoteOrdersGrid({ remoteRowSource }: { remoteRowSource: any }) {
  return (
    <div style={{ height: 300 }}>
      <PallattuTableView rows={[]} rowKey="id" remoteRowSource={remoteRowSource} />
    </div>
  );
}`,
  },
  'standalone-custom-table': {
    ts: `import { PallattuTable } from '@pallattu/table';

new PallattuTable(document.getElementById('standalone-custom-table')!, {
  rows: projectRows,
  rowKey: 'id',
  editable: true,
  columns: [
    { key: 'project', label: 'Project', width: 150 },
    {
      key: 'status',
      label: 'Status',
      width: 110,
      cellRenderer: ({ value }) => {
        const pill = document.createElement('span');
        pill.textContent = String(value);
        pill.style.cssText = 'padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;background:#dcfce7;color:#166534;';
        return pill;
      },
    },
    {
      key: 'budget',
      label: 'Budget',
      editor: 'number',
      valueFormat: 'currency',
      validate: (next) => (Number(next) < 0 ? 'Budget must be non-negative' : null),
    },
  ],
  getContextMenuItems: ({ row }) => [
    { id: 'inspect', label: \`Inspect \${row.project}\`, onSelect: () => alert(JSON.stringify(row)) },
  ],
});`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { PallattuTableView } from '@pallattu/react/table';

export function ProjectsGrid({ rows, columns }: { rows: Record<string, unknown>[]; columns: any[] }) {
  return (
    <div style={{ height: 300 }}>
      <PallattuTableView rows={rows} rowKey="id" editable columns={columns} />
    </div>
  );
}`,
  },
  'standalone-derived-table': {
    ts: `// npm install @pallattu/table
import { PallattuTable } from '@pallattu/table';

const marginGetter = (row: Record<string, unknown>) => {
  const rev = Number(row.revenue);
  const cost = Number(row.cost);
  return Number.isFinite(rev) && rev > 0 ? (rev - cost) / rev : null;
};

new PallattuTable(document.getElementById('standalone-derived-table')!, {
  rows,
  rowKey: 'id',
  columnFilters: true,
  pinnedTotals: true,
  columns: [
    { key: 'account', label: 'Account', aggFunc: 'countDistinct' },
    { key: 'revenue', label: 'Revenue', valueFormat: 'currency', aggFunc: 'sum' },
    { key: 'marginAvg', label: 'Row Avg Margin', valueGetter: marginGetter, valueFormat: { type: 'percent', decimals: 1 }, aggFunc: 'avg' },
    {
      key: 'marginWeighted',
      label: 'Weighted Margin',
      valueGetter: marginGetter,
      valueFormat: { type: 'percent', decimals: 1 },
      aggFunc: (groupRows) => {
        const rev = groupRows.reduce((s, r) => s + Number(r.revenue || 0), 0);
        const profit = groupRows.reduce((s, r) => s + (Number(r.revenue || 0) - Number(r.cost || 0)), 0);
        return rev > 0 ? profit / rev : null;
      },
    },
  ],
});`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { PallattuTableView } from '@pallattu/react/table';
import type { TableColumn } from '@pallattu/table';

export function DerivedMarginGrid({ rows, columns }: { rows: Record<string, unknown>[]; columns: TableColumn[] }) {
  return (
    <div style={{ height: 300 }}>
      <PallattuTableView rows={rows} rowKey="id" columnFilters pinnedTotals columns={columns} />
    </div>
  );
}`,
  },
  'standalone-filters-headers-table': {
    ts: `// npm install @pallattu/table
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('standalone-filters-headers-table')!, {
  rows,
  rowKey: 'id',
  searchable: true,
  columnFilters: true,
  filterPopovers: true,
  headerMenus: true,
  columnDragReorder: true,
  pinnedTotals: true,
  columns: [
    { key: 'id', label: 'ID', width: 76, pinned: 'left', headerTooltip: 'Unique account record ID' },
    { key: 'account', label: 'Account Name', width: 170, filterType: 'text', wrapHeaderText: true },
    { key: 'region', label: 'Sales Region', width: 130, filterType: 'set' },
    { key: 'arr', label: 'ARR', width: 140, align: 'right', filterType: 'number', valueFormat: 'currency', aggFunc: 'sum' },
    { key: 'closeDate', label: 'Close Date', width: 120, filterType: 'date' },
  ],
});

table.downloadXlsx('filtered-accounts.xlsx', {
  scope: 'filtered',
  includeTotals: true,
  freezeHeader: true,
  autoFilter: true,
  columnWidths: true,
});`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { PallattuTableView } from '@pallattu/react/table';
import type { TableColumn } from '@pallattu/table';

export function FilterableAccountsGrid({ rows, columns }: { rows: Record<string, unknown>[]; columns: TableColumn[] }) {
  return (
    <div style={{ height: 320 }}>
      <PallattuTableView
        rows={rows}
        rowKey="id"
        searchable
        columnFilters
        filterPopovers
        headerMenus
        columnDragReorder
        pinnedTotals
        columns={columns}
      />
    </div>
  );
}`,
  },
  'standalone-rich-editors-table': {
    ts: `// npm install @pallattu/table
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('standalone-rich-editors-table')!, {
  rows,
  rowKey: 'id',
  editable: true,
  editMode: 'immediate',
  typeToEdit: true,
  enterNavigatesVertically: true,
  singleClickEdit: false,
  columns: [
    { key: 'id', label: 'ID', width: 72, editable: false },
    { key: 'region', label: 'Region', width: 145, editor: 'autocomplete', editorOptions: ['North', 'South', 'East', 'West'] },
    { key: 'tags', label: 'Tags', width: 165, editor: 'multiselect', editorOptions: ['Enterprise', 'Mid-Market', 'SMB', 'Cloud'] },
    { key: 'notes', label: 'Notes', width: 175, editor: 'textarea' },
    {
      key: 'budget',
      label: 'Budget',
      width: 135,
      editor: 'number',
      valueGetter: (row) => (row.meta as { budget?: number })?.budget ?? 0,
      valueParser: (raw) => (raw.trim().toLowerCase().endsWith('k') ? Number(raw.trim().slice(0, -1)) * 1000 : Number(raw)),
      valueSetter: (row, next) => ({ ...row, meta: { ...(row.meta as Record<string, unknown>), budget: next } }),
    },
  ],
});`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { PallattuTableView } from '@pallattu/react/table';
import type { TableColumn } from '@pallattu/table';

export function RichEditorsGrid({ rows, columns }: { rows: Record<string, unknown>[]; columns: TableColumn[] }) {
  return (
    <div style={{ height: 320 }}>
      <PallattuTableView
        rows={rows}
        rowKey="id"
        editable
        editMode="immediate"
        typeToEdit
        enterNavigatesVertically
        columns={columns}
      />
    </div>
  );
}`,
  },
  'standalone-row-crud-table': {
    ts: `// npm install @pallattu/table
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('standalone-row-crud-table')!, {
  rows,
  rowKey: 'id',
  selectable: true,
  editable: true,
  editMode: 'row',
  rowDragReorder: true,
  allowRowAdd: true,
  allowRowDelete: true,
  pinnedBottomRows: [{ id: 'BENCHMARK', owner: 'Team Benchmark', stage: 'Target', priority: 'High', quota: 115000 }],
  emptyOverlayRenderer: () => {
    const el = document.createElement('div');
    el.textContent = 'No records match your search.';
    return el;
  },
  columns,
});`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { PallattuTableView } from '@pallattu/react/table';
import type { TableColumn } from '@pallattu/table';

export function RowCrudGrid({ rows, columns }: { rows: Record<string, unknown>[]; columns: TableColumn[] }) {
  return (
    <div style={{ height: 320 }}>
      <PallattuTableView
        rows={rows}
        rowKey="id"
        selectable
        editable
        editMode="row"
        rowDragReorder
        allowRowAdd
        allowRowDelete
        columns={columns}
      />
    </div>
  );
}`,
  },
  'standalone-workspace-table': {
    ts: `// npm install @pallattu/table
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('standalone-workspace-table')!, {
  rows,
  rowKey: 'id',
  selectable: true,
  columnFilters: true,
  groupPanel: true,
  groupDisplayType: 'singleColumn',
  groupIncludeFooter: true,
  pinnedTotals: true,
  enableCellChangeFlash: true,
  sideBar: { panels: ['columns', 'filters', 'pivot'], defaultPanel: 'columns' },
  statusBar: true,
  columns: [
    { key: 'id', label: 'ID', width: 78, pinned: 'left' },
    { key: 'account', label: 'Account', width: 155 },
    { key: 'region', label: 'Region', width: 100, filterType: 'set' },
    { key: 'mrr', label: 'MRR', width: 105, align: 'right', valueFormat: 'currency', aggFunc: 'sum', enableCellChangeFlash: true },
    { key: 'trend', label: 'Area Trend', width: 108, sparkline: { type: 'area' } },
    { key: 'delta', label: 'Delta Bars', width: 108, sparkline: { type: 'bar' } },
    { key: 'volume', label: 'Line Vol', width: 108, sparkline: { type: 'line' } },
  ],
});

void table.applyTransactionAsync({ update: [{ id: 'W-101', mrr: 15250 }] });`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { PallattuTableView } from '@pallattu/react/table';
import type { TableColumn } from '@pallattu/table';

export function WorkspacePanelsGrid({ rows, columns }: { rows: Record<string, unknown>[]; columns: TableColumn[] }) {
  return (
    <div style={{ height: 400 }}>
      <PallattuTableView
        rows={rows}
        rowKey="id"
        selectable
        columnFilters
        groupPanel
        groupIncludeFooter
        pinnedTotals
        enableCellChangeFlash
        sideBar
        statusBar
        columns={columns}
      />
    </div>
  );
}`,
  },
  'standalone-spanning-table': {
    ts: `// npm install @pallattu/table
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('standalone-spanning-table')!, {
  rows,
  rowKey: 'id',
  autoRowHeight: true,
  detailRowHeight: 92,
  columns: [
    { key: 'department', label: 'Department', width: 115, pinned: 'left', rowSpan: (row) => Number(row.rowSpanCount ?? 1) },
    { key: 'description', label: 'Description', width: 240, wrapText: true, colSpan: (row) => (row.isBanner ? 2 : 1) },
    { key: 'owner', label: 'Owner', width: 100 },
    { key: 'status', label: 'Status', width: 100 },
  ],
  detailRenderer: (row) => {
    const el = document.createElement('div');
    el.textContent = \`Detail for \${row.id}: \${row.description}\`;
    return el;
  },
});`,
    react: `// npm install @pallattu/table @pallattu/react react react-dom
import { PallattuTableView } from '@pallattu/react/table';
import type { TableColumn } from '@pallattu/table';

export function SpanningGrid({ rows, columns }: { rows: Record<string, unknown>[]; columns: TableColumn[] }) {
  return (
    <div style={{ height: 320 }}>
      <PallattuTableView rows={rows} rowKey="id" autoRowHeight detailRowHeight={92} columns={columns} />
    </div>
  );
}`,
  },
  'standalone-transport-cache': {
    ts: `// npm install @pallattu/transport
import { createTransport, createTransportCache, fetchJson } from '@pallattu/transport';

const cache = createTransportCache({
  ttlMs: 30_000,
  staleWhileRevalidateMs: 60_000,
  maxEntries: 100,
});

const apiFetch = createTransport({
  baseUrl: 'https://api.example.com/v1',
  cache,
  dedupe: true,
});

// Fresh within 30s; stale + background refresh up to 90s
const orders = await fetchJson(apiFetch, '/orders');

// Clear matching entries after a write
await fetchJson(apiFetch, '/orders/101', { method: 'PATCH', body: { status: 'closed' } });
cache.invalidate('/orders');`,
  },
  'standalone-transport-dedupe': {
    ts: `// npm install @pallattu/transport
import { composeFetch, fetchJson, withConcurrencyLimit, withDedupe } from '@pallattu/transport';

const apiFetch = composeFetch(
  globalThis.fetch,
  withDedupe(),
  withConcurrencyLimit({ maxConcurrent: 4, maxQueue: 32 })
);

// 4 identical GETs coalesce into 1 upstream request; distinct URLs cap at 4 in-flight
const results = await Promise.all([
  fetchJson(apiFetch, '/metrics'),
  fetchJson(apiFetch, '/metrics'),
  fetchJson(apiFetch, '/orders?page=1'),
  fetchJson(apiFetch, '/orders?page=2'),
]);`,
  },
  'standalone-transport-retry': {
    ts: `// npm install @pallattu/transport
import { createTransport, fetchJson, isTransportError } from '@pallattu/transport';

const apiFetch = createTransport({
  retry: { maxRetries: 2, baseDelayMs: 250, respectRetryAfter: true },
  timeoutMs: 8000,
});

try {
  const health = await fetchJson(apiFetch, '/health');
  console.log(health);
} catch (err) {
  if (isTransportError(err)) {
    console.error(err.code, err.status, err.retryAfterMs);
  }
}`,
  },
  'standalone-transport-stream': {
    ts: `// npm install @pallattu/transport
import { connectStreamToSink, createTransport, streamNdjson, streamSse } from '@pallattu/transport';

const apiFetch = createTransport({ baseUrl: 'https://api.example.com/v1' });

const sub = connectStreamToSink(
  (signal) =>
    streamSse(apiFetch, '/telemetry/sse', {
      method: 'POST',
      body: { topic: 'orders-throughput' },
      signal,
      parseData: (raw) => JSON.parse(raw),
      heartbeatTimeoutMs: 15_000,
      reconnect: { maxRetries: 5 },
    }),
  {
    batchWindowMs: 50,
    maxBatchSize: 25,
    onBatch: (events) => console.log('Batch:', events.length),
  }
);

for await (const row of streamNdjson(apiFetch, '/exports/orders.ndjson')) {
  console.log(row);
}`,
  },
  'standalone-ingest-wizard': {
    ts: `// npm install @pallattu/ingest
import { PallattuIngest, type IngestSchema } from '@pallattu/ingest';

const schema: IngestSchema = {
  fields: [
    { key: 'orderId', label: 'Order ID', type: 'string', required: true, unique: true, aliases: ['Order #'] },
    { key: 'amount', label: 'Amount', type: 'number', required: true, min: 0, aliases: ['Total ($)'] },
    { key: 'orderDate', label: 'Order Date', type: 'date', required: true },
  ],
};

const wizard = new PallattuIngest(document.getElementById('ingest-host')!, {
  schema,
  batchSize: 200,
  onCommit: async ({ rows, signal }) => {
    const res = await fetch('/api/orders/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rows }),
      signal,
    });
    return res.json();
  },
});`,
    react: `// npm install @pallattu/ingest @pallattu/react react react-dom
import { useRef } from 'react';
import { PallattuIngestView } from '@pallattu/react/ingest';
import type { IngestSchema, PallattuIngest } from '@pallattu/ingest';

const schema: IngestSchema = {
  fields: [
    { key: 'orderId', label: 'Order ID', type: 'string', required: true, unique: true, aliases: ['Order #'] },
    { key: 'amount', label: 'Amount', type: 'number', required: true, min: 0, aliases: ['Total ($)'] },
    { key: 'orderDate', label: 'Order Date', type: 'date', required: true },
  ],
};

export function OrdersImporter() {
  const ref = useRef<PallattuIngest | null>(null);
  return (
    <PallattuIngestView
      ref={ref}
      schema={schema}
      batchSize={200}
      onCommit={async ({ rows, signal }) => {
        const res = await fetch('/api/orders/import', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ rows }),
          signal,
        });
        return res.json();
      }}
    />
  );
}`,
  },
  'standalone-ingest-headless': {
    ts: `// npm install @pallattu/ingest
import {
  autoMapColumns,
  exportFailedRowsCsv,
  parseDelimitedText,
  validateIngestRows,
} from '@pallattu/ingest';

const table = parseDelimitedText(csvText);
const mapping = autoMapColumns(table.headers, schema);
const validation = await validateIngestRows(table, mapping, schema);
if (validation.invalidCount > 0) {
  const errorCsv = exportFailedRowsCsv(validation);
  console.log(errorCsv);
}`,
  },
  'standalone-ingest-wc': {
    ts: `// Declarative HTML + <pallattu-ingest> Web Component
import { registerPallattuIngestElement } from '@pallattu/ingest';

registerPallattuIngestElement();

const el = document.querySelector('pallattu-ingest')!;
el.addEventListener('pi-complete', (ev) => {
  console.log('Accepted rows:', ev.detail.result.acceptedRowIndexes.length);
});`,
  },
  'export-panel-mount': {
    ts: `// npm install @pallattu/export
import { PallattuExport, createExportDocument } from '@pallattu/export';

const doc = createExportDocument({
  title: 'Quarterly Revenue & Margin Pack',
  page: { pdfSize: 'letter', slideAspect: '16:9', showPageNumbers: true },
  sections: [{ title: 'Summary', blocks: [{ type: 'kpiRow', items: [{ label: 'Revenue', value: '$4.2M', delta: '+14%', tone: 'positive' }] }] }],
});

new PallattuExport(document.getElementById('export-panel-mount')!, {
  document: doc,
  defaultFormat: 'pptx',
  onPrintPreview: (html) => {
    document.getElementById('preview')!.setAttribute('srcdoc', html);
  },
});`,
  },
  'export-adapter-mount': {
    ts: `import { buildExportDocumentFromDeckSnapshot } from '@pallattu/export';
import { exportPptx } from '@pallattu/export/pptx';

const doc = buildExportDocumentFromDeckSnapshot({
  title: 'Sales Operations Overview',
  activeFilters: [{ field: 'region', label: 'Region', value: 'North America' }],
  widgets: [
    { id: 'kpi-1', title: 'Pipeline', type: 'kpi', position: { x: 0, y: 0, w: 4, h: 2 }, kpi: { value: '$14.8M', delta: '+18%', tone: 'positive' } },
  ],
});
const pptx = exportPptx(doc);`,
  },
  'export-wc-mount': {
    ts: `import { registerPallattuExportElement } from '@pallattu/export';

registerPallattuExportElement();
// <pallattu-export format="pdf"><script type="application/json">{ ... }</script></pallattu-export>`,
  },
  'standalone-canvas-plot': {
    ts: `// Compose only scatter + canvas plot interceptor; PallattuChart from '@pallattu/charts' also supported.
import { createChart, scatterChartRenderers } from '@pallattu/charts/scatter';
import { canvasPlotInterceptor } from '@pallattu/charts/canvas';

const chart = createChart(
  document.getElementById('standalone-canvas-plot')!,
  {
    type: 'scatter',
    renderer: 'auto', // switches to HiDPI <canvas> above 5,000 points with accessible SVG axes & tooltips
    canvasThreshold: 5000,
    xField: 'x',
    series: [{ key: 'signal', label: 'Sensor A', color: '#2563eb' }],
    data: points100k,
  },
  { renderers: scatterChartRenderers, interceptors: [canvasPlotInterceptor] }
);`,
    react: `import { PallattuChartView } from '@pallattu/react/charts';

export function HighDensityPlot({ data }: { data: Record<string, unknown>[] }) {
  return (
    <PallattuChartView
      type="scatter"
      renderer="canvas"
      xField="x"
      series={[{ key: 'signal', label: 'Sensor A', color: '#2563eb' }]}
      data={data}
    />
  );
}`,
  },
  'standalone-conditional-format-table': {
    ts: `// npm install @pallattu/table
import { PallattuTable } from '@pallattu/table';

const table = new PallattuTable(document.getElementById('standalone-conditional-format-table')!, {
  rows,
  rowKey: 'id',
  conditionalFormats: [
    { id: 'high-rev', kind: 'highlight', columnKey: 'revenue', operator: 'gte', value: 80000, style: { backgroundColor: '#dcfce7', textColor: '#166534', bold: true } },
    { id: 'rev-scale', kind: 'colorScale', columnKey: 'revenue', colors: ['#fee2e2', '#fef3c7', '#bbf7d0'] },
    { id: 'growth-arrows', kind: 'iconSet', columnKey: 'growth', iconSet: 'arrows', thresholds: [0, 12] },
  ],
  columns: [
    { key: 'id', label: 'ID', width: 84 },
    { key: 'account', label: 'Account', width: 190 },
    { key: 'revenue', label: 'Revenue', align: 'right', valueFormat: 'currency' },
    { key: 'growth', label: 'Growth (%)', align: 'right' },
  ],
});
table.downloadXlsx('conditional-formatting-demo.xlsx');`,
  },
  'export-native-chart-mount': {
    ts: `// npm install @pallattu/export
import { createExportDocument } from '@pallattu/export';
import { downloadPptx } from '@pallattu/export/pptx';
import { downloadPdfAsync } from '@pallattu/export/pdf';

const doc = createExportDocument({
  title: 'Executive Chart & Unicode Brief',
  sections: [{
    title: 'Native Chart Output',
    blocks: [{
      type: 'chart',
      chartType: 'column',
      categories: ['Q1', 'Q2', 'Q3', 'Q4'],
      series: [{ name: 'Bookings', values: [420, 560, 690, 840], color: '#2563eb' }],
    }],
  }],
});

downloadPptx(doc, { slideAspect: '16:9' });
await downloadPdfAsync(doc, { fonts: [{ family: 'CustomTTF', data: ttfBytes }] });`,
  },
  'standalone-layout': {
    ts: `import { GridInteractionController } from '@pallattu/layout';

new GridInteractionController({
  container: document.getElementById('standalone-layout')!,
  metrics: { columns: 12, rowHeight: 76, gap: 12 },
  getItems: () => items,
  onPreview: (next) => applyPositions(next),
  onCommit: (next) => {
    items = next;
    applyPositions(next);
  },
});`,
  },
};

function createCodePanel(snippet: DemoCodeSnippet): HTMLElement {
  const panel = document.createElement('div');
  panel.className = 'card-code-panel';
  panel.hidden = true;

  const bar = document.createElement('div');
  bar.className = 'card-code-bar';

  const tabsWrap = document.createElement('div');
  tabsWrap.className = 'card-code-tabs';

  let activeLang: 'ts' | 'react' = 'ts';

  const tsBtn = document.createElement('button');
  tsBtn.type = 'button';
  tsBtn.className = 'card-code-tab active';
  tsBtn.textContent = 'TypeScript';
  tabsWrap.appendChild(tsBtn);

  let reactBtn: HTMLButtonElement | null = null;
  if (snippet.react) {
    reactBtn = document.createElement('button');
    reactBtn.type = 'button';
    reactBtn.className = 'card-code-tab';
    reactBtn.textContent = 'React';
    tabsWrap.appendChild(reactBtn);
  }

  const copyBtn = document.createElement('button');
  copyBtn.type = 'button';
  copyBtn.className = 'demo-btn';
  copyBtn.textContent = 'Copy';

  bar.append(tabsWrap, copyBtn);

  const pre = document.createElement('pre');
  const code = document.createElement('code');
  code.textContent = snippet.ts;
  pre.appendChild(code);

  tsBtn.addEventListener('click', () => {
    activeLang = 'ts';
    tsBtn.classList.add('active');
    reactBtn?.classList.remove('active');
    code.textContent = snippet.ts;
  });

  reactBtn?.addEventListener('click', () => {
    if (!snippet.react) return;
    activeLang = 'react';
    reactBtn?.classList.add('active');
    tsBtn.classList.remove('active');
    code.textContent = snippet.react;
  });

  copyBtn.addEventListener('click', async () => {
    const text = activeLang === 'react' && snippet.react ? snippet.react : snippet.ts;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard may be unavailable in non-HTTPS contexts
    }
    copyBtn.textContent = 'Copied!';
    setTimeout(() => {
      copyBtn.textContent = 'Copy';
    }, 1400);
  });

  panel.append(bar, pre);
  return panel;
}

/**
 * Attaches an inline `</> Code` toggle button and copyable TypeScript/React code panel
 * to every demo card and to the Full Studio toolbar.
 */
export function attachDemoCodeDrawers(): void {
  for (const [mountId, snippet] of Object.entries(DEMO_CODE_SNIPPETS)) {
    const mountEl = document.getElementById(mountId);
    if (!mountEl) continue;

    // Special case: Full Studio has a top playground-controls bar instead of a .demo-card wrapper
    if (mountId === 'deck-mount') {
      const studioPanel = document.getElementById('tab-studio');
      const controlsBar = document.querySelector('.playground-controls');
      if (!studioPanel || !controlsBar) continue;

      const panel = createCodePanel(snippet);
      panel.id = 'studio-code-panel';
      panel.style.marginTop = '12px';

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.id = 'btn-studio-code';
      toggleBtn.setAttribute('data-code-toggle', mountId);
      toggleBtn.setAttribute('aria-expanded', 'false');
      toggleBtn.textContent = '</> Code';
      toggleBtn.addEventListener('click', () => {
        const nextOpen = panel.hidden;
        panel.hidden = !nextOpen;
        toggleBtn.setAttribute('aria-expanded', String(nextOpen));
      });
      controlsBar.appendChild(toggleBtn);
      mountEl.insertAdjacentElement('afterend', panel);
      continue;
    }

    const card = mountEl.closest<HTMLElement>('.demo-card');
    const header = card?.querySelector<HTMLElement>('.demo-card-header');
    if (!card || !header) continue;

    const panel = createCodePanel(snippet);
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'demo-btn card-code-toggle';
    toggleBtn.setAttribute('data-code-toggle', mountId);
    toggleBtn.setAttribute('aria-expanded', 'false');
    toggleBtn.textContent = '</> Code';
    toggleBtn.addEventListener('click', () => {
      const nextOpen = panel.hidden;
      panel.hidden = !nextOpen;
      toggleBtn.setAttribute('aria-expanded', String(nextOpen));
    });

    header.appendChild(toggleBtn);
    card.appendChild(panel);
  }
}
