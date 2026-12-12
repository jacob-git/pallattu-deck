import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderGanttChart } from '../render-gantt.js';
import type { ChartOptions } from '../types.js';

export const ganttChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'gantt',
    render: ({ ctx, data, width, height }) => renderGanttChart(ctx, data, width, height),
  },
];

export function createGanttChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'gantt' },
    { renderers: ganttChartRenderers }
  );
}

export {
  computeGanttLayout,
  formatGanttDuration,
  parseGanttTimeMs,
  type GanttAxisTick,
  type GanttBarItem,
  type GanttLayoutSummary,
} from '../gantt.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { ChartGanttOptions, ChartOptions, ChartState } from '../types.js';
