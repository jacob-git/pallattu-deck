import { shouldUseCanvasRenderer } from './canvas-plot-math.js';
import type { ChartRenderInterceptor } from './chart-registry.js';
import { isFullViewport } from './exploration.js';
import { showNavigatorIfEnabled } from './navigator-helper.js';
import { renderCanvasPlotChart } from './render-canvas-plot.js';

export const canvasPlotInterceptor: ChartRenderInterceptor = {
  id: 'canvas',
  priority: 10,
  render(deps) {
    const {
      options,
      ctx,
      data,
      width,
      height,
      viewport,
      resetZoomBtn,
      downsampleBadgeEl,
      setRenderMeta,
    } = deps;

    if (
      !shouldUseCanvasRenderer(options.type, data.length, options.renderer, options.canvasThreshold)
    ) {
      return false;
    }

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
    return true;
  },
};
