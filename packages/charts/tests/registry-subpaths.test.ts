import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  ALL_CHART_INTERCEPTORS,
  ALL_CHART_RENDERERS,
  registerAllChartRenderers,
} from '../src/chart-render-dispatch.js';
import {
  getRegisteredChartRenderer,
  getRegisteredChartTypes,
  isChartTypeRegistered,
  registerChartInterceptor,
  registerChartRenderers,
  resolveChartRenderer,
  runChartInterceptors,
  unregisterChartInterceptors,
  unregisterChartRenderers,
  type ChartRenderDispatchDeps,
  type ChartRendererEntry,
} from '../src/chart-registry.js';
import { analyticalChartRenderers } from '../src/entries/analytical.js';
import { bulletChartRenderers } from '../src/entries/bullet.js';
import { calendarChartRenderers } from '../src/entries/calendar.js';
import { candlestickChartRenderers } from '../src/entries/candlestick.js';
import { cartesianChartRenderers } from '../src/entries/cartesian.js';
import { dumbbellChartRenderers } from '../src/entries/dumbbell.js';
import { facetsChartInterceptor } from '../src/entries/facets.js';
import { funnelChartRenderers } from '../src/entries/funnel.js';
import { ganttChartRenderers } from '../src/entries/gantt.js';
import { gaugeChartRenderers } from '../src/entries/gauge.js';
import { geoChartRenderers } from '../src/entries/geo.js';
import { horizontalBarChartRenderers } from '../src/entries/horizontal-bar.js';
import { kpiChartRenderers } from '../src/entries/kpi.js';
import { pieChartRenderers } from '../src/entries/pie.js';
import { radarChartRenderers } from '../src/entries/radar.js';
import { sankeyChartRenderers } from '../src/entries/sankey.js';
import { scatterChartRenderers } from '../src/entries/scatter.js';
import { sunburstChartRenderers } from '../src/entries/sunburst.js';
import { treemapChartRenderers } from '../src/entries/treemap.js';
import { canvasPlotInterceptor } from '../src/canvas.js';
import type { ChartOptions, ChartType } from '../src/types.js';

const EXPECTED_ALL_CHART_TYPES: readonly ChartType[] = [
  'bar',
  'stackedBar',
  'normalizedStackedBar',
  'horizontalBar',
  'horizontalStackedBar',
  'horizontalNormalizedStackedBar',
  'divergingBar',
  'line',
  'area',
  'stackedArea',
  'normalizedStackedArea',
  'combo',
  'pie',
  'donut',
  'scatter',
  'histogram',
  'bubble',
  'heatmap',
  'waterfall',
  'boxPlot',
  'funnel',
  'treemap',
  'bullet',
  'gantt',
  'sankey',
  'geoMap',
  'gauge',
  'radar',
  'dumbbell',
  'calendarHeatmap',
  'candlestick',
  'sunburst',
  'kpi',
];

