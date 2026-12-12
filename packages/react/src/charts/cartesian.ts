import { cartesianChartRenderers } from '@pallattu/charts/cartesian';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type BarChartViewProps = VariantFamilyChartViewProps<
  'bar' | 'stackedBar' | 'normalizedStackedBar'
>;
export type LineChartViewProps = VariantFamilyChartViewProps<'line'>;
export type AreaChartViewProps = VariantFamilyChartViewProps<
  'area' | 'stackedArea' | 'normalizedStackedArea'
>;
export type ComboChartViewProps = VariantFamilyChartViewProps<'combo'>;

export const BarChartView = createFamilyChartView<
  'bar' | 'stackedBar' | 'normalizedStackedBar'
>('bar', cartesianChartRenderers, 'BarChartView');

export const LineChartView = createFamilyChartView('line', cartesianChartRenderers, 'LineChartView');

export const AreaChartView = createFamilyChartView<
  'area' | 'stackedArea' | 'normalizedStackedArea'
>('area', cartesianChartRenderers, 'AreaChartView');

export const ComboChartView = createFamilyChartView(
  'combo',
  cartesianChartRenderers,
  'ComboChartView'
);
