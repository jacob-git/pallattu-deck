import type { ChartRenderInterceptor } from './chart-registry.js';
import { isFullViewport } from './exploration.js';
import { showNavigatorIfEnabled } from './navigator-helper.js';
import { renderFacetedChart } from './render-facets.js';
import type { ChartDatum } from './types.js';

const FACETABLE_CHART_TYPES = new Set([
  'line',
  'area',
  'bar',
  'stackedBar',
  'normalizedStackedBar',
  'combo',
  'scatter',
]);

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

export const facetsChartInterceptor: ChartRenderInterceptor = {
  id: 'facets',
  priority: 20,
  render(deps) {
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
      resolveSeries,
      setRenderMeta,
    } = deps;

    if (!options.facet?.field || !FACETABLE_CHART_TYPES.has(options.type)) {
      return false;
    }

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
    return true;
  },
};
