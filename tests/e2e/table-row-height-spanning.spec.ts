import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test('Auto row height wraps long descriptions, expands detail panel while scrolling, and renders colSpan/rowSpan', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(`${DEV_BASE}#example/standalone-spanning-table`);
  const table = page.locator('#standalone-spanning-table .pt-table-root');
  await expect(table).toBeVisible();

  // Horizontal colSpan on milestone banner row 1 (sp-1)
  const bannerCell = table.locator('[data-pt-row-key="sp-1"] [data-pt-col-key="description"]');
  await expect(bannerCell).toHaveAttribute('aria-colspan', '2');

  // Vertical rowSpan on Department column of sp-2
  const spanDeptCell = table.locator('[data-pt-row-key="sp-2"] [data-pt-col-key="department"]');
  await expect(spanDeptCell).toHaveAttribute('aria-rowspan', '2');

  // Wrapped long description row (sp-2) has height > base 36px
  const wrappedRowHeight = await table
    .locator('[data-pt-row-key="sp-2"]')
    .evaluate((el) => parseFloat((el as HTMLElement).style.height));
  expect(wrappedRowHeight).toBeGreaterThan(36);

  // Expand detail panel for sp-2 and verify detail panel height and content
  await page.locator('#btn-spanning-toggle-detail').click();
  const detailRow = table.locator('[data-pt-row-detail="sp-2"]');
  await expect(detailRow).toBeVisible();
  await expect(detailRow).toContainText('Expanded Detail Panel for sp-2');

  // Scroll down and verify later virtualized rows render cleanly
  await table.locator('[role="grid"]').evaluate((el) => {
    el.scrollTop = 600;
    el.dispatchEvent(new Event('scroll'));
  });
  await expect(table).toContainText('Security');

  expect(errors).toEqual([]);
});
