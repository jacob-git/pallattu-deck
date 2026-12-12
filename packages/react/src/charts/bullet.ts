import { bulletChartRenderers } from '@pallattu/charts/bullet';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type BulletChartViewProps = VariantFamilyChartViewProps<'bullet'>;

export const BulletChartView = createFamilyChartView(
  'bullet',
  bulletChartRenderers,
  'BulletChartView'
);
