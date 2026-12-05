import { expect, test } from '@playwright/test';

const demo = 'http://127.0.0.1:4173/#example/standalone-derived-table';

test('a keyboard user corrects a formula and reopens a named view with its sort and filter', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(demo);
  const grid = page.locator('#standalone-derived-table');
  const views = page.locator('#derived-analysis-controls');
  const open = grid.getByRole('button', { name: 'Calculated columns' });
  await open.press('Enter');
  const editor = grid.getByRole('dialog', { name: 'Calculated columns' });
  await editor.getByLabel('Column key').fill('margin');
  await editor.getByLabel('Column label').fill('Calculated Margin');
  const formula = editor.getByLabel('Formula');
  await formula.fill('profit / turnover');
  await editor.getByLabel('Format').selectOption('percent');
  await editor.getByRole('button', { name: 'Save column' }).press('Enter');
  await expect(editor.getByRole('alert')).toHaveText('Unknown field "turnover"');
  await expect(formula).toBeFocused();
  await expect(formula).toHaveAttribute('aria-invalid', 'true');
  await formula.fill('profit / revenue');
  await editor.getByRole('button', { name: 'Save column' }).press('Enter');
  await expect(open).toBeFocused();

  const zero = grid.locator('[data-pt-row-key="d3"] [data-pt-col-key="margin"]');
  await expect(zero).toHaveText('');
  const header = grid.getByRole('columnheader', { name: /Sort by Calculated Margin/ });
  await header.press('Enter');
  await header.press('Enter');
  await expect(grid.locator('[data-pt-row-key]').first()).toHaveAttribute('data-pt-row-key', 'd2');
  await views.getByRole('button', { name: 'Edit cross-column filter' }).press('Enter');
  const filter = views.getByRole('dialog');
  await filter.getByRole('button', { name: 'Add condition' }).press('Enter');
  await filter.getByLabel('Field', { exact: true }).selectOption('margin');
  await filter.getByLabel('Comparison', { exact: true }).selectOption('gt');
  await filter.getByLabel('Comparison value').fill('0.3');
  await filter.getByRole('button', { name: 'Apply filter' }).press('Enter');
  await expect(grid.locator('[data-pt-row-key]')).toHaveCount(2);
  await views.getByLabel('View name').fill('High margins');
  await views.getByRole('button', { name: 'Save new view' }).press('Enter');
  await page.reload();
  await views.getByLabel('Saved views').selectOption('High margins');
  await views.getByRole('button', { name: 'Open view' }).press('Enter');
  await expect(grid.locator('[data-pt-row-key]')).toHaveCount(2);
  await expect(grid.locator('[data-pt-row-key]').first()).toHaveAttribute('data-pt-row-key', 'd2');
  await open.press('Enter');
  await editor.getByRole('combobox', { name: 'Column', exact: true }).selectOption('margin');
  await expect(formula).toHaveValue('profit / revenue');
  await formula.press('Escape');
  await expect(open).toBeFocused();
  expect(errors).toEqual([]);
});

test('CSV export uses sorted and filtered formula results restored through JSON', async ({ page }) => {
  await page.goto(demo);
  const csv = await page.evaluate(async () => {
    const { PallattuTable } = await import('/packages/table/src/index.ts');
    const host = document.createElement('div');
    document.body.append(host);
    const options = { rows: [
      { id: 'low', profit: 5, revenue: 100 },
      { id: 'mid', profit: 25, revenue: 100 },
      { id: 'high', profit: 100, revenue: 200 },
      { id: 'zero', profit: 5, revenue: 0 },
    ] };
    const table = new PallattuTable(host, options);
    table.setCalculatedColumns([{ key: 'margin', formula: 'profit / revenue' }]);
    table.setSorts([{ key: 'margin', direction: 'desc' }]);
    table.setColumnFilter('margin', { type: 'number', operator: 'gt', value: 0.1 });
    const state = JSON.parse(JSON.stringify(table.getState()));
    table.destroy();
    const restored = new PallattuTable(host, { ...options, initialState: state });
    const csv = restored.exportCsv();
    restored.destroy();
    host.remove();
    return csv;
  });
  expect(csv).toEqual('Id,Profit,Revenue,margin\r\nhigh,100,200,0.5\r\nmid,25,100,0.25');
});
