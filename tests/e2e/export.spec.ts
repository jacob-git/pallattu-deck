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

  test('renders real Chromium PDF & 2x SVG PPTX and exercises PDF-to-PPTX in the Node Lab', async ({ page }) => {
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

    await expect(page.locator('#standalone-export-node-lab')).toBeVisible();
    await expect(page.locator('#export-node-capabilities')).toContainText('Node Dev Server: Ready');
    await expect(page.locator('#export-node-capabilities')).toContainText('Chromium: Ready');

    // 1. Headless Chromium PDF render via dev middleware
    const [nodePdfDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btn-node-chromium-pdf').click(),
    ]);
    expect(nodePdfDownload.suggestedFilename()).toMatch(/\.pdf$/);
    const pdfBytes = readFileSync((await nodePdfDownload.path())!);
    expect(pdfBytes.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    await expect(page.locator('#export-node-status')).toContainText('@pallattu/export/node');

    // 2. Headless Chromium 2x PNG SVG-to-PPTX render via dev middleware
    const [nodePptxDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('#btn-node-chromium-pptx').click(),
    ]);
    expect(nodePptxDownload.suggestedFilename()).toMatch(/\.pptx$/);
    const pptxBytes = readFileSync((await nodePptxDownload.path())!);
    expect(pptxBytes[0]).toBe(0x50);
    expect(pptxBytes[1]).toBe(0x4b);

    // 3. External PDF-to-PPTX sample conversion (downloads .pptx if Poppler/PyMuPDF installed, else shows install guidance cleanly)
    await page.locator('#btn-node-convert-sample').click();
    await expect(page.locator('#export-node-status')).toContainText(/CONVERSION_ENGINE_UNAVAILABLE|Downloaded/);

    // 4. Open Node API Docs page directly from card CTA
    await page.locator('#standalone-export-node-lab [data-doc="export-node-api"]').click();
    await expect(page.locator('#docs-content-root h2')).toHaveText('Node.js & PDF-to-PPTX (@pallattu/export/node)');

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
