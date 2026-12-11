import { createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { describe, expect, it } from 'vitest';
import {
  PallattuChartView,
  PallattuDeckView,
  PallattuIngestView,
  PallattuScheduleView,
  PallattuTableView,
} from '../src/index.js';

describe('@pallattu/vue SSR rendering', () => {
  it('renders PallattuTableView, PallattuChartView, PallattuIngestView, and PallattuDeckView cleanly via vue/server-renderer', async () => {
    const tableHtml = await renderToString(
      createSSRApp({
        render: () =>
          h(PallattuTableView, {
            options: { rows: [{ id: '1', name: 'Alpha', amount: 100 }] },
            className: 'ssr-vue-table',
          }),
      })
    );
    expect(tableHtml).toContain('ssr-vue-table');

    const chartHtml = await renderToString(
      createSSRApp({
        render: () =>
          h(PallattuChartView, {
            options: {
              type: 'bar',
              xField: 'q',
              yField: 'v',
              data: [{ q: 'Q1', v: 10 }],
            },
            className: 'ssr-vue-chart',
          }),
      })
    );
    expect(chartHtml).toContain('ssr-vue-chart');

    const deckHtml = await renderToString(
      createSSRApp({
        render: () =>
          h(PallattuDeckView, {
            mode: 'view',
            theme: 'light',
            className: 'ssr-vue-deck',
          }),
      })
    );
    expect(deckHtml).toContain('ssr-vue-deck');

    const ingestHtml = await renderToString(
      createSSRApp({
        render: () =>
          h(PallattuIngestView, {
            options: { schema: { fields: [{ key: 'orderId', type: 'string', required: true }] } },
            className: 'ssr-vue-ingest',
          }),
      })
    );
    expect(ingestHtml).toContain('ssr-vue-ingest');

    const scheduleHtml = await renderToString(
      createSSRApp({
        render: () =>
          h(PallattuScheduleView, {
            options: { resources: [{ id: 'r1', label: 'Team' }], tasks: [] },
            className: 'ssr-vue-schedule',
          }),
      })
    );
    expect(scheduleHtml).toContain('ssr-vue-schedule');
  });
});
