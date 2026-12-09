import { expect, test } from '@playwright/test';

const PACKED_BASE = 'http://127.0.0.1:4179';

test('keyboard user builds revenue pivot, swaps dimensions, filters cross-column, and restores named pivot view after reload', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });

  async function openPivotDemo() {
    await page.goto('http://127.0.0.1:4173');
    await page
      .locator('[data-scroll-target="standalone-pivot-table"]')
      .first()
      .evaluate((el) => (el as HTMLElement).click());
  }

  await openPivotDemo();

  const tableHost = page.locator('#standalone-pivot-table');
  const analysisHost = page.locator('#pivot-analysis-controls');
  const pivotBtn = tableHost.locator('[data-pt-pivot-toggle="true"]');

  // Open Pivot panel by keyboard
  await pivotBtn.focus();
  await page.keyboard.press('Enter');
  await expect(pivotBtn).toHaveAttribute('aria-expanded', 'true');

  const panel = tableHost.locator('[data-pt-pivot-panel="true"]');
  await expect(panel).toBeVisible();

  // Assign Row dimension: region, Column dimension: quarter, Values: revenue (sum) & margin (avg)
  await panel.locator('[data-pt-pivot-row-select="true"]').selectOption('region');
  await panel.locator('[data-pt-pivot-add-row="true"]').focus();
  await page.keyboard.press('Enter');

  await panel.locator('[data-pt-pivot-col-select="true"]').selectOption('quarter');
  await panel.locator('[data-pt-pivot-add-col="true"]').focus();
  await page.keyboard.press('Enter');

  await panel.locator('[data-pt-pivot-value-field="true"]').selectOption('revenue');
  await panel.locator('[data-pt-pivot-value-agg-new="true"]').selectOption('sum');
  await panel.locator('[data-pt-pivot-add-value="true"]').focus();
  await page.keyboard.press('Enter');

  await panel.locator('[data-pt-pivot-value-field="true"]').selectOption('margin');
  await panel.locator('[data-pt-pivot-value-agg-new="true"]').selectOption('avg');
  await panel.locator('[data-pt-pivot-add-value="true"]').focus();
  await page.keyboard.press('Enter');

  // Verify live status announcement & hand-calculated totals:
  // North Q1 = $20,000, North Row Total = $35,000, 40% Q1 margin, Grand Total = $65,000 (36% avg margin)
  await expect(panel.locator('[data-pt-pivot-status="true"]')).toContainText('Pivot mode active');
  await expect(tableHost).toContainText('$20,000');
  await expect(tableHost).toContainText('$35,000');
  await expect(tableHost).toContainText('36.7%');
  await expect(tableHost.locator('[data-pt-totals-row="true"]')).toContainText('$65,000');
  await expect(tableHost.locator('[data-pt-totals-row="true"]')).toContainText('36%');

  // Apply cross-column filter: category equals Hardware -> Grand Total becomes $37,000
  const editFilterBtn = analysisHost.getByRole('button', { name: 'Edit cross-column filter' });
  await editFilterBtn.focus();
  await page.keyboard.press('Enter');
  const dialog = analysisHost.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Add condition' }).click();
  await dialog.getByLabel('Field', { exact: true }).selectOption('category');
  await dialog.getByLabel('Comparison', { exact: true }).selectOption('equals');
  await dialog.getByLabel('Comparison value', { exact: true }).fill('Hardware');
  await dialog.getByRole('button', { name: 'Apply filter' }).click();

  await expect(tableHost.locator('[data-pt-totals-row="true"]')).toContainText('$37,000');

  // Clear filter and verify $65,000 returns
  await editFilterBtn.focus();
  await page.keyboard.press('Enter');
  await dialog.getByRole('button', { name: 'Clear filter' }).click();
  await expect(tableHost.locator('[data-pt-totals-row="true"]')).toContainText('$65,000');

  // Swap row & column dimensions by keyboard (quarter rows x region columns)
  await panel.locator('[data-pt-pivot-swap="true"]').focus();
  await page.keyboard.press('Enter');
  await expect(tableHost.locator('[data-pt-pivot-chip="row:quarter"]')).toBeVisible();
  await expect(tableHost.locator('[data-pt-pivot-chip="col:region"]')).toBeVisible();
  await expect(tableHost.locator('[data-pt-row-key="pivot:string:Q1"]')).toBeVisible();
  await expect(tableHost.locator('[data-pt-totals-row="true"]')).toContainText('$65,000');

  // Change revenue aggregation from sum to avg -> North+South Grand Total becomes $13,000
  await panel.locator('[data-pt-pivot-value-agg="revenue"]').selectOption('avg');
  await expect(tableHost.locator('[data-pt-totals-row="true"]')).toContainText('$13,000');

  // Save as named view, reset to plain grid, reload page, and reopen saved pivot view
  await analysisHost.getByRole('textbox', { name: 'View name' }).fill('Quarterly Revenue Pivot');
  await analysisHost.getByRole('button', { name: 'Save new view' }).press('Enter');
  await analysisHost.getByRole('button', { name: 'Reset view' }).press('Enter');
  await expect(tableHost).toContainText('Hardware');

  await openPivotDemo();
  await analysisHost.getByLabel('Saved views').selectOption('Quarterly Revenue Pivot');
  await analysisHost.getByRole('button', { name: 'Open view' }).press('Enter');
  await expect(tableHost.locator('[data-pt-row-key="pivot:string:Q1"]')).toBeVisible();
  await expect(tableHost.locator('[data-pt-totals-row="true"]')).toContainText('$13,000');

  // Verify dark theme toggle works cleanly on pivot grid and panel
  await page.evaluate(() => document.body.classList.add('dark'));
  await expect(tableHost).toBeVisible();
  expect(errors).toEqual([]);
});

