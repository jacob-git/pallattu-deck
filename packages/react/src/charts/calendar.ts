import { calendarChartRenderers } from '@pallattu/charts/calendar';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type CalendarHeatmapChartViewProps = VariantFamilyChartViewProps<'calendarHeatmap'>;

export const CalendarHeatmapChartView = createFamilyChartView(
  'calendarHeatmap',
  calendarChartRenderers,
  'CalendarHeatmapChartView'
);
