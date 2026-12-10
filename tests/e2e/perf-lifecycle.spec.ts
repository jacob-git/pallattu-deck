import { expect, test, type Page } from '@playwright/test';

async function selectProduct(page: Page, product: 'studio' | 'table' | 'charts' | 'transport' | 'layout'): Promise<void> {
  await page.locator('#btn-products-menu').click();
  await page.locator(`#products-dropdown-menu [data-product-nav="${product}"]`).click();
}

test.describe('Performance baselines and lifecycle hygiene', () => {
  test('measures 50K-row table scroll/sort/filter latency and bounded DOM row counts', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4173/');

    const tInit0 = Date.now();
    await selectProduct(page, 'table');
    const bigTable = page.locator('#standalone-table');
    await expect(bigTable).toContainText('50,000 rows');
    const init50kMs = Date.now() - tInit0;

    // Bounded rendered DOM rows across 5 scroll positions
    const scrollOffsets = [0, 50_000, 250_000, 750_000, 1_500_000];
    let maxRenderedRows = 0;
    const tScroll0 = Date.now();
    for (const offset of scrollOffsets) {
      await bigTable.locator('.pt-table-scroller').evaluate((el, y) => {
        el.scrollTop = y;
        el.dispatchEvent(new Event('scroll'));
      }, offset);
      const count = await bigTable.locator('.pt-table-viewport > div').count();
      if (count > maxRenderedRows) maxRenderedRows = count;
    }
    const scroll5JumpsMs = Date.now() - tScroll0;
    expect(maxRenderedRows).toBeGreaterThan(5);
    expect(maxRenderedRows).toBeLessThan(60);

    // 50K-row numeric sort latency
    const tSort0 = Date.now();
    await bigTable.locator('[data-pt-sort-key="units"]').click();
    await expect(bigTable.locator('[data-pt-sort-key="units"]')).toContainText('▲');
    const sort50kMs = Date.now() - tSort0;

    // 50K-row quick search filter latency
    const searchInput = bigTable.locator('input[type="search"], input[placeholder*="Search"]').first();
    const tFilter0 = Date.now();
    await searchInput.fill('ORD-10042');
    await expect(bigTable).toContainText('1 of 50,000 rows');
    const filter50kMs = Date.now() - tFilter0;

    // Multi-widget dashboard cross-filtering latency (7 widgets)
    await selectProduct(page, 'studio');
    const tCross0 = Date.now();
    await page.locator('[data-widget-id="chart-region"] svg rect[role="button"]').first().click();
    await expect(page.locator('[data-widget-id="kpi-revenue"]')).toContainText('$235,800');
    const crossFilterMs = Date.now() - tCross0;

    console.log(
      'PERF_BASELINE',
      JSON.stringify({
        dataset: '50,000 rows x 6 cols',
        init50kMs,
        scroll5JumpsMs,
        maxRenderedRows,
        sort50kMs,
        filter50kMs,
        crossFilter7WidgetsMs: crossFilterMs,
      })
    );

    // Loose regression guard budgets (well above measured baseline, catches catastrophic regressions)
    expect(sort50kMs).toBeLessThan(3000);
    expect(filter50kMs).toBeLessThan(2000);
    expect(crossFilterMs).toBeLessThan(1500);
  });

  test('repeated mount/update/destroy cycles do not leak DOM nodes or duplicate listeners', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4179/studio.html');

    // Run remount cycle twice (4 destroy + mount cycles total)
    await page.locator('#btn-remount').click();
    await page.locator('#btn-remount').click();

    // Verify single .pd-root inside #deck-mount and single set of 3 widgets
    await expect(page.locator('#deck-mount > .pd-root')).toHaveCount(1);
    await expect(page.locator('#deck-mount section.pd-widget')).toHaveCount(3);

    // Trigger a single save & reload and confirm changeEvents incremented by exactly 1 (no duplicate listeners)
    const before = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    await page.locator('#btn-save-reload').click();
    const after = JSON.parse((await page.locator('#metrics').textContent()) || '{}');
    expect(after.remounts).toBe(4);
    expect(after.savedEvents - before.savedEvents).toBe(1);
    expect(after.changeEvents - before.changeEvents).toBe(1);
  });
});
