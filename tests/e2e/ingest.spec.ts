import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Embeddable Ingest Wizard UI & <pallattu-ingest> (@pallattu/ingest)', () => {
  test('completes full upload -> map -> review/fix -> failed CSV -> partial rejection retry flow', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.locator('#btn-products-menu').click();
    await page.locator('#products-dropdown-menu [data-product-nav="ingest"]').click();

    await expect(page.locator('#standalone-ingest-wizard .pi-root')).toBeVisible();
    await page.locator('#btn-ingest-sample-csv').click();

    // Step 2: Map Columns
    const wizard = page.locator('#ingest-wizard-mount .pi-root');
    await expect(wizard.locator('h3')).toHaveText('Map incoming columns to target fields');
    await expect(wizard.locator('[data-pi-source-header="Order #"]')).toHaveValue('orderId');
    await expect(wizard.locator('[data-pi-source-header="Total ($)"]')).toHaveValue('amount');

    // Override a mapping temporarily and verify required warning + restore
    await wizard.locator('[data-pi-source-header="Order #"]').selectOption('');
    await expect(wizard.locator('[role="alert"]')).toContainText('Missing required fields: orderId');
    await expect(wizard.locator('[data-pi-role="continue-review"]')).toBeDisabled();
    await wizard.locator('[data-pi-source-header="Order #"]').selectOption('orderId');
    await expect(wizard.locator('[data-pi-role="continue-review"]')).toBeEnabled();

    await wizard.locator('[data-pi-role="continue-review"]').click();

    // Step 3: Review & Fix (dirty sample has 5 rows: row 1 valid, row 2 neg amount, row 3 bad date, row 4 dup orderId = 3 invalid)
    await expect(wizard.locator('h3')).toHaveText('Review validation results and fix issues');
    await expect(wizard.locator('.pi-chip-error').first()).toContainText('With errors: 3');

    // Verify Download Failed CSV triggers a download
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      wizard.locator('[data-pi-role="download-failed"]').click(),
    ]);
    expect(download.suggestedFilename()).toBe('failed-rows.csv');

    // Toggle Show errors only and fix rows inline via keyboard Enter
    await wizard.locator('[data-pi-role="errors-only"]').check();
    await expect(wizard.locator('tbody tr')).toHaveCount(3);

    // Fix rowIndex 2 (spreadsheet Row 3: ORD-1002 neg amount -> 250), rowIndex 4 (dup orderId -> ORD-1009), and rowIndex 3 (bad date -> 2026-02-20)
    const row2Amount = wizard.locator('[data-pi-focus-key="cell:2:amount"]');
    await row2Amount.fill('250');
    await row2Amount.press('Enter');

    const row4Id = wizard.locator('[data-pi-focus-key="cell:4:orderId"]');
    await row4Id.fill('ORD-1009');
    await row4Id.press('Enter');

    const row3Date = wizard.locator('[data-pi-focus-key="cell:3:orderDate"]');
    await row3Date.fill('2026-02-20');
    await row3Date.press('Enter');

    // Now all 5 rows are valid
    await expect(wizard.locator('.pi-chip-valid').first()).toContainText('Valid: 5');
    await expect(wizard.locator('[data-pi-role="start-commit"]')).toContainText('Import Valid Rows (5)');

    // Step 4: First commit simulates server partial rejection on ORD-1003 (rowIndex 3)
    await wizard.locator('[data-pi-role="start-commit"]').click();
    await expect(wizard.locator('h3')).toHaveText('Import finished');
    await expect(wizard.locator('[role="alert"]')).toContainText('Credit hold on account');

    // Click Review & Retry Rejected Rows, clear rejection, and re-commit cleanly
    await wizard.locator('[data-pi-role="retry-rejected"]').click();
    await expect(wizard.locator('h3')).toHaveText('Review validation results and fix issues');
    await expect(wizard.locator('[data-pi-focus-key="cell:3:orderId"]')).toHaveValue('ORD-1003');
    // Touching row clears its server error on revalidation
    const retryCell = wizard.locator('[data-pi-focus-key="cell:3:customer"]');
    await retryCell.fill('Contoso Labs Approved');
    await retryCell.press('Enter');

    await wizard.locator('[data-pi-role="start-commit"]').click();
    await expect(wizard.locator('h3')).toHaveText('Import finished');
    await expect(page.locator('#ingest-wizard-status')).toContainText('Commit finished: 5 accepted, 0 rejected.');

    // Multi-sheet XLSX picker check
    await page.locator('#btn-ingest-sample-xlsx').click();
    await expect(wizard.locator('[data-pi-role="sheet-select"]')).toBeVisible();
    await wizard.locator('[data-pi-role="sheet-select"]').selectOption('Orders');
    await expect(wizard.locator('[data-pi-source-header="Order #"]')).toHaveValue('orderId');

    expect(errors).toEqual([]);
  });

  test('runs headless demo and <pallattu-ingest> Web Component with dark theme and RTL', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(`${DEV_BASE}#ingest`);
    await expect(page.locator('#standalone-ingest-headless')).toBeVisible();

    await page.locator('#btn-ingest-headless-run').click();
    await expect(page.locator('#ingest-headless-log')).toContainText('_import_errors');
    await expect(page.locator('#ingest-headless-log')).toContainText("'=cmd|");

    const wc = page.locator('#demo-ingest-wc');
    await expect(wc.locator('.pi-root')).toBeVisible();
    await page.locator('#btn-ingest-wc-load').click();
    await expect(wc.locator('h3')).toHaveText('Map incoming columns to target fields');
    await expect(page.locator('#ingest-wc-log')).toContainText('Event "pi-step-change"');

    await page.locator('#btn-ingest-wc-theme').click();
    await expect(wc).toHaveAttribute('theme', 'dark');
    await expect(wc.locator('.pi-root')).toHaveAttribute('data-theme', 'dark');

    await page.locator('#btn-ingest-wc-dir').click();
    await expect(wc).toHaveAttribute('dir', 'rtl');
    await expect(wc.locator('.pi-root')).toHaveAttribute('dir', 'rtl');

    expect(errors).toEqual([]);
  });
});
