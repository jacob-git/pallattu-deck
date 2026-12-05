import { expect, test } from '@playwright/test';

test('column menu fits formatted content and available space while preserving pins and limits', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173');
  await page.evaluate(async () => {
    const { PallattuTable } = await import('/packages/table/src/index.ts');
    const host = document.createElement('div');
    host.id = 'sizing-example';
    host.style.cssText = 'position:fixed;inset:0;width:620px;height:250px;background:white;z-index:9999';
    document.body.append(host);
    new PallattuTable(host, {
      selectable: true, rows: [{ id: 1, amount: 12, priority: 'High' }], pinnedTotals: true,
      columns: [
        { key: 'id', width: 80, pinned: 'left', maxWidth: 80 },
        { key: 'amount', width: 100, minWidth: 100, format: () => 'Outstanding balance for the quarter' },
        { key: 'priority', width: 100, maxWidth: 110 },
        { key: 'reserve', width: 90, pinned: 'right', minWidth: 90 },
      ],
    });
  });
  const host = page.locator('#sizing-example');
  const grid = host.getByRole('grid');
  const header = (key: string) => grid.locator('[data-pt-sort-key="' + key + '"]');
  const width = (key: string) => header(key).evaluate(el => el.getBoundingClientRect().width);
  await host.locator('summary').press('Enter');
  await host.getByRole('button', { name: 'Fit columns to content' }).press('Enter');
  expect(await width('amount')).toBeGreaterThan(170);
  const pinnedLeft = await width('id');
  const pinnedRight = await width('reserve');
  await host.getByRole('button', { name: 'Fit columns to viewport' }).press('Enter');
  expect(await width('id')).toBe(pinnedLeft);
  expect(await width('reserve')).toBe(pinnedRight);
  expect(await width('priority')).toBe(110);
  expect(await grid.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  expect(await grid.locator('[data-pt-col-key="amount"]').evaluate(el => el.getBoundingClientRect().width))
    .toBeCloseTo(await width('amount'), 1);
  await host.evaluate(el => { el.style.width = '200px'; });
  await host.getByRole('button', { name: 'Fit columns to viewport' }).press('Enter');
  expect(await width('amount')).toBe(100);
  expect(await grid.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
});

test('priority header uses business order in both directions', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173');
  await page.locator('[data-scroll-target="standalone-custom-table"]').first().evaluate(el => (el as HTMLElement).click());
  const grid = page.locator('#standalone-custom-table');
  const sort = grid.getByRole('columnheader', { name: /Priority/ });
  const values = grid.locator('[data-pt-col-key="priority"]');
  await sort.press('Enter');
  await expect(values).toHaveText(['Critical', 'High', 'Medium', 'Medium', 'Low']);
  await sort.press('Enter');
  await expect(values).toHaveText(['Low', 'Medium', 'Medium', 'High', 'Critical']);
});

test('remote content fitting measures a loaded derived value without requesting more rows', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173');
  const result = await page.evaluate(async () => {
    const { PallattuTable } = await import('/packages/table/src/index.ts');
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed;inset:0;width:400px;height:180px';
    document.body.append(host);
    let requests = 0;
    const table = new PallattuTable(host, {
      rows: [], columns: [{ key: 'detail', valueGetter: row => row.description }],
      remoteRowSource: { blockSize: 20, async getRows(req) {
        requests++;
        return { totalRows: 200, rows: Array.from({ length: req.endRow - req.startRow }, (_, i) => ({
          id: req.startRow + i, description: i === 19 ? 'Offscreen loaded record with a long description' : 'Short',
        })) };
      } },
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    const before = requests;
    table.fitColumnsToContent();
    const width = table.getState().columnWidths.detail;
    await new Promise(resolve => setTimeout(resolve, 0));
    table.destroy();
    host.remove();
    return { before, requests, width };
  });
  expect(result.before).toBeGreaterThan(0);
  expect(result.requests).toBe(result.before);
  expect(result.width).toBeGreaterThan(180);
});
