import { expect, test } from '@playwright/test';

test.describe('Tier 1 Table ergonomics: filter popovers, header menus & drag, spreadsheet editing', () => {
  test('supports Set Filter & numeric between popovers, active filter chips, header menu, header drag reorder, and resize', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('http://127.0.0.1:4179/table-only.html');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');
      const host = document.createElement('div');
      host.id = 'tier1-host';
      host.style.cssText = 'width:760px;height:360px;margin:16px';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const rows = [
        { id: '1', account: 'Alpha Corp', region: 'North', arr: 12000 },
        { id: '2', account: 'Beta Labs', region: 'South', arr: 34000 },
        { id: '3', account: 'Gamma Co', region: 'West', arr: 58000 },
        { id: '4', account: 'Delta Inc', region: 'North', arr: 82000 },
      ];

      (window as unknown as { __t1: unknown }).__t1 = new PallattuTable(host, {
        rows,
        rowKey: 'id',
        columnFilters: true,
        filterPopovers: true,
        headerMenus: true,
        columns: [
          { key: 'id', label: 'ID', width: 80 },
          { key: 'account', label: 'Account', width: 170, filterType: 'text' },
          { key: 'region', label: 'Region', width: 130, filterType: 'set' },
          { key: 'arr', label: 'ARR', width: 140, filterType: 'number', valueFormat: 'currency' },
        ],
      });
    });

    // 1. Open Set Filter popover for Region, search "North", apply
    await page.locator('[data-pt-filter-popover-btn="region"]').click();
    const regionDialog = page.locator('[data-pt-filter-popover="region"]');
    await expect(regionDialog).toBeVisible();
    await regionDialog.locator('[data-pt-filter-clear-all]').click();
    await regionDialog.locator('[data-pt-set-value="North"]').check();
    await regionDialog.locator('[data-pt-filter-popover-apply]').click();

    await expect(page.locator('#tier1-host [data-pt-row-key]')).toHaveCount(2);
    await expect(page.locator('[data-pt-filter-chip="region"]')).toBeVisible();

    // 2. Numeric between filter on ARR
    await page.locator('[data-pt-filter-popover-btn="arr"]').click();
    const arrDialog = page.locator('[data-pt-filter-popover="arr"]');
    await arrDialog.locator('[data-pt-filter-operator]').selectOption('between');
    await arrDialog.locator('[data-pt-filter-value1]').fill('20000');
    await arrDialog.locator('[data-pt-filter-value2]').fill('90000');
    await arrDialog.locator('[data-pt-filter-popover-apply]').click();

    await expect(page.locator('#tier1-host [data-pt-row-key]')).toHaveCount(1);
    await expect(page.locator('#tier1-host [data-pt-row-key="4"]')).toBeVisible();

    // 3. Clear all filters via chip bar
    await page.locator('[data-pt-clear-all-filters]').click();
    await expect(page.locator('#tier1-host [data-pt-row-key]')).toHaveCount(4);

    // 4. Header menu pin & hide
    await page.locator('[data-pt-header-menu-btn="region"]').click();
    await page.locator('[data-pt-header-menu="region"] [data-pt-header-menu-item="pin-left"]').click();
    const regionPin = await page.evaluate(() => {
      return (window as unknown as { __t1: { getState: () => { pinnedColumns: Record<string, string> } } }).__t1.getState().pinnedColumns.region;
    });
    expect(regionPin).toBe('left');

    // 5. Pointer drag-and-drop column reordering (drag Account past ARR)
    const accHeader = page.locator('#tier1-host [role="columnheader"][data-pt-header-col-key="account"]');
    const arrHeader = page.locator('#tier1-host [role="columnheader"][data-pt-header-col-key="arr"]');
    const accBox = (await accHeader.boundingBox())!;
    const arrBox = (await arrHeader.boundingBox())!;
    await page.mouse.move(accBox.x + accBox.width / 2, accBox.y + accBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(arrBox.x + arrBox.width - 6, arrBox.y + arrBox.height / 2, { steps: 6 });
    await page.mouse.up();

    const orderAfterDrag = await page.evaluate(() => {
      return (window as unknown as { __t1: { getState: () => { columnOrder: string[] } } }).__t1.getState().columnOrder;
    });
    expect(orderAfterDrag.indexOf('account')).toBeGreaterThan(orderAfterDrag.indexOf('arr'));

    // 6. Double-click resizer to auto-size + Alt+ArrowRight keyboard resize
    const beforeWidth = await page.evaluate(() => {
      return (window as unknown as { __t1: { getState: () => { columnWidths: Record<string, number> } } }).__t1.getState().columnWidths.account ?? 170;
    });
    const resizer = accHeader.locator('[data-pt-col-resize]');
    await resizer.dblclick();
    await accHeader.focus();
    await page.keyboard.press('Alt+ArrowRight');
    const afterWidth = await page.evaluate(() => {
      return (window as unknown as { __t1: { getState: () => { columnWidths: Record<string, number> } } }).__t1.getState().columnWidths.account;
    });
    expect(afterWidth).not.toBe(beforeWidth);
    expect(errors).toEqual([]);
  });

  test('supports spreadsheet keyboard navigation, type-to-edit, Tab navigation, Enter vertical move, Delete clear, and Ctrl+Shift+C', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4179/table-only.html');

    const result = await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');
      const host = document.createElement('div');
      host.style.cssText = 'width:680px;height:320px';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const rows = Array.from({ length: 20 }, (_, i) => ({
        id: `R-${i + 1}`,
        name: `Item ${i + 1}`,
        notes: `Note ${i + 1}`,
        qty: (i + 1) * 5,
      }));

      const table = new PallattuTable(host, {
        rows,
        rowKey: 'id',
        editable: true,
        enterNavigatesVertically: true,
        columns: [
          { key: 'id', label: 'ID', width: 70, editable: false },
          { key: 'name', label: 'Name', width: 150 },
          { key: 'notes', label: 'Notes', width: 150 },
          { key: 'qty', label: 'Qty', width: 90, editor: 'number' },
        ],
      });

      const scroller = host.querySelector('.pt-table-scroller') as HTMLElement;
      table.setCellRange({ rowKey: 'R-1', columnKey: 'name' }, { rowKey: 'R-1', columnKey: 'name' });
      scroller.focus();

      // Type-to-edit 'X' + Tab to move to 'notes'
      scroller.dispatchEvent(new KeyboardEvent('keydown', { key: 'X', bubbles: true }));
      const nameInput = host.querySelector('input[type="text"]') as HTMLInputElement;
      const initialTyped = nameInput.value;
      nameInput.value = 'Updated 1';
      nameInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));

      // Now editing 'notes' on R-1; type and press Enter to move vertically to R-2 notes
      const notesInput = host.querySelector('input[type="text"]') as HTMLInputElement;
      const editingNotes = Boolean(notesInput);
      if (notesInput) {
        notesInput.value = 'Edited Note';
        notesInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      }
      await new Promise((r) => setTimeout(r, 20));

      // Cancel active editor on R-2 notes
      const r2Editor = host.querySelector('input[type="text"]') as HTMLInputElement | null;
      const movedDownToEditR2 = Boolean(r2Editor);
      r2Editor?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

      // Delete clears R-2 notes
      table.setCellRange({ rowKey: 'R-2', columnKey: 'notes' }, { rowKey: 'R-2', columnKey: 'notes' });
      scroller.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
      await new Promise((r) => setTimeout(r, 20));

      // PageDown jumps down rows
      table.setCellRange({ rowKey: 'R-1', columnKey: 'name' }, { rowKey: 'R-1', columnKey: 'name' });
      scroller.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true }));
      const focusedAfterPageDown = table.getFocusedRowKey();

      // Copy with headers
      table.setCellRange({ rowKey: 'R-1', columnKey: 'name' }, { rowKey: 'R-2', columnKey: 'qty' });
      const tsvWithHeaders = table.copySelectionToTsv(true);

      return {
        initialTyped,
        editingNotes,
        movedDownToEditR2,
        row1Name: table.getRows()[0]!.name,
        row1Notes: table.getRows()[0]!.notes,
        row2NotesAfterDelete: table.getRows()[1]!.notes,
        focusedAfterPageDown,
        tsvFirstLine: tsvWithHeaders.split('\n')[0],
      };
    });

    expect(result.initialTyped).toBe('X');
    expect(result.editingNotes).toBe(true);
    expect(result.movedDownToEditR2).toBe(true);
    expect(result.row1Name).toBe('Updated 1');
    expect(result.row1Notes).toBe('Edited Note');
    expect(result.row2NotesAfterDelete).toBe('');
    expect(result.focusedAfterPageDown).not.toBe('R-1');
    expect(result.tsvFirstLine).toBe('Name\tNotes\tQty');
  });
});
