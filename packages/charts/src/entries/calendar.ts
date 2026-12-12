import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderCalendarHeatmapChart } from '../render-calendar-heatmap.js';
import type { ChartOptions } from '../types.js';

export const calendarChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'calendarHeatmap',
    render: ({ ctx, data, width, height }) => renderCalendarHeatmapChart(ctx, data, width, height),
  },
];

export function createCalendarHeatmapChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'calendarHeatmap' },
    { renderers: calendarChartRenderers }
  );
}

export {
  computeCalendarHeatmapLayout,
  parseCalendarDateKey,
  type CalendarDayCell,
  type CalendarHeatmapLayoutResult,
  type CalendarMonthLabel,
} from '../calendar-heatmap.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { ChartCalendarHeatmapOptions, ChartOptions, ChartState } from '../types.js';
