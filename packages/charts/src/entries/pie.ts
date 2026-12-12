import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderPieOrDonutChart } from '../render-pie.js';
import type { ChartOptions } from '../types.js';

export type PieChartOptions = Omit<ChartOptions, 'type'>;

export const pieChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'pie',
    render: ({ ctx, data, width, height }) =>
      renderPieOrDonutChart(ctx, data, width, height, false),
  },
  {
    type: 'donut',
    render: ({ ctx, data, width, height }) =>
      renderPieOrDonutChart(ctx, data, width, height, true),
  },
];

/** Mounts a standalone pie chart bundling only core + pie renderer. */
export function createPieChart(
  container: HTMLElement,
  options: PieChartOptions
): PallattuChartCore {
  return createChart(container, { ...options, type: 'pie' }, { renderers: pieChartRenderers });
}

/** Mounts a standalone donut chart bundling only core + pie/donut renderer. */
export function createDonutChart(
  container: HTMLElement,
  options: PieChartOptions
): PallattuChartCore {
  return createChart(container, { ...options, type: 'donut' }, { renderers: pieChartRenderers });
}

export type { ChartOptions, ChartSelectEvent, ChartState } from '../types.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
