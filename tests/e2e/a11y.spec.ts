import { expect, test, type Page } from '@playwright/test';

async function selectProduct(page: Page, product: 'studio' | 'table' | 'charts' | 'transport' | 'layout'): Promise<void> {
  await page.locator('#btn-products-menu').click();
  await page.locator(`#products-dropdown-menu [data-product-nav="${product}"]`).click();
}

test.describe('P2 Accessibility semantics and keyboard validation', () => {
  test('table exposes ARIA grid semantics, sort state, virtualized row indices, and keyboard group toggle', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4173/');

    const grid = page.locator('[data-widget-id="table-orders"] [role="grid"]');
    await expect(grid).toBeVisible();
    await expect(grid).toHaveAttribute('aria-rowcount', '19'); // 1 header + 18 data rows
    await expect(grid).toHaveAttribute('aria-colcount', '9'); // 1 select col + 8 data cols

    const unitsHeader = grid.locator('[role="columnheader"][data-pt-sort-key="units"]');
    await expect(unitsHeader).toHaveAttribute('aria-sort', 'none');
    await unitsHeader.focus();
    await page.keyboard.press('Enter');
    await expect(unitsHeader).toHaveAttribute('aria-sort', 'ascending');

    // Data rows carry role="row", aria-rowindex >= 2, aria-selected, and role="gridcell"
    const firstDataRow = grid.locator('.pt-table-viewport [role="row"]').first();
    await expect(firstDataRow).toHaveAttribute('aria-rowindex', '2');
    await expect(firstDataRow).toHaveAttribute('aria-selected', 'false');
    expect(await firstDataRow.locator('[role="gridcell"]').count()).toBe(9);

    // 50K-row table: switch to Table product, keyboard Home/End + group toggle via Enter
    await selectProduct(page, 'table');
    await page.locator('#chk-group-region').check();
    const bigGrid = page.locator('#standalone-table [role="grid"]');
    const firstGroupRow = bigGrid.locator('.pt-table-viewport [role="row"][aria-expanded]').first();
    await expect(firstGroupRow).toHaveAttribute('aria-expanded', 'true');

    await bigGrid.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(firstGroupRow).toHaveAttribute('aria-expanded', 'false');
  });

  test('charts expose role="img", <title>, <desc>, and keyboard-activatable elements', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4173/');

    const regionSvg = page.locator('[data-widget-id="chart-region"] svg');
    await expect(regionSvg).toHaveAttribute('role', 'img');
    await expect(regionSvg.locator('title')).toHaveText('bar chart');
    await expect(regionSvg.locator('desc')).toContainText('categories across 1 visible series');

    const donutSvg = page.locator('[data-widget-id="chart-category"] svg');
    await expect(donutSvg).toHaveAttribute('role', 'img');
    await expect(donutSvg.locator('title')).toHaveText('Donut chart');
    await expect(donutSvg.locator('desc')).toContainText('slices totaling');

    // Keyboard activation on first bar triggers cross-filter
    const firstBar = regionSvg.locator('rect[role="button"][tabindex="0"]').first();
    await firstBar.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.pd-filter-pill')).toContainText('region: North');
    await page.getByRole('button', { name: 'Clear Filters' }).click();
  });

  test('edit mode announces keyboard move/resize and Escape closes inspector with focus restoration', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4173/');
    await page.locator('[data-pd-focus-key="mode"]').click();

    const kpiCard = page.locator('section.pd-widget[data-widget-id="kpi-revenue"]');
    const liveRegion = page.locator('.pd-root .pd-sr-only[role="status"][aria-live="polite"]');

    // Open inspector via Enter, then close via Escape and confirm focus restores to card
    await kpiCard.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.pd-inspector')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.pd-inspector')).toBeHidden();
    await expect(kpiCard).toBeFocused();
    await expect(liveRegion).toContainText('Closed widget settings.');

    // Keyboard resize announces new size
    await page.keyboard.press('Shift+ArrowRight');
    await expect(liveRegion).toContainText('Resized Total Revenue to 5 columns by 2 rows.');

    // Keyboard move announces new grid position
    await page.keyboard.press('ArrowRight');
    await expect(liveRegion).toContainText('Moved Total Revenue to column 2, row 1.');
  });

  test('top Products and Docs dropdown menus support keyboard navigation and Escape focus restoration', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4173/');

    const productsBtn = page.locator('#btn-products-menu');
    const productsMenu = page.locator('#products-dropdown-menu');
    await productsBtn.focus();
    await page.keyboard.press('Enter');
    await expect(productsMenu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(productsMenu).toBeHidden();
    await expect(productsBtn).toBeFocused();

    const docsBtn = page.locator('#btn-docs-menu');
    const docsMenu = page.locator('#docs-dropdown-menu');
    await docsBtn.focus();
    await page.keyboard.press('ArrowDown');
    await expect(docsMenu).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(docsMenu).toBeHidden();
    await expect(docsBtn).toBeFocused();
  });
});
