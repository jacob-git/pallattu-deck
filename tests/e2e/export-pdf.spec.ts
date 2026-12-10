import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Client PDF Download & Print HTML (@pallattu/export/pdf)', () => {
  test('downloads a valid PDF with canvas RGBA /SMask image and renders print HTML in light and dark themes', async ({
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

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.evaluate(async () => {
        const { createExportDocument } = await import('/packages/export/src/index.ts');
        const { downloadPdfAsync } = await import('/packages/export/src/pdf.ts');

        const canvas = document.createElement('canvas');
        canvas.width = 48;
        canvas.height = 24;
        const ctx = canvas.getContext('2d')!;
        ctx.clearRect(0, 0, 48, 24);
        ctx.fillStyle = 'rgba(37, 99, 235, 0.85)';
        ctx.fillRect(4, 4, 40, 16);

        const doc = createExportDocument({
          title: 'Browser Canvas PDF',
          page: { pdfSize: 'letter', showPageNumbers: true },
          sections: [
            {
              title: 'Canvas Snapshot',
              blocks: [
                { type: 'text', text: 'Generated directly in Chromium.' },
                { type: 'image', dataUrl: canvas.toDataURL('image/png'), alt: 'Canvas chart', caption: 'RGBA chart' },
              ],
            },
          ],
        });

        await downloadPdfAsync(doc, { fileName: 'browser-canvas-export.pdf' });
      }),
    ]);

    expect(download.suggestedFilename()).toBe('browser-canvas-export.pdf');
    const downloadedPath = await download.path();
    expect(downloadedPath).toBeTruthy();
    const pdfBytes = readFileSync(downloadedPath!);
    const pdfText = pdfBytes.toString('latin1');
    expect(pdfText.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdfText.endsWith('%%EOF\n')).toBe(true);
    expect(pdfText).toContain('/SMask ');

    // Build and inspect print-ready HTML in both light and dark themes
    for (const mode of ['light', 'dark'] as const) {
      const html = await page.evaluate(async (themeMode) => {
        const { createExportDocument } = await import('/packages/export/src/index.ts');
        const { buildExportPrintHtml } = await import('/packages/export/src/pdf.ts');
        const doc = createExportDocument({
          title: `Print Layout (${themeMode})`,
          theme: { mode: themeMode },
          page: { pdfSize: 'a4', orientation: 'portrait' },
          sections: [
            {
              title: 'Revenue Summary',
              blocks: [
                {
                  type: 'svg',
                  markup:
                    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40"><rect width="120" height="40" fill="#2563eb"/></svg>',
                  alt: 'Revenue bar',
                },
                {
                  type: 'table',
                  columns: [
                    { key: 'region', label: 'Region' },
                    { key: 'rev', label: 'Revenue', align: 'right', format: 'currency' },
                  ],
                  rows: [{ region: 'North', rev: 1250000 }],
                  totalsRow: { region: 'Total', rev: 1250000 },
                },
              ],
            },
          ],
        });
        return buildExportPrintHtml(doc);
      }, mode);

      await page.setContent(html);
      await page.emulateMedia({ media: 'print' });
      await expect(page.locator('html')).toHaveAttribute('data-theme', mode);
      await expect(page.locator('.pe-svg-figure svg')).toBeVisible();
      await expect(page.locator('.pe-table thead')).toBeVisible();
      await expect(page.locator('.pe-table tfoot')).toContainText('$1,250,000');
      const hasPageRule = await page.evaluate(() =>
        Array.from(document.styleSheets).some((sheet) =>
          Array.from(sheet.cssRules).some((rule) => rule.cssText.includes('@page'))
        )
      );
      expect(hasPageRule).toBe(true);
    }

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
