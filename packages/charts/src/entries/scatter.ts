import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderScatterChart } from '../render-scatter.js';
import type { ChartOptions } from '../types.js';

export const scatterChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'scatter',
    render: ({ ctx, data, width, height }) => renderScatterChart(ctx, data, width, height),
  },
];

export function createScatterChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'scatter' },
    { renderers: scatterChartRenderers }
  );
}

export {
  computeLinearRegression,
  type LinearRegressionResult,
} from '../scales.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { ChartOptions, ChartPointSelectionEvent, ChartState } from '../types.js';
