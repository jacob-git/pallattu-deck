import { radarChartRenderers } from '@pallattu/charts/radar';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type RadarChartViewProps = VariantFamilyChartViewProps<'radar'>;

export const RadarChartView = createFamilyChartView(
  'radar',
  radarChartRenderers,
  'RadarChartView'
);
