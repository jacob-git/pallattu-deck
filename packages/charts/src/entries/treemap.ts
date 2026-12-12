import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderTreemapChart } from '../render-treemap.js';
import type { ChartOptions } from '../types.js';

export const treemapChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'treemap',
    render: ({ ctx, data, width, height }) => renderTreemapChart(ctx, data, width, height),
  },
];

export function createTreemapChart(
  container: HTMLElement,
  options: Omit<ChartOptions, 'type'>
): PallattuChartCore {
  return createChart(
    container,
    { ...options, type: 'treemap' },
    { renderers: treemapChartRenderers }
  );
}

export {
  buildTreemapHierarchy,
  computeTreemapLayout,
  getContrastingTextColor,
  getTreemapColorStops,
  resolveTreemapColor,
  squarifyRects,
  type TreemapHierarchySummary,
  type TreemapLayoutResult,
  type TreemapNode,
  type TreemapPlacedGroup,
  type TreemapPlacedLeaf,
  type TreemapRect,
} from '../treemap.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
export type { ChartOptions, ChartState, ChartTreemapOptions, TreemapColorScale } from '../types.js';
