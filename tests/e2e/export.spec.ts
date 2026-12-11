import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Embeddable Export UI, Deck Adapter & <pallattu-export> (@pallattu/export)', () => {
  test('downloads PPTX and PDF, previews Print HTML, cancels async server jobs, and switches themes', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.locator('#btn-products-menu').click();
    await page.locator('#products-dropdown-menu [data-product-nav="export"]').click();

    const panel = page.locator('#export-panel-mount .pe-ui-root');
    await expect(panel).toBeVisible();

    // 1. Instant PPTX download
    const [pptxDownload] = await Promise.all([
      page.waitForEvent('download'),
      panel.locator('[data-pe-role="export"]').click(),
    ]);
    expect(pptxDownload.suggestedFilename()).toMatch(/\.pptx$/);
    const pptxBytes = readFileSync((await pptxDownload.path())!);
    expect(pptxBytes[0]).toBe(0x50);
    expect(pptxBytes[1]).toBe(0x4b);
    const pptxAscii = pptxBytes.toString('latin1');
    expect(pptxAscii).toContain('ppt/charts/chart1.xml');
    expect(pptxAscii).toContain('Microsoft_Excel_Worksheet1.xlsx');
    await expect(panel.locator('[role="status"]')).toContainText('.pptx');

    // 2. Switch to PDF via keyboard/select and trigger real PDF download
    await panel.locator('[data-pe-role="format"]').selectOption('pdf');
    const [pdfDownload] = await Promise.all([
      page.waitForEvent('download'),
      panel.locator('[data-pe-role="export"]').click(),
    ]);
    expect(pdfDownload.suggestedFilename()).toMatch(/\.pdf$/);
    const pdfText = readFileSync((await pdfDownload.path())!).toString('latin1');
    expect(pdfText.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdfText).toContain('/SMask ');
    await expect(panel.locator('[role="status"]')).toContainText('.pdf');

    // 3. Switch to Print HTML and verify preview frame renders
    await panel.locator('[data-pe-role="format"]').selectOption('printHtml');
    await panel.locator('[data-pe-role="export"]').click();
    const previewFrame = page.locator('#export-print-preview-frame');
    await expect(previewFrame).toBeVisible();
    const srcdoc = await previewFrame.getAttribute('srcdoc');
    expect(srcdoc).toContain('@page');
    await expect(panel.locator('[role="status"]')).toContainText('print-ready HTML');

    // 4. Switch to Server Job mode, trigger async export, click Cancel, verify focus restoration & announcement
    await panel.locator('[data-pe-role="mode"]').selectOption('server');
    await panel.locator('[data-pe-role="export"]').click();
    const cancelBtn = panel.locator('[data-pe-role="cancel"]');
    await expect(cancelBtn).toBeVisible();
    await cancelBtn.focus();
    await cancelBtn.click();
    await expect(panel.locator('[role="status"]')).toContainText('Export cancelled.');
    await expect(panel.locator('[data-pe-role="export"]')).toBeFocused();

    // 5. Verify Deck Snapshot Adapter card
    await expect(page.locator('#adapter-doc-preview')).toContainText('Sales Operations Overview');
    await page.locator('#btn-adapter-pptx').click();
    await expect(page.locator('#adapter-export-status')).toContainText('Adapted PPTX built');

    // 6. Verify <pallattu-export> Web Component
    const wcRoot = page.locator('#export-wc-demo .pe-ui-root');
    await expect(wcRoot).toBeVisible();
    await expect(wcRoot.locator('[data-pe-role="format"]')).toHaveValue('pdf');
    await wcRoot.locator('[data-pe-role="format"]').selectOption('pptx');
    await expect(wcRoot.locator('[data-pe-role="aspect"]')).toBeVisible();

    // 7. Toggle Dark Theme and verify no console errors
    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).toHaveClass(/dark/);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
