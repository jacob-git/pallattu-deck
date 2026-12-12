import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderGeoMapChart } from '../render-geo-map.js';
import type { ChartOptions } from '../types.js';

export const geoChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'geoMap',
    render: ({ ctx, data, width, height }) => renderGeoMapChart(ctx, data, width, height),
  },
];

export function createGeoMapChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'geoMap' },
    { renderers: geoChartRenderers }
  );
}

export {
  computeGeoMapLayout,
  findPlacedGeoRegion,
  projectGeoCoord,
  resolveGeoFeatures,
  type GeoMapLayoutResult,
  type GeoPlacedPoint,
  type GeoPlacedRegion,
} from '../geo-map.js';
export {
  DEFAULT_GEO_ZOOM,
  clampGeoZoomState,
  computeGeoZoomForRegion,
  panGeoZoomState,
  zoomGeoAroundPoint,
  type GeoMapZoomState,
} from '../geo-zoom.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type {
  ChartGeoMapOptions,
  ChartOptions,
  ChartState,
  GeoMapMode,
  GeoMapPreset,
  GeoMapProjection,
  GeoMapRegionFeature,
} from '../types.js';
