import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test('Remote grouping expands a region to fetch children and renders grand totals over 100,000 unloaded rows', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(`${DEV_BASE}#example/standalone-remote-table`);
  const table = page.locator('#standalone-remote-table .pt-table-root');
  await expect(table).toBeVisible();

  // Grand total footer displays server-computed total over all 100,000 unloaded rows
  await expect(table.locator('[data-pt-total-col="id"]')).toContainText('Total (100,000)');
  await expect(table.locator('[data-pt-total-col="amount"]')).toContainText('$');

  // Enable Remote Grouping by Region
  await page.locator('#chk-remote-group').check();
  await expect(page.locator('#remote-request-preview')).toContainText('groupKeys=["region"]');
  await expect(table).toContainText('North (25,000)');
  await expect(table.locator('[data-pt-total-col="id"]')).toContainText('Total (100,000)');

  // Expand North region -> triggers lazy groupPath=["North"] child fetch
  await table.locator('[role="row"]', { hasText: 'North (25,000)' }).click();
  await expect(page.locator('#remote-request-preview')).toContainText('groupPath=["North"]');
  await expect(table).toContainText('REM-000001');

  expect(errors).toEqual([]);
});
