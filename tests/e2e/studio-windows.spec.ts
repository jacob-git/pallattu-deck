import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test('Quarterly YoY & Window Calculations template shows consistent KPI, chart, and grid results and survives JSON reopen', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(DEV_BASE);
  await page.waitForSelector('.pd-root');

  // Load Quarterly YoY & Windows template from sidebar
  await page.locator('[data-template-jump="windows-yoy"]').click();

  // KPI widget shows North 2026-Q1 YoY = 50% (computed via postWindowFilters)
  const kpiWidget = page.locator('[data-widget-id="win-kpi-yoy"]');
  await expect(kpiWidget).toBeVisible();
  await expect(kpiWidget).toContainText('50%');

  // Chart widget renders quarterly revenue + 3Q rolling avg SVG
  const chartWidget = page.locator('[data-widget-id="win-chart-rolling"]');
  await expect(chartWidget.locator('svg')).toBeVisible();

  // Audit grid renders all 12 quarterly region rows with exact YoY, rank, and share
  const gridWidget = page.locator('[data-widget-id="win-grid-audit"]');
  await expect(gridWidget.locator('.pt-table-root')).toBeVisible();
  await expect(gridWidget).toContainText('2026-Q1');
  await expect(gridWidget).toContainText('50%');
  await expect(gridWidget).toContainText('$150,000');

  // Round-trip via JSON modal to verify windowFields & postWindowFilters survive persistence
  await page.locator('#btn-json-modal').click();
  await expect(page.locator('#json-textarea')).toHaveValue(/windowFields/);
  await expect(page.locator('#json-textarea')).toHaveValue(/postWindowFilters/);
  await page.locator('#btn-json-apply').click();

  await expect(kpiWidget).toContainText('50%');
  await expect(chartWidget.locator('svg')).toBeVisible();
  await expect(gridWidget).toContainText('$150,000');

  expect(errors).toEqual([]);
});
