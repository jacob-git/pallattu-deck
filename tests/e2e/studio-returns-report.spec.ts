import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test('analyst builds monthly distinct-order returns report from blank Studio UI, labels spike, saves, and reopens without editing JSON', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(DEV_BASE);
  await page.waitForSelector('.pd-root');

  // Mount a fresh blank studio with hand-checked orders & returns datasets
  await page.evaluate(async () => {
    const { PallattuDeck, createDefaultConfig, serializeDeckConfig } = await import(
      '/packages/deck/src/index.ts'
    );

    const orders = [
      // Jan 2026: 4 orders, 2 distinct returned (O1 has 2 return records, O2 has 1) -> 50%
      { orderId: 'O1', orderDate: '2026-01-05', amount: 100 },
      { orderId: 'O2', orderDate: '2026-01-12', amount: 150 },
      { orderId: 'O3', orderDate: '2026-01-18', amount: 200 },
      { orderId: 'O4', orderDate: '2026-01-25', amount: 120 },
      // Feb 2026: 2 orders, 0 returns -> 0%
      { orderId: 'O5', orderDate: '2026-02-04', amount: 180 },
      { orderId: 'O6', orderDate: '2026-02-19', amount: 90 },
      // Mar 2026: 4 orders, 3 distinct returned -> 75% spike
      { orderId: 'O7', orderDate: '2026-03-02', amount: 110 },
      { orderId: 'O8', orderDate: '2026-03-09', amount: 140 },
      { orderId: 'O9', orderDate: '2026-03-16', amount: 160 },
      { orderId: 'O10', orderDate: '2026-03-23', amount: 130 },
    ];

    const returns = [
      { returnId: 'R1', orderId: 'O1', reason: 'Damaged' },
      { returnId: 'R2', orderId: 'O1', reason: 'Duplicate claim' }, // second return for same order!
      { returnId: 'R3', orderId: 'O2', reason: 'Wrong size' },
      { returnId: 'R4', orderId: 'O7', reason: 'Defective' },
      { returnId: 'R5', orderId: 'O8', reason: 'Defective' },
      { returnId: 'R6', orderId: 'O9', reason: 'Late delivery' },
    ];

    const host = document.createElement('div');
    host.id = 'returns-studio-host';
    host.style.cssText =
      'position:fixed;inset:0;background:#fff;z-index:10000;overflow:auto;padding:12px;';
    document.body.appendChild(host);

    let savedJson = '';
    let rejectNextSave = true;
    const deck = new PallattuDeck({
      config: createDefaultConfig({ id: 'blank-returns', title: 'Monthly Returns Report' }),
      mode: 'edit',
      datasets: [
        { id: 'orders', name: 'Orders', rows: orders },
        { id: 'returns', name: 'Returns', rows: returns },
      ],
      onSave: (cfg) => {
        if (rejectNextSave) {
          rejectNextSave = false;
          throw new Error('The report store is unavailable.');
        }
        savedJson = serializeDeckConfig(cfg);
      },
    }).mount(host);

    (window as any).__returnsTest = {
      deck,
      orders,
      returns,
      getSavedJson: () => savedJson,
      reopenSaved: async () => {
        deck.destroy();
        host.innerHTML = '';
        const reopened = new PallattuDeck({
          config: savedJson,
          mode: 'view',
          datasets: [
            { id: 'orders', name: 'Orders', rows: orders },
            { id: 'returns', name: 'Returns', rows: returns },
          ],
        }).mount(host);
        (window as any).__returnsTest.reopened = reopened;
        const widget = reopened.exportConfig().widgets[0]!;
        return reopened.query(widget.query!);
      },
    };
  });

  const studio = page.locator('#returns-studio-host');

  // 1. Add a Chart widget from blank canvas and select it via its header
  await studio.locator('select[aria-label="Add widget"]').selectOption('chart');
  await studio.locator('.pd-widget-header').first().click();
  await expect(studio.locator('.pd-inspector')).toBeVisible();

  // 2. Configure X-Axis = orderDate, Date Grain = month, Value Format = percent, Y-Axis Title
  await studio.locator('.pd-inspector select').nth(2).selectOption('orderDate');
  await studio.locator('[data-pd-date-grain]').selectOption('month');

  // 3. Create & join relationship orders.orderId -> returns.orderId (one-to-many)
  await studio.locator('[data-pd-rel-from-field]').selectOption('orderId');
  await studio.locator('[data-pd-rel-to-dataset]').selectOption('returns');
  await studio.locator('[data-pd-rel-to-field]').selectOption('orderId');
  await studio.locator('[data-pd-rel-cardinality]').selectOption('one-to-many');
  await studio.locator('[data-pd-rel-add]').click();

  // Verify Joined Rows Preview is visible (11 joined rows: 10 orders + 1 extra row for O1's 2nd return)
  await expect(studio.locator('[data-pd-join-preview]')).toContainText('Joined preview (11 rows)');

  // 4. Define totalOrders = countDistinct(orderId) and returnedOrders = countDistinct(orderId where returnId)
  await studio.locator('[data-pd-measure-alias]').fill('totalOrders');
  await studio.locator('[data-pd-measure-field]').selectOption('orderId');
  await studio.locator('[data-pd-measure-op]').selectOption('countDistinct');
  await studio.locator('[data-pd-measure-where]').selectOption('');
  await studio.locator('[data-pd-measure-add]').click();

  await studio.locator('[data-pd-measure-alias]').fill('returnedOrders');
  await studio.locator('[data-pd-measure-field]').selectOption('orderId');
  await studio.locator('[data-pd-measure-op]').selectOption('countDistinct');
  await studio.locator('[data-pd-measure-where]').selectOption('returnId');
  await studio.locator('[data-pd-measure-add]').click();

  // 5. Verify invalid expression surfaces actionable error naming the unknown field
  await studio.locator('[data-pd-expr-alias]').fill('badRate');
  await studio.locator('[data-pd-expr-input]').fill('unknownField / totalOrders');
  await studio.locator('[data-pd-expr-add]').click();
  await expect(studio.locator('[data-pd-expr-error]')).toContainText('unknownField');

  // 6. Add valid calculated measure returnRate = returnedOrders / totalOrders
  await studio.locator('[data-pd-expr-alias]').fill('returnRate');
  await studio.locator('[data-pd-expr-input]').fill('returnedOrders / totalOrders');
  await studio.locator('[data-pd-expr-add]').click();

  // Set Value Format = percent and Y-Axis Title = Return Rate
  await studio
    .locator('.pd-inspector .pd-inspector-field', { hasText: 'Value Format' })
    .locator('select')
    .selectOption('percent');
  await studio
    .locator('.pd-inspector .pd-inspector-field', { hasText: 'Y-Axis Title' })
    .locator('input')
    .fill('Return Rate');
  await studio
    .locator('.pd-inspector .pd-inspector-field', { hasText: 'Y-Axis Title' })
    .locator('input')
    .dispatchEvent('change');

  // 7. Label the March spike via Chart Annotations UI
  await studio.locator('[data-pd-ann-axis]').selectOption('x');
  await studio.locator('[data-pd-ann-value]').fill('2026-03');
  await studio.locator('[data-pd-ann-label]').fill('March spike');
  await studio.locator('[data-pd-ann-add]').click();

  // 8. Reject and retry a keyboard-initiated save without losing focus.
  const save = studio.getByRole('button', { name: 'Save', exact: true });
  const status = studio.locator('.pd-sr-only[role="status"]');
  await save.press('Enter');
  await expect(status).toHaveText('Save failed: The report store is unavailable.');
  await expect(save).toBeFocused();
  await save.press('Enter');
  await expect(studio.locator('[data-pd-save-status="saved"]')).toBeVisible();
  await expect(status).toContainText('Saved');
  await expect(save).toBeFocused();

  // 9. Destroy and reopen purely from saved JSON + host datasets (no JSON editing)
  const restoredResult = await page.evaluate(async () => {
    return (window as any).__returnsTest.reopenSaved();
  });

  // Verify exact hand-checked monthly return rates (no fan-out inflation, 0-return month intact)
  const byMonth = Object.fromEntries(
    restoredResult.rows.map((r: any) => [String(r.orderDate), Number(r.returnRate)])
  );
  expect(byMonth['2026-01']).toBeCloseTo(0.5, 5); // 2 distinct returned / 4 orders = 50%
  expect(byMonth['2026-02']).toBeCloseTo(0.0, 5); // 0 returned / 2 orders = 0%
  expect(byMonth['2026-03']).toBeCloseTo(0.75, 5); // 3 distinct returned / 4 orders = 75%

  // Verify restored chart SVG renders the spike annotation and Y-axis title
  await expect(studio.locator('svg')).toContainText('March spike');
  await expect(studio.locator('svg')).toContainText('Return Rate');
  expect(errors).toEqual([]);
});

test('finished returns template joins both widgets and reopens with correct totals', async ({ page }) => {
  await page.goto(`${DEV_BASE}/#studio/returns-finished`);
  const chart = page.locator('[data-widget-id="returns-rate-chart"]');
  const auditTable = page.locator('[data-widget-id="returns-monthly-table"]');
  const rates = auditTable.locator('[data-pt-col-key="returnRate"]');
  await expect(rates).toHaveText(['50%', '0%', '75%']);
  await expect.poll(() => rates.first().evaluate(cell => {
    const grid = cell.closest('[role="grid"]')!;
    return cell.getBoundingClientRect().right <= grid.getBoundingClientRect().right + 1;
  })).toBe(true);
  await expect(chart.locator('svg [aria-label*="2026-03"][aria-label*="75%"]')).toHaveCount(1);
  await expect(chart.locator('svg')).toContainText('March spike');

  await page.getByRole('button', { name: 'Save & Reopen JSON' }).click();
  await expect(rates).toHaveText(['50%', '0%', '75%']);
  await expect(chart.locator('svg [aria-label*="2026-03"][aria-label*="75%"]')).toHaveCount(1);
});
