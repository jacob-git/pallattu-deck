import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test('Create chart from selected range updates live in linked mode and stays frozen in snapshot mode', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(`${DEV_BASE}#example/standalone-range-chart-table`);
  const table = page.locator('#standalone-range-chart-table .pt-table-root');
  await expect(table).toBeVisible();

  // Select Q1-Q4 range and create a linked bar chart
  await page.locator('#btn-range-select-demo').click();
  await page.locator('#btn-range-create-chart').click();

  const chart = page.locator('#standalone-range-chart svg');
  await expect(chart).toBeVisible();
  await expect(page.locator('#range-chart-status')).toContainText('4 rows');

  // Filter grid to Q1 only while in Linked mode -> chart updates to 1 row
  const qFilter = table.locator('input[type="search"], input[type="text"], input:not([type])').first();
  await qFilter.fill('Q1');
  await expect(page.locator('#range-chart-status')).toContainText('Linked chart updated after grid filter (1 rows)');

  // Switch to Snapshot mode, clear filter -> chart remains frozen (status does not report linked update)
  await page.locator('#select-range-chart-mode').selectOption('snapshot');
  await qFilter.fill('');
  await expect(page.locator('#range-chart-status')).toContainText('snapshot mode: chart is frozen');

  expect(errors).toEqual([]);
});
