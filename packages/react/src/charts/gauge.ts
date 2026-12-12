import { gaugeChartRenderers } from '@pallattu/charts/gauge';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type GaugeChartViewProps = VariantFamilyChartViewProps<'gauge'>;

export const GaugeChartView = createFamilyChartView(
  'gauge',
  gaugeChartRenderers,
  'GaugeChartView'
);
