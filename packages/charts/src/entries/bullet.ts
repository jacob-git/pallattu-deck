import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderBulletChart } from '../render-bullet.js';
import type { ChartOptions } from '../types.js';

export const bulletChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'bullet',
    render: ({ ctx, data, width, height }) => renderBulletChart(ctx, data, width, height),
  },
];

export function createBulletChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'bullet' },
    { renderers: bulletChartRenderers }
  );
}

export {
  computeBulletLayout,
  DEFAULT_BULLET_BAND_COLORS,
  type BulletRow,
  type BulletScaleSummary,
  type ResolvedBulletBand,
} from '../bullet.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { BulletBandSpec, ChartBulletOptions, ChartOptions, ChartState } from '../types.js';
