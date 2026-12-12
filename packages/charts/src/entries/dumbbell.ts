import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderDumbbellChart } from '../render-dumbbell.js';
import type { ChartOptions } from '../types.js';

export const dumbbellChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'dumbbell',
    render: ({ ctx, data, width, height }) => renderDumbbellChart(ctx, data, width, height),
  },
];

export function createDumbbellChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'dumbbell' },
    { renderers: dumbbellChartRenderers }
  );
}

export {
  computeDumbbellLayout,
  type DumbbellLayoutResult,
  type DumbbellRowItem,
} from '../dumbbell.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { ChartDumbbellOptions, ChartOptions, ChartState } from '../types.js';
