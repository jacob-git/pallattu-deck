import { scatterChartRenderers } from '@pallattu/charts/scatter';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type ScatterChartViewProps = VariantFamilyChartViewProps<'scatter'>;

export const ScatterChartView = createFamilyChartView(
  'scatter',
  scatterChartRenderers,
  'ScatterChartView'
);
