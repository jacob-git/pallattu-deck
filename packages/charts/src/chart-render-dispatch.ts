import { shouldUseCanvasRenderer } from './canvas-plot-math.js';
import { downsampleChartData } from './downsample.js';
import { isFullViewport } from './exploration.js';
import { renderNavigatorStrip } from './navigator.js';
import {
  renderBoxPlotChart,
  renderBubbleChart,
  renderHeatmapChart,
  renderHistogramChart,
  renderWaterfallChart,
} from './render-analytical.js';
import { renderCartesianChart } from './render-cartesian.js';
import { renderCanvasPlotChart } from './render-canvas-plot.js';
import { renderFacetedChart } from './render-facets.js';
import { renderHorizontalBarChart } from './render-horizontal-bar.js';
import { renderPieOrDonutChart } from './render-pie.js';
import { renderScatterChart } from './render-scatter.js';
import { renderFunnelChart } from './render-funnel.js';
import { renderTreemapChart } from './render-treemap.js';
import { renderBulletChart } from './render-bullet.js';
import { renderGanttChart } from './render-gantt.js';
import { renderSankeyChart } from './render-sankey.js';
import { renderGeoMapChart } from './render-geo-map.js';
import type { ChartRenderContext } from './svg-helpers.js';
import type {
  ChartDatum,
  ChartOptions,
  ChartRenderMeta,
  ChartSeries,
  ChartViewport,
} from './types.js';

const FACETABLE_CHART_TYPES = new Set([
  'line',
  'area',
  'bar',
  'stackedBar',
  'normalizedStackedBar',
  'combo',
  'scatter',
]);

export interface ChartRenderDispatchDeps {
  options: ChartOptions;
  ctx: ChartRenderContext;
  data: ChartDatum[];
  width: number;
  height: number;
  prevLegendH: number;
  prevNavH: number;
  viewport: ChartViewport;
  canvasEl: HTMLElement;
  navigatorEl: HTMLElement;
  resetZoomBtn: HTMLButtonElement;
  downsampleBadgeEl: HTMLElement;
  resolveSeries: () => ChartSeries[];
  getSeriesColor: (series: ChartSeries, fallbackIndex: number) => string;
  setViewport: (next: ChartViewport) => void;
  getRenderMeta: () => ChartRenderMeta;
  setRenderMeta: (meta: ChartRenderMeta) => void;
  clearIncrementalHandle: () => void;
}

function showNavigatorIfEnabled(
  deps: ChartRenderDispatchDeps,
  navData: ChartDatum[]
): void {
  const { options, viewport, width, navigatorEl, resolveSeries, getSeriesColor, setViewport } = deps;
  if (!options.showNavigator || navData.length < 2) return;
  const allSeries = resolveSeries();
  navigatorEl.style.display = 'block';
  renderNavigatorStrip(navigatorEl, {
    data: navData,
    series: allSeries,
    viewport,
    width,
    color: allSeries[0] ? getSeriesColor(allSeries[0], 0) : '#2563eb',
    onChange: (next) => setViewport(next),
  });
}

function buildFacetNavigatorData(data: ChartDatum[], primaryKey: string, xKey: string): ChartDatum[] {
  const navBuckets = new Map<string, Record<string, unknown>>();
  for (const row of data) {
    const cat = xKey ? String(row[xKey] ?? '') : String(navBuckets.size);
    let entry = navBuckets.get(cat);
    if (!entry) {
      entry = { [xKey || 'x']: row[xKey], [primaryKey]: 0 };
      navBuckets.set(cat, entry);
    }
    if (primaryKey && typeof row[primaryKey] === 'number') {
      entry[primaryKey] = (entry[primaryKey] as number) + (row[primaryKey] as number);
    }
  }
  return Array.from(navBuckets.values());
}

