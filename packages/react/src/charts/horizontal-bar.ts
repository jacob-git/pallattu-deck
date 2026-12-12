import { horizontalBarChartRenderers, type HorizontalBarType } from '@pallattu/charts/horizontal-bar';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type HorizontalBarChartViewProps = VariantFamilyChartViewProps<HorizontalBarType>;
export type DivergingBarChartViewProps = VariantFamilyChartViewProps<'divergingBar'>;

export const HorizontalBarChartView = createFamilyChartView<HorizontalBarType>(
  'horizontalBar',
  horizontalBarChartRenderers,
  'HorizontalBarChartView'
);

export const DivergingBarChartView = createFamilyChartView(
  'divergingBar',
  horizontalBarChartRenderers,
  'DivergingBarChartView'
);
