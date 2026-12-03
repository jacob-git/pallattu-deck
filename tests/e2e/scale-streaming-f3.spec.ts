import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('F3 Extended Scale, Streaming Updates, and A11y Budgets', () => {
  test('mounts 24-widget dashboard, cross-filters within budget, and streams 50 table batches with bounded DOM', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    const metrics = await page.evaluate(async () => {
      const [{ PallattuDeck, createDefaultConfig }, { PallattuTable }] = await Promise.all([
        import('/packages/deck/src/index.ts'),
        import('/packages/table/src/index.ts'),
      ]);

      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:0;top:0;width:1200px;background:#fff;z-index:9999;';
      document.body.appendChild(host);

      // 1. 24-widget Studio benchmark
      const rows = Array.from({ length: 400 }, (_, i) => ({
        id: `r-${i}`,
        region: ['NA', 'EMEA', 'APAC', 'LATAM'][i % 4]!,
        category: ['Platform', 'Analytics', 'Services'][i % 3]!,
        revenue: 1000 + ((i * 73) % 9000),
      }));

      const widgets = Array.from({ length: 24 }, (_, idx) => {
        const col = (idx % 3) * 4;
        const row = Math.floor(idx / 3) * 3;
        const kind = idx % 3 === 0 ? 'kpi' : idx % 3 === 1 ? 'bar' : 'line';
        return {
          id: `w-${idx}`,
          type: kind,
          title: `Widget ${idx + 1}`,
          datasetId: 'sales',
          position: { x: col, y: row, w: 4, h: 3 },
          query:
            kind === 'kpi'
              ? {
                  datasetId: 'sales',
                  aggregations: [{ field: 'revenue', op: 'sum' as const, as: 'total' }],
                }
              : {
                  datasetId: 'sales',
                  groupBy: ['region'],
                  aggregations: [{ field: 'revenue', op: 'sum' as const, as: 'total' }],
                },
          options:
            kind === 'kpi'
              ? { yField: 'total', kpiLabel: `KPI ${idx + 1}` }
              : { xField: 'region', yField: 'total', animate: true },
        };
      });

      const deckEl = document.createElement('div');
      host.appendChild(deckEl);
      const t0 = performance.now();
      const deck = new PallattuDeck({
        config: createDefaultConfig({ title: '24-Widget Scale', widgets }),
        datasets: [{ id: 'sales', rows }],
      }).mount(deckEl);
      const mount24Ms = Math.round(performance.now() - t0);

      const t1 = performance.now();
      deck.setFilters([{ id: 'f1', field: 'region', op: 'eq', value: 'NA' }]);
      const filter24Ms = Math.round(performance.now() - t1);

      const renderedWidgetCount = deckEl.querySelectorAll('.pd-widget').length;
      deck.destroy();
      const remainingDeckNodes = deckEl.childElementCount;

      // 2. High-frequency streaming updates (50 batches on 2,000-row table)
      const tableEl = document.createElement('div');
      tableEl.style.height = '320px';
      host.appendChild(tableEl);
      const initialRows = Array.from({ length: 2000 }, (_, i) => ({
        id: `row-${i}`,
        symbol: `SYM-${i % 50}`,
        price: 100 + (i % 200),
      }));
      const table = new PallattuTable(tableEl, {
        rows: initialRows,
        rowKey: 'id',
      });

      const t2 = performance.now();
      for (let b = 0; b < 50; b++) {
        table.applyTransaction({
          add: [{ id: `stream-${b}`, symbol: 'LIVE', price: 250 + b }],
          update: [{ id: `row-${b}`, symbol: `SYM-${b}`, price: 999 + b }],
          remove: [`row-${1999 - b}`],
        });
      }
      const stream50BatchesMs = Math.round(performance.now() - t2);
      const renderedTableRows = tableEl.querySelectorAll('[role="row"]').length;
      table.destroy();
      host.remove();

      return {
        mount24Ms,
        filter24Ms,
        renderedWidgetCount,
        remainingDeckNodes,
        stream50BatchesMs,
        renderedTableRows,
      };
    });

    console.log('F3_SCALE_BENCHMARK', JSON.stringify(metrics));
    expect(metrics.renderedWidgetCount).toBe(24);
    expect(metrics.remainingDeckNodes).toBe(0);
    expect(metrics.mount24Ms).toBeLessThan(2000);
    expect(metrics.filter24Ms).toBeLessThan(1000);
    expect(metrics.stream50BatchesMs).toBeLessThan(1500);
    expect(metrics.renderedTableRows).toBeLessThan(40);
  });
});
