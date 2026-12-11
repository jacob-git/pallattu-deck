import { expect, test } from '@playwright/test';

const BASE_URL = 'http://127.0.0.1:4173';

function rgbLuminance(rgbString: string): number {
  const m = rgbString.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return 1;
  const toLinear = (v: number): number => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * toLinear(Number(m[1])) +
    0.7152 * toLinear(Number(m[2])) +
    0.0722 * toLinear(Number(m[3]))
  );
}

function contrastRatio(fg: string, bg: string): number {
  const l1 = rgbLuminance(fg);
  const l2 = rgbLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test.describe('Declarative Conditional Formatting Rules (@pallattu/table & Studio)', () => {
  test('renders conditional formatting with WCAG AA contrast and supports Studio Inspector authoring & undo/redo', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto(`${BASE_URL}/#example/standalone-workspace-table`);
    const workspace = page.locator('#standalone-workspace-table');
    await workspace.scrollIntoViewIfNeeded();
    await expect(workspace).toBeVisible();

    const cfCells = workspace.locator('[data-pt-cf-matched="true"]');
    await expect(cfCells.first()).toBeVisible();
    const icons = workspace.locator('[data-pt-cf-icon]');
    await expect(icons.first()).toBeVisible();

    // Check WCAG AA contrast (>= 4.5:1) across color-scaled MRR cells in both Light and Dark themes
    for (const themeIdx of [0, 1]) {
      const mrrCells = workspace.locator('[data-pt-row-key] [data-pt-col-key="mrr"][data-pt-cf-matched="true"]');
      const count = await mrrCells.count();
      expect(count).toBeGreaterThanOrEqual(5);
      for (let i = 0; i < count; i++) {
        const pair = await mrrCells.nth(i).evaluate((el) => {
          const st = getComputedStyle(el);
          return { fg: st.color, bg: st.backgroundColor };
        });
        expect(contrastRatio(pair.fg, pair.bg)).toBeGreaterThanOrEqual(4.5);
      }
      if (themeIdx === 0) {
        await page.locator('#btn-toggle-theme').click();
        await expect(page.locator('body')).toHaveClass(/dark/);
      }
    }
    await page.locator('#btn-toggle-theme').click();
    await expect(page.locator('body')).not.toHaveClass(/dark/);

    // Studio Inspector: navigate to Workspace Ops template, enter edit mode, select table, add colorScale rule
    await page.goto(`${BASE_URL}/#studio/workspace-ops`);
    await page.locator('[data-pd-focus-key="mode"]').click();

    const tableCard = page.locator('[data-widget-id="tpl-ops-table"]');
    await expect(tableCard).toBeVisible();
    await tableCard.locator('.pd-widget-header').click();

    const cfSection = page.locator('.pd-cf-section');
    await cfSection.scrollIntoViewIfNeeded();
    await expect(cfSection).toBeVisible();

    await cfSection.locator('select[aria-label="Rule Column"]').selectOption('revenue');
    await cfSection.locator('select[aria-label="Rule Type"]').selectOption('colorScale');
    await cfSection.locator('[data-pd-cf-add="true"]').click();

    await expect(cfSection.locator('[data-pd-cf-rule-id]')).toHaveCount(1);
    await expect(tableCard.locator('[data-pt-cf-matched="true"]').first()).toBeVisible();

    // Undo removes the conditional formatting rule cleanly; Redo restores it
    await page.locator('[data-pd-focus-key="undo"]').click();
    await expect(cfSection.locator('[data-pd-cf-rule-id]')).toHaveCount(0);
    await expect(tableCard.locator('[data-pt-cf-matched="true"]')).toHaveCount(0);

    await page.locator('[data-pd-focus-key="redo"]').click();
    await expect(cfSection.locator('[data-pd-cf-rule-id]')).toHaveCount(1);
    await expect(tableCard.locator('[data-pt-cf-matched="true"]').first()).toBeVisible();

    expect(consoleErrors).toEqual([]);
  });
});
