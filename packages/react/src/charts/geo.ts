import { geoChartRenderers } from '@pallattu/charts/geo';
import { createFamilyChartView, type VariantFamilyChartViewProps } from './core.js';

export type GeoMapChartViewProps = VariantFamilyChartViewProps<'geoMap'>;

export const GeoMapChartView = createFamilyChartView(
  'geoMap',
  geoChartRenderers,
  'GeoMapChartView'
);
