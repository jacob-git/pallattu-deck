import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderGaugeChart } from '../render-gauge.js';
import type { ChartOptions } from '../types.js';

export const gaugeChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'gauge',
    allowEmptyData: (options) =>
      typeof options.gauge?.value === 'number' && Number.isFinite(options.gauge.value),
    render: ({ ctx, data, width, height }) => renderGaugeChart(ctx, data, width, height),
  },
];

export function createGaugeChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'gauge' },
    { renderers: gaugeChartRenderers }
  );
}

export {
  DEFAULT_GAUGE_BAND_COLORS,
  computeGaugeLayout,
  describeArcRingPath,
  polarToCartesian,
  type GaugeLayoutSummary,
  type GaugePoint,
  type ResolvedGaugeBand,
} from '../gauge.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { ChartGaugeOptions, ChartOptions, ChartState, GaugeBandSpec } from '../types.js';
