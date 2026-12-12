import { pieChartRenderers } from '@pallattu/charts/pie';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type PieChartViewProps = VariantFamilyChartViewProps<'pie'>;
export type DonutChartViewProps = VariantFamilyChartViewProps<'donut'>;

export const PieChartView = createFamilyChartView('pie', pieChartRenderers, 'PieChartView');
export const DonutChartView = createFamilyChartView('donut', pieChartRenderers, 'DonutChartView');
