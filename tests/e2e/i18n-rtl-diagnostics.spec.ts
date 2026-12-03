import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test('i18n messages, RTL direction, and live deck.diagnose() work across Table, Charts, and Studio', async ({
  page,
}) => {
  await page.goto(DEV_BASE);
  await page.waitForSelector('.pd-root');

  const result = await page.evaluate(async () => {
    const [{ PallattuTable }, { PallattuChart }, { PallattuDeck, createDefaultConfig }] =
      await Promise.all([
        import('/packages/table/src/index.ts'),
        import('/packages/charts/src/index.ts'),
        import('/packages/deck/src/index.ts'),
      ]);

    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:0;top:0;width:820px;background:#fff;z-index:9999;';
    document.body.appendChild(host);

    // 1. Table with RTL + Spanish messages
    const tableEl = document.createElement('div');
    tableEl.style.height = '200px';
    host.appendChild(tableEl);
    const table = new PallattuTable(tableEl, {
      rows: [],
      dir: 'rtl',
      messages: {
        searchPlaceholder: 'Buscar filas...',
        exportCsv: 'Exportar CSV',
        noMatchingRows: 'Sin coincidencias',
      },
    });
    const tableDir = tableEl.querySelector('.pt-table-root')?.getAttribute('dir');
    const searchPlaceholder = tableEl.querySelector<HTMLInputElement>('input[type="search"]')?.placeholder;
    const emptyTableText = tableEl.textContent ?? '';

    // 2. Chart with RTL + custom empty message
    const chartEl = document.createElement('div');
    chartEl.style.cssText = 'width:400px;height:180px;';
    host.appendChild(chartEl);
    const chart = new PallattuChart(chartEl, {
      type: 'bar',
      xField: 'x',
      yField: 'y',
      data: [],
      dir: 'rtl',
      messages: { noData: 'Sin datos disponibles' },
    });
    const chartDir = chartEl.querySelector('.pc-chart-root')?.getAttribute('dir');
    const chartEmptyText = chartEl.textContent ?? '';

    // 3. Studio with RTL, localized toolbar, and live diagnostics
    const deckEl = document.createElement('div');
    host.appendChild(deckEl);
    const cfg = createDefaultConfig({
      widgets: [
        {
          id: 'w-bad',
          type: 'bar',
          title: 'Broken Field',
          datasetId: 'sales',
          position: { x: 0, y: 0, w: 6, h: 4 },
          query: {
            datasetId: 'sales',
            groupBy: ['missing_col'],
            aggregations: [{ field: 'revenue', op: 'sum', as: 'total' }],
          },
        },
      ],
    });
    const deck = new PallattuDeck({
      config: cfg,
      dir: 'rtl',
      datasets: [{ id: 'sales', rows: [{ region: 'NA', revenue: 100 }] }],
      messages: {
        editDashboard: 'Editar panel',
      },
    }).mount(deckEl);

    const deckDir = deckEl.querySelector('.pd-root')?.getAttribute('dir');
    const deckToolbarText = deckEl.querySelector('.pd-toolbar')?.textContent ?? '';
    const diagnostics = deck.diagnose();

    table.destroy();
    chart.destroy();
    deck.destroy();
    host.remove();

    return {
      tableDir,
      searchPlaceholder,
      hasSpanishEmptyTable: emptyTableText.includes('Sin coincidencias'),
      hasSpanishExport: emptyTableText.includes('Exportar CSV'),
      chartDir,
      hasSpanishEmptyChart: chartEmptyText.includes('Sin datos disponibles'),
      deckDir,
      hasSpanishEditBtn: deckToolbarText.includes('Editar panel'),
      diagCodes: diagnostics.map((d) => d.code),
    };
  });

  expect(result.tableDir).toBe('rtl');
  expect(result.searchPlaceholder).toBe('Buscar filas...');
  expect(result.hasSpanishEmptyTable).toBe(true);
  expect(result.hasSpanishExport).toBe(true);
  expect(result.chartDir).toBe('rtl');
  expect(result.hasSpanishEmptyChart).toBe(true);
  expect(result.deckDir).toBe('rtl');
  expect(result.hasSpanishEditBtn).toBe(true);
  expect(result.diagCodes).toContain('UNKNOWN_FIELD');
});
