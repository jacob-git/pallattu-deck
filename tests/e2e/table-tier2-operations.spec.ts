import { expect, test } from '@playwright/test';

test.describe('Tier 2 operational editing, row CRUD, styling, overlays, and row drag', () => {
  test('supports full-row editing, inline Add/Delete row, autocomplete/multiselect/textarea editors, styling callbacks, pinnedBottomRows, and row drag reorder', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('http://127.0.0.1:4179/table-only.html');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');
      const host = document.createElement('div');
      host.id = 'tier2-host';
      host.style.cssText = 'width:820px;height:380px;margin:16px';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      const rows = [
        { id: 'A-1', owner: 'Alice', region: 'North', notes: 'Initial', tags: ['Core'], meta: { budget: 1000 } },
        { id: 'A-2', owner: 'Bob', region: 'South', notes: 'Follow up', tags: ['Pilot'], meta: { budget: 2500 } },
        { id: 'A-3', owner: 'Carla', region: 'West', notes: 'Review', tags: ['Core'], meta: { budget: 4000 } },
      ];

      (window as unknown as { __t2: unknown }).__t2 = new PallattuTable(host, {
        rows,
        rowKey: 'id',
        selectable: true,
        editable: true,
        editMode: 'row',
        rowDragReorder: true,
        allowRowAdd: true,
        allowRowDelete: true,
        getRowClass: (r) => (r.region === 'South' ? 'row-south-flag' : undefined),
        pinnedBottomRows: [
          { id: 'PIN-BOT', owner: 'Total Cap', region: 'All', notes: 'Fixed', tags: [], meta: { budget: 10000 } },
        ],
        emptyOverlayRenderer: () => {
          const el = document.createElement('div');
          el.dataset.ptCustomEmpty = 'true';
          el.textContent = 'Custom empty state';
          return el;
        },
        columns: [
          { key: 'id', label: 'ID', width: 70, editable: false },
          {
            key: 'owner',
            label: 'Owner',
            width: 110,
            validate: (v) => (!String(v ?? '').trim() ? 'Owner required' : null),
          },
          { key: 'region', label: 'Region', width: 100, editor: 'autocomplete', editorOptions: ['North', 'South', 'East', 'West'] },
          { key: 'notes', label: 'Notes', width: 130, cellStyle: (ctx) => (ctx.value === 'Initial' ? { fontWeight: '700' } : undefined) },
          {
            key: 'budget',
            label: 'Budget',
            width: 110,
            editor: 'number',
            valueGetter: (r) => (r.meta as { budget?: number })?.budget ?? 0,
            valueParser: (raw) => {
              const s = raw.trim().toLowerCase();
              return s.endsWith('k') ? Number(s.slice(0, -1)) * 1000 : Number(s);
            },
            valueSetter: (r, next) => ({ ...r, meta: { ...(r.meta as Record<string, unknown>), budget: next } }),
          },
        ],
      });
    });

    // 1. Styling callbacks + pinnedBottomRows
    await expect(page.locator('#tier2-host .row-south-flag')).toHaveCount(1);
    await expect(page.locator('#tier2-host [data-pt-pinned-bottom-row]')).toHaveCount(1);

    // 2. Full-row editing with validation then save
    await page.evaluate(() => {
      (window as unknown as { __t2: { startRowEdit: (rk: string) => void } }).__t2.startRowEdit('A-1');
    });
    await expect(page.locator('#tier2-host [data-pt-row-edit-bar]')).toBeVisible();
    await page.locator('#tier2-host [data-pt-row-edit-field="owner"]').fill('');
    await page.locator('#tier2-host [data-pt-row-edit-save]').click();
    await expect(page.locator('#tier2-host [data-pt-row-edit-bar]')).toContainText('Owner required');

    await page.locator('#tier2-host [data-pt-row-edit-field="owner"]').fill('Alicia');
    await page.locator('#tier2-host [data-pt-row-edit-field="budget"]').fill('3500');
    await page.locator('#tier2-host [data-pt-row-edit-save]').click();
    await expect(page.locator('#tier2-host [data-pt-row-edit-bar]')).toBeHidden();

    const updatedA1 = await page.evaluate(() => {
      const t = (window as unknown as { __t2: { getRows: () => Array<{ owner: string; meta: { budget: number } }> } }).__t2;
      return t.getRows()[0];
    });
    expect(updatedA1!.owner).toBe('Alicia');
    expect(updatedA1!.meta.budget).toBe(3500);

    // 3. Inline Add Row + Cancel row edit + Delete Row
    await page.locator('#tier2-host [data-pt-add-row]').click();
    await expect(page.locator('#tier2-host [data-pt-row-key]')).toHaveCount(4);
    await page.locator('#tier2-host [data-pt-row-edit-cancel]').click();
    await expect(page.locator('#tier2-host [data-pt-row-edit-bar]')).toBeHidden();

    // Pointer drag A-1 down to A-3
    const h1 = page.locator('#tier2-host [data-pt-row-drag-handle="A-1"]');
    const r3 = page.locator('#tier2-host [data-pt-row-key="A-3"]');
    await expect(h1).toBeVisible();
    await expect(r3).toBeVisible();
    await h1.dragTo(r3);

    const firstRowKeyAfterDrag = await page.locator('#tier2-host [data-pt-row-key]').first().getAttribute('data-pt-row-key');
    expect(firstRowKeyAfterDrag).toBe('A-2');

    // Delete selected row
    await page.locator('#tier2-host [data-pt-row-key="A-2"] input[type="checkbox"]').check();
    await page.locator('#tier2-host [data-pt-delete-rows]').click();
    await expect(page.locator('#tier2-host [data-pt-row-key]')).toHaveCount(3);

    // Custom empty overlay on search mismatch
    await page.locator('#tier2-host input[type="search"]').fill('zzzz-no-match');
    await expect(page.locator('#tier2-host [data-pt-custom-empty]')).toHaveText('Custom empty state');
    expect(errors).toEqual([]);
  });

  test('supports autocomplete, multiselect, and textarea popup editors cleanly', async ({ page }) => {
    await page.goto('http://127.0.0.1:4179/table-only.html');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');
      const host = document.createElement('div');
      host.id = 'tier2-editors';
      host.style.cssText = 'width:640px;height:260px;margin:16px';
      document.body.innerHTML = '';
      document.body.appendChild(host);

      (window as unknown as { __t2ed: unknown }).__t2ed = new PallattuTable(host, {
        rows: [{ id: '1', region: 'North', tags: ['A'], bio: 'Hello' }],
        rowKey: 'id',
        editable: true,
        singleClickEdit: true,
        columns: [
          { key: 'region', label: 'Region', width: 140, editor: 'autocomplete', editorOptions: ['North', 'South', 'West'] },
          { key: 'tags', label: 'Tags', width: 160, editor: 'multiselect', editorOptions: ['A', 'B', 'C'] },
          { key: 'bio', label: 'Bio', width: 180, editor: 'textarea' },
        ],
      });
    });

    // Autocomplete single-click edit
    await page.locator('#tier2-editors [data-pt-col-key="region"][role="gridcell"]').click();
    await expect(page.locator('[data-pt-editor-popup="autocomplete"]')).toBeVisible();
    await page.locator('[data-pt-editor-popup="autocomplete"] [role="option"]', { hasText: 'West' }).dispatchEvent('mousedown');
    await expect(page.locator('#tier2-editors [data-pt-col-key="region"][role="gridcell"]')).toHaveText('West');

    // Multiselect popup edit
    await page.locator('#tier2-editors [data-pt-col-key="tags"][role="gridcell"]').click();
    const multiPopup = page.locator('[data-pt-editor-popup="multiselect"]');
    await expect(multiPopup).toBeVisible();
    await multiPopup.locator('input[type="checkbox"]').nth(1).check();
    await multiPopup.locator('[data-pt-multiselect-apply]').click();
    await expect(page.locator('#tier2-editors [data-pt-col-key="tags"][role="gridcell"]')).toHaveText('A, B');

    // Textarea popup edit
    await page.locator('#tier2-editors [data-pt-col-key="bio"][role="gridcell"]').click();
    const taPopup = page.locator('[data-pt-editor-popup="textarea"] textarea');
    await expect(taPopup).toBeVisible();
    await taPopup.fill('Line 1 updated');
    await taPopup.press('Control+Enter');
    await expect(page.locator('#tier2-editors [data-pt-col-key="bio"][role="gridcell"]')).toHaveText('Line 1 updated');
  });
});
