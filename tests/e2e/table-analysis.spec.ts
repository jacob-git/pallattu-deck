import { expect, test } from '@playwright/test';

test('keyboard user creates, renames, resets, and reopens independent project views after reload', async ({ page }) => {
  async function openDemo() {
    await page.goto('http://127.0.0.1:4173');
    await page.locator('[data-scroll-target="standalone-custom-table"]').first().evaluate(el => (el as HTMLElement).click());
  }
  await openDemo();
  const panel = page.locator('#custom-analysis-controls');
  const grid = page.locator('#standalone-custom-table');
  const edit = panel.getByRole('button', { name: 'Edit cross-column filter' });
  await edit.focus();
  await page.keyboard.press('Enter');
  const dialog = panel.getByRole('dialog');
  await expect(dialog.getByLabel('Match conditions')).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(dialog.getByLabel('Field', { exact: true })).toBeFocused();
  await page.keyboard.press('s');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Blocked');
  for (const label of ['Remove', 'Add condition', 'Add group', 'Apply filter']) {
    await page.keyboard.press('Tab');
    await expect(dialog.getByRole('button', { name: label, exact: true })).toBeFocused();
  }
  await page.keyboard.press('Enter');
  await expect(edit).toBeFocused();
  await expect(grid).toContainText('Legacy Sunset');
  await expect(grid).not.toContainText('Billing Migration');
  const name = panel.getByRole('textbox', { name: 'View name' });
  await name.fill('Exceptions');
  await panel.getByRole('button', { name: 'Save new view' }).press('Enter');
  await name.fill('Blocked projects');
  await panel.getByRole('button', { name: 'Rename view' }).press('Enter');
  await panel.getByRole('button', { name: 'Reset view' }).press('Enter');
  await expect(grid).toContainText('Billing Migration');
  await name.fill('All projects');
  await panel.getByRole('button', { name: 'Save new view' }).press('Enter');
  await openDemo();
  await panel.getByLabel('Saved views').selectOption('Blocked projects');
  await panel.getByRole('button', { name: 'Open view' }).press('Enter');
  await expect(grid).toContainText('Legacy Sunset');
  await expect(grid).not.toContainText('Billing Migration');
  await panel.getByLabel('Saved views').selectOption('All projects');
  await panel.getByRole('button', { name: 'Open view' }).press('Enter');
  await expect(grid).toContainText('Billing Migration');
});

test('nested filters match the same IDs locally and through a remote request', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173');
  const result = await page.evaluate(async () => {
    const { PallattuTable, compileTableFilter } = await import('/packages/table/src/index.ts');
    const rows = [
      { id: 'west', region: 'West', margin: 15, revenue: 100 },
      { id: 'exception', region: 'East', margin: 5, revenue: 60000 },
      { id: 'ordinary', region: 'East', margin: 5, revenue: 100 },
    ];
    const columns = Object.keys(rows[0]!).map(key => ({ key }));
    const expression = { join: 'or', conditions: [
      { field: 'region', operator: 'equals', value: 'West' },
      { join: 'and', conditions: [
        { field: 'margin', operator: 'lt', value: 10 },
        { field: 'revenue', operator: 'gt', value: 50000 },
      ] },
    ] };
    const host = document.createElement('div');
    document.body.append(host);
    const table = new PallattuTable(host, { rows, columns, rowKey: 'id' });
    table.setFilterExpression(expression);
    const ids = () => Array.from(host.querySelectorAll<HTMLElement>('[data-pt-row-key]'), el => el.dataset.ptRowKey);
    const local = ids();
    const state = JSON.parse(JSON.stringify(table.getState()));
    table.destroy();
    const remote = new PallattuTable(host, { rows: [], columns, rowKey: 'id', initialState: state,
      remoteRowSource: { async getRows(req) {
        const matched = rows.filter(compileTableFilter(req.filterExpression, columns));
        return { rows: matched, totalRows: matched.length };
      } },
    });
    await new Promise(resolve => setTimeout(resolve, 0));
    const loaded = ids();
    remote.destroy();
    host.remove();
    return { local, loaded };
  });
  expect(result).toEqual({ local: ['west', 'exception'], loaded: ['west', 'exception'] });
});
