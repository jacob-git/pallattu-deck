import { expect, test } from '@playwright/test';

const DEV_BASE = 'http://127.0.0.1:4173';

test.describe('Table Remote Selection: Select All Matching Records', () => {
  test('selects 48,000 filtered remote records, excludes 3 without fetching unloaded rows, preserves on sort, and resets on filter change', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'remote-select-all-host';
      host.style.cssText = 'position:fixed;inset:0;height:360px;background:#fff;z-index:10000;';
      document.body.appendChild(host);

      let fetchCalls = 0;
      const descriptors: unknown[] = [];

      const table = new PallattuTable(host, {
        rows: [],
        rowKey: 'id',
        selectable: true,
        columnFilters: true,
        searchable: true,
        exportable: false,
        initialState: {
          columnFilters: { region: 'West' },
        },
        onSelectionDescriptorChange: (d) => descriptors.push(d),
        columns: [
          { key: 'id', label: 'ID', width: 110 },
          { key: 'region', label: 'Region', width: 120 },
          { key: 'amount', label: 'Amount', width: 120, align: 'right' },
        ],
        remoteRowSource: {
          blockSize: 25,
          async getRows(req) {
            fetchCalls += 1;
            const totalMatching = req.searchQuery ? 1200 : 48000;
            const count = Math.max(0, Math.min(req.endRow, totalMatching) - req.startRow);
            const rows = Array.from({ length: count }, (_, idx) => {
              const num = req.startRow + idx + 1;
              return {
                id: `R-${num}`,
                region: 'West',
                amount: num * 10,
              };
            });
            return { rows, totalRows: totalMatching };
          },
        },
      });

      (window as unknown as Record<string, unknown>).__remoteSel = {
        table,
        getFetchCalls: () => fetchCalls,
        getDescriptors: () => descriptors,
      };
    });

    const host = page.locator('#remote-select-all-host');
    await expect(host).toContainText('48,000 rows');
    await expect(host).toContainText('R-1');

    const initialFetches = await page.evaluate(() =>
      ((window as unknown as Record<string, unknown>).__remoteSel as { getFetchCalls: () => number }).getFetchCalls()
    );

    // 1. Click header "Select all rows" checkbox -> enters allMatching mode without extra fetches
    const selectAllChk = host.locator('input[aria-label="Select all rows"]');
    await selectAllChk.check();
    await expect(host).toContainText('48,000 rows (48,000 selected)');

    const afterSelectAllFetches = await page.evaluate(() =>
      ((window as unknown as Record<string, unknown>).__remoteSel as { getFetchCalls: () => number }).getFetchCalls()
    );
    expect(afterSelectAllFetches).toBe(initialFetches);

    // 2. Exclude 3 specific rows (R-1, R-2, R-3)
    await host.locator('input[aria-label="Select row R-1"]').uncheck();
    await host.locator('input[aria-label="Select row R-2"]').uncheck();
    await host.locator('input[aria-label="Select row R-3"]').uncheck();

    await expect(host).toContainText('48,000 rows (47,997 selected, 3 excluded)');

    const indeterminateAndDesc = await page.evaluate(() => {
      const allChk = document.querySelector<HTMLInputElement>(
        '#remote-select-all-host input[aria-label="Select all rows"]'
      )!;
      const ctx = (window as unknown as Record<string, unknown>).__remoteSel as {
        table: { getSelectionDescriptor: () => Record<string, unknown> };
        getFetchCalls: () => number;
      };
      return {
        checked: allChk.checked,
        indeterminate: allChk.indeterminate,
        fetches: ctx.getFetchCalls(),
        descriptor: ctx.table.getSelectionDescriptor(),
      };
    });

    expect(indeterminateAndDesc.checked).toBe(false);
    expect(indeterminateAndDesc.indeterminate).toBe(true);
    expect(indeterminateAndDesc.fetches).toBe(initialFetches);
    expect(indeterminateAndDesc.descriptor).toMatchObject({
      mode: 'allMatching',
      includedRowKeys: [],
      excludedRowKeys: ['R-1', 'R-2', 'R-3'],
      totalMatchingRows: 48000,
      selectedCount: 47997,
      query: {
        columnFilters: { region: 'West' },
        searchQuery: '',
      },
    });

    // 3. Changing sort order preserves allMatching selection and its 3 exclusions
    await host.locator('[data-pt-sort-key="amount"]').click();
    await expect(host).toContainText('48,000 rows (47,997 selected, 3 excluded)');
    const afterSortDesc = await page.evaluate(() => {
      const ctx = (window as unknown as Record<string, unknown>).__remoteSel as {
        table: { getSelectionDescriptor: () => Record<string, unknown> };
      };
      return ctx.table.getSelectionDescriptor();
    });
    expect(afterSortDesc).toMatchObject({
      mode: 'allMatching',
      excludedRowKeys: ['R-1', 'R-2', 'R-3'],
      selectedCount: 47997,
    });

    // 4. Changing filter/search query resets allMatching selection back to explicit (0 selected)
    await host.locator('input[type="search"]').fill('narrow');
    await expect(host).toContainText('1,200 rows');
    await expect(host).not.toContainText('selected');

    const afterFilterDesc = await page.evaluate(() => {
      const ctx = (window as unknown as Record<string, unknown>).__remoteSel as {
        table: { getSelectionDescriptor: () => Record<string, unknown> };
      };
      return ctx.table.getSelectionDescriptor();
    });
    expect(afterFilterDesc).toMatchObject({
      mode: 'explicit',
      includedRowKeys: [],
      excludedRowKeys: [],
      totalMatchingRows: 1200,
      selectedCount: 0,
    });
  });

  test('remote selectAllMatching excludes loaded rows rejected by isRowSelectable in descriptor and UI', async ({
    page,
  }) => {
    await page.goto(DEV_BASE);
    await page.waitForSelector('.pd-root');

    await page.evaluate(async () => {
      const { PallattuTable } = await import('/packages/table/src/index.ts');
      const host = document.createElement('div');
      host.id = 'remote-is-selectable-host';
      host.style.cssText = 'position:fixed;inset:0;height:360px;background:#fff;z-index:10000;';
      document.body.appendChild(host);

      const table = new PallattuTable(host, {
        rows: [],
        rowKey: 'id',
        selectable: true,
        searchable: false,
        exportable: false,
        isRowSelectable: (row) => row.id !== 'R-2',
        columns: [
          { key: 'id', label: 'ID', width: 110 },
          { key: 'region', label: 'Region', width: 120 },
        ],
        remoteRowSource: {
          blockSize: 10,
          async getRows(req) {
            const totalMatching = 50;
            const count = Math.max(0, Math.min(req.endRow, totalMatching) - req.startRow);
            const rows = Array.from({ length: count }, (_, idx) => {
              const num = req.startRow + idx + 1;
              return { id: `R-${num}`, region: 'West' };
            });
            return { rows, totalRows: totalMatching };
          },
        },
      });
      (window as unknown as Record<string, unknown>).__remoteRuleTable = table;
    });

    const host = page.locator('#remote-is-selectable-host');
    await expect(host).toContainText('50 rows');
    await expect(host).toContainText('R-2');

    const desc = await page.evaluate(() => {
      const t = (window as unknown as Record<string, unknown>).__remoteRuleTable as {
        selectAllMatching: () => void;
        isRowSelected: (k: string) => boolean;
        getSelectionDescriptor: () => Record<string, unknown>;
      };
      t.selectAllMatching();
      return {
        r2Selected: t.isRowSelected('R-2'),
        descriptor: t.getSelectionDescriptor(),
      };
    });

    expect(desc.r2Selected).toBe(false);
    expect(desc.descriptor).toMatchObject({
      mode: 'allMatching',
      excludedRowKeys: ['R-2'],
      selectedCount: 49,
    });
    await expect(host.locator('input[aria-label="Select row R-2"]')).not.toBeChecked();
  });
});
