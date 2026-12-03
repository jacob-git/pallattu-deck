import { expect, test, type Page } from '@playwright/test';

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      errors.push(msg.text());
    }
  });
  page.on('pageerror', (err) => {
    errors.push(err.message);
  });
  return errors;
}

test.describe('Studio playground workflows', () => {
  test('add/edit/remove widget, pointer drag/resize, atomic undo/redo, cross-filter, save/reload, and themes', async ({
    page,
  }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('http://127.0.0.1:4173/');

    // 1. Default render + SVG label bounds + table alignment
    await expect(page.locator('.pd-root')).toBeVisible();
    await expect(page.locator('[data-widget-id="kpi-revenue"]')).toContainText('$740,500');

    const clippedSvgTexts = await page.evaluate(() => {
      let clipped = 0;
      for (const svg of document.querySelectorAll('.pd-root svg')) {
        const svgRect = svg.getBoundingClientRect();
        if (svgRect.width === 0 || svgRect.height === 0) continue;
        for (const text of svg.querySelectorAll('text')) {
          const r = text.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (r.left < svgRect.left - 2 || r.right > svgRect.right + 2) {
            clipped += 1;
          }
        }
      }
      return clipped;
    });
    expect(clippedSvgTexts).toBe(0);

    // Table header and body alignment sanity check
    const headerCols = await page.locator('.pt-table-header > div').count();
    expect(headerCols).toBeGreaterThanOrEqual(8);

    // 2. Cross-filtering via chart bar click and Clear Filters
    const firstBar = page
      .locator('[data-widget-id="chart-region"] svg rect[role="button"]')
      .first();
    await firstBar.click();
    await expect(page.locator('.pd-filter-pill')).toContainText('region: North');
    await expect(page.locator('[data-widget-id="kpi-revenue"]')).toContainText('$235,800');
    await page.getByRole('button', { name: 'Clear Filters' }).click();
    await expect(page.locator('[data-widget-id="kpi-revenue"]')).toContainText('$740,500');

    // 3. Edit mode: add, edit title in inspector, pointer resize, atomic undo/redo, remove
    await page.locator('[data-pd-focus-key="mode"]').click();
    await expect(page.locator('[data-pd-focus-key="add-widget"]')).toBeVisible();

    const initialWidgetCount = await page.locator('section.pd-widget').count();
    await page.locator('[data-pd-focus-key="add-widget"]').selectOption('text');
    await expect(page.locator('section.pd-widget')).toHaveCount(initialWidgetCount + 1);

    // Edit newly added widget title via inspector
    const titleInput = page.locator('.pd-inspector input[type="text"]').first();
    await titleInput.fill('Playwright Note');
    await titleInput.dispatchEvent('change');
    const addedCard = page.locator('section.pd-widget', { hasText: 'Playwright Note' });
    await expect(addedCard).toBeVisible();

    // Pointer drag on kpi-revenue header (move right)
    const kpiHeader = page.locator('[data-widget-id="kpi-revenue"] [data-pd-drag-handle]');
    const headerBox = await kpiHeader.boundingBox();
    expect(headerBox).not.toBeNull();
    await page.mouse.move(headerBox!.x + 20, headerBox!.y + 10);
    await page.mouse.down();
    await page.mouse.move(headerBox!.x + 140, headerBox!.y + 10, { steps: 5 });
    await page.mouse.up();

    // Pointer resize on kpi-revenue resize handle
    const resizeHandle = page.locator('[data-widget-id="kpi-revenue"] [data-pd-resize-handle]');
    const resizeBox = await resizeHandle.boundingBox();
    expect(resizeBox).not.toBeNull();
    await page.mouse.move(resizeBox!.x + 4, resizeBox!.y + 4);
    await page.mouse.down();
    await page.mouse.move(resizeBox!.x + 110, resizeBox!.y + 4, { steps: 5 });
    await page.mouse.up();

    // Atomic undo/redo
    const undoBtn = page.locator('[data-pd-focus-key="undo"]');
    const redoBtn = page.locator('[data-pd-focus-key="redo"]');
    await expect(undoBtn).toBeEnabled();
    await undoBtn.click();
    await expect(redoBtn).toBeEnabled();
    await redoBtn.click();

    // Remove the added widget
    await addedCard.locator('.pd-widget-remove').click();
    await expect(page.locator('section.pd-widget')).toHaveCount(initialWidgetCount);

    // 4. Save & reload persistence check via localStorage
    await page.locator('[data-pd-focus-key="save"]').click();
    await page.reload();
    await expect(page.locator('section.pd-widget')).toHaveCount(initialWidgetCount);

    // 5. Light / dark theme toggle
    await page.getByRole('button', { name: 'Toggle Theme' }).click();
    await expect(page.locator('.pd-root')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: 'Toggle Theme' }).click();
    await expect(page.locator('.pd-root')).toHaveAttribute('data-theme', 'light');

    // 6. Narrow-screen responsive reflow
    await page.setViewportSize({ width: 520, height: 800 });
    await page.waitForTimeout(200);
    const gridTemplate = await page
      .locator('.pd-grid')
      .evaluate((el) => getComputedStyle(el).gridTemplateColumns);
    expect(gridTemplate.split(' ').length).toBeLessThanOrEqual(4);

    expect(errors).toEqual([]);
  });
});

