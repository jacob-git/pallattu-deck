import type { ChartRenderDispatchDeps } from './chart-registry.js';
import { renderNavigatorStrip } from './navigator.js';
import type { ChartDatum } from './types.js';

export function showNavigatorIfEnabled(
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
