import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderCandlestickChart } from '../render-candlestick.js';
import type { ChartOptions } from '../types.js';

export const candlestickChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'candlestick',
    render: ({ ctx, data, width, height }) => renderCandlestickChart(ctx, data, width, height),
  },
];

export function createCandlestickChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'candlestick' },
    { renderers: candlestickChartRenderers }
  );
}

export {
  computeCandlestickLayout,
  type CandlestickItem,
  type CandlestickLayoutResult,
} from '../candlestick.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { ChartCandlestickOptions, ChartOptions, ChartState } from '../types.js';
