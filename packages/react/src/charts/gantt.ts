import { ganttChartRenderers } from '@pallattu/charts/gantt';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type GanttChartViewProps = VariantFamilyChartViewProps<'gantt'>;

export const GanttChartView = createFamilyChartView(
  'gantt',
  ganttChartRenderers,
  'GanttChartView'
);
