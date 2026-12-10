import { expect, test, type Page } from '@playwright/test';

async function selectProduct(page: Page, product: 'studio' | 'table' | 'charts' | 'transport' | 'layout'): Promise<void> {
  await page.locator('#btn-products-menu').click();
  await page.locator(`#products-dropdown-menu [data-product-nav="${product}"]`).click();
}

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

test.describe('DOM & UI component coverage', () => {
  test('PallattuChart renders stacked, horizontal, scatter+trendline, donut, tooltips, legends, and reference lines', async ({
    page,
  }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('http://127.0.0.1:4173/');

    // Reference line on studio stacked bar chart
    await expect(
      page.locator('[data-widget-id="chart-monthly-stacked"] svg text', {
        hasText: 'Target $120K',
      })
    ).toBeVisible();

    // Hover a bar and verify tooltip displays
    const bar = page.locator('[data-widget-id="chart-region"] svg rect[role="button"]').first();
    await bar.hover();
    await expect(page.locator('[data-widget-id="chart-region"] .pc-chart-tooltip')).toBeVisible();

    // Switch to Charts product in top nav
    await selectProduct(page, 'charts');
    await expect(page.locator('#standalone-stacked svg rect').first()).toBeVisible();
    await expect(page.locator('#standalone-horizontal svg rect').first()).toBeVisible();
    await expect(page.locator('#standalone-scatter svg circle').first()).toBeVisible();
    await expect(page.locator('#standalone-donut svg path').first()).toBeVisible();

    // Scatter trendline line element present (dashed stroke-dasharray)
    const trendlineCount = await page
      .locator('#standalone-scatter svg line[stroke-dasharray]')
      .count();
    expect(trendlineCount).toBeGreaterThanOrEqual(1);

    // Interactive legend toggle on standalone stacked bar
    const hidePlatformBtn = page
      .locator('#standalone-stacked')
      .getByRole('button', { name: 'Hide Platform series' });
    await hidePlatformBtn.click();
    await expect(
      page.locator('#standalone-stacked').getByRole('button', { name: 'Show Platform series' })
    ).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('PallattuTable handles 50K-row virtualization, multi-sort, search, grouping, column filters, and selection', async ({
    page,
  }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('http://127.0.0.1:4173/');

    // Studio table: column filter & row selection
    const orderTable = page.locator('[data-widget-id="table-orders"]');
    const regionFilter = orderTable.locator('.pt-table-filter-row input').nth(2);
    await regionFilter.fill('North');
    await expect(orderTable).toContainText('5 of 18 rows');
    await regionFilter.fill('');
    await expect(orderTable).toContainText('18 rows');

    // Select all rows checkbox
    await orderTable.getByLabel('Select all rows').check();
    await expect(orderTable).toContainText('18 selected');
    await orderTable.getByLabel('Select all rows').uncheck();

    // Switch to Table product in top nav
    await selectProduct(page, 'table');
    const bigTable = page.locator('#standalone-table');
    await expect(bigTable).toContainText('50,000 rows');

    // Virtualization keeps rendered DOM rows bounded
    const renderedRows = await bigTable.locator('.pt-table-viewport > div').count();
    expect(renderedRows).toBeGreaterThan(5);
    expect(renderedRows).toBeLessThan(60);

    // Scroll virtualized table and verify later rows appear
    await bigTable.locator('.pt-table-scroller').evaluate((el) => {
      el.scrollTop = 10000;
    });
    await page.waitForTimeout(100);
    const viewportText = await bigTable.locator('.pt-table-viewport').textContent();
    expect(viewportText).not.toContain('ORD-10000');

    // Multi-sort: click Region then Shift+click Units
    await bigTable.locator('[data-pt-sort-key="region"]').click();
    await expect(bigTable.locator('[data-pt-sort-key="region"]')).toContainText('▲');
    await bigTable.locator('[data-pt-sort-key="units"]').click({ modifiers: ['Shift'] });
    await expect(bigTable.locator('[data-pt-sort-key="region"]')).toContainText('1▲');
    await expect(bigTable.locator('[data-pt-sort-key="units"]')).toContainText('2▲');

    // Quick search
    const searchInput = bigTable.locator('input[type="search"], input[placeholder*="Search"]').first();
    await searchInput.fill('ORD-10042');
    await expect(bigTable).toContainText('1 of 50,000 rows');
    await searchInput.fill('');

    // Row grouping toggle (Region is sorted ascending, so East group appears first with count)
    await page.locator('#chk-group-region').check();
    await expect(bigTable.locator('.pt-table-viewport')).toContainText('East (12,500)');
    await page.locator('#chk-group-region').uncheck();

    expect(errors).toEqual([]);
  });

  test('GridInteractionController pointer drag works in Standalone Layout tab', async ({ page }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('http://127.0.0.1:4173/');

    await selectProduct(page, 'layout');
    const firstHandle = page.locator('#standalone-layout [data-pd-drag-handle]').first();
    await expect(firstHandle).toBeVisible();

    const box = await firstHandle.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + 15, box!.y + 10);
    await page.mouse.down();
    await page.mouse.move(box!.x + 220, box!.y + 10, { steps: 6 });
    await page.mouse.up();

    expect(errors).toEqual([]);
  });

  test('PallattuDeck global filter bar controls and inspector chart-type switching work end-to-end', async ({
    page,
  }) => {
    const errors = trackConsoleErrors(page);
    await page.goto('http://127.0.0.1:4173/');

    // Global Filter Bar: select Category = Platform
    const categorySelect = page.locator('.pd-filter-bar select').first();
    await categorySelect.selectOption('Platform');
    await expect(page.locator('[data-widget-id="kpi-revenue"]')).toContainText('$410,100');

    // Range filter: Revenue min = 50000
    const minRevenue = page.getByLabel('Revenue min');
    await minRevenue.fill('50000');
    await minRevenue.dispatchEvent('change');
    await expect(page.locator('[data-widget-id="kpi-orders"]')).toContainText('5');

    // Clear Filters restores full dataset
    await page.getByRole('button', { name: 'Clear Filters' }).click();
    await expect(page.locator('[data-widget-id="kpi-revenue"]')).toContainText('$740,500');

    // Edit Mode -> Inspector -> switch Revenue by Region chart type to line, area, pie
    await page.locator('[data-pd-focus-key="mode"]').click();
    await page.locator('[data-widget-id="chart-region"]').click();
    const chartTypeSelect = page.locator('.pd-inspector').getByLabel('Chart Type');
    for (const nextType of ['line', 'area', 'pie', 'bar']) {
      await chartTypeSelect.selectOption(nextType);
      await expect(page.locator('[data-widget-id="chart-region"] svg')).toBeVisible();
    }

    expect(errors).toEqual([]);
  });
});
