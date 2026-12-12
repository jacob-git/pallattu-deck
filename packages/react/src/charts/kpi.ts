import { kpiChartRenderers } from '@pallattu/charts/kpi';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type KpiCardViewProps = VariantFamilyChartViewProps<'kpi'>;

export const KpiCardView = createFamilyChartView('kpi', kpiChartRenderers, 'KpiCardView');
