import { expect, test } from '@playwright/test';

test.describe('T2 Editable cells, clipboard, undo/redo, and rollback acceptance', () => {
  test('edits, pastes, cancels, undoes, fills, and retries a failed save in a table-only consumer without corrupting row identity or offscreen rows', async ({
    page,
  }) => {
    await page.goto('http://127.0.0.1:4179/table-only.html');

    const result = await page.evaluate(async () => {
      const { PallattuTable } = await import('@pallattu/table');

      const host = document.createElement('div');
      host.style.height = '240px';
      host.style.width = '720px';
      document.body.appendChild(host);

      // 50 rows so rows at the bottom are offscreen in the virtualized viewport
      const rows = Array.from({ length: 50 }, (_, idx) => ({
        id: `R-${idx + 1}`,
        region: ['North', 'South', 'East', 'West'][idx % 4],
        units: (idx + 1) * 10,
        active: idx % 2 === 0,
        orderDate: '2026-03-10',
      }));

      let customRendererDestroys = 0;
      let shouldFailNextSave = false;

      const table = new PallattuTable(host, {
        rows,
        editable: true,
        mutateRows: false,
        columns: [
          {
            key: 'id',
            label: 'ID',
            editable: false,
            width: 80,
            cellRenderer: (ctx) => {
              const span = document.createElement('span');
              span.textContent = String(ctx.value);
              return {
                element: span,
                destroy: () => {
                  customRendererDestroys += 1;
                },
              };
            },
          },
          {
            key: 'region',
            label: 'Region',
            editor: 'select',
            editorOptions: ['North', 'South', 'East', 'West'],
            width: 100,
          },
          {
            key: 'units',
            label: 'Units',
            editor: 'number',
            width: 90,
            validate: (val) => (typeof val === 'number' && val < 0 ? 'Units must be >= 0' : null),
          },
          { key: 'active', label: 'Active', editor: 'boolean', width: 80 },
          { key: 'orderDate', label: 'Date', editor: 'date', width: 120 },
        ],
        onBeforeEditCommit: async () => {
          if (shouldFailNextSave) {
            throw new Error('Server unavailable');
          }
          return true;
        },
      });

      // 1. Start edit and cancel via Escape (must leave value unchanged)
      table.startCellEdit('R-1', 'units');
      const editInput = host.querySelector('input[type="number"]') as HTMLInputElement;
      editInput.value = '999';
      editInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      const afterCancelUnits = table.getRows()[0]!.units;

      // 2. Commit edit via Enter
      table.startCellEdit('R-1', 'units');
      const editInput2 = host.querySelector('input[type="number"]') as HTMLInputElement;
      editInput2.value = '75';
      editInput2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await new Promise((r) => setTimeout(r, 10));
      const afterEditUnits = table.getRows()[0]!.units;

      // 3. Undo and Redo edit
      await table.undoEdit();
      const afterUndoUnits = table.getRows()[0]!.units;
      await table.redoEdit();
      const afterRedoUnits = table.getRows()[0]!.units;

      // 4. Range selection + summary + TSV copy + validated paste (with one invalid value rejected)
      table.setCellRange({ rowKey: 'R-1', columnKey: 'units' }, { rowKey: 'R-3', columnKey: 'units' });
      const summary = table.getSelectionSummary();
      const copiedTsv = table.copySelectionToTsv();

      table.setCellRange({ rowKey: 'R-2', columnKey: 'units' }, { rowKey: 'R-2', columnKey: 'units' });
      const pasteResult = await table.pasteTsv('111\n-5\n333'); // -5 violates validate()!
      const unitsAfterPaste = [
        table.getRows()[1]!.units,
        table.getRows()[2]!.units,
        table.getRows()[3]!.units,
      ];

      // 5. Fill down across R-2..R-4
      table.setCellRange({ rowKey: 'R-2', columnKey: 'region' }, { rowKey: 'R-4', columnKey: 'region' });
      await table.fillDown();
      const regionsAfterFill = [
        table.getRows()[1]!.region,
        table.getRows()[2]!.region,
        table.getRows()[3]!.region,
      ];

      // 6. Failed save rollback + retry
      shouldFailNextSave = true;
      const failedOk = await table.commitCellChanges([
        {
          rowKey: 'R-1',
          columnKey: 'units',
          previousValue: table.getRows()[0]!.units,
          nextValue: 500,
          row: table.getRows()[0]!,
        },
      ]);
      const rolledBackUnits = table.getRows()[0]!.units;
      const bannerVisible =
        (host.querySelector('.pt-table-edit-banner') as HTMLElement | null)?.style.display === 'flex';

      shouldFailNextSave = false;
      const retryOk = await table.retryLastFailedEdit();
      const retriedUnits = table.getRows()[0]!.units;

      // Verify offscreen row R-50 and original caller row object are untouched
      const offscreenRow = table.getRows()[49]!;
      const callerRow0Units = rows[0]!.units;

      table.destroy();
      host.remove();

      return {
        afterCancelUnits,
        afterEditUnits,
        afterUndoUnits,
        afterRedoUnits,
        summary,
        copiedTsv,
        pasteResult,
        unitsAfterPaste,
        regionsAfterFill,
        failedOk,
        rolledBackUnits,
        bannerVisible,
        retryOk,
        retriedUnits,
        offscreenRowId: offscreenRow.id,
        offscreenRowUnits: offscreenRow.units,
        callerRow0Units,
        customRendererDestroys,
      };
    });

    expect(result.afterCancelUnits).toBe(10);
    expect(result.afterEditUnits).toBe(75);
    expect(result.afterUndoUnits).toBe(10);
    expect(result.afterRedoUnits).toBe(75);
    expect(result.summary.cellCount).toBe(3);
    expect(result.summary.sum).toBe(125); // 75 + 20 + 30
    expect(result.copiedTsv).toBe('75\n20\n30');
    expect(result.pasteResult.applied).toBe(2);
    expect(result.pasteResult.rejected.length).toBe(1);
    expect(result.unitsAfterPaste).toEqual([111, 30, 333]);
    expect(result.regionsAfterFill).toEqual(['South', 'South', 'South']);
    expect(result.failedOk).toBe(false);
    expect(result.rolledBackUnits).toBe(75);
    expect(result.bannerVisible).toBe(true);
    expect(result.retryOk).toBe(true);
    expect(result.retriedUnits).toBe(500);
    expect(result.offscreenRowId).toBe('R-50');
    expect(result.offscreenRowUnits).toBe(500);
    expect(result.callerRow0Units).toBe(10); // Copy-on-write preserved original caller row
    expect(result.customRendererDestroys).toBeGreaterThan(0);
  });
});
