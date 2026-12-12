import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderSunburstChart } from '../render-sunburst.js';
import type { ChartOptions } from '../types.js';

export const sunburstChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'sunburst',
    render: ({ ctx, data, width, height }) => renderSunburstChart(ctx, data, width, height),
  },
];

export function createSunburstChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'sunburst' },
    { renderers: sunburstChartRenderers }
  );
}

export {
  computeSunburstLayout,
  type SunburstArcItem,
  type SunburstLayoutResult,
  type SunburstRootLegendItem,
} from '../sunburst.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { ChartOptions, ChartState, ChartSunburstOptions } from '../types.js';
