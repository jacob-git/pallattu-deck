import { expect, test, type Page } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

async function selectProduct(page: Page, product: 'charts' | 'table' | 'export'): Promise<void> {
  await page.locator('#btn-products-menu').click();
  await page.locator(`#products-dropdown-menu [data-product-nav="${product}"]`).click();
}

test.describe('v1.4.0 Interactive Playground Showcases', () => {
  test('exercises 100K Canvas plot, conditional formatting grid, and native PPTX/PDF showcases with 0 console errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    // 1. 100K High-Density Canvas Plot Layer (Charts)
    await selectProduct(page, 'charts');
    await page.locator('[data-tab-jump="charts"][data-scroll-target="standalone-canvas-plot"]').click();

    const canvasCardHost = page.locator('#standalone-canvas-plot');
    await expect(canvasCardHost.locator('canvas[data-pc-canvas-layer="true"]')).toBeVisible();
    await expect(page.locator('#canvas-demo-status')).toContainText('canvas');
    await expect(page.locator('#canvas-demo-status')).toContainText('100,000 pts');

    await page.selectOption('#canvas-demo-type', 'heatmap');
    await expect(page.locator('#canvas-demo-status')).toContainText('10,000 pts');

    await page.locator('[data-code-toggle="standalone-canvas-plot"]').click();
    await expect(page.locator('[data-code-toggle="standalone-canvas-plot"]')).toHaveAttribute(
      'aria-expanded',
      'true'
    );

    // 2. Conditional Formatting & XLSX Rules (Table)
    await selectProduct(page, 'table');
    await page
      .locator('[data-tab-jump="table"][data-scroll-target="standalone-conditional-format-table"]')
      .click();

    const cfHost = page.locator('#standalone-conditional-format-table');
    await expect(cfHost.locator('[data-pt-row-key]').first()).toBeVisible();
    await expect(page.locator('#cf-demo-status')).toContainText('4 active rules');

    await page.locator('#cf-toggle-highlight').uncheck();
    await expect(page.locator('#cf-demo-status')).toContainText('2 active rules');

    await page.locator('[data-code-toggle="standalone-conditional-format-table"]').click();
    await expect(
      page.locator('[data-code-toggle="standalone-conditional-format-table"]')
    ).toHaveAttribute('aria-expanded', 'true');

    // 3. Native Editable PPTX Charts & Unicode PDF (Export)
    await selectProduct(page, 'export');
    await page
      .locator('[data-tab-jump="export"][data-scroll-target="standalone-export-native-chart"]')
      .click();

    await page.selectOption('#export-chart-kind', 'line');
    await page.locator('#btn-export-native-pptx').click();
    await expect(page.locator('#export-native-chart-status')).toContainText('embedded <c:chart>');

    await page.locator('#btn-export-native-pdf').click();
    await expect(page.locator('#export-native-chart-status')).toContainText('.pdf');

    await page.locator('[data-code-toggle="export-native-chart-mount"]').click();
    await expect(page.locator('[data-code-toggle="export-native-chart-mount"]')).toHaveAttribute(
      'aria-expanded',
      'true'
    );

    expect(errors).toEqual([]);
  });

  test('keeps export demo download buttons disabled until lazy handler attaches under delayed load', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.route('**/export-demo*', async (route) => {
      await new Promise((r) => setTimeout(r, 450));
      await route.continue();
    });

    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await selectProduct(page, 'export');
    const pptxBtn = page.locator('#btn-export-native-pptx');
    const pdfBtn = page.locator('#btn-export-native-pdf');

    // Before delayed module finishes loading, controls stay disabled
    await expect(pptxBtn).toBeDisabled();
    await expect(pdfBtn).toBeDisabled();

    // Once enabled, the very first click succeeds
    await expect(pptxBtn).toBeEnabled({ timeout: 5000 });
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      pptxBtn.click(),
    ]);
    expect(download.suggestedFilename()).toContain('.pptx');
    await expect(page.locator('#export-native-chart-status')).toContainText('embedded <c:chart>');
    expect(errors).toEqual([]);
  });
});
