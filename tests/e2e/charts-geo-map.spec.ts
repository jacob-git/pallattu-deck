import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Charts Geographic Map, diagnostics & Studio workspace-ops template', () => {
  test('renders #standalone-geo-map in choropleth & points modes with diagnostics, code drawer, and dark theme', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto(`${DEV_BASE}#example/standalone-geo-map`);
    const mapBox = page.locator('#standalone-geo-map');
    await mapBox.scrollIntoViewIfNeeded();
    await expect(mapBox.locator('svg[role="img"]')).toBeVisible();

    // 1. Choropleth mode shows world regions and unmatched key diagnostics
    await expect(mapBox.locator('[data-pc-geo-region="North America"]')).toBeVisible();
    await expect(mapBox.locator('[data-pc-geo-diagnostics="true"]')).toContainText('1 unmatched key: Antarctica');

    // Interactive zoom toolbar and keyboard zoom
    await expect(mapBox.locator('[data-pc-geo-zoom-controls="true"]')).toBeVisible();
    await mapBox.locator('[data-pc-geo-zoom-in="true"]').click();
    const scaleAfterZoomIn = Number(await mapBox.locator('svg[role="img"]').getAttribute('data-pc-geo-scale'));
    expect(scaleAfterZoomIn).toBeGreaterThan(1.1);
    await mapBox.locator('[data-pc-geo-zoom-reset="true"]').click();
    await expect(mapBox.locator('svg[role="img"]')).toHaveAttribute('data-pc-geo-scale', '1.00');

    // Switch to US States (50 states + DC) and World Countries (ISO-2) presets
    await page.locator('#geomap-preset').selectOption('us-states');
    await expect(mapBox.locator('[data-pc-geo-region="CA"]')).toBeVisible();
    await expect(mapBox.locator('[data-pc-geo-region="TX"]')).toBeVisible();
    await page.locator('#geomap-preset').selectOption('world-countries');
    await expect(mapBox.locator('[data-pc-geo-region="US"]')).toBeVisible();
    await expect(mapBox.locator('[data-pc-geo-region="DE"]')).toBeVisible();
    await page.locator('#geomap-preset').selectOption('world');

    // Keyboard select North America
    await mapBox.locator('[data-pc-geo-region="North America"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#geomap-summary')).toContainText('Selected region: North America');

    // 2. Switch to Points mode and verify hubs + missing coordinates diagnostic
    await page.locator('#geomap-mode').selectOption('points');
    await expect(mapBox.locator('[data-pc-geo-point="New York"]')).toBeVisible();
    await expect(mapBox.locator('[data-pc-geo-diagnostics="true"]')).toContainText('1 row missing valid coordinates');

    // 3. Toggle Code drawer
    await page.locator('[data-code-toggle="standalone-geo-map"]').click();
    await expect(page.locator('#standalone-geo-map').locator('..').locator('.card-code-panel pre')).toContainText('geoMap');

    // 4. Dark theme toggle
    const themeToggle = page.locator('#btn-theme-toggle');
    if (await themeToggle.isVisible()) await themeToggle.click();

    expect(consoleErrors).toEqual([]);
  });

  test('loads #studio/workspace-ops template combining KPIs, Sankey flow, and full workspace Table widget', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto(`${DEV_BASE}#studio/workspace-ops`);
    await expect(page.locator('#studio-page-title')).toHaveText('Operations Workspace & Flow');
    await expect(page.locator('[data-widget-id="tpl-ops-kpi-total"]')).toContainText('$');
    await expect(page.locator('[data-widget-id="tpl-ops-kpi-total"]')).not.toContainText('$0');
    await expect(page.locator('[data-widget-id="tpl-ops-flow"] [data-pc-sankey-link]').first()).toBeVisible();

    const opsTable = page.locator('[data-widget-id="tpl-ops-table"]');
    await expect(opsTable.locator('[data-pt-group-panel="true"]')).toBeVisible();
    await expect(opsTable.locator('[data-pt-side-bar="true"]')).toBeVisible();
    await expect(opsTable.locator('[data-pt-status-bar="true"]')).toContainText('Rows: 4');
    await expect(opsTable.locator('[data-pt-col-key="trend"] svg[role="img"]').first()).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
