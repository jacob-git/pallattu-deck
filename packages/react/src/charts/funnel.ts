import { funnelChartRenderers } from '@pallattu/charts/funnel';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type FunnelChartViewProps = VariantFamilyChartViewProps<'funnel'>;

export const FunnelChartView = createFamilyChartView(
  'funnel',
  funnelChartRenderers,
  'FunnelChartView'
);
