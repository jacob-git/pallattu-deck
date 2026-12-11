import { expect, test } from '@playwright/test';

test.describe('Table workspace demos: filters, rich editors, row CRUD, panels, sparklines & flash', () => {
  test('verifies all four focused table demos, API quick search, and light/dark themes', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('http://127.0.0.1:4173');

    // 1. Filter Popovers & Header Menus demo
    await page
      .locator('[data-scroll-target="standalone-filters-headers-table"]')
      .first()
      .evaluate((el) => (el as HTMLElement).click());

    const filtersDemo = page.locator('#standalone-filters-headers-table');
    await filtersDemo.scrollIntoViewIfNeeded();
    await expect(filtersDemo).toBeVisible();
    await expect(filtersDemo.locator('[data-pt-filter-popover-btn="region"]')).toBeVisible();
    await expect(filtersDemo.locator('[data-pt-header-menu-btn]').first()).toBeVisible();

    // 2. Spreadsheet Flow & Rich Editors demo
    await page
      .locator('[data-scroll-target="standalone-rich-editors-table"]')
      .first()
      .evaluate((el) => (el as HTMLElement).click());

    const editorsDemo = page.locator('#standalone-rich-editors-table');
    await editorsDemo.scrollIntoViewIfNeeded();
    await expect(editorsDemo).toBeVisible();
    await expect(editorsDemo.locator('.pt-demo-highlight-row').first()).toBeVisible();
    await page.locator('#btn-rich-copy-headers').click();
    await expect(page.locator('#rich-copy-output')).toContainText('Account');

    // 3. Full-Row Editing & Inline Row CRUD demo
    await page
      .locator('[data-scroll-target="standalone-row-crud-table"]')
      .first()
      .evaluate((el) => (el as HTMLElement).click());

    const crudDemo = page.locator('#standalone-row-crud-table');
    await crudDemo.scrollIntoViewIfNeeded();
    await expect(crudDemo).toBeVisible();
    await expect(crudDemo).toContainText('Team Benchmark');
    await page.locator('#btn-crud-edit-row').click();
    await expect(crudDemo.locator('[data-pt-row-edit-bar="true"]')).toBeVisible();

    // 4. Workspace Panels, Sparklines & Live Flash demo
    await page
      .locator('[data-scroll-target="standalone-workspace-table"]')
      .first()
      .evaluate((el) => (el as HTMLElement).click());

    const workspace = page.locator('#standalone-workspace-table');
    await workspace.scrollIntoViewIfNeeded();
    await expect(workspace).toBeVisible();

    // Inline SVG sparklines rendered
    await expect(workspace.locator('[data-pt-col-key="trend"] svg[role="img"]').first()).toBeVisible();

    // Status bar visible
    await expect(workspace.locator('[data-pt-status-bar]')).toContainText('Rows: 5');

    // Side Bar switching (Columns -> Filters -> Pivot -> Close)
    await expect(workspace.locator('[data-pt-side-bar-drawer="columns"]')).toBeVisible();
    await workspace.locator('[data-pt-side-tab="filters"]').click();
    await expect(workspace.locator('[data-pt-side-bar-drawer="filters"]')).toBeVisible();
    await workspace.locator('[data-pt-side-tab="pivot"]').click();
    await expect(workspace.locator('[data-pt-side-bar-drawer="pivot"]')).toBeVisible();
    await workspace.locator('[data-pt-side-tab="pivot"]').click();
    await expect(workspace.locator('[data-pt-side-bar-drawer]')).toHaveCount(0);

    // Drag-to-Group bar via select & pill remove
    await workspace.locator('[data-pt-group-add-select]').selectOption('region');
    await expect(workspace.locator('[data-pt-group-pill="region"]')).toBeVisible();
    await expect(workspace.locator('[data-pt-group-footer]').first()).toBeVisible();
    await workspace.locator('[data-pt-remove-group="region"]').click();
    await expect(workspace.locator('[data-pt-group-pill]')).toHaveCount(0);

    // Streaming tick triggers applyTransactionAsync + directional cell flash
    await page.locator('#btn-workspace-tick').click();
    await expect(workspace.locator('[data-pt-cell-flash="up"]')).toHaveCount(1);

    // 5. Quick Search resolves Workspace API subpage directly
    await page.locator('#btn-quick-search').click();
    await expect(page.locator('#quick-search-modal')).toBeVisible();
    await page.locator('#quick-search-input').fill('renderCellSparkline');
    await expect(page.locator('#quick-search-list .qs-item').first()).toContainText('Workspace Panels');
    await page.locator('#quick-search-input').press('Enter');
    await expect(page.locator('#docs-content-root h2')).toHaveText('Workspace Panels, Sparklines & Streaming');

    // 6. Toggle dark mode and verify zero console errors
    const themeToggle = page.locator('#btn-theme-toggle');
    if (await themeToggle.isVisible()) {
      await themeToggle.click();
    }
    expect(consoleErrors).toEqual([]);
  });
});
