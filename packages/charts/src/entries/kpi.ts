import { createChart, PallattuChartCore } from '../chart-core.js';
import type { ChartRendererEntry } from '../chart-registry.js';
import { renderKpiCard } from '../render-kpi.js';
import type { ChartOptions } from '../types.js';

export type KpiCardOptions = Omit<ChartOptions, 'type'>;

export const kpiChartRenderers: readonly ChartRendererEntry[] = [
  {
    type: 'kpi',
    allowEmptyData: () => true,
    render: ({ ctx }) => renderKpiCard(ctx),
  },
];

/** Mounts a standalone KPI card bundling only core + KPI renderer. */
export function createKpiCard(
  container: HTMLElement,
  options: KpiCardOptions
): PallattuChartCore {
  return createChart(container, { ...options, type: 'kpi' }, { renderers: kpiChartRenderers });
}

export type { ChartOptions, ChartState } from '../types.js';
export { PallattuChartCore, createChart } from '../chart-core.js';
