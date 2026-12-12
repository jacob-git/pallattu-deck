import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  PallattuChartView,
  PallattuDeckView,
  PallattuIngestView,
  PallattuScheduleView,
  PallattuTableView,
} from '../src/index.js';
import { PallattuChartCoreView } from '../src/charts/core.js';
import { BarChartView } from '../src/charts/cartesian.js';
import { DonutChartView } from '../src/charts/pie.js';
import { FunnelChartView } from '../src/charts/funnel.js';
import { GeoMapChartView } from '../src/charts/geo.js';
import { KpiCardView } from '../src/charts/kpi.js';
import { SankeyChartView } from '../src/charts/sankey.js';

describe('@pallattu/react SSR rendering', () => {
  it('renders PallattuTableView, PallattuChartView, PallattuIngestView, and PallattuDeckView cleanly via renderToString', () => {
    const tableHtml = renderToString(
      createElement(PallattuTableView, {
        rows: [{ id: '1', name: 'Alpha', amount: 100 }],
        className: 'ssr-table',
      })
    );
    expect(tableHtml).toContain('ssr-table');

    const chartHtml = renderToString(
      createElement(PallattuChartView, {
        type: 'bar',
        xField: 'q',
        yField: 'v',
        data: [{ q: 'Q1', v: 10 }],
        className: 'ssr-chart',
      })
    );
    expect(chartHtml).toContain('ssr-chart');

    const deckHtml = renderToString(
      createElement(PallattuDeckView, {
        mode: 'view',
        theme: 'light',
        className: 'ssr-deck',
      })
    );
    expect(deckHtml).toContain('ssr-deck');

    const ingestHtml = renderToString(
      createElement(PallattuIngestView, {
        schema: { fields: [{ key: 'orderId', type: 'string', required: true }] },
        className: 'ssr-ingest',
      })
    );
    expect(ingestHtml).toContain('ssr-ingest');

    const scheduleHtml = renderToString(
      createElement(PallattuScheduleView, {
        resources: [{ id: 'r1', label: 'Team' }],
        tasks: [],
        className: 'ssr-schedule',
      })
    );
    expect(scheduleHtml).toContain('ssr-schedule');
  });

  it('renders PallattuChartCoreView and modular per-family chart components cleanly via renderToString', () => {
    const coreHtml = renderToString(
      createElement(PallattuChartCoreView, {
        type: 'gauge',
        gauge: { value: 78, max: 100 },
        data: [],
        className: 'ssr-core-chart',
      })
    );
    expect(coreHtml).toContain('ssr-core-chart');

    const samples = [
      ['ssr-bar', createElement(BarChartView, { xField: 'q', yField: 'v', data: [{ q: 'Q1', v: 10 }], className: 'ssr-bar' })],
      ['ssr-donut', createElement(DonutChartView, { xField: 'k', yField: 'v', data: [{ k: 'A', v: 5 }], className: 'ssr-donut' })],
      ['ssr-funnel', createElement(FunnelChartView, { xField: 'stage', yField: 'users', data: [], className: 'ssr-funnel' })],
      ['ssr-geo', createElement(GeoMapChartView, { data: [], className: 'ssr-geo' })],
      ['ssr-kpi', createElement(KpiCardView, { yField: 'arr', data: [{ arr: 1000 }], className: 'ssr-kpi' })],
      ['ssr-sankey', createElement(SankeyChartView, { data: [], className: 'ssr-sankey' })],
    ] as const;

    for (const [cls, el] of samples) {
      expect(renderToString(el)).toContain(cls);
    }
  });

  it('keeps modular React chart entry points isolated from the root @pallattu/charts bundle', () => {
    const here = dirname(fileURLToPath(import.meta.url));
    const chartsDistDir = resolve(here, '../dist/charts');
    if (!existsSync(chartsDistDir)) return;

    const esFiles = readdirSync(chartsDistDir).filter((f) => f.endsWith('.es.js'));
    expect(esFiles).toContain('core.es.js');
    expect(esFiles).toContain('pie.es.js');
    expect(esFiles.length).toBe(19);

    for (const file of esFiles) {
      const code = readFileSync(resolve(chartsDistDir, file), 'utf8');
      // Must never import the root "@pallattu/charts" entry point (only "@pallattu/charts/<subpath>")
      expect(code).not.toMatch(/from\s+["']@pallattu\/charts["']/);
    }
  });
});
