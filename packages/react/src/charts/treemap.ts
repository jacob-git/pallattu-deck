import { treemapChartRenderers } from '@pallattu/charts/treemap';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type TreemapChartViewProps = VariantFamilyChartViewProps<'treemap'>;

export const TreemapChartView = createFamilyChartView(
  'treemap',
  treemapChartRenderers,
  'TreemapChartView'
);
