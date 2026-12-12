import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderHorizontalBarChart } from '../render-horizontal-bar.js';
import type { ChartOptions } from '../types.js';

export type HorizontalBarType =
  | 'horizontalBar'
  | 'horizontalStackedBar'
  | 'horizontalNormalizedStackedBar'
  | 'divergingBar';

export const horizontalBarChartRenderers: readonly ChartRendererEntry[] = (
  [
    'horizontalBar',
    'horizontalStackedBar',
    'horizontalNormalizedStackedBar',
    'divergingBar',
  ] as const
).map((type) => ({
  type,
  render: ({ ctx, data, width, height }) => renderHorizontalBarChart(ctx, data, width, height),
}));

export function createHorizontalBarChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'> & { type?: HorizontalBarType }
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: options.type ?? 'horizontalBar' },
    { renderers: horizontalBarChartRenderers }
  );
}

export function createDivergingBarChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'divergingBar' },
    { renderers: horizontalBarChartRenderers }
  );
}

export {
  computeHorizontalBarLayout,
  resolveHorizontalBarMode,
  type HorizontalBarLayoutResult,
  type HorizontalBarMode,
  type HorizontalBarSegment,
} from '../horizontal-bar.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { ChartDivergingBarOptions, ChartOptions, ChartState } from '../types.js';
