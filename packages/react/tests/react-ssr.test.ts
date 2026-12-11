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
});
