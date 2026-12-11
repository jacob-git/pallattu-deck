import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test.describe('Declarative detailTable Sub-Grid & Multi-Sheet Deck XLSX', () => {
  test('expands and collapses declarative detailTable sub-grid with child search and cleanup', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/table-only.html`);

    await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');
      document.body.innerHTML = '';
      const host = document.createElement('div');
      host.id = 'detail-subgrid-host';
      host.style.cssText = 'width:760px;height:420px;';
      document.body.appendChild(host);

      new PallattuTable(host, {
        rowKey: 'id',
        rows: [
          {
            id: 'ORD-101',
            customer: 'Northwind Logistics',
            total: 4200,
            items: [
              { sku: 'SKU-A1', product: 'Gateway Sensor', qty: 4, price: 800 },
              { sku: 'SKU-B2', product: 'Edge Controller', qty: 2, price: 500 },
            ],
          },
          {
            id: 'ORD-102',
            customer: 'Meridian Health',
            total: 1950,
            items: [{ sku: 'SKU-C3', product: 'Probe Kit', qty: 3, price: 650 }],
          },
        ],
        columns: [
          { key: 'id', label: 'Order', width: 150 },
          { key: 'customer', label: 'Customer', width: 220 },
          { key: 'total', label: 'Total', valueFormat: 'currency', align: 'right' },
        ],
        detailTable: {
          rowsField: 'items',
          height: 150,
          tableOptions: {
            searchable: true,
          },
        },
      });
    });

    const toggleBtn = page.locator('[data-pt-detail-toggle="ORD-101"]');
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    await toggleBtn.click();

    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'true');
    const detailSubgrid = page.locator('[data-pt-detail-table="ORD-101"]');
    await expect(detailSubgrid).toBeVisible();
    await expect(detailSubgrid.getByRole('grid')).toBeVisible();
    await expect(detailSubgrid).toContainText('Gateway Sensor');
    await expect(detailSubgrid).toContainText('Edge Controller');

    await detailSubgrid.getByRole('searchbox').fill('Edge');
    await expect(detailSubgrid).toContainText('Edge Controller');
    await expect(detailSubgrid).not.toContainText('Gateway Sensor');

    // Collapse cleanly unmounts nested detail panel
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('aria-expanded', 'false');
    await expect(detailSubgrid).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test('exports Studio dashboard widgets into a multi-sheet .xlsx ZIP archive', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(`${PACKED_BASE}/studio.html`);

    const zipInfo = await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig } = await import('@pallattu/deck');
      document.body.innerHTML = '';
      const host = document.createElement('div');
      host.style.cssText = 'width:1000px;height:620px;';
      document.body.appendChild(host);

      const cfg = createDefaultConfig({ title: 'Q4 Summary' });
      const rows = [
        { region: 'North', revenue: 64000, units: 18 },
        { region: 'South', revenue: 48000, units: 14 },
      ];
      cfg.datasets = [{ id: 'orders', name: 'Orders', rowCount: rows.length }];
      cfg.widgets = [
        {
          id: 'w-kpi',
          type: 'kpi',
          title: 'Revenue KPI',
          position: { x: 0, y: 0, w: 4, h: 2 },
          query: {
            datasetId: 'orders',
            aggregations: [{ field: 'revenue', op: 'sum', as: 'totalRev' }],
          },
          options: { yField: 'totalRev', kpiLabel: 'Revenue KPI' },
        },
        {
          id: 'w-table',
          type: 'table',
          title: 'Regional Table',
          position: { x: 0, y: 2, w: 6, h: 4 },
          query: { datasetId: 'orders' },
          options: {
            columns: [
              { key: 'region', label: 'Region' },
              { key: 'revenue', label: 'Revenue', valueFormat: 'currency' },
            ],
          },
        },
        {
          id: 'w-chart',
          type: 'chart',
          title: 'Regional Chart',
          position: { x: 6, y: 0, w: 6, h: 4 },
          query: { datasetId: 'orders' },
          options: { chartType: 'bar', xField: 'region', yField: 'revenue' },
        },
      ];

      const deck = new PallattuDeck({
        config: cfg,
        datasets: [{ id: 'orders', name: 'Orders', rows }],
      });
      deck.mount(host);

      const bytes = deck.exportXlsx();
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const decoder = new TextDecoder();
      const sheetNames: string[] = [];
      let pos = 0;
      let workbookXml = '';
      while (pos + 30 <= bytes.length) {
        if (view.getUint32(pos, true) !== 0x04034b50) break;
        const size = view.getUint32(pos + 22, true);
        const nameLen = view.getUint16(pos + 26, true);
        const extraLen = view.getUint16(pos + 28, true);
        const entryName = decoder.decode(bytes.subarray(pos + 30, pos + 30 + nameLen));
        const dataStart = pos + 30 + nameLen + extraLen;
        sheetNames.push(entryName);
        if (entryName === 'xl/workbook.xml') {
          workbookXml = decoder.decode(bytes.subarray(dataStart, dataStart + size));
        }
        pos = dataStart + size;
      }

      return {
        magic: [bytes[0], bytes[1]],
        sheetNames,
        workbookXml,
      };
    });

    expect(zipInfo.magic).toEqual([0x50, 0x4b]);
    expect(zipInfo.sheetNames).toContain('xl/worksheets/sheet1.xml');
    expect(zipInfo.sheetNames).toContain('xl/worksheets/sheet2.xml');
    expect(zipInfo.sheetNames).toContain('xl/worksheets/sheet3.xml');
    expect(zipInfo.workbookXml).toContain('name="Summary"');
    expect(zipInfo.workbookXml).toContain('name="Regional Table"');
    expect(zipInfo.workbookXml).toContain('name="Regional Chart"');
    expect(errors).toEqual([]);
  });
});
