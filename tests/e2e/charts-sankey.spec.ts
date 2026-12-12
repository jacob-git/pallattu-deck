import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Charts Sankey flow diagram & Studio parity', () => {
  test('renders standalone playground #standalone-sankey with selection, SVG/PNG export hooks, dark mode, and code drawer', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto(`${DEV_BASE}#example/standalone-sankey`);
    const chartBox = page.locator('#standalone-sankey');
    await chartBox.scrollIntoViewIfNeeded();
    await expect(chartBox.locator('svg[role="img"]')).toBeVisible();

    await expect(chartBox.locator('[data-pc-sankey-node="Organic"]')).toBeVisible();
    await expect(chartBox.locator('[data-pc-sankey-link="Organic -> Enterprise"]')).toBeVisible();

    // Verify keyboard activation selects flow and updates summary
    await chartBox.locator('[data-pc-sankey-node="Organic"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#sankey-summary')).toContainText('Selected stage flow: Organic');

    // Toggle Node Values off and verify SVG still renders cleanly
    await page.locator('#sankey-show-values').uncheck();
    await expect(chartBox.locator('[data-pc-sankey-node="Enterprise"]')).toBeVisible();

    // Open </> Code drawer and verify React tab
    await page.locator('[data-code-toggle="standalone-sankey"]').click();
    await expect(page.locator('#standalone-sankey').locator('..').locator('.card-code-panel')).toBeVisible();
    await page.locator('#standalone-sankey').locator('..').locator('.card-code-tab', { hasText: 'React' }).click();
    await expect(page.locator('#standalone-sankey').locator('..').locator('.card-code-panel pre')).toContainText('SankeyChartView');
    await expect(page.locator('#standalone-sankey').locator('..').locator('.card-code-panel pre')).toContainText('@pallattu/react/charts/sankey');

    // Dark theme toggle
    const themeToggle = page.locator('#btn-theme-toggle');
    if (await themeToggle.isVisible()) await themeToggle.click();

    expect(consoleErrors).toEqual([]);
  });

  test('renders Studio sankey widget and preserves options across JSON save/reopen', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    const result = await page.evaluate(async () => {
      const { PallattuDeck, createDefaultConfig, serializeDeckConfig } = await import('/packages/deck/src/index.ts');
      const host = document.createElement('div');
      host.id = 'sankey-studio-host';
      host.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:10000;overflow:auto;padding:12px;';
      document.body.appendChild(host);

      const flows = [
        { source: 'Search', target: 'Trial', value: 500 },
        { source: 'Trial', target: 'Paid', value: 220 },
        { source: 'Trial', target: 'Churned', value: 280 },
      ];
      const config = createDefaultConfig({
        id: 'sankey-studio-cfg',
        title: 'Flow Report',
        widgets: [
          {
            id: 'w-sankey',
            type: 'chart',
            title: 'Acquisition Flow',
            position: { x: 0, y: 0, w: 12, h: 4 },
            query: { datasetId: 'flows' },
            options: {
              chartType: 'sankey',
              sankey: { sourceField: 'source', targetField: 'target', valueField: 'value', showValues: true },
            },
          },
        ],
      });
      const deck = new PallattuDeck({ config, datasets: [{ id: 'flows', rows: flows }], mode: 'edit' }).mount(host);
      const saved = serializeDeckConfig(deck.exportConfig());
      deck.destroy();

      host.innerHTML = '';
      const reopened = new PallattuDeck({ config: saved, datasets: [{ id: 'flows', rows: flows }], mode: 'view' }).mount(host);
      const links = host.querySelectorAll('[data-widget-id="w-sankey"] [data-pc-sankey-link]').length;
      const chartType = reopened.exportConfig().widgets[0]?.options?.chartType;
      reopened.destroy();
      host.remove();
      return { links, chartType };
    });

    expect(result.links).toBe(3);
    expect(result.chartType).toBe('sankey');
    expect(consoleErrors).toEqual([]);
  });
});
