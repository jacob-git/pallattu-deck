import { canvasPlotInterceptor } from './canvas-interceptor.js';
import {
  registerChartInterceptor,
  registerChartRenderers,
  resolveChartRenderer,
  runChartInterceptors,
  type ChartRenderDispatchDeps,
  type ChartRenderInterceptor,
  type ChartRendererEntry,
} from './chart-registry.js';
import { analyticalChartRenderers } from './entries/analytical.js';
import { bulletChartRenderers } from './entries/bullet.js';
import { calendarChartRenderers } from './entries/calendar.js';
import { candlestickChartRenderers } from './entries/candlestick.js';
import { dumbbellChartRenderers } from './entries/dumbbell.js';
import { funnelChartRenderers } from './entries/funnel.js';
import { ganttChartRenderers } from './entries/gantt.js';
import { gaugeChartRenderers } from './entries/gauge.js';
import { geoChartRenderers } from './entries/geo.js';
import { horizontalBarChartRenderers } from './entries/horizontal-bar.js';
import { kpiChartRenderers } from './entries/kpi.js';
import { pieChartRenderers } from './entries/pie.js';
import { radarChartRenderers } from './entries/radar.js';
import { sankeyChartRenderers } from './entries/sankey.js';
import { scatterChartRenderers } from './entries/scatter.js';
import { sunburstChartRenderers } from './entries/sunburst.js';
import { treemapChartRenderers } from './entries/treemap.js';
import { facetsChartInterceptor } from './facets-interceptor.js';
import { cartesianChartRenderers } from './render-cartesian-entry.js';
import type { ChartType } from './types.js';

export type { ChartRenderDispatchDeps } from './chart-registry.js';

export const ALL_CHART_RENDERERS: readonly ChartRendererEntry[] = [
  ...cartesianChartRenderers,
  ...horizontalBarChartRenderers,
  ...pieChartRenderers,
  ...kpiChartRenderers,
  ...scatterChartRenderers,
  ...analyticalChartRenderers,
  ...funnelChartRenderers,
  ...treemapChartRenderers,
  ...bulletChartRenderers,
  ...ganttChartRenderers,
  ...sankeyChartRenderers,
  ...geoChartRenderers,
  ...gaugeChartRenderers,
  ...radarChartRenderers,
  ...dumbbellChartRenderers,
  ...calendarChartRenderers,
  ...candlestickChartRenderers,
  ...sunburstChartRenderers,
];

export const ALL_CHART_INTERCEPTORS: readonly ChartRenderInterceptor[] = [
  canvasPlotInterceptor,
  facetsChartInterceptor,
];

const ALL_RENDERER_MAP: ReadonlyMap<ChartType, ChartRendererEntry> = new Map(
  ALL_CHART_RENDERERS.map((entry) => [entry.type, entry])
);

/** Registers all built-in chart families and interceptors into the global registry. */
export function registerAllChartRenderers(): void {
  registerChartRenderers(ALL_CHART_RENDERERS);
  for (const interceptor of ALL_CHART_INTERCEPTORS) {
    registerChartInterceptor(interceptor);
  }
}

export function dispatchChartBodyRender(deps: ChartRenderDispatchDeps): void {
  if (runChartInterceptors(deps, ALL_CHART_INTERCEPTORS)) {
    return;
  }
  const entry = resolveChartRenderer(deps.options.type, ALL_RENDERER_MAP);
  entry?.render(deps);
}
