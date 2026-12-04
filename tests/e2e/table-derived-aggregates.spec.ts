import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test('Derived margin column sorts, compares weighted vs row-average totals, counts distinct accounts, and exports CSV', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(`${DEV_BASE}#example/standalone-derived-table`);
  const table = page.locator('#standalone-derived-table .pt-table-root');
  await expect(table).toBeVisible();

  // Pinned totals compare Weighted Margin (33.1%) vs Row-Avg Margin (50%) and Distinct Accounts (2)
  await expect(table.locator('[data-pt-total-col="account"]')).toHaveText('2');
  await expect(table.locator('[data-pt-total-col="marginAvg"]')).toHaveText('50%');
  await expect(table.locator('[data-pt-total-col="marginWeighted"]')).toHaveText('33.1%');

  // Sort by derived Margin (Weighted) descending -> 80% row moves to top
  const weightedHeader = table.locator('[role="columnheader"]', { hasText: 'Margin (Weighted)' });
  await weightedHeader.click();
  await weightedHeader.click();
  await expect(table.locator('[role="row"][aria-rowindex="2"]')).toContainText('80%');

  // Export XLSX and CSV toasts confirm both typed workbook and CSV exports work
  await page.locator('#btn-derived-export-xlsx').click();
  await expect(page.locator('#demo-toast')).toContainText('Exported typed XLSX workbook');

  await page.locator('#btn-derived-export-csv').click();
  await expect(page.locator('#demo-toast')).toContainText('Exported derived margin CSV (4 rows)');

  expect(errors).toEqual([]);
});
