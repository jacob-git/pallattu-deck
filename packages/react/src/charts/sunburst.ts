import { sunburstChartRenderers } from '@pallattu/charts/sunburst';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type SunburstChartViewProps = VariantFamilyChartViewProps<'sunburst'>;

export const SunburstChartView = createFamilyChartView(
  'sunburst',
  sunburstChartRenderers,
  'SunburstChartView'
);