describe('chart renderer registry and subpath entries', () => {
  beforeEach(() => {
    unregisterChartRenderers();
    unregisterChartInterceptors();
  });

  afterEach(() => {
    unregisterChartRenderers();
    unregisterChartInterceptors();
  });

  it('covers all 33 chart types uniquely in ALL_CHART_RENDERERS', () => {
    const types = ALL_CHART_RENDERERS.map((entry) => entry.type);
    expect(new Set(types).size).toBe(33);
    for (const expected of EXPECTED_ALL_CHART_TYPES) {
      expect(types).toContain(expected);
    }
    expect(ALL_CHART_INTERCEPTORS.map((entry) => entry.id)).toEqual(['canvas', 'facets']);
  });

  it('registers, queries, overrides locally, and unregisters renderers cleanly', () => {
    expect(isChartTypeRegistered('donut')).toBe(false);
    expect(getRegisteredChartTypes()).toEqual([]);

    registerChartRenderers(pieChartRenderers);
    expect(isChartTypeRegistered('pie')).toBe(true);
    expect(isChartTypeRegistered('donut')).toBe(true);
    expect(getRegisteredChartRenderer('donut')?.type).toBe('donut');
    expect(getRegisteredChartTypes()).toEqual(['pie', 'donut']);

    let calledLocal = false;
    const localMap = new Map<ChartType, ChartRendererEntry>([
      [
        'donut',
        {
          type: 'donut',
          render: () => {
            calledLocal = true;
          },
        },
      ],
    ]);
    const resolved = resolveChartRenderer('donut', localMap);
    expect(resolved).toBeDefined();
    resolved?.render({} as ChartRenderDispatchDeps);
    expect(calledLocal).toBe(true);

    unregisterChartRenderers(['pie']);
    expect(isChartTypeRegistered('pie')).toBe(false);
    expect(isChartTypeRegistered('donut')).toBe(true);

    registerAllChartRenderers();
    expect(getRegisteredChartTypes().length).toBe(33);
  });

  it('executes interceptors by priority and stops when handled', () => {
    const order: string[] = [];
    registerChartInterceptor({
      id: 'late',
      priority: 50,
      render: () => {
        order.push('global-late');
        return false;
      },
    });
    const handled = runChartInterceptors({} as ChartRenderDispatchDeps, [
      {
        id: 'early',
        priority: 5,
        render: () => {
          order.push('local-early');
          return true;
        },
      },
    ]);
    expect(handled).toBe(true);
    expect(order).toEqual(['local-early']);

    expect(canvasPlotInterceptor.id).toBe('canvas');
    expect(facetsChartInterceptor.id).toBe('facets');
  });

  it('exposes exact chart types and empty-data rules per subpath module', () => {
    expect(cartesianChartRenderers.map((r) => r.type)).toEqual([
      'bar',
      'stackedBar',
      'normalizedStackedBar',
      'line',
      'area',
      'stackedArea',
      'normalizedStackedArea',
      'combo',
    ]);
    expect(horizontalBarChartRenderers.map((r) => r.type)).toEqual([
      'horizontalBar',
      'horizontalStackedBar',
      'horizontalNormalizedStackedBar',
      'divergingBar',
    ]);
    expect(pieChartRenderers.map((r) => r.type)).toEqual(['pie', 'donut']);
    expect(kpiChartRenderers.map((r) => r.type)).toEqual(['kpi']);
    expect(scatterChartRenderers.map((r) => r.type)).toEqual(['scatter']);
    expect(analyticalChartRenderers.map((r) => r.type)).toEqual([
      'histogram',
      'bubble',
      'heatmap',
      'waterfall',
      'boxPlot',
    ]);
    expect(funnelChartRenderers.map((r) => r.type)).toEqual(['funnel']);
    expect(treemapChartRenderers.map((r) => r.type)).toEqual(['treemap']);
    expect(bulletChartRenderers.map((r) => r.type)).toEqual(['bullet']);
    expect(ganttChartRenderers.map((r) => r.type)).toEqual(['gantt']);
    expect(sankeyChartRenderers.map((r) => r.type)).toEqual(['sankey']);
    expect(geoChartRenderers.map((r) => r.type)).toEqual(['geoMap']);
    expect(gaugeChartRenderers.map((r) => r.type)).toEqual(['gauge']);
    expect(radarChartRenderers.map((r) => r.type)).toEqual(['radar']);
    expect(dumbbellChartRenderers.map((r) => r.type)).toEqual(['dumbbell']);
    expect(calendarChartRenderers.map((r) => r.type)).toEqual(['calendarHeatmap']);
    expect(candlestickChartRenderers.map((r) => r.type)).toEqual(['candlestick']);
    expect(sunburstChartRenderers.map((r) => r.type)).toEqual(['sunburst']);

    const kpiEntry = kpiChartRenderers[0]!;
    expect(kpiEntry.allowEmptyData?.({ type: 'kpi', data: [] } as ChartOptions)).toBe(true);

    const gaugeEntry = gaugeChartRenderers[0]!;
    expect(
      gaugeEntry.allowEmptyData?.({ type: 'gauge', data: [], gauge: { value: 65 } } as ChartOptions)
    ).toBe(true);
    expect(gaugeEntry.allowEmptyData?.({ type: 'gauge', data: [] } as ChartOptions)).toBe(false);
  });
});
