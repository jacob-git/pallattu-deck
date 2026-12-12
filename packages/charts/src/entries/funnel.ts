import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderFunnelChart } from '../render-funnel.js';
import type { ChartOptions } from '../types.js';

export const funnelChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'funnel',
    render: ({ ctx, data, width, height }) => renderFunnelChart(ctx, data, width, height),
  },
];

export function createFunnelChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'funnel' },
    { renderers: funnelChartRenderers }
  );
}

export {
  computeFunnelStages,
  formatFunnelPercent,
  type FunnelStage,
} from '../funnel.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { ChartFunnelOptions, ChartOptions, ChartState } from '../types.js';
