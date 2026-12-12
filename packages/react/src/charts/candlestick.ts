import { candlestickChartRenderers } from '@pallattu/charts/candlestick';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type CandlestickChartViewProps = VariantFamilyChartViewProps<'candlestick'>;

export const CandlestickChartView = createFamilyChartView(
  'candlestick',
  candlestickChartRenderers,
  'CandlestickChartView'
);
