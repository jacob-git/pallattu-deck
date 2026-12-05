import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Table Batch Draft Editing: Review and Save Across Rows', () => {
  test('reviews multi-row drafts and validation errors, handles partial host acceptance, retries only failed row, and discards drafts', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'batch-draft-host';
      host.style.cssText = 'position:fixed;inset:0;height:360px;background:#fff;z-index:10000;';
      document.body.appendChild(host);

      const submittedBatches: Array<Array<{ rowKey: string; columnKey: string; draftValue: unknown }>> = [];

      const table = new PallattuTable(host, {
        rows: [
          { id: 'R1', account: 'Acme', limit: 1000 },
          { id: 'R2', account: 'Globex', limit: 2000 },
          { id: 'R3', account: 'Initech', limit: 3000 },
        ],
        rowKey: 'id',
        editable: true,
        editMode: 'batch',
        searchable: false,
        exportable: false,
        columns: [
          { key: 'id', label: 'ID', width: 80 },
          { key: 'account', label: 'Account', width: 140, editable: true },
          {
            key: 'limit',
            label: 'Limit',
            width: 120,
            align: 'right',
            editable: true,
            editor: 'number',
            validate: (v) => (Number(v) >= 0 ? null : 'Limit must be non-negative'),
          },
        ],
        async onSaveDrafts(drafts) {
          submittedBatches.push(
            drafts.map((d) => ({ rowKey: d.rowKey, columnKey: d.columnKey, draftValue: d.draftValue }))
          );
          const acceptedRowKeys: string[] = [];
          const rejectedRows: Record<string, string> = {};
          for (const d of drafts) {
            if (d.rowKey === 'R2' && Number(d.draftValue) > 5000) {
              rejectedRows[d.rowKey] = 'Exceeds credit cap of 5000';
            } else if (!acceptedRowKeys.includes(d.rowKey)) {
              acceptedRowKeys.push(d.rowKey);
            }
          }
          return { acceptedRowKeys, rejectedRows };
        },
      });

      (window as unknown as Record<string, unknown>).__batchDrafts = {
        table,
        getSubmittedBatches: () => submittedBatches,
      };
    });

    const host = page.locator('#batch-draft-host');
    const draftBar = host.locator('[data-pt-draft-bar="true"]');
    await expect(draftBar).toBeHidden();

    // 1. Edit R1 limit -> 1500 (valid)
    await host.locator('[data-pt-row-key="R1"] [data-pt-col-key="limit"]').dblclick();
    let editor = host.locator('[role="grid"] input').first();
    await editor.fill('1500');
    await editor.press('Enter');

    await expect(draftBar).toBeVisible();
    await expect(draftBar).toContainText('1 unsaved change across 1 row');

    // 2. Edit R2 limit -> -50 (invalid!)
    await host.locator('[data-pt-row-key="R2"] [data-pt-col-key="limit"]').dblclick();
    editor = host.locator('[role="grid"] input').first();
    await editor.fill('-50');
    await editor.press('Enter');

    await expect(draftBar).toContainText('2 unsaved changes across 2 rows · 1 validation error');
    await expect(host.locator('[data-pt-draft-save="true"]')).toBeDisabled();
    await expect(host.locator('[data-pt-row-key="R2"] [data-pt-col-key="limit"]')).toHaveAttribute(
      'data-pt-cell-error',
      'true'
    );

    // 3. Fix R2 limit -> 9000 (passes client validation, will be rejected by host credit cap)
    await host.locator('[data-pt-row-key="R2"] [data-pt-col-key="limit"]').dblclick();
    editor = host.locator('[role="grid"] input').first();
    await editor.fill('9000');
    await editor.press('Enter');

    await expect(draftBar).toContainText('2 unsaved changes across 2 rows');
    await expect(host.locator('[data-pt-draft-save="true"]')).toBeEnabled();

    // 4. Save together -> host accepts R1 and rejects R2
    await host.locator('[data-pt-draft-save="true"]').click();
    await expect(draftBar).toContainText('Saved 1 row · 1 failed (R2: Exceeds credit cap of 5000)');
    await expect(host.locator('[data-pt-draft-save="true"]')).toHaveText('Retry Failed');

    // Verify R1 persisted in table rows while R2 stayed as a draft
    const afterPartial = await page.evaluate(() => {
      const ctx = (window as unknown as Record<string, unknown>).__batchDrafts as {
        table: {
          getRows: () => Array<Record<string, unknown>>;
          getDraftChanges: () => Array<Record<string, unknown>>;
        };
      };
      return {
        rows: ctx.table.getRows(),
        drafts: ctx.table.getDraftChanges(),
      };
    });
    expect(afterPartial.rows.find((r) => r.id === 'R1')?.limit).toBe(1500);
    expect(afterPartial.rows.find((r) => r.id === 'R2')?.limit).toBe(2000);
    expect(afterPartial.drafts).toHaveLength(1);
    expect(afterPartial.drafts[0]?.rowKey).toBe('R2');
    expect(afterPartial.drafts[0]?.saveError).toBe('Exceeds credit cap of 5000');

    // 5. Correct R2 -> 4500 and save -> host receives ONLY R2 (never resubmits R1)
    await host.locator('[data-pt-row-key="R2"] [data-pt-col-key="limit"]').dblclick();
    editor = host.locator('[role="grid"] input').first();
    await editor.fill('4500');
    await editor.press('Enter');
    await host.locator('[data-pt-draft-save="true"]').click();

    await expect(draftBar).toContainText('Saved 1 row.');

    const afterRetry = await page.evaluate(() => {
      const ctx = (window as unknown as Record<string, unknown>).__batchDrafts as {
        table: {
          getRows: () => Array<Record<string, unknown>>;
          getDraftChanges: () => Array<Record<string, unknown>>;
        };
        getSubmittedBatches: () => Array<Array<{ rowKey: string; columnKey: string; draftValue: unknown }>>;
      };
      return {
        rows: ctx.table.getRows(),
        drafts: ctx.table.getDraftChanges(),
        batches: ctx.getSubmittedBatches(),
      };
    });
    expect(afterRetry.rows.find((r) => r.id === 'R2')?.limit).toBe(4500);
    expect(afterRetry.drafts).toHaveLength(0);
    expect(afterRetry.batches).toHaveLength(2);
    expect(afterRetry.batches[1]).toEqual([{ rowKey: 'R2', columnKey: 'limit', draftValue: 4500 }]);

    // 6. Edit R3 and click Discard All -> restores original value
    await host.locator('[data-pt-row-key="R3"] [data-pt-col-key="account"]').dblclick();
    editor = host.locator('[role="grid"] input').first();
    await editor.fill('TempName');
    await editor.press('Enter');
    await expect(host.locator('[data-pt-row-key="R3"] [data-pt-col-key="account"]')).toHaveText('TempName');

    await host.locator('[data-pt-draft-discard="true"]').click();
    await expect(host.locator('[data-pt-row-key="R3"] [data-pt-col-key="account"]')).toHaveText('Initech');
    await expect(draftBar).toBeHidden();
  });
});