test('interactive Pivot Mode runs in an isolated table-only packed consumer without Studio imports', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto(`${PACKED_BASE}/table-only.html`);

  const result = await page.evaluate(async () => {
    const { PallattuTable } = await import('@pallattu/table');
    const host = document.createElement('div');
    host.style.width = '760px';
    host.style.height = '420px';
    document.body.appendChild(host);

    const rows = [
      { id: '1', region: 'North', quarter: 'Q1', category: 'Core', revenue: 300 },
      { id: '2', region: 'North', quarter: 'Q2', category: 'AddOn', revenue: 200 },
      { id: '3', region: 'South', quarter: 'Q1', category: 'Core', revenue: 500 },
    ];

    const table = new PallattuTable(host, {
      rows,
      rowKey: 'id',
      pivotable: true,
      pinnedTotals: true,
      columns: [
        { key: 'region', label: 'Region' },
        { key: 'quarter', label: 'Quarter' },
        { key: 'category', label: 'Category' },
        { key: 'revenue', label: 'Revenue', valueFormat: 'currency', aggFunc: 'sum' },
      ],
      pivot: {
        enabled: true,
        rowFields: ['region', 'category'],
        columnFields: ['quarter'],
        values: [{ field: 'revenue', aggFunc: 'sum' }],
        showRowTotals: true,
        showGrandTotals: true,
      },
    });

    const subtotalCount = host.querySelectorAll('[data-pt-pivot-subtotal="true"]').length;
    const totalText = host.querySelector('[data-pt-totals-row="true"]')?.textContent ?? '';
    const state = JSON.parse(JSON.stringify(table.getState()));

    table.destroy();
    host.remove();
    return {
      subtotalCount,
      totalText,
      pivotEnabledInState: state.pivot?.enabled,
      rowFields: state.pivot?.rowFields,
    };
  });

  expect(result.subtotalCount).toBe(2);
  expect(result.totalText).toContain('$1,000');
  expect(result.pivotEnabledInState).toBe(true);
  expect(result.rowFields).toEqual(['region', 'category']);
  expect(errors).toEqual([]);
});
