import { CHART_PALETTES, DEFAULT_CHART_PALETTE, PallattuChartCore, createChart } from './chart-core.js';
import { ALL_CHART_INTERCEPTORS, ALL_CHART_RENDERERS } from './chart-render-dispatch.js';
import type { ChartCoreConfig } from './chart-registry.js';
import type { ChartOptions } from './types.js';

export { CHART_PALETTES, DEFAULT_CHART_PALETTE, PallattuChartCore, createChart };

/** Full-bundle interactive chart controller preloaded with all 33 chart families. */
export class PallattuChart extends PallattuChartCore {
  constructor(container: HTMLElement, options: ChartOptions, config?: ChartCoreConfig) {
    super(container, options, {
      renderers: config?.renderers ?? ALL_CHART_RENDERERS,
      interceptors: config?.interceptors ?? ALL_CHART_INTERCEPTORS,
    });
  }
}
