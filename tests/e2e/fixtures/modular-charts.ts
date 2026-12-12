import { StrictMode, createElement, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { PallattuChartCore } from '@pallattu/charts/core';
import { gaugeChartRenderers } from '@pallattu/charts/gauge';
import { PallattuChartCoreView } from '@pallattu/react/charts/core';
import { BarChartView } from '@pallattu/react/charts/cartesian';
import { DonutChartView } from '@pallattu/react/charts/pie';

export interface ModularChartsVerificationResult {
  donutSliceCount: number;
  barRectCountBeforeUpdate: number;
  barRectCountAfterUpdate: number;
  gaugeValueText: string;
  hasDonutSvgExport: boolean;
  hasBarState: boolean;
  refsNullAfterUnmount: boolean;
  domCleanedOnUnmount: boolean;
}

export async function runModularChartsVerification(): Promise<ModularChartsVerificationResult> {
  const host = document.createElement('div');
  host.id = 'modular-react-charts-host';
  host.style.cssText = 'position:fixed;inset:0;width:820px;background:#fff;z-index:10005;';
  document.body.appendChild(host);

  let latestDonut: PallattuChartCore | null = null;
  let latestBar: PallattuChartCore | null = null;
  let latestGauge: PallattuChartCore | null = null;
  let updateBarsFn: () => void = () => {};

  function ModularApp() {
    const donutRef = useRef<PallattuChartCore | null>(null);
    const barRef = useRef<PallattuChartCore | null>(null);
    const [barRows, setBarRows] = useState([
      { quarter: 'Q1', revenue: 120000 },
      { quarter: 'Q2', revenue: 185000 },
    ]);
    updateBarsFn = () =>
      setBarRows([
        { quarter: 'Q1', revenue: 120000 },
        { quarter: 'Q2', revenue: 185000 },
        { quarter: 'Q3', revenue: 240000 },
      ]);

    latestDonut = donutRef.current;
    latestBar = barRef.current;

    return createElement(
      'div',
      { style: { display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px' } },
      createElement(
        'div',
        { id: 'modular-donut-wrap', style: { height: '220px' } },
        createElement(DonutChartView, {
          ref: (inst: PallattuChartCore | null) => {
            donutRef.current = inst;
            latestDonut = inst;
          },
          xField: 'segment',
          yField: 'revenue',
          data: [
            { segment: 'Enterprise', revenue: 420000 },
            { segment: 'Mid-Market', revenue: 260000 },
            { segment: 'Self-Serve', revenue: 145000 },
          ],
        })
      ),
      createElement(
        'div',
        { id: 'modular-bar-wrap', style: { height: '220px' } },
        createElement(BarChartView, {
          ref: (inst: PallattuChartCore | null) => {
            barRef.current = inst;
            latestBar = inst;
          },
          xField: 'quarter',
          yField: 'revenue',
          data: barRows,
        })
      ),
      createElement(
        'div',
        { id: 'modular-gauge-wrap', style: { height: '220px' } },
        createElement(PallattuChartCoreView, {
          ref: (inst: PallattuChartCore | null) => {
            latestGauge = inst;
          },
          type: 'gauge',
          renderers: gaugeChartRenderers,
          gauge: { value: 84, max: 100, target: 80 },
          data: [],
        })
      )
    );
  }

  const root = createRoot(host);
  root.render(createElement(StrictMode, null, createElement(ModularApp)));
  await new Promise((r) => setTimeout(r, 80));

  const donutSliceCount = host.querySelectorAll('#modular-donut-wrap svg[role="img"] path').length;
  const barRectCountBeforeUpdate = host.querySelectorAll('#modular-bar-wrap svg[role="img"] rect[rx="3"]').length;
  const gaugeValueText =
    host.querySelector('#modular-gauge-wrap [data-pc-gauge-value="true"]')?.textContent?.trim() ?? '';
  const hasDonutSvgExport = typeof latestDonut?.exportSvg() === 'string' && latestDonut!.exportSvg()!.includes('<svg');
  const hasBarState = Boolean(latestBar?.getState().viewport);

  updateBarsFn();
  await new Promise((r) => setTimeout(r, 60));
  const barRectCountAfterUpdate = host.querySelectorAll('#modular-bar-wrap svg[role="img"] rect[rx="3"]').length;

  root.unmount();
  await new Promise((r) => setTimeout(r, 40));
  const refsNullAfterUnmount = latestDonut === null && latestBar === null && latestGauge === null;
  const domCleanedOnUnmount = host.querySelectorAll('.pc-chart-root').length === 0;
  host.remove();

  return {
    donutSliceCount,
    barRectCountBeforeUpdate,
    barRectCountAfterUpdate,
    gaugeValueText,
    hasDonutSvgExport,
    hasBarState,
    refsNullAfterUnmount,
    domCleanedOnUnmount,
  };
}
