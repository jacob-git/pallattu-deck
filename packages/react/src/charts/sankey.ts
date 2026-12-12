import { sankeyChartRenderers } from '@pallattu/charts/sankey';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type SankeyChartViewProps = VariantFamilyChartViewProps<'sankey'>;

export const SankeyChartView = createFamilyChartView(
  'sankey',
  sankeyChartRenderers,
  'SankeyChartView'
);
