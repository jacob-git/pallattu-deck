import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderRadarChart } from '../render-radar.js';
import type { ChartOptions } from '../types.js';

export const radarChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'radar',
    render: ({ ctx, data, width, height }) => renderRadarChart(ctx, data, width, height),
  },
];

export function createRadarChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'radar' },
    { renderers: radarChartRenderers }
  );
}

export {
  computeRadarLayout,
  type RadarAxisSpoke,
  type RadarLayoutResult,
  type RadarRing,
  type RadarSeriesPolygon,
  type RadarSeriesVertex,
} from '../radar.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { ChartOptions, ChartRadarOptions, ChartState } from '../types.js';
