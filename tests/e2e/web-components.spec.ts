import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Standalone Web Components (<pallattu-table> & <pallattu-chart>)', () => {
  test('<pallattu-table> mounts declaratively, handles property/attribute updates, dispatches custom events, and preserves state across detach/reattach', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/table-only.html`);

    await page.evaluate(async () => {
      const { registerPallattuTableElement } = await import('@pallattu/table');
      registerPallattuTableElement();

      const host1 = document.createElement('div');
      host1.id = 'wc-table-host-1';
      document.body.appendChild(host1);

      const host2 = document.createElement('div');
      host2.id = 'wc-table-host-2';
      document.body.appendChild(host2);

      const w = window as unknown as { __WC_TABLE_EVENTS__: string[] };
      w.__WC_TABLE_EVENTS__ = [];

      host1.innerHTML = `
        <pallattu-table id="wc-tbl" theme="light" searchable="true" selectable="true" style="height:260px;width:720px;">
          <script type="application/json">
            {
              "rowKey": "id",
              "rows": [
                { "id": "R-1", "region": "North", "revenue": 12000 },
                { "id": "R-2", "region": "South", "revenue": 25000 },
                { "id": "R-3", "region": "North", "revenue": 42000 }
              ],
              "columns": [
                { "key": "id", "label": "ID", "width": 90 },
                { "key": "region", "label": "Region", "width": 120 },
                { "key": "revenue", "label": "Revenue", "width": 140, "align": "right", "valueFormat": "currency" }
              ]
            }
          </script>
        </pallattu-table>
      `;

      const el = document.getElementById('wc-tbl')!;
      el.addEventListener('pt-state-change', () => w.__WC_TABLE_EVENTS__.push('pt-state-change'));
      el.addEventListener('pt-selection-change', () =>
        w.__WC_TABLE_EVENTS__.push('pt-selection-change')
      );
    });

    const tblEl = page.locator('#wc-tbl');
    await expect(tblEl).toContainText('R-1');
    await expect(tblEl).toContainText('R-3');

    // Update rows property + theme attribute
    await page.evaluate(() => {
      const el = document.getElementById('wc-tbl') as unknown as {
        rows: Array<Record<string, unknown>>;
        setAttribute: (k: string, v: string) => void;
      };
      el.rows = [
        { id: 'R-1', region: 'North', revenue: 12000 },
        { id: 'R-2', region: 'South', revenue: 25000 },
        { id: 'R-3', region: 'North', revenue: 42000 },
        { id: 'R-4', region: 'North', revenue: 9500 },
      ];
      el.setAttribute('theme', 'dark');
    });
    await expect(tblEl).toHaveAttribute('data-theme', 'dark');
    await expect(tblEl).toContainText('R-4');

    // Search, sort, and select a row
    await tblEl.locator('input[placeholder*="Search"]').fill('North');
    await expect(tblEl).not.toContainText('R-2');
    await tblEl.getByRole('columnheader', { name: /Revenue/ }).click();
    await tblEl.locator('input[type="checkbox"][aria-label*="Select row"]').first().check();

    const eventsBeforeDetach = await page.evaluate(
      () => (window as unknown as { __WC_TABLE_EVENTS__: string[] }).__WC_TABLE_EVENTS__
    );
    expect(eventsBeforeDetach).toContain('pt-state-change');
    expect(eventsBeforeDetach).toContain('pt-selection-change');

    // Detach and reattach into host2 -> preserves search, sort, and selection
    await page.evaluate(() => {
      const el = document.getElementById('wc-tbl')!;
      const host2 = document.getElementById('wc-table-host-2')!;
      el.remove();
      host2.appendChild(el);
    });

    const reattached = page.locator('#wc-table-host-2 #wc-tbl');
    await expect(reattached.locator('input[placeholder*="Search"]')).toHaveValue(/north/i);
    await expect(reattached).not.toContainText('R-2');
    await expect(
      reattached.getByRole('columnheader', { name: /Revenue/ })
    ).toHaveAttribute('aria-sort', 'ascending');
    await expect(
      reattached.locator('input[type="checkbox"][aria-label*="Select row"]').first()
    ).toBeChecked();

    expect(errors).toEqual([]);
  });

  test('<pallattu-chart> mounts declaratively, updates type/data, dispatches custom events, and preserves state across detach/reattach', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/charts-only.html`);

    await page.evaluate(async () => {
      const { registerPallattuChartElement } = await import('@pallattu/charts');
      registerPallattuChartElement();

      const host1 = document.createElement('div');
      host1.id = 'wc-chart-host-1';
      document.body.appendChild(host1);

      const host2 = document.createElement('div');
      host2.id = 'wc-chart-host-2';
      document.body.appendChild(host2);

      const w = window as unknown as { __WC_CHART_EVENTS__: string[] };
      w.__WC_CHART_EVENTS__ = [];

      host1.innerHTML = `
        <pallattu-chart id="wc-cht" type="bar" x-field="quarter" show-legend="true" theme="light" style="height:280px;width:640px;">
          <script type="application/json">
            {
              "data": [
                { "quarter": "Q1", "actual": 120, "forecast": 100 },
                { "quarter": "Q2", "actual": 180, "forecast": 150 },
                { "quarter": "Q3", "actual": 160, "forecast": 170 }
              ],
              "series": [
                { "key": "actual", "label": "Actual" },
                { "key": "forecast", "label": "Forecast" }
              ]
            }
          </script>
        </pallattu-chart>
      `;

      const el = document.getElementById('wc-cht')!;
      el.addEventListener('pc-select', () => w.__WC_CHART_EVENTS__.push('pc-select'));
      el.addEventListener('pc-state-change', () => w.__WC_CHART_EVENTS__.push('pc-state-change'));
    });

    const chtEl = page.locator('#wc-cht');
    await expect(chtEl.locator('svg')).toBeVisible();

    // Toggle Forecast series off in legend and select Q2 bar
    await chtEl.getByRole('button', { name: 'Hide Forecast series' }).click();
    await chtEl.getByRole('button', { name: /Q2, Actual/ }).click();

    const eventsBeforeDetach = await page.evaluate(
      () => (window as unknown as { __WC_CHART_EVENTS__: string[] }).__WC_CHART_EVENTS__
    );
    expect(eventsBeforeDetach).toContain('pc-select');
    expect(eventsBeforeDetach).toContain('pc-state-change');

    // Update type attribute and data property
    await page.evaluate(() => {
      const el = document.getElementById('wc-cht') as unknown as {
        data: Array<Record<string, unknown>>;
        setAttribute: (k: string, v: string) => void;
      };
      el.setAttribute('type', 'line');
      el.data = [
        { quarter: 'Q1', actual: 130, forecast: 100 },
        { quarter: 'Q2', actual: 190, forecast: 150 },
        { quarter: 'Q3', actual: 175, forecast: 170 },
      ];
    });
    await expect(chtEl.locator('svg polyline')).toBeVisible();

    // Detach and reattach into host2 -> preserves hiddenSeries & selectedCategory
    await page.evaluate(() => {
      const el = document.getElementById('wc-cht')!;
      const host2 = document.getElementById('wc-chart-host-2')!;
      el.remove();
      host2.appendChild(el);
    });

    const restoredState = await page.evaluate(() => {
      const el = document.getElementById('wc-cht') as unknown as {
        chart: { getState: () => unknown };
      };
      return el.chart.getState();
    });
    expect(restoredState).toMatchObject({
      hiddenSeries: ['forecast'],
      selectedCategory: 'Q2',
    });

    expect(errors).toEqual([]);
  });
});
