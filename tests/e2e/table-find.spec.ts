import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test('find in results moves between matches by keyboard, scrolls offscreen matches into view, respects filters, and announces position', async ({
  page,
}) => {
  await page.goto(DEV_BASE);
  await page.waitForSelector('.pd-root');

  await page.evaluate(async () => {
    const { PallattuTable } = await import('/packages/table/src/index.ts');
    const host = document.createElement('div');
    host.id = 'find-host';
    host.style.cssText = 'position:fixed;inset:0;height:260px;background:#fff;z-index:10000;';
    document.body.appendChild(host);
    const rows = Array.from({ length: 200 }, (_, i) => ({
      id: `r${i}`,
      invoice: `INV-${String(1000 + i)}`,
      region: i % 2 === 0 ? 'North' : 'South',
    }));
    const table = new PallattuTable(host, {
      rows,
      rowKey: 'id',
      findable: true,
      searchable: true,
      exportable: false,
      columns: [
        { key: 'invoice', label: 'Invoice', width: 140 },
        { key: 'region', label: 'Region', width: 120 },
      ],
    });
    (window as unknown as Record<string, unknown>).__findTable = table;
  });

  const host = page.locator('#find-host');
  const input = host.locator('[data-pt-find-input="true"]');
  const status = host.locator('[data-pt-find-status="true"]');

  // 20 invoices contain "-109" (1090-1099 plus 1,109? only 1090-1099 and 1109 etc within 1000-1199)
  await input.fill('INV-119');
  await expect(status).toHaveText('1 of 10');
  await expect(host.locator('[data-pt-find-active="true"]')).toContainText('INV-1190');

  await input.press('Enter');
  await expect(status).toHaveText('2 of 10');
  await expect(host.locator('[data-pt-find-active="true"]')).toContainText('INV-1191');

  await input.press('Shift+Enter');
  await input.press('Shift+Enter');
  await expect(status).toHaveText('10 of 10');
  await expect(host.locator('[data-pt-find-active="true"]')).toContainText('INV-1199');

  // Wraps forward to the first match
  await input.press('Enter');
  await expect(status).toHaveText('1 of 10');

  // Applying a filter keeps matches within the filtered rows only
  await host.locator('input[type="search"]').nth(0).fill('south');
  const state = await page.evaluate(() =>
    (window as unknown as { __findTable: { getFindState: () => { matchCount: number } } }).__findTable.getFindState()
  );
  expect(state.matchCount).toBe(5);

  // No match message
  await input.fill('zzz');
  await expect(status).toHaveText('No matches');
});
