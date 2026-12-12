import { dumbbellChartRenderers } from '@pallattu/charts/dumbbell';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type DumbbellChartViewProps = VariantFamilyChartViewProps<'dumbbell'>;

export const DumbbellChartView = createFamilyChartView(
  'dumbbell',
  dumbbellChartRenderers,
  'DumbbellChartView'
);
