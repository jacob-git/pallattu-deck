import { expect, test } from '@playwright/test';

test('pins a reference during scrolling and reorders filtered records using saved keys', async ({ page }) => {
  await page.goto('http://127.0.0.1:4173');
  await page.evaluate(async () => {
    const { PallattuTable } = await import('/packages/table/src/index.ts');
    const host = document.createElement('div');
    host.id = 'queue-example';
    host.style.cssText = 'position:fixed;inset:0;width:800px;height:320px;background:white;z-index:10000';
    document.body.append(host);
    const rows = [
      { id: 'first', label: 'Queue first' },
      { id: 'hidden', label: 'Benchmark' },
      { id: 'last', label: 'Queue last' },
      ...Array.from({ length: 50 }, (_, index) => ({ id: 'other-' + index, label: 'Other ' + index })),
    ];
    const options = { rows, rowActions: true, rowKey: 'id', columns: [{ key: 'label' }],
      onStateChange(state) { sessionStorage.setItem('queue-view', JSON.stringify(state)); } };
    let table = new PallattuTable(host, options);
    host.addEventListener('restore-view', () => {
      table.destroy();
      table = new PallattuTable(host, { ...options, initialState: JSON.parse(sessionStorage.getItem('queue-view')!) });
    });
  });
  const host = page.locator('#queue-example');
  const grid = host.getByRole('grid');
  await grid.press('Home');
  await grid.press('ArrowDown');
  await host.getByRole('button', { name: 'Pin row', exact: true }).press('Enter');
  const pinned = host.getByRole('table', { name: 'Pinned records' });
  await expect(pinned).toContainText('Benchmark');
  await grid.evaluate(el => { el.scrollTop = el.scrollHeight; });
  await expect(pinned).toBeInViewport();
  await host.getByRole('searchbox').fill('Queue');
  await expect(pinned).toContainText('Benchmark');
  await grid.press('Home');
  await host.getByRole('button', { name: 'Move row down' }).press('Enter');
  const records = grid.locator('[data-pt-row-key]');
  await expect(records).toHaveText(['Queue last', 'Queue first']);
  await expect(host.getByRole('status').filter({ hasText: 'Row moved down.' })).toBeVisible();
  await grid.getByRole('columnheader', { name: /Sort by Label/ }).press('Enter');
  await expect(host.getByRole('button', { name: 'Move row down' })).toBeDisabled();
  await grid.getByRole('columnheader', { name: /Sort by Label/ }).press('Enter');
  await grid.getByRole('columnheader', { name: /Sort by Label/ }).press('Enter');
  await host.getByRole('searchbox').fill('');
  await expect(records.nth(1)).toHaveText('Benchmark');
  await host.dispatchEvent('restore-view');
  await expect(records.first()).toHaveText('Queue last');
  await expect(records.nth(1)).toHaveText('Benchmark');
  await expect(pinned).toContainText('Benchmark');
  await records.nth(2).getByRole('gridcell').click();
  await host.getByRole('button', { name: 'Move row up' }).click();
  await expect(records.nth(1)).toHaveText('Queue first');
  await host.getByRole('button', { name: 'Clear pins' }).click();
  await expect(pinned).toHaveCount(0);
});