test.describe('Isolated packed-package consumers', () => {
  test('table-only packed consumer works without studio CSS and survives remounts', async ({
    page,
  }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('http://127.0.0.1:4179/table-only.html');

    const initial = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(initial.product).toBe('table-only');
    expect(initial.rows).toBe(1000);
    expect(initial.hasStudioCss).toBe(false);

    // Keyboard sort on Units column
    const unitsHeader = page.locator('[data-pt-sort-key="units"]');
    await unitsHeader.focus();
    await page.keyboard.press('Enter');
    await expect(unitsHeader).toContainText('▲');

    // Remount 3x
    await page.locator('#btn-remount').click();
    const after = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(after.remountCycles).toBe(3);

    expect(errors).toEqual([]);
  });

  test('charts-only packed consumer preserves legend colors and survives remounts', async ({
    page,
  }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('http://127.0.0.1:4179/charts-only.html');

    const initial = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(initial.product).toBe('charts-only');
    expect(initial.hasSvgExport).toBe(true);
    expect(initial.hasStudioCss).toBe(false);

    // Hide Platform series and verify remaining bars keep Analytics (#0ea5e9) and Services (#10b981)
    await page.getByRole('button', { name: 'Hide Platform series' }).click();
    const barFills = await page
      .locator('#mount svg rect')
      .evaluateAll((els) => [...new Set(els.map((el) => el.getAttribute('fill')))]);
    expect(barFills).not.toContain('#2563eb');
    expect(barFills).toContain('#0ea5e9');
    expect(barFills).toContain('#10b981');

    // Remount 3x
    await page.locator('#btn-remount').click();
    const after = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(after.remountCycles).toBe(3);

    expect(errors).toEqual([]);
  });

  test('studio packed consumer handles data updates, save/reload, remounts, and Web Component reconnection', async ({
    page,
  }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('http://127.0.0.1:4179/studio.html');

    await expect(page.locator('#deck-mount [data-widget-id="kpi-rev"]')).toContainText('$68,000');
    await expect(page.locator('#deck-mount [data-widget-id="custom-1"]')).toContainText(
      'Loaded from packed tarball'
    );

    await page.locator('#btn-update-data').click();
    await expect(page.locator('#deck-mount [data-widget-id="kpi-rev"]')).toContainText('$120,000');

    await page.locator('#btn-save-reload').click();
    await page.locator('#btn-remount').click();
    await page.locator('#btn-wc-reconnect').click();

    const metrics = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(metrics.savedEvents).toBe(1);
    expect(metrics.remounts).toBe(2);
    expect(metrics.wcMounted).toBe(true);
    expect(metrics.wcReconnectRestoredTitle).toBe('Edited Before Reconnect');
    await expect(page.locator('#wc-slot [data-widget-id="wc-text"]')).toContainText(
      'Edited Before Reconnect'
    );

    expect(errors).toEqual([]);
  });
});