export function dispatchChartBodyRender(deps: ChartRenderDispatchDeps): void {
  const {
    options,
    ctx,
    data,
    width,
    height,
    prevLegendH,
    prevNavH,
    viewport,
    canvasEl,
    resetZoomBtn,
    downsampleBadgeEl,
    resolveSeries,
    setRenderMeta,
  } = deps;

  if (
    shouldUseCanvasRenderer(options.type, data.length, options.renderer, options.canvasThreshold)
  ) {
    const { renderedCount } = renderCanvasPlotChart(ctx, data, width, height);
    setRenderMeta({
      originalCount: data.length,
      renderedCount,
      downsampled: false,
      renderer: 'canvas',
    });
    if (data.length >= 5000) {
      downsampleBadgeEl.textContent = `Canvas: ${renderedCount.toLocaleString()} pts`;
      downsampleBadgeEl.style.display = 'inline-block';
    }
    if (options.type !== 'scatter' && options.type !== 'heatmap') {
      if ((options.interactiveZoom || options.showNavigator) && !isFullViewport(viewport)) {
        resetZoomBtn.style.display = 'inline-block';
      }
      showNavigatorIfEnabled(deps, data);
    }
    return;
  }

  if (options.facet?.field && FACETABLE_CHART_TYPES.has(options.type)) {
    const willShowLegend = options.showLegend ?? resolveSeries().length > 1;
    const legendReserve = willShowLegend ? (prevLegendH > 0 ? prevLegendH : 26) : 0;
    const navReserve = options.showNavigator ? (prevNavH > 0 ? prevNavH : 44) : 0;
    const facetHeight = Math.max(120, height - legendReserve - navReserve);
    canvasEl.style.overflowY = 'auto';
    canvasEl.style.overflowX = 'hidden';
    renderFacetedChart(ctx, data, width, facetHeight);
    setRenderMeta({
      originalCount: data.length,
      renderedCount: data.length,
      downsampled: false,
      renderer: 'svg',
    });
    if ((options.interactiveZoom || options.showNavigator) && !isFullViewport(viewport)) {
      resetZoomBtn.style.display = 'inline-block';
    }
    if (options.showNavigator && data.length >= 2) {
      const allSeries = resolveSeries();
      const primaryKey = allSeries[0]?.key ?? options.yField ?? '';
      const navData = buildFacetNavigatorData(data, primaryKey, options.xField ?? '');
      showNavigatorIfEnabled(deps, navData);
    }
    return;
  }

  switch (options.type) {
    case 'pie':
    case 'donut':
      renderPieOrDonutChart(ctx, data, width, height, options.type === 'donut');
      return;
    case 'horizontalBar':
      renderHorizontalBarChart(ctx, data, width, height);
      return;
    case 'scatter':
      renderScatterChart(ctx, data, width, height);
      return;
    case 'histogram':
      renderHistogramChart(ctx, data, width, height);
      return;
    case 'bubble':
      renderBubbleChart(ctx, data, width, height);
      return;
    case 'heatmap':
      renderHeatmapChart(ctx, data, width, height);
      return;
    case 'waterfall':
      renderWaterfallChart(ctx, data, width, height);
      return;
    case 'boxPlot':
      renderBoxPlotChart(ctx, data, width, height);
      return;
    case 'funnel':
      renderFunnelChart(ctx, data, width, height);
      return;
    case 'treemap':
      renderTreemapChart(ctx, data, width, height);
      return;
    case 'bullet':
      renderBulletChart(ctx, data, width, height);
      return;
    case 'gantt':
      renderGanttChart(ctx, data, width, height);
      return;
    case 'sankey':
      renderSankeyChart(ctx, data, width, height);
      return;
    case 'geoMap':
      renderGeoMapChart(ctx, data, width, height);
      return;
  }

  let renderData = data;
  const dsOpt = options.downsample;
  const isDenseLineOrArea =
    (options.type === 'line' || options.type === 'area') && data.length > 2000;
  const dsEnabled =
    dsOpt === false
      ? false
      : dsOpt === true || (typeof dsOpt === 'object' && dsOpt.enabled !== false) || isDenseLineOrArea;

  if (dsEnabled && data.length > 4) {
    const maxPoints =
      typeof dsOpt === 'object' && typeof dsOpt.maxPoints === 'number' ? dsOpt.maxPoints : 500;
    const strategy = typeof dsOpt === 'object' && dsOpt.strategy ? dsOpt.strategy : 'minmax';
    const primaryKey = resolveSeries()[0]?.key ?? options.yField ?? '';
    if (primaryKey) {
      const reduced = downsampleChartData(data, primaryKey, maxPoints, strategy);
      renderData = reduced.data;
      setRenderMeta({
        originalCount: reduced.originalCount,
        renderedCount: reduced.renderedCount,
        downsampled: reduced.downsampled,
        strategy: reduced.strategy,
        renderer: 'svg',
      });
    } else {
      setRenderMeta({ originalCount: data.length, renderedCount: data.length, downsampled: false, renderer: 'svg' });
    }
  } else {
    setRenderMeta({ originalCount: data.length, renderedCount: data.length, downsampled: false, renderer: 'svg' });
  }

  renderCartesianChart(ctx, renderData, width, height);
  const meta = deps.getRenderMeta();
  if (meta.downsampled) {
    deps.clearIncrementalHandle();
    downsampleBadgeEl.textContent = `Downsampled: ${meta.renderedCount.toLocaleString()} of ${meta.originalCount.toLocaleString()} pts (${meta.strategy})`;
    downsampleBadgeEl.style.display = 'inline-block';
  }
  if ((options.interactiveZoom || options.showNavigator) && !isFullViewport(viewport)) {
    resetZoomBtn.style.display = 'inline-block';
  }
  showNavigatorIfEnabled(deps, data);
}
