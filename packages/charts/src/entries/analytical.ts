import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import {
  renderBoxPlotChart,
  renderBubbleChart,
  renderHeatmapChart,
  renderHistogramChart,
  renderWaterfallChart,
} from '../render-analytical.js';
import type { ChartOptions } from '../types.js';

export const analyticalChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'histogram',
    render: ({ ctx, data, width, height }) => renderHistogramChart(ctx, data, width, height),
  },
  {
    type: 'bubble',
    render: ({ ctx, data, width, height }) => renderBubbleChart(ctx, data, width, height),
  },
  {
    type: 'heatmap',
    render: ({ ctx, data, width, height }) => renderHeatmapChart(ctx, data, width, height),
  },
  {
    type: 'waterfall',
    render: ({ ctx, data, width, height }) => renderWaterfallChart(ctx, data, width, height),
  },
  {
    type: 'boxPlot',
    render: ({ ctx, data, width, height }) => renderBoxPlotChart(ctx, data, width, height),
  },
];

export function createHistogramChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'histogram' },
    { renderers: analyticalChartRenderers }
  );
}

export function createBubbleChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'bubble' },
    { renderers: analyticalChartRenderers }
  );
}

export function createHeatmapChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'heatmap' },
    { renderers: analyticalChartRenderers }
  );
}

export function createWaterfallChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'waterfall' },
    { renderers: analyticalChartRenderers }
  );
}

export function createBoxPlotChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'boxPlot' },
    { renderers: analyticalChartRenderers }
  );
}

export {
  computeBoxPlotStats,
  computeHistogramBins,
  computeWaterfallSteps,
  type BoxPlotGroupStats,
  type HistogramBin,
  type WaterfallStep,
} from '../stats.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { ChartOptions, ChartState } from '../types.js';
