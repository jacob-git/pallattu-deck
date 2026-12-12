import type { ChartBodyRenderer, ChartRendererEntry } from './chart-registry.js';
import { downsampleChartData } from './downsample.js';
import { isFullViewport } from './exploration.js';
import { showNavigatorIfEnabled } from './navigator-helper.js';
import { renderCartesianChart } from './render-cartesian.js';
import type { ChartType } from './types.js';

const CARTESIAN_TYPES: readonly ChartType[] = [
  'bar',
  'stackedBar',
  'normalizedStackedBar',
  'line',
  'area',
  'stackedArea',
  'normalizedStackedArea',
  'combo',
];

export const renderCartesianBody: ChartBodyRenderer = (deps) => {
  const {
    options,
    ctx,
    data,
    width,
    height,
    viewport,
    resetZoomBtn,
    downsampleBadgeEl,
    resolveSeries,
    setRenderMeta,
  } = deps;

  let renderData = data;
  const dsOpt = options.downsample;
  const isDenseLineOrArea =
    (options.type === 'line' || options.type === 'area') && data.length > 2000;
  const dsEnabled =
    dsOpt === false
      ? false
      : dsOpt === true ||
        (typeof dsOpt === 'object' && dsOpt.enabled !== false) ||
        isDenseLineOrArea;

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
      setRenderMeta({
        originalCount: data.length,
        renderedCount: data.length,
        downsampled: false,
        renderer: 'svg',
      });
    }
  } else {
    setRenderMeta({
      originalCount: data.length,
      renderedCount: data.length,
      downsampled: false,
      renderer: 'svg',
    });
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
};

export const cartesianChartRenderers: readonly ChartRendererEntry[] = CARTESIAN_TYPES.map(
  (type) => ({
    type,
    render: renderCartesianBody,
  })
);
